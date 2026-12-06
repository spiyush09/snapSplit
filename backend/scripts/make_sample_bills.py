"""Generate realistic synthetic Indian restaurant receipts for demos and tests.

Usage (from backend/):  python scripts/make_sample_bills.py

Writes backend/samples/<name>.png plus <name>.expected.json (true items, charges
and grand total in paise) for bill_cafe, bill_service_charge and bill_discount,
and copies bill_cafe.png to the frontend as the "Try a sample" image.

All the maths printed on each bill is computed here in integer paise, so it is
exactly right. Restaurant addresses and registration numbers are invented.
"""

from __future__ import annotations

import json
import random
import shutil
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "samples"
FRONTEND_ASSET = ROOT.parent / "frontend" / "src" / "assets" / "sample-bill.png"
FONT_DIR = Path(__file__).resolve().parent / "fonts"

WIDTH_CHARS = 42
FONT_SIZE = 18


@dataclass
class Item:
    name: str
    qty: int
    rate: int  # paise

    @property
    def amount(self) -> int:
        return self.qty * self.rate


@dataclass
class Bill:
    slug: str
    name: str
    address: list[str]
    phone: str
    gstin: str
    fssai: str
    bill_no: str
    table: str
    date: str
    time: str
    staff: str
    items: list[Item]
    service_pct: float = 0.0
    discount_pct: float = 0.0
    style: str = "columns"  # "columns" (Qty Rate Amount) or "simple" (name ... amount, "2 x 120")
    round_to_rupee: bool = True
    total_label: str = "GRAND TOTAL"
    tax_labels: tuple[str, str] = ("CGST 2.5%", "SGST 2.5%")
    seed: int = 0
    footer: list[str] = field(default_factory=lambda: ["Thank you! Visit again"])


def rupees(paise: int) -> str:
    """Format paise like a POS printer: 1,480.00 (western grouping is what most POS print)."""
    sign = "-" if paise < 0 else ""
    paise = abs(paise)
    return f"{sign}{paise // 100:,}.{paise % 100:02d}"


def compute(b: Bill) -> dict:
    """Every number printed on the bill, in paise."""
    subtotal = sum(i.amount for i in b.items)
    discount = -round(subtotal * b.discount_pct / 100)
    taxable = subtotal + discount
    service = round(taxable * b.service_pct / 100)
    gst_base = taxable + service
    cgst = round(gst_base * 0.025)
    sgst = round(gst_base * 0.025)
    raw = taxable + service + cgst + sgst
    grand = int((raw + 50) // 100) * 100 if b.round_to_rupee else raw  # half up, like Indian POS
    round_off = grand - raw
    return dict(
        subtotal=subtotal,
        discount=discount,
        service=service,
        cgst=cgst,
        sgst=sgst,
        round_off=round_off,
        grand_total=grand,
    )


def wrap(text: str, width: int) -> list[str]:
    """Greedy word wrap."""
    words, lines, cur = text.split(), [], ""
    for w in words:
        if len(cur) + len(w) + (1 if cur else 0) > width:
            lines.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}" if cur else w
    if cur:
        lines.append(cur)
    return lines


