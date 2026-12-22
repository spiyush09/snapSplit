"""Turn OCR lines from an Indian restaurant bill into items, charges and totals.

The parser is deliberately rule-based and explainable:

  normalise_tokens   repair OCR'd numbers ("320 , 00" -> 320.00, "1O0" -> 100)
  classify_line      decide what one line is: item / charge / total / ignorable
  parse_lines        walk the lines top to bottom with a little state
                     (header -> items -> charges -> end), merge wrapped item
                     names, attach orphan amounts to their labels
  validate           cross-check items + charges against the printed total

Money is integer paise everywhere.
"""

from __future__ import annotations

import difflib
import math
import re
from dataclasses import dataclass, replace
from typing import Optional

from .models import ChargeType, LineInfo, OcrBox, OcrLine, ScanCharge, ScanItem, ScanResult

# ---------------------------------------------------------------------------
# Number handling
# ---------------------------------------------------------------------------

class NoTextFound(ValueError):
    """The bill had no readable items (blank photo, not a bill, or far too blurry)."""


# A money amount as it may appear on a bill: 250 / 250.00 / 1,250.00 / ₹250 / Rs. 250 / Rs250 / -0.40
PRICE_RE = re.compile(
    r"""^(?P<neg>[-−–(]\s*)?           # optional minus or opening bracket
        (?:₹|rs\.?|inr)?\s*             # optional currency
        (?P<neg2>-)?
        (?P<int>\d{1,3}(?:,\d{2,3})+|\d+)  # 1,250 / 1,25,000 / 250
        (?:\.(?P<dec>\d{1,2}))?         # .5 / .00
        \)?$""",
    re.IGNORECASE | re.VERBOSE,
)

# Characters OCR commonly confuses with digits, mapped only inside numeric tokens.
OCR_DIGIT_FIX = str.maketrans({"O": "0", "o": "0", "D": "0", "l": "1", "I": "1", "|": "1", "i": "1", "S": "5", "s": "5", "B": "8"})
NUMERIC_ISH = re.compile(r"^[-−(₹]?[\dOoDlIi|SsB][\dOoDlIi|SsB.,]*\)?$")


def fix_ocr_digits(token: str) -> str:
    """O→0, l/I→1, S→5, B→8 — but only inside tokens that are clearly numbers.

    A token qualifies if it has at least one real digit and at most half its
    characters are look-alike letters (so "SGST", "Bill" and "OK" stay words).
    """
    if not NUMERIC_ISH.match(token) or not any(c.isdigit() for c in token):
        return token
    letters = sum(1 for c in token if c.isalpha())
    digits = sum(1 for c in token if c.isdigit())
    if letters > digits:
        return token
    return token.translate(OCR_DIGIT_FIX)


def parse_price(token: str) -> Optional[int]:
    """Parse one money token into paise. Returns None if it isn't a money amount."""
    t = token.strip().replace(" ", "")
    m = PRICE_RE.match(t)
    if not m:
        return None
    digits = m.group("int").replace(",", "")
    if len(digits) > 6:
        return None
    rupees = int(digits)
    dec = m.group("dec") or ""
    paise = rupees * 100 + (int(dec.ljust(2, "0")) if dec else 0)
    if m.group("neg") or m.group("neg2"):
        paise = -paise
    return paise


def find_prices(text: str) -> list[int]:
    """All money amounts in a free-text line, left to right (used for tests / debugging)."""
    out = []
    for piece in normalise_tokens([OcrBox(w) for w in text.split()]):
        if piece.kind == "num":
            out.append(piece.value)
    return out


@dataclass
class Piece:
    kind: str  # "num" | "pct" | "x" | "word"
    text: str
    value: int = 0  # paise for num
    decimals: bool = False
    conf: float = 1.0
    x0: Optional[float] = None
    x1: Optional[float] = None
    h: float = 0.0


_CURRENCY = re.compile(r"(?i)(?<![a-z])(?:rs|inr)\s*\.?\s*(?=[-\dOolIS])|₹\s*")
_DECIMAL_SPLIT = re.compile(r"(\d)\s*[.,_]\s*(\d{2})(?!\d)")
_PCT_SPLIT = re.compile(r"(\d)\s*[.,]\s*(\d{1,2})\s*%")
_THOUSANDS_SPLIT = re.compile(r"(\d)\s*,\s*(\d{2,3})(?=[.,\s]|$)")
_TRAILING_JUNK = re.compile(r"[\s_.,:;'\"`~]+$")
_LEADING_JUNK = re.compile(r"^[_:;'\"`~]+")


def _clean_numeric_text(text: str) -> str:
    # Some thermal printers use a dash between rupees and paise.
    text = re.sub(r"(?i)^(INR|Rs\.?)\s*(\d+)\s*-\s*(\d{2})$", r"\1\2.\3", text)
    t = _CURRENCY.sub("", text)
    t = re.sub(r"(?i)(\d%)((?:[csi]?gst|vat)\b)", r"\1 \2", t)
    t = re.sub(r"(?i)^(g\.?\s*|grand\s*|sub\s*)tota[l1|\]]\s*:\s*(?=\d)", r"\1Total ", t)
    t = re.sub(r"(?<=\d\.)Q(?=\d\b)", "0", t)
    t = re.sub(r"^[+{](?=\d)", "", t)
    t = re.sub(r"^~(?=0[.,])", "-", t)
    t = re.sub(r"^(\d{1,2})[xX×](?=\d)", r"\1 x ", t)
    t = _PCT_SPLIT.sub(r"\1.\2%", t)
    # Only repair spacing if the token is essentially numeric; leave words alone.
    if re.fullmatch(r"[-−(]?\s*[\dOolIS][\dOolIS\s.,_]*\)?", t.strip()):
        t = _THOUSANDS_SPLIT.sub(r"\1,\2", t)
        t = _DECIMAL_SPLIT.sub(r"\1.\2", t)
        t = _TRAILING_JUNK.sub("", t)
        t = _LEADING_JUNK.sub("", t)
    return t.strip()