def lay_out(b: Bill) -> tuple[list[tuple[str, bool]], dict]:
    """Return receipt lines as (text, bold) and the ground-truth totals."""
    t = compute(b)
    W = WIDTH_CHARS
    rule = "-" * W
    L: list[tuple[str, bool]] = []
    center = lambda s: s.center(W).rstrip()  # noqa: E731
    lr = lambda left, right: f"{left}{right.rjust(W - len(left))}"  # noqa: E731

    L.append((center(b.name), True))
    for a in b.address:
        L.append((center(a), False))
    L.append((center(f"Ph: {b.phone}"), False))
    L.append((center(f"GSTIN: {b.gstin}"), False))
    L.append((center(f"FSSAI Lic No: {b.fssai}"), False))
    L.append((rule, False))
    L.append((lr(f"Bill No: {b.bill_no}", f"Table: {b.table}"), False))
    L.append((lr(f"Date: {b.date}", f"Time: {b.time}"), False))
    L.append((f"{'Steward' if b.style == 'columns' else 'Cashier'}: {b.staff}", False))
    L.append((rule, False))

    if b.style == "columns":
        L.append((f"{'Item':<19}{'Qty':>4}{'Rate':>9}{'Amount':>10}", True))
        L.append((rule, False))
        for it in b.items:
            # Long names wrap onto the line above: the numbers stay on the last line, like most POS printers.
            words = it.name.split()
            last: list[str] = []
            while words and len(" ".join([words[-1], *last])) <= 18:
                last.insert(0, words.pop())
            if words:
                L.append((" ".join(words), False))
            L.append((f"{' '.join(last):<19}{it.qty:>4}{rupees(it.rate):>9}{rupees(it.amount):>10}", False))
    else:
        L.append((lr("Item", "Amount"), True))
        L.append((rule, False))
        for it in b.items:
            name_lines = wrap(it.name, 28)
            if it.qty > 1:
                for extra in name_lines:
                    L.append((extra, False))
                L.append((lr(f"  {it.qty} x {rupees(it.rate)}", rupees(it.amount)), False))
            else:
                for extra in name_lines[:-1]:
                    L.append((extra, False))
                L.append((lr(name_lines[-1], rupees(it.amount)), False))

    L.append((rule, False))
    L.append((lr("Sub Total", rupees(t["subtotal"])), False))
    if t["discount"]:
        L.append((lr(f"Discount {b.discount_pct:g}%", rupees(t["discount"])), False))
    if t["service"]:
        L.append((lr(f"Service Charge {b.service_pct:g}%", rupees(t["service"])), False))
    L.append((lr(b.tax_labels[0], rupees(t["cgst"])), False))
    L.append((lr(b.tax_labels[1], rupees(t["sgst"])), False))
    if b.round_to_rupee:
        L.append((lr("Round Off", rupees(t["round_off"])), False))
    L.append((rule, False))
    L.append((lr(b.total_label, f"Rs.{rupees(t['grand_total'])}"), True))
    L.append((rule, False))
    for f in b.footer:
        L.append((center(f), False))
    return L, t