def _piece(text: str, tok: OcrBox) -> Piece:
    """Type one cleaned sub-token as a number, percentage, multiplication sign or word."""
    base = dict(conf=tok.confidence, x0=tok.x_min, x1=tok.x_max, h=tok.height)
    if re.fullmatch(r"[xX×@*]", text):
        return Piece("x", text, **base)
    if re.fullmatch(r"\d+(?:\.\d+)?%", text):
        return Piece("pct", text, **base)
    fixed = fix_ocr_digits(text)
    value = parse_price(fixed)
    if value is not None:
        return Piece("num", fixed, value=value, decimals="." in fixed, **base)
    return Piece("word", text, **base)


def normalise_tokens(tokens: list[OcrBox]) -> list[Piece]:
    """Repair OCR'd numbers and split tokens into typed pieces.

    Handles: "320 , 00" -> 320.00, "179,50" -> 179.50, "Rs . 2, 073.00" -> 2073.00,
    "2 . 5%" -> 2.5%, "2x" -> 2 x, "₹ 250" -> 250, and a number split across two
    boxes ("240" + "00") when the boxes nearly touch.
    """
    pieces: list[Piece] = []
    for tok in tokens:
        text = _clean_numeric_text(tok.text)
        for sub in text.split():
            m = re.fullmatch(r"(\d{1,2})[xX×]", sub) or re.fullmatch(r"[xX×](\d{1,2})", sub)
            if m:
                pieces.append(_piece(m.group(1), tok))
                pieces.append(Piece("x", "x", conf=tok.confidence))
                continue
            if sub in {"-", "−", "–"}:
                pieces.append(Piece("minus", sub, conf=tok.confidence, x0=tok.x_min, x1=tok.x_max))
                continue
            if re.fullmatch(r"(?i)rs\.?|inr|₹", sub):
                continue  # currency on its own box
            pieces.append(_piece(sub, tok))

    merged: list[Piece] = []
    for p in pieces:
        prev = merged[-1] if merged else None
        # "-" box followed by a number → negative number
        if prev and prev.kind == "minus" and p.kind == "num":
            p.value = -abs(p.value)
            p.text = "-" + p.text
            merged[-1] = p
            continue
        # "320" "," "00": a decimal separator OCR'd as its own box
        if (
            prev
            and prev.kind == "word"
            and prev.text in {",", ".", "_"}
            and len(merged) >= 2
            and merged[-2].kind == "num"
            and not merged[-2].decimals
            and p.kind == "num"
            and re.fullmatch(r"\d{2}", p.text)
        ):
            merged.pop()
            base = merged[-1]
            sign = -1 if base.value < 0 else 1
            base.value += sign * int(p.text)
            base.text = f"{base.text}.{p.text}"
            base.decimals = True
            base.conf = min(base.conf, p.conf)
            continue
        # "240" + "00" split by a lost decimal point (needs positions to be safe)
        if (
            prev
            and prev.kind == "num"
            and p.kind == "num"
            and not prev.decimals
            and re.fullmatch(r"\d{2}", p.text)
            and prev.x1 is not None
            and p.x0 is not None
            and 0 <= (p.x0 - prev.x1) < max(prev.h, p.h, 10) * 0.6
        ):
            sign = -1 if prev.value < 0 or prev.text.startswith("-") else 1
            prev.value = prev.value + sign * int(p.text)
            prev.text = f"{prev.text}.{p.text}"
            prev.decimals = True
            prev.conf = min(prev.conf, p.conf)
            prev.x1 = p.x1
            continue
        merged.append(p)
    # lone separators that didn't join two numbers carry no meaning
    return [p for p in merged if p.kind != "minus" and not (p.kind == "word" and re.fullmatch(r"[.,:;_]+", p.text))]


# ---------------------------------------------------------------------------
# Keywords
# ---------------------------------------------------------------------------

_LETTERISH = str.maketrans({"0": "o", "1": "i", "5": "s", "6": "g", "8": "b", "|": "l", "$": "s", "€": "e"})


def _norm_words(pieces: list[Piece]) -> list[str]:
    out = []
    for p in pieces:
        if p.kind != "word":
            continue
        w = p.text.lower().translate(_LETTERISH)
        w = re.sub(r"[^a-z/]", "", w)
        if w:
            out.append(w)
    return out


def _fuzzy_in(compact: str, key: str, threshold: float) -> bool:
    if key in compact:
        return True
    if len(compact) < len(key) - 2:
        return False
    # slide a window the size of the key across the label
    n = len(key)
    for i in range(0, max(1, len(compact) - n + 1)):
        if difflib.SequenceMatcher(None, compact[i : i + n], key).ratio() >= threshold:
            return True
    return False


SUBTOTAL_KEYS = ["subtotal", "itemtotal", "foodtotal", "grosstotal", "grossamount", "billsubtotal"]
GRAND_KEYS = [
    "grandtotal",
    "nettotal",
    "netamount",
    "netpayable",
    "amountpayable",
    "totalpayable",
    "billamount",
    "totalamount",
    "totaldue",
    "amountdue",
    "finaltotal",
    "netbill",
]
TAX_WORDS = {"cgst", "sgst", "igst", "utgst", "gst", "vat", "cess"}
CHARGE_PHRASES: list[tuple[str, ChargeType]] = [
    ("servicetax", "tax"),
    ("servicecharge", "service"),
    ("staffwelfare", "service"),
    ("servicechg", "service"),
    ("servicechrg", "service"),
    ("roundoff", "roundoff"),
    ("adjustments", "roundoff"),
    ("roundedoff", "roundoff"),
    ("rounding", "roundoff"),
    ("discount", "discount"),
    ("packing", "other"),
    ("packaging", "other"),
    ("delivery", "other"),
    ("container", "other"),
    ("convenience", "other"),
]
CHARGE_WORDS: dict[str, ChargeType] = {
    "sc": "service",
    "s/c": "service",
    "svc": "service",
    "disc": "discount",
    "less": "discount",
    "r/o": "roundoff",
    "ro": "roundoff",
    "tax": "tax",
}


def match_keyword(words: list[str]) -> tuple[str, Optional[ChargeType], int]:
    """Return (kind, charge_type, total_priority) for a label's normalised words.

    kind is one of "subtotal", "total", "charge", "tax_summary", "ignore", or "".
    """
    if not words:
        return "", None, 0
    compact = "".join(w.replace("/", "") for w in words)
    wordset = set(words)

    if compact == "gtotal":
        return "total", None, 3
    if "taxable" in compact:
        if "cgst" in compact or "sgst" in compact or "igst" in compact:
            return "charge", "tax", 0
        if compact.endswith("taxabletotal"):
            return "subtotal", None, 0
    if any(k in compact for k in ("taxable", "totalqty", "totalitem", "noofitem", "itemcount", "totalitems")):
        return "ignore", None, 0
    if any(_fuzzy_in(compact, k, 0.85) for k in SUBTOTAL_KEYS):
        return "subtotal", None, 0
    if any(_fuzzy_in(compact, k, 0.86) for k in GRAND_KEYS):
        return "total", None, 2

    has_total = any(w == "total" or (len(w) >= 5 and difflib.SequenceMatcher(None, w, "total").ratio() >= 0.8) for w in words)
    tax_hit = next((w for w in words if w in TAX_WORDS), None)
    if tax_hit or any(w.startswith(("cgst", "sgst", "igst")) for w in words):
        return ("tax_summary" if has_total else "charge"), "tax", 0
    for phrase, ctype in CHARGE_PHRASES:
        if _fuzzy_in(compact, phrase, 0.84):
            return ("tax_summary" if has_total and ctype == "tax" else "charge"), ctype, 0
    for w in words:
        if w in CHARGE_WORDS:
            ctype = CHARGE_WORDS[w]
            return ("tax_summary" if has_total and ctype == "tax" else "charge"), ctype, 0
    if has_total or "payable" in wordset:
        return "total", None, 1
    return "", None, 0


# ---------------------------------------------------------------------------
# Lines to ignore
# ---------------------------------------------------------------------------

IGNORE_PATTERNS = [
    r"\bgst\s*i?n\b|\bgstin|\bgst\s*no\b|\bgst\s*reg",
    r"\bfssai\b|\blic(ence|ense)?\s*no\b|\bcin\b|\bpan\s*no\b|\btin\b|\bhsn\b|\bsac\b",
    r"\b(ph|tel|mob|mobile|phone|contact|call)\b|\+91|\b\d{5}\s?\d{5}\b|\b0\d{2,4}[\s-]\d{3,4}[\s-]?\d{3,4}\b",
    r"\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\bdate\b|\bdt\b",
    r"\b\d{1,2}:\d{2}\b|\btime\b",
    r"\b(bill|invoice|inv|receipt|order|kot|bot|token|txn)\s*(no|#|num|number|id)?\b\s*[:#.]?\s*[a-z]*[-/]?\d",
    r"\bbill\s*no\b|\binvoice\b|\bkot\b|\btable\b",
    r"\b(tbl|tab|cover|pax|guests?)\s*(no)?\s*[:#.]",
    r"\bpan\s*(no|number|:)",
    r"\b(cashier|waiter|steward|captain|server|operator|user|biller|counter|terminal)\b",
    r"\b(dine\s*in|take\s*away|takeaway|parcel|home\s*delivery\s*order)\b",
    r"\b(thank|thanks|visit\s*again|welcome|have\s*a\s*nice|powered\s*by|software|e\s*&\s*o\s*e|goods\s*once)\b",
    r"\b(cash|card|upi|paytm|gpay|phonepe|tender(ed)?|change|balance|paid|settled|payment|mode)\b",
    r"\b(www\.|\.com|\.in\b|@)",
]
IGNORE_RE = [re.compile(p, re.IGNORECASE) for p in IGNORE_PATTERNS]
HEADER_RE = re.compile(
    r"\b(item|items|particulars|description|dish|product)\b.*\b(qty|quantity|rate|price|amount|amt|total)\b"
    r"|\b(qty|quantity)\b.*\b(rate|price|amount|amt)\b",
    re.IGNORECASE,
)
ADDRESS_RE = re.compile(
    r"\b[1-9]\d{5}\b|\b[1-9]\d{2}\s\d{3}\b"
    r"|\b(road|rd|street|st|nagar|sector|marg|lane|floor|plot|shop|near|opp|cross|main|layout|colony|market|mall"
    r"|complex|phase|block|west|east|north|south|bazaar|chowk|circle|india|maharashtra|karnataka|delhi|haryana"
    r"|tamil\s*nadu|telangana|kerala|gujarat|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|kolkata|gurugram|noida)\b",
    re.IGNORECASE,
)
SERIAL_HEADER_RE = re.compile(r"\b(s\.?\s*no|sr\.?\s*(no)?|sl\.?\s*no|#)\b", re.IGNORECASE)


PIN_RE = re.compile(r"(?<![\d.,])[1-9]\d{2}\s?\d{3}(?![\d.,])")


def should_ignore(text: str, *, in_table: bool = False) -> bool:
    # Adjacent integer rate and amount columns can look like a spaced PIN.
    if PIN_RE.search(text) and not (in_table and re.search(r"\b\d{3}\s+\d{3}$", text)):
        return True
    return any(r.search(text) for r in IGNORE_RE)


def is_percent_only(pieces: list[Piece]) -> bool:
    return bool(pieces) and all(p.kind in ("pct", "x") for p in pieces)


# ---------------------------------------------------------------------------
# Line classification
# ---------------------------------------------------------------------------


def _label_from(pieces: list[Piece]) -> str:
    text = " ".join(p.text for p in pieces)
    text = re.sub(r"\s*@\s*", " ", text)
    text = re.sub(r"\s+([%).,])", r"\1", text)
    text = re.sub(r"[\s:.\-_|*]+$", "", text)
    text = re.sub(r"^[\s:.\-_|*>]+", "", text)
    return re.sub(r"\s+", " ", text).strip()