def render(b: Bill) -> tuple[Image.Image, dict]:
    """Draw the receipt on warm paper with grain, a torn edge and a slight tilt on a dark table."""
    rnd = random.Random(b.seed)
    lines, totals = lay_out(b)
    reg = ImageFont.truetype(str(FONT_DIR / "LiberationMono-Regular.ttf"), FONT_SIZE)
    bold = ImageFont.truetype(str(FONT_DIR / "LiberationMono-Bold.ttf"), FONT_SIZE)
    char_w = reg.getbbox("M")[2]
    line_h = int(FONT_SIZE * 1.45)
    pad_x, pad_y = 34, 44
    w = char_w * WIDTH_CHARS + pad_x * 2
    h = line_h * len(lines) + pad_y * 2

    paper = Image.new("L", (w, h), 244)
    d = ImageDraw.Draw(paper)
    for i, (text, is_bold) in enumerate(lines):
        # thermal printers fade unevenly: vary ink slightly per line
        ink = rnd.randint(18, 60)
        d.text((pad_x, pad_y + i * line_h), text, font=bold if is_bold else reg, fill=ink)

    # paper grain + slight softness, like a phone photo of thermal paper
    noise = Image.effect_noise((w, h), 14).point(lambda v: 128 + (v - 128) // 3)
    paper = Image.blend(paper, noise, 0.10).filter(ImageFilter.GaussianBlur(0.6))

    # torn bottom edge
    mask = Image.new("L", (w, h), 255)
    md = ImageDraw.Draw(mask)
    tooth = 14
    pts = [(0, h)]
    for x in range(0, w + tooth, tooth):
        pts.append((x, h - (tooth // 2 if (x // tooth) % 2 else 0)))
    pts.append((w, h))
    md.polygon(pts, fill=0)

    # place on a dark table, slightly rotated, warm paper tone
    paper_rgb = Image.merge("RGB", (paper, paper.point(lambda v: int(v * 0.985)), paper.point(lambda v: int(v * 0.95))))
    margin = 26
    canvas = Image.new("RGB", (w + margin * 2, h + margin * 2), (28, 26, 24))
    canvas.paste(paper_rgb, (margin, margin), mask)
    canvas = canvas.rotate(rnd.uniform(-1.8, 1.8), resample=Image.BICUBIC, fillcolor=(28, 26, 24), expand=False)
    return canvas, totals


BILLS: list[Bill] = [
    Bill(
        slug="bill_cafe",
        name="CAFE MOCHA",
        address=["22, Hill Road, Bandra West", "Mumbai 400050"],
        phone="022 2655 4821",
        gstin="27AAFCC4417M1ZP",
        fssai="11521998000344",
        bill_no="CM-4417",
        table="7",
        date="07/12/2026",
        time="21:42",
        staff="Neha",
        style="simple",
        seed=11,
        footer=["Thank You! Visit Again"],
        items=[
            Item("Cold Coffee", 2, 18000),
            Item("Veg Club Sandwich", 1, 22000),
            Item("Paneer Tikka", 1, 32000),
            Item("Masala Fries", 1, 15000),
            Item("Brownie with Ice Cream", 1, 19000),
        ],
    ),
    Bill(
        slug="bill_service_charge",
        name="PUNJAB GRILL HOUSE",
        address=["M-14, Connaught Place", "New Delhi 110001"],
        phone="011 4152 8890",
        gstin="07AAJFP3381K1Z6",
        fssai="13319002000611",
        bill_no="2481",
        table="12",
        date="06/12/2026",
        time="20:15",
        staff="Gurpreet",
        style="columns",
        service_pct=10,
        round_to_rupee=False,
        seed=22,
        items=[
            Item("Butter Chicken", 1, 42000),
            Item("Dal Makhani", 1, 32000),
            Item("Butter Naan", 4, 6000),
            Item("Tandoori Mushroom Platter with Mint Chutney", 1, 48000),
            Item("Jeera Rice", 1, 22000),
            Item("Sweet Lassi", 2, 12000),
        ],
    ),
    Bill(
        slug="bill_discount",
        name="DOSA CORNER",
        address=["80 Feet Road, Koramangala", "Bengaluru 560034"],
        phone="080 4093 1172",
        gstin="29AACFD9921P1ZK",
        fssai="11219334000128",
        bill_no="DC/5527",
        table="B2",
        date="05/12/2026",
        time="09:10",
        staff="Lakshmi",
        style="columns",
        discount_pct=10,
        total_label="NET AMOUNT",
        tax_labels=("CGST", "SGST"),
        seed=33,
        items=[
            Item("Masala Dosa", 2, 11000),
            Item("Idli Vada", 1, 9000),
            Item("Filter Coffee", 3, 4500),
            Item("Rava Kesari", 1, 7500),
        ],
    ),
]


def expected(b: Bill, t: dict) -> dict:
    """Ground truth for tests: what a perfect scan of this bill returns."""
    charges = []
    if t["discount"]:
        charges.append({"label": f"Discount {b.discount_pct:g}%", "type": "discount", "amount": t["discount"]})
    if t["service"]:
        charges.append({"label": f"Service Charge {b.service_pct:g}%", "type": "service", "amount": t["service"]})
    charges.append({"label": b.tax_labels[0], "type": "tax", "amount": t["cgst"]})
    charges.append({"label": b.tax_labels[1], "type": "tax", "amount": t["sgst"]})
    if t["round_off"]:
        charges.append({"label": "Round Off", "type": "roundoff", "amount": t["round_off"]})
    return {
        "restaurant_name": b.name.title(),
        "items": [{"name": i.name, "qty": i.qty, "unit_price": i.rate, "price": i.amount} for i in b.items],
        "charges": charges,
        "subtotal": t["subtotal"],
        "grand_total": t["grand_total"],
    }


def main() -> None:
    """Write all sample images and their expected JSON, then copy the cafe bill to the frontend."""
    OUT.mkdir(parents=True, exist_ok=True)
    for old in list(OUT.glob("bill_*")):
        old.unlink()
    for b in BILLS:
        img, totals = render(b)
        path = OUT / f"{b.slug}.png"
        img.save(path, optimize=True)
        (OUT / f"{b.slug}.expected.json").write_text(json.dumps(expected(b, totals), indent=2) + "\n")
        print(f"wrote {path.relative_to(ROOT)}  {img.size[0]}x{img.size[1]}  total Rs.{rupees(totals['grand_total'])}")
    FRONTEND_ASSET.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(OUT / "bill_cafe.png", FRONTEND_ASSET)
    print(f"copied bill_cafe.png -> {FRONTEND_ASSET.relative_to(ROOT.parent)}")


if __name__ == "__main__":
    main()