def _infer_qty(trailing: list[Piece], leading_qty: Optional[int]) -> tuple[Optional[int], Optional[int], Optional[int], bool]:
    """From the numbers at the end of an item line work out (qty, unit, amount, verified)."""
    nums = [p for p in trailing if p.kind == "num"]
    has_x = any(p.kind == "x" for p in trailing)
    if not nums:
        return None, None, None, False

    def small_int(p: Piece, hi: int = 99) -> bool:
        return not p.decimals and 0 < p.value // 100 <= hi and p.value % 100 == 0

    if has_x:
        # "2 x 120.00 240.00" / "2 @ 120" / "x2 120"
        xi = next(i for i, p in enumerate(trailing) if p.kind == "x")
        before = [p for p in trailing[:xi] if p.kind == "num"]
        after = [p for p in trailing[xi + 1 :] if p.kind == "num"]
        if before and after and small_int(before[-1]):
            q = before[-1].value // 100
            unit = after[0].value
            amount = after[-1].value if len(after) > 1 else q * unit
            return q, unit, amount, q * unit == amount
        if after and len(after) >= 2 and small_int(after[0]):
            q = after[0].value // 100
            return q, after[1].value, after[-1].value if len(after) > 2 else q * after[1].value, True
    nums = nums[-3:]
    amount = nums[-1].value
    if len(nums) == 3:
        q, r = nums[0], nums[1]
        if small_int(q, 999) or (q.decimals and 0 < q.value <= 99900 and q.value % 100 == 0):
            qty = q.value // 100
            return qty, r.value, amount, qty * r.value == amount
        # e.g. HSN-ish leftovers: fall back to the two-number rule on the last two
        nums = nums[-2:]
    if len(nums) == 2:
        r = nums[0]
        rate_ok = r.value > 0 and amount % r.value == 0 and 1 <= amount // r.value <= 99
        qty_ok = small_int(r, 50)
        if rate_ok and qty_ok:
            # "Tea 20 40" -> rate 20 × 2 ; "Naan 4 240" -> qty 4 × 60
            qty_if_rate = amount // r.value
            qty_if_qty = r.value // 100
            if qty_if_rate <= qty_if_qty:
                return qty_if_rate, r.value, amount, True
            return qty_if_qty, amount // qty_if_qty if amount % qty_if_qty == 0 else None, amount, amount % qty_if_qty == 0
        if rate_ok:
            return amount // r.value, r.value, amount, True
        if qty_ok:
            q = r.value // 100
            return q, (amount // q if amount % q == 0 else None), amount, False
        return 1, amount, amount, False
    # single number
    if leading_qty and leading_qty > 1:
        return leading_qty, (amount // leading_qty if amount % leading_qty == 0 else None), amount, False
    return 1, amount, amount, False


_MISREAD_PCT = re.compile(r"^(\d{1,2})(?:\s*[.,]?\s*(\d))?\s*(?:96|9|o/o)$")


def _misread_percent(pieces: list[Piece]) -> list[str]:
    """Recover a rate like "2.5%" from number pieces where OCR read "%" as "96" ("2 . 596", "2" "596", "1096")."""
    if not pieces or any(p.kind == "word" for p in pieces):
        return []
    text = " ".join(p.text for p in pieces)
    m = _MISREAD_PCT.match(text.replace(" . ", ".").strip())
    if not m:
        return []
    rate = m.group(1) + (f".{m.group(2)}" if m.group(2) else "")
    return [f"{rate}%"] if 0 < float(rate) <= 30 else []


def classify_line(line: OcrLine, *, in_table: bool = False, rate_first: bool = False) -> LineInfo:
    """Decide what one OCR line is: item, charge, subtotal, total, header, ignorable noise or plain text."""
    raw = line.text.strip()
    info = LineInfo(kind="empty", raw=raw, x0=line.x0, height=line.height, y=line.y if line.has_position else None)
    if not re.search(r"[A-Za-z0-9]", raw):
        return info
    confs = [b.confidence for b in line.boxes] or [1.0]
    info.conf = sum(confs) / len(confs)

    boxes = line.boxes
    if in_table:
        # One unit with identical rate and amount fused into one box.
        repeated = re.fullmatch(r"1(\d+\.\d{1,2})\1", boxes[-1].text)
        if repeated:
            boxes = boxes[:-1] + [replace(boxes[-1], text=f"1 {repeated[1]} {repeated[1]}")]
    pieces = normalise_tokens(boxes)
    words = _norm_words(pieces)
    kind, ctype, prio = match_keyword(words)
    if re.search(r"\bTota[|\]](?=\s|$)", raw, re.I) and not kind:
        kind, prio = "total", 3 if re.search(r"\bG[.,]?\s*Tota", raw, re.I) else 1

    # Registration numbers etc. win over everything ("GSTIN" contains "GST").
    if re.search(r"\bgst\s*i?n\b|\bgstin|\bgst\s*no\b|fssai", raw, re.IGNORECASE):
        info.kind = "ignore"
        return info
    if HEADER_RE.search(raw) and not any(p.kind == "num" for p in pieces):
        info.kind = "header"
        return info
    if kind == "ignore":
        info.kind = "ignore"
        return info
    if not kind and should_ignore(re.sub(r"(?<=\d)\s*@\s*(?=\d)", " x ", raw), in_table=in_table):
        info.kind = "ignore"
        return info
    if is_percent_only(pieces):
        info.kind = "ignore"
        return info

    # Split into label (everything up to the last word) and trailing numbers.
    last_word = max((i for i, p in enumerate(pieces) if p.kind == "word"), default=-1)
    label_pieces = pieces[: last_word + 1]
    trailing = pieces[last_word + 1 :]
    trailing_nums = [p for p in trailing if p.kind == "num"]
    amount_piece = trailing_nums[-1] if trailing_nums else None

    if rate_first and len(trailing_nums) == 3 and (not kind or ctype == "other"):
        # Both orders multiply to the same total. Only the header distinguishes
        # four servings at ₹150 from 150 servings at ₹4.
        rate, count, amount = trailing_nums
        if count.value % 100 == 0 and 0 < count.value <= 99900 and rate.value * (count.value // 100) == amount.value:
            trailing = [count, rate, amount]
            trailing_nums = trailing
    if in_table and (not kind or ctype == "other") and len(trailing_nums) == 2 and amount_piece:
        # A detector may merge the quantity and rate (e.g. 2145.00 290.00).
        # Require an unambiguous split and exact multiplication.
        rate = trailing_nums[0]
        if rate.decimals and rate.value > amount_piece.value > 0:
            splits = []
            for n in (1, 2):
                prefix = rate.text[:n]
                unit = parse_price(rate.text[n:])
                if prefix.isdigit() and unit and int(prefix) * unit == amount_piece.value:
                    splits.append((int(prefix), unit))
            if len(splits) == 1:
                qty, unit = splits[0]
                trailing = [Piece("num", str(qty), qty * 100), replace(rate, value=unit), amount_piece]
                trailing_nums = trailing
    # An itemized container can precede more food. Flat fees remain charges.
    if in_table and ctype == "other" and len(trailing_nums) >= 2:
        _, unit, amount, verified = _infer_qty(trailing, None)
        if verified and amount and unit:
            kind = ""
    if kind == "charge" and ctype in ("tax", "roundoff") and amount_piece:
        # One amount box ("29 33") lost its decimal separator.
        split = re.fullmatch(r"(-?\d+)\s+(\d{2})", line.boxes[-1].text.strip())
        if ctype == "roundoff" and re.fullmatch(r"0\d{2}", amount_piece.text):
            amount_piece = replace(amount_piece, value=int(amount_piece.text))
        if split and len(trailing_nums) == 2:
            repaired = parse_price(".".join(split.groups()))
            if repaired is not None:
                amount_piece = replace(amount_piece, value=repaired)
    if kind in ("subtotal", "total", "charge", "tax_summary"):
        info.kind = kind
        info.charge_type = ctype
        info.total_priority = prio
        # keep "2.5%" etc in charge labels; OCR often reads "%" as "96" ("2 . 596" -> "2.5%")
        middle = [p for p in trailing if p is not amount_piece]
        pct = [p.text for p in middle if p.kind == "pct"] or _misread_percent(middle)
        info.label = _label_from(label_pieces) + (" " + " ".join(pct) if pct else "")
        if amount_piece is not None:
            info.amount = amount_piece.value
            info.conf = (info.conf + amount_piece.conf) / 2
        return info

    if last_word == -1:
        # numbers only: "2 x 140.00 280.00" (qty line under a wrapped name) or orphan amount
        if trailing_nums:
            qty, unit, amount, verified = _infer_qty(trailing, None)
            info.kind = "qty_only"
            info.qty, info.unit, info.amount = qty, unit, amount
            info.conf = max(info.conf, 0.9) if verified else info.conf
            info.notes.append("verified" if verified else "")
        return info

    label_text = _label_from([p for p in label_pieces if p.kind != "x"])
    letters = sum(c.isalpha() for c in label_text)

    if amount_piece is None or (letters < 2 and not (in_table and letters == 1 and label_text.isalpha() and amount_piece.decimals)):
        info.kind = "text"
        info.label = label_text
        return info

    # Leading integer: quantity ("2 Butter Naan 240") or serial number ("1 Paneer Tikka 1 320 320")
    leading_qty = None
    if label_pieces and label_pieces[0].kind == "num" and not label_pieces[0].decimals:
        lead = label_pieces[0].value // 100
        if 0 < lead <= 50:
            leading_qty = lead if len(trailing_nums) == 1 else None
            label_text = _label_from([p for p in label_pieces[1:] if p.kind != "x"])

    qty, unit, amount, verified = _infer_qty(trailing, leading_qty)
    if (len(trailing_nums) == 2 and qty == 1 and unit == amount and not verified
            and not trailing_nums[0].decimals and trailing_nums[0].value > 100):
        # "Chicken 65 180.00": a whole number that is neither a qty nor a rate is part of the name
        label_text = f"{label_text} {trailing_nums[0].text}"
    info.kind = "item"
    info.label = label_text
    info.qty, info.unit, info.amount = qty, unit, amount
    amount_conf = amount_piece.conf
    conf = 0.5 * info.conf + 0.5 * amount_conf
    if verified and len(trailing_nums) >= 2:
        conf = max(conf, 0.9)  # qty × rate = amount is strong evidence the numbers are right
    elif len(trailing_nums) >= 2 and qty is not None and unit is not None and qty * unit != amount:
        conf = min(conf, 0.5)
        info.notes.append("qty x rate != amount")
    info.conf = round(conf, 3)
    return info


# ---------------------------------------------------------------------------
# Whole-bill parsing
# ---------------------------------------------------------------------------


SMALL_WORDS = {"with", "and", "of", "in", "on", "a", "an", "the", "n", "&", "to", "at", "by", "or"}


def title_case(name: str) -> str:
    """Title Case that keeps joining words small: "brownie WITH ice cream" -> "Brownie with Ice Cream"."""
    words = name.split()
    out = []
    for i, w in enumerate(words):
        lw = w.lower()
        out.append(lw if i > 0 and lw in SMALL_WORDS else lw[:1].upper() + lw[1:])
    return " ".join(out)


def clean_item_name(name: str) -> str:
    """Tidy an OCR'd item name: rejoin split words ("Masa la" -> "Masala"), strip junk, Title Case."""
    words = name.split()
    joined: list[str] = []
    for w in words:
        frag = re.fullmatch(r"[a-z]{1,2}|[A-Z]", w) and w.lower() not in SMALL_WORDS
        if joined and frag and re.search(r"[A-Za-z]$", joined[-1]):
            joined[-1] += w.lower()
        else:
            joined.append(w)
    name = " ".join(joined)
    name = re.sub(r"^(?:\d{1,3}[.)]?\s+)", "", name)  # leading serial number "1." / "01"
    name = re.sub(r"^[\W_]+|[^\w)\]]+$", "", name)
    name = re.sub(r"(?i)\b(\d+)[oO]{2}(?=gm?\b)", r"\g<1>00", name)
    name = re.sub(r"\s+", " ", name).strip()
    return title_case(name)


def clean_restaurant_name(name: str) -> str:
    name = re.sub(r"\s+", " ", name).strip(" -*:|.")
    return name.title() if name.isupper() else name


def _charge_label(info: LineInfo) -> str:
    label = re.sub(r"\s+", " ", info.label).strip(" :-")
    if info.charge_type == "tax":
        label = re.sub(r"(?i)^.*?\b([csi]gst)\s+on\b.*$", r"\1", label)
    if not label:
        return {"tax": "Tax", "service": "Service charge", "discount": "Discount", "roundoff": "Round off"}.get(
            info.charge_type or "other", "Charge"
        )
    # Upper-case tax acronyms, sentence-case the rest
    parts = []
    for w in label.split():
        lw = w.lower().strip(":")
        if lw in TAX_WORDS or lw in {"s.c.", "sc", "r/o"}:
            parts.append(w.upper().strip(":"))
        elif w.isupper() and len(w) > 3:
            parts.append(w.capitalize())
        else:
            parts.append(w)
    return " ".join(parts)


@dataclass
class _Draft:
    name: str
    qty: int
    unit: Optional[int]
    price: int
    conf: float
    x0: Optional[float]


WRAP_DISTANCE = 1.5  # a wrapped name sits within 1.5 line heights above its item
TOP_FRACTION = 0.15  # the restaurant name is printed in the top 15% of the bill


def _hsn_rows(lines: list[OcrLine]) -> list[OcrLine]:
    """Remove separate commodity codes and reconnect prices displaced by skew."""
    rows = []
    pending = []
    for line in lines:
        boxes = line.boxes
        code = next((i for i, box in enumerate(boxes[:2])
                     if re.fullmatch(r"\d{6}|\d{8}", box.text)), None)
        if code is not None:
            boxes = boxes[:code] + boxes[code+1:]
        if not boxes:
            continue
        # The last decimal digit can wrap into a separate OCR box.
        if len(boxes) >= 2 and boxes[-1].text == "0" and re.fullmatch(r"\d+\.\d", boxes[-2].text):
            boxes = boxes[:-1]
        if code is not None and all(p.kind == "num" for p in normalise_tokens(boxes)):
            pending = boxes
            continue
        if pending:
            if boxes[-1].text == "0":
                boxes = boxes[:-1]
            if boxes and not re.search(r"\d$", boxes[-1].text):
                boxes = boxes + pending
            pending = []
        rows.append(OcrLine(boxes))
    return rows


def _leading_qty_row(line: OcrLine, amount_x: float, height: float) -> OcrLine:
    """Distinguish menu option numbers from prices in Qty / Description / Amount tables."""
    boxes = line.boxes
    if not boxes or boxes[-1].x_max is None:
        return line
    if boxes[-1].x_max < amount_x - height and re.fullmatch(r"\d{1,2}", boxes[-1].text):
        # An option number in the description column has no payable amount.
        return OcrLine([])
    if len(boxes) >= 2 and boxes[-1].text == "0" and re.fullmatch(r"\d+", boxes[-2].text):
        if boxes[-2].x_min is not None and boxes[-2].x_min >= amount_x:
            boxes = boxes[:-1]
    if height and boxes[0].height > 2 * height and re.fullmatch(r"[\dIlL]", boxes[0].text):
        # The detector joined quantities from multiple rows into one tall box.
        boxes = boxes[1:]
    return OcrLine(boxes)


def _headerless_rows(lines: list[OcrLine]) -> list[LineInfo]:
    """Find a run of aligned prices before a subtotal when the table has no heading."""
    infos = [classify_line(line) for line in lines]
    end = next((i for i, info in enumerate(infos) if info.kind == "subtotal"), None)
    if end is None or not any(info.kind == "charge" for info in infos[:end]):
        return infos
    priced = [i for i, line in enumerate(lines[:end]) if line.has_position and len(line.boxes) >= 2
              and re.fullmatch(r"[\d,]+\.\d\d", line.boxes[-1].text)]
    if len(priced) < 3:
        return infos
    start = priced[0]
    height = _median([lines[i].height for i in priced])
    edges = [lines[i].boxes[-1].x_max for i in priced]
    if not height or any(edge is None for edge in edges) or max(edges) - min(edges) > height:
        return infos
    # Registration / table metadata mentioning GST can otherwise end the
    # item section before it starts. Keep the text for merchant detection.
    for row in infos[:start]:
        if row.kind in ("charge", "item", "total"):
            row.kind = "ignore"
    for i in priced:
        line = lines[i]
        boxes = [b for b in line.boxes if not (
            re.fullmatch(r"\d{5,8}", b.text) and any(
                other is not b and other.x_min is not None and b.x_min is not None
                and abs(other.x_min - b.x_min) < height / 2 for other in line.boxes))]

        infos[i] = classify_line(OcrLine(boxes), in_table=True)
        infos[i].notes.append("inferred_table")
    return infos


def _classify_receipt(lines: list[OcrLine]) -> list[LineInfo]:
    """Use an explicit table header to scope rules that are unsafe in addresses."""
    header = next((i for i, line in enumerate(lines) if HEADER_RE.search(line.text)
                   and classify_line(line).kind == "header"), None)
    if header is None:
        return _headerless_rows(lines)
    infos = [classify_line(line) for line in lines[:header+1]]
    body = lines[header+1:]
    rate_first = bool(re.search(r"\b(?:rate|price)\b.*\b(?:qty|quantity)\b", lines[header].text, re.I))
    amount_x = None
    if len(lines[header].boxes) == 3 and re.match(r"qty\s+(?:description|item)\s+(?:amount|amt)\b", lines[header].text, re.I):
        if lines[header].boxes[1].x_min is not None:
            amount_x = lines[header].boxes[-1].x_min
    hsn_column = next((b.x_min for b in lines[header].boxes if re.match(r"HSN", b.text, re.I)), None)
    hsn = bool(re.search(r"\bHSN\b", lines[header].text, re.I))
    hsn_codes = hsn and any(re.fullmatch(r"\d{6}|\d{8}", b.text)
                            for row in body for b in row.boxes[:2])
    if hsn_codes:
        end = next((i for i, line in enumerate(body)
                    if classify_line(line).kind in ("subtotal", "total")), len(body))
        body = _hsn_rows(body[:end]) + body[end:]
    in_table = True
    for index, line in enumerate(body):
        if in_table and amount_x is not None:
            line = _leading_qty_row(line, amount_x, lines[header].height or 0)
        if in_table and hsn_column is not None:
            # Ignore stray digits read in the description column. A wrapped
            # word can look like a quantity when its last letter sits alone.
            left = [b for b in line.boxes if b.x_max is not None and b.x_max < hsn_column]
            if left and re.fullmatch(r"\d", left[-1].text):
                line = OcrLine([b for b in line.boxes if b is not left[-1]])
        info = classify_line(line, in_table=in_table, rate_first=in_table and rate_first)
        if (info.kind == "ignore" and re.search(r"total\s*qty.*\bsub\b", line.text, re.I)
                and index+1 < len(body) and body[index+1].text.lower() == "total"):
            info = classify_line(OcrLine([OcrBox("Subtotal"), line.boxes[-1]]))
        if info.kind in ("subtotal", "total"):
            in_table = False
        if (in_table and amount_x is not None and info.kind == "text" and line.x0 is not None
                and line.x0 >= lines[header].boxes[1].x_min - (info.height or 0) / 2):
            # An unpriced entry in a leading-quantity grid must not become
            # the prefix of the next paid item.
            info.kind = "ignore"
        if in_table and info.kind == "text" and infos[-1].kind == "item":
            prev = infos[-1]
            # Multi-line HSN descriptions and long all-caps labels often have
            # the figures on their first line, with the tail flush left.
            aligned = (prev.x0 is not None and info.x0 is not None and info.height
                       and abs(info.x0-prev.x0) < info.height * 0.5
                       and info.y - prev.y < info.height * 2)
            if hsn_codes or (aligned and len(prev.label) >= 10 and prev.label.isupper()
                       and info.label.isupper() and not info.label.endswith(")")):
                prev.label += " " + info.label
                continue
        infos.append(info)
    return infos


def parse_lines(lines: list[OcrLine]) -> ScanResult:
    """Turn OCR lines into a bill: items, charges, subtotal, grand total, restaurant name, warnings.

    Pure function (no OCR inside). Raises NoTextFound when no items are found.
    """
    infos = _classify_receipt(lines)
    first_header = next((i for i, row in enumerate(infos) if row.kind == "header"), 0)
    line_h = _median([i.height for i in infos if i.height]) or None

    items: list[_Draft] = []
    charges: list[tuple[LineInfo, int]] = []
    tax_summaries: list[LineInfo] = []
    subtotal: Optional[int] = None
    grand: Optional[tuple[int, int]] = None  # (priority, amount)
    plain_totals: list[tuple[int, int]] = []  # (index, amount) of plain "Total" lines
    warnings: list[str] = []
    if any("inferred_table" in row.notes for row in infos):
        warnings.append("No item header detected. Check names and quantities against the receipt.")

    section = "header"
    pending_name: Optional[str] = None
    pending_y: Optional[float] = None
    pending_label: Optional[LineInfo] = None  # keyword line still waiting for its amount
    last_was_item = False

    def take_pending(info: LineInfo) -> Optional[str]:
        """The wrapped-name line above this item, if it is close enough to belong to it."""
        nonlocal pending_name, pending_y
        name, y = pending_name, pending_y
        pending_name, pending_y = None, None
        if name and y is not None and info.y is not None and line_h:
            if info.y - y > WRAP_DISTANCE * line_h * 1.6:  # line pitch is ~1.6 x glyph height
                return None
        return name

    for idx, info in enumerate(infos):
        if idx < first_header:
            continue
        # A keyword whose amount slipped onto the next line ("CGST 2.5%" / "49.36")
        if pending_label is not None:
            if info.kind == "qty_only" and info.amount is not None:
                info = LineInfo(**{**pending_label.__dict__, "amount": info.amount, "conf": min(pending_label.conf, info.conf)})
            pending_label = None

        if info.kind in ("empty", "ignore"):
            continue
        if info.kind == "header":
            section = "items"
            pending_name = None
            continue

        if section == "header":
            if info.kind == "text" or (info.kind == "item" and ADDRESS_RE.search(info.raw)):
                continue
            if info.kind == "item":
                section = "items"

        if info.kind in ("subtotal", "total", "charge", "tax_summary") and info.amount is None:
            pending_label = info
            continue

        if (info.kind == "subtotal" and subtotal is not None and charges
                and re.search(r"\bgross", info.raw, re.I)):
            # Some restaurants print Gross Amount after an explicit subtotal and taxes.
            info = replace(info, kind="total", total_priority=2)
        if info.kind == "subtotal":
            if subtotal is not None and charges and re.search(r"\bfood\s*total", info.raw, re.I):
                # A post-tax food total must not replace the pre-tax subtotal.
                continue
            subtotal = info.amount
            section = "charges"
        elif info.kind == "total":
            assert info.amount is not None
            if info.total_priority >= 2:
                if grand is None or info.total_priority >= grand[0]:
                    grand = (info.total_priority, info.amount)
                section = "end"
            else:
                plain_totals.append((idx, info.amount))
                section = "charges"
        elif info.kind == "charge":
            assert info.amount is not None
            if section != "end":
                charges.append((info, idx))
                section = "charges"
        elif info.kind == "tax_summary":
            tax_summaries.append(info)
        elif section == "items" and info.kind == "item":
            name = info.label
            front = take_pending(info)
            if front:
                name = f"{front} {name}"
            assert info.amount is not None
            items.append(_Draft(name, info.qty or 1, info.unit, info.amount, info.conf, info.x0))
            last_was_item = True
            continue
        elif section == "items" and info.kind == "qty_only" and pending_name:
            assert info.amount is not None
            name = take_pending(info) or ""
            if name:
                items.append(_Draft(name, info.qty or 1, info.unit, info.amount, info.conf, info.x0))
                last_was_item = True
                continue
        elif section == "items" and info.kind == "text":
            if _looks_like_heading(info, items):
                pending_name = None
            elif last_was_item and items and _is_continuation(info, items[-1], line_h):
                items[-1].name = f"{items[-1].name} {info.label}"
                items[-1].conf = min(items[-1].conf, max(info.conf, 0.6))
                continue  # stays "last_was_item" so a 3-line name keeps joining
            else:
                pending_name = f"{pending_name} {info.label}" if pending_name else info.label
                pending_y = info.y
        elif section in ("charges", "end") and info.kind == "item":
            warnings.append(f"Skipped a line after the totals: “{info.raw[:40]}”")
        last_was_item = False

    # Plain "Total": a subtotal if charges follow it, otherwise the grand total.
    for idx, amount in plain_totals:
        charges_after = any(ci > idx for _, ci in charges)
        if charges_after and subtotal is None:
            subtotal = amount
        elif grand is None and not charges_after:
            grand = (1, amount)
    if not charges and tax_summaries:
        for ts in tax_summaries:
            if ts.amount is not None:
                charges.append((ts, -1))

    drafts = [d for d in items if d.price > 0]
    if not drafts:
        raise NoTextFound("No items found on the bill.")

    out_items = [
        ScanItem(
            id=f"item_{i + 1}",
            name=clean_item_name(d.name) or f"Item {i + 1}",
            qty=max(1, d.qty),
            unit_price=d.unit,
            price=d.price,
            confidence=round(max(0.0, min(1.0, d.conf)), 3),
        )
        for i, d in enumerate(drafts)
    ]
    out_charges: list[ScanCharge] = []
    for c, _ in charges:
        amount = c.amount or 0
        if amount == 0:
            continue  # "Round Off 0.00" is noise, not a charge anyone pays
        if c.charge_type == "discount":
            amount = -abs(amount)
        cid = f"charge_{len(out_charges) + 1}"
        out_charges.append(ScanCharge(id=cid, label=_charge_label(c), type=c.charge_type or "other", amount=amount))

    # A GST summary followed by its two components should only be paid once.
    taxes = [c for c in out_charges if c.type == "tax"]
    if len(taxes) == 3:
        by_label = {re.split(r"[^a-z]", c.label.lower())[0]: c for c in taxes}
        if (by_label.keys() == {"gst", "cgst", "sgst"}
                and by_label["gst"].amount == by_label["cgst"].amount + by_label["sgst"].amount):
            out_charges.remove(by_label["gst"])
            for idx, charge in enumerate(out_charges, 1):
                charge.id = f"charge_{idx}"

    # Some menus print tax-inclusive line prices and an ex-tax subtotal.
    # Keep the printed prices. Tax is informational only when both sums agree.
    if (grand and subtotal is not None and out_charges
            and all(c.type == "tax" for c in out_charges)
            and grand[1] == sum(i.price for i in out_items)
            and abs(subtotal + sum(c.amount for c in out_charges) - grand[1]) <= 1):
        parts = []
        for charge in out_charges:
            acronym = re.search(r"(?i)[csi]?gst|vat", charge.label)
            name = acronym[0].upper() if acronym else charge.label
            parts.append(f"{name} {format_rupees(charge.amount)}")
        breakdown = ", ".join(parts)
        warnings.append(f"Item prices already include tax ({breakdown}).")
        out_charges = []

    result = ScanResult(
        restaurant_name=find_restaurant_name(infos),
        items=out_items,
        charges=out_charges,
        subtotal=subtotal,
        grand_total=grand[1] if grand else None,
        warnings=warnings,
    )
    return validate(result)


def find_restaurant_name(infos: list[LineInfo]) -> Optional[str]:
    """The first line in the top 15% of the bill that has letters, isn't ignored and isn't an address."""
    content = [(i, info) for i, info in enumerate(infos) if info.kind != "empty"]
    if not content:
        return None
    ys = [info.y for _, info in content if info.y is not None]
    if len(ys) == len(content):
        top, span = min(ys), (max(ys) - min(ys)) or 1.0
        in_top = [info for _, info in content if info.y is not None and (info.y - top) / span <= TOP_FRACTION]
    else:  # plain-text fixtures: use line order instead of pixels
        cutoff = max(1, math.ceil(len(infos) * TOP_FRACTION))
        in_top = [info for i, info in content if i < cutoff]
    for info in in_top:
        if info.kind in ("ignore", "header"):
            continue
        text = info.label or info.raw
        if info.kind != "text" or ADDRESS_RE.search(info.raw) or sum(ch.isalpha() for ch in text) < 3:
            continue
        return clean_restaurant_name(text)
    return None


def _median(xs: list[float]) -> float:
    xs = sorted(x for x in xs if x)
    return xs[len(xs) // 2] if xs else 0.0


def _looks_like_heading(info: LineInfo, items: list[_Draft]) -> bool:
    """ALL-CAPS short lines like "STARTERS" / "BEVERAGES" between title-case items."""
    label = info.label
    if not label.isupper() or len(label.split()) > 3:
        return False
    return bool(items) and not all(i.name.isupper() for i in items)


def _is_continuation(info: LineInfo, prev: _Draft, line_h: Optional[float]) -> bool:
    """Is this text-only line the tail of the item above (indented, or starting lower-case)?

    Otherwise a name-only line belongs to the front of the item below it.
    """
    if info.label[:1].islower():
        return True
    if info.x0 is not None and prev.x0 is not None and line_h:
        return info.x0 > prev.x0 + line_h * 0.4
    return False


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

MATCH_TOLERANCE = 100  # paise: differences up to ₹1 are printing round-off, not a misread


def format_rupees(paise: int) -> str:
    """₹ amount with Indian digit grouping, e.g. 12345678 -> ₹1,23,456.78."""
    sign = "-" if paise < 0 else ""
    rupees, rem = divmod(abs(paise), 100)
    digits = str(rupees)
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups + [tail])
    return f"{sign}₹{digits}.{rem:02d}"


def validate(result: ScanResult) -> ScanResult:
    """Cross-check items + charges against the printed grand total and warn if they disagree by more than ₹1."""
    items_sum = sum(i.price for i in result.items)
    warnings = list(result.warnings)

    # OCR often drops a round-off's minus sign: take the sign that makes the bill add up.
    if result.grand_total is not None:
        diff = items_sum + sum(c.amount for c in result.charges) - result.grand_total
        if diff != 0:
            for c in result.charges:
                if c.type == "roundoff" and c.amount != 0 and diff == 2 * c.amount:
                    c.amount = -c.amount
                    break

    total = items_sum + sum(c.amount for c in result.charges)
    if result.grand_total is None and result.subtotal is not None and abs(items_sum - result.subtotal) > MATCH_TOLERANCE:
        warnings.append("Check the items against the printed subtotal.")
    elif result.grand_total is None:
        warnings.append("Check prices and charges against the receipt. No final total was detected.")
    if result.grand_total is not None and abs(total - result.grand_total) > MATCH_TOLERANCE:
        warnings.append(f"Items and charges add up to {format_rupees(total)} but bill total is {format_rupees(result.grand_total)}")
    result.warnings = warnings
    return result


def parse_text_lines(text: str) -> ScanResult:
    """Convenience for tests: parse a multi-line string as if each line were an OCR line."""
    return parse_lines([OcrLine.from_text(ln) for ln in text.splitlines() if ln.strip()])


__all__ = [
    "NoTextFound",
    "OcrLine",
    "classify_line",
    "find_prices",
    "find_restaurant_name",
    "fix_ocr_digits",
    "format_rupees",
    "match_keyword",
    "normalise_tokens",
    "parse_lines",
    "parse_price",
    "parse_text_lines",
    "should_ignore",
    "validate",
]
