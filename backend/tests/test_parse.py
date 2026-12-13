"""Unit tests for the bill parser using hard-coded OCR line fixtures."""

from __future__ import annotations

import pytest

from app.ocr.models import OcrBox, OcrLine
from app.ocr.parse import (
    NoTextFound,
    classify_line,
    clean_item_name,
    format_rupees,
    find_prices,
    fix_ocr_digits,
    normalise_tokens,
    parse_lines,
    parse_price,
    parse_text_lines,
    should_ignore,
)

from .fixtures import ALL_BILLS, Fixture


def kind(text: str) -> str:
    return classify_line(OcrLine.from_text(text)).kind


# ---------------------------------------------------------------- prices


@pytest.mark.parametrize(
    "token,paise",
    [
        ("250", 25000),
        ("250.00", 25000),
        ("250.5", 25050),
        ("1,250.00", 125000),
        ("1,25,000.00", 12500000),
        ("₹250", 25000),
        ("Rs.250", 25000),
        ("Rs. 250", 25000),
        ("Rs250", 25000),
        ("INR 99.99", 9999),
        ("-0.40", -40),
        ("(0.40)", -40),
    ],
)
def test_parse_price(token, paise):
    assert parse_price(token) == paise


@pytest.mark.parametrize("token", ["abc", "12/05/2026", "2.5%", "", "1.2.3", "Rs."])
def test_parse_price_rejects(token):
    assert parse_price(token) is None


@pytest.mark.parametrize(
    "raw,fixed",
    [("1O0.00", "100.00"), ("l20", "120"), ("S0.00", "50.00"), ("B5", "85"), ("2I0", "210"), ("SGST", "SGST"), ("Bill", "Bill"), ("OK", "OK")],
)
def test_fix_ocr_digits(raw, fixed):
    assert fix_ocr_digits(raw) == fixed


def test_price_is_rightmost_number():
    assert find_prices("Paneer Tikka 2 180.00 360.00") == [200, 18000, 36000]
    assert find_prices("GRAND TOTAL Rs. 1,709.00") == [170900]


@pytest.mark.parametrize(
    "tokens,expected",
    [
        (["320", ",", "00"], [32000]),  # decimal point read as comma
        (["320 , 00"], [32000]),
        (["179,50"], [17950]),
        (["Rs . 2, 073.00"], [207300]),
        (["0 .22"], [22]),
        (["1O5.0O"], [10500]),
        (["-", "0.40"], [-40]),
    ],
)
def test_normalise_repairs_ocr_numbers(tokens, expected):
    pieces = normalise_tokens([OcrBox(t) for t in tokens])
    assert [p.value for p in pieces if p.kind == "num"][-len(expected) :] == expected


def test_normalise_joins_split_decimal_when_boxes_touch():
    toks = [OcrBox("240", x_min=650, x_max=702, y_min=0, y_max=26), OcrBox("00", x_min=711, x_max=743, y_min=0, y_max=26)]
    assert [p.value for p in normalise_tokens(toks)] == [24000]
    # far apart → qty and amount, not a decimal
    toks = [OcrBox("4", x_min=443, x_max=459, y_min=0, y_max=26), OcrBox("60", x_min=514, x_max=552, y_min=0, y_max=26)]
    assert [p.value for p in normalise_tokens(toks)] == [400, 6000]


# ---------------------------------------------------------------- ignorable lines


@pytest.mark.parametrize(
    "line",
    [
        "GSTIN: 29AAKFT4821M1ZQ",
        "GST No: 07AAACZ1234B1Z5",
        "FSSAI Lic No: 11223998000512",
        "Ph: 080 4167 2290",
        "Mob 98110 45672",
        "Date: 07/12/2026",
        "07-12-2026 21:14",
        "Time: 21:14",
        "Bill No: 2481 Table: 12",
        "KOT No: 118",
        "Table No: 7",
        "Waiter: Ramesh",
        "Cashier: Lakshmi",
        "Thank you! Visit again",
        "@ 5%",
        "Cash 2,100.00",
        "Taxable Amount 1,795.00",
        "Total Qty: 12",
    ],
)
def test_ignores_meta_lines(line):
    assert kind(line) == "ignore"


def test_header_row():
    assert kind("Item Qty Rate Amount") == "header"
    assert kind("Particulars Qty Amt") == "header"


# ---------------------------------------------------------------- charges & totals


@pytest.mark.parametrize(
    "line,ctype,amount",
    [
        ("CGST @ 2.5% 18.25", "tax", 1825),
        ("SGST 2.5% 18.25", "tax", 1825),
        ("IGST 5% 36.50", "tax", 3650),
        ("GST 5% 50.00", "tax", 5000),
        ("VAT 20% 112.00", "tax", 11200),
        ("Service Charge 10% 148.00", "service", 14800),
        ("S.C. 5% 74.00", "service", 7400),
        ("Service Tax 22.00", "tax", 2200),
        ("Discount 10% 149.00", "discount", 14900),
        ("Disc. 50.00", "discount", 5000),
        ("Round Off -0.40", "roundoff", -40),
        ("R/O 0.40", "roundoff", 40),
        ("Packing Charges 20.00", "other", 2000),
        ("Delivery Charge 40.00", "other", 4000),
        # OCR-mangled
        ("C6ST 2.5% 18.25", "tax", 1825),
        ("5GST 2.5% 18.25", "tax", 1825),
        ("Serv1ce Charge 10% 148.00", "service", 14800),
        ("Disc0unt 149.00", "discount", 14900),
        ("Round 0ff 0.22", "roundoff", 22),
    ],
)
def test_charge_lines(line, ctype, amount):
    info = classify_line(OcrLine.from_text(line))
    assert info.kind == "charge", info
    assert info.charge_type == ctype
    assert info.amount == amount


@pytest.mark.parametrize(
    "line,k,amount",
    [
        ("Sub Total 1,480.00", "subtotal", 148000),
        ("Subtotal 730.00", "subtotal", 73000),
        ("SUB-TOTAL 730.00", "subtotal", 73000),
        ("Grand Total 1,709.00", "total", 170900),
        ("GRAND TOTAL Rs. 767.00", "total", 76700),
        ("Net Amount 999.00", "total", 99900),
        ("Amount Payable 1,200", "total", 120000),
        ("Bill Amount: 450.00", "total", 45000),
        ("Total 450.00", "total", 45000),
    ],
)
def test_total_lines(line, k, amount):
    info = classify_line(OcrLine.from_text(line))
    assert info.kind == k
    assert info.amount == amount


def test_grand_total_outranks_plain_total():
    assert classify_line(OcrLine.from_text("Grand Total 100.00")).total_priority == 2
    assert classify_line(OcrLine.from_text("Total 100.00")).total_priority == 1


# ---------------------------------------------------------------- items


@pytest.mark.parametrize(
    "line,name,qty,unit,amount",
    [
        ("Paneer Tikka 2 180.00 360.00", "Paneer Tikka", 2, 18000, 36000),
        ("Butter Naan 4 60.00 240.00", "Butter Naan", 4, 6000, 24000),
        ("Masala Dosa 120.00", "Masala Dosa", 1, 12000, 12000),
        ("Cold Coffee 2 x 140.00", "Cold Coffee", 2, 14000, 28000),
        ("Cold Coffee 2 x 140.00 280.00", "Cold Coffee", 2, 14000, 28000),
        ("Lassi 3 @ 80 240", "Lassi", 3, 8000, 24000),
        ("Gulab Jamun 90.00 180.00", "Gulab Jamun", 2, 9000, 18000),  # qty column missed by OCR
        ("Butter Naan 4 240", "Butter Naan", 4, 6000, 24000),
        ("Masala Chai 20 40", "Masala Chai", 2, 2000, 4000),
        ("Coke 500ml 60.00", "Coke 500ml", 1, 6000, 6000),
        ("Veg Biryani ₹250", "Veg Biryani", 1, 25000, 25000),
        ("Jeera Rice Rs.190", "Jeera Rice", 1, 19000, 19000),
    ],
)
def test_item_lines(line, name, qty, unit, amount):
    info = classify_line(OcrLine.from_text(line))
    assert info.kind == "item", info
    assert info.label == name
    assert (info.qty, info.unit, info.amount) == (qty, unit, amount)


def test_qty_rate_mismatch_lowers_confidence():
    good = classify_line(OcrLine.from_text("Paneer Tikka 2 180.00 360.00", confidence=0.7))
    bad = classify_line(OcrLine.from_text("Paneer Tikka 2 180.00 380.00", confidence=0.7))
    assert good.conf >= 0.9
    assert bad.conf <= 0.5


@pytest.mark.parametrize(
    "line",
    ["Chicken 65 180.00", "Vegetable Biryani 220.00", "Pan Fried Noodles 210.00", "Paneer Tikka 2 180.00 360.00"],
)
def test_item_lines_are_not_ignored(line):
    assert not should_ignore(line)
    assert kind(line) == "item"


@pytest.mark.parametrize("line", ["Mumbai 400050", "560034", "PAN: AAACH1234F", "Invoice 4471", "Table 7", "visit@cafe.in"])
def test_more_ignore_rules(line):
    assert should_ignore(line)


def test_percent_read_as_96_is_kept_in_label():
    line = OcrLine([OcrBox("CGST"), OcrBox("2 . 596"), OcrBox("31.00")])
    info = classify_line(line)
    assert (info.label, info.amount) == ("CGST 2.5%", 3100)


@pytest.mark.parametrize(
    "raw,clean",
    [("Co ld Coffee", "Cold Coffee"), ("Masa la Dosa", "Masala Dosa"), ("Da L Makhani", "Dal Makhani"),
     ("BROWNIE WITH ICE CREAM", "Brownie with Ice Cream"), ("1. Paneer Tikka", "Paneer Tikka"), ("veg club sandwich", "Veg Club Sandwich")],
)
def test_clean_item_name(raw, clean):
    assert clean_item_name(raw) == clean


def test_format_rupees_indian_grouping():
    assert format_rupees(12345678) == "₹1,23,456.78"
    assert format_rupees(60800) == "₹608.00"


# ---------------------------------------------------------------- whole bills (tests/fixtures.py)


@pytest.mark.parametrize("fixture", ALL_BILLS.values(), ids=ALL_BILLS.keys())
def test_fixture_bill(fixture: Fixture):
    r = parse_text_lines("\n".join(fixture["lines"]))
    assert r.restaurant_name == fixture["restaurant"]
    assert [(i.name, i.qty, i.price) for i in r.items] == fixture["items"]
    assert [(c.type, c.amount) for c in r.charges] == fixture["charges"]
    assert r.subtotal == fixture["subtotal"]
    assert r.grand_total == fixture["grand_total"]
    # the fixtures' maths is right, so nothing to warn about
    assert sum(i.price for i in r.items) + sum(c.amount for c in r.charges) == r.grand_total
    assert r.warnings == []


def test_ids_are_stable():
    r = parse_text_lines("\n".join(ALL_BILLS["discount_negative_roundoff"]["lines"]))
    assert [i.id for i in r.items] == ["item_1", "item_2", "item_3", "item_4"]
    assert [c.id for c in r.charges] == ["charge_1", "charge_2", "charge_3", "charge_4"]


def test_charge_labels_keep_percentages():
    r = parse_text_lines("\n".join(ALL_BILLS["service_columns_wrapped"]["lines"]))
    assert [c.label for c in r.charges] == ["Service Charge 10%", "CGST 2.5%", "SGST 2.5%"]


def test_mismatch_warning_exact_format():
    bill = """
    CAFE NINETEEN
    Item Amount
    Cold Coffee 140.00
    Veg Sandwich 120.00
    Sub Total 380.00
    CGST 2.5% 9.50
    SGST 2.5% 9.50
    Grand Total 399.00
    """
    r = parse_text_lines(bill)
    assert len(r.items) == 2
    assert r.warnings == ["Items and charges add up to ₹279.00 but bill total is ₹399.00"]


def test_difference_up_to_one_rupee_is_not_a_warning():
    r = parse_text_lines("Item Amount\nThali 200.00\nGrand Total 201.00")
    assert r.warnings == []
    r = parse_text_lines("Item Amount\nThali 200.00\nGrand Total 201.01")
    assert len(r.warnings) == 1


def test_no_items_raises_no_text_found():
    with pytest.raises(NoTextFound):
        parse_text_lines("GSTIN: 27AAFCC4417M1ZP\nThank you! Visit again")
    with pytest.raises(NoTextFound):
        parse_lines([])


def test_wrapped_name_too_far_above_is_not_joined():
    h = 20.0

    def line(text: str, y: float) -> OcrLine:
        return OcrLine([OcrBox(w, 0.9, i * 100.0, i * 100.0 + 80, y, y + h) for i, w in enumerate(text.split())])

    near = parse_lines([line("Item Amount", 0), line("Tandoori Mushroom", 32), line("Platter 480.00", 64)])
    assert near.items[0].name == "Tandoori Mushroom Platter"
    far = parse_lines([line("Item Amount", 0), line("Chef Specials", 32), line("Platter 480.00", 200)])
    assert far.items[0].name == "Platter"


def test_plain_total_before_taxes_is_subtotal():
    bill = """
    Item Amount
    Masala Dosa 120.00
    Total 120.00
    CGST 2.5% 3.00
    SGST 2.5% 3.00
    Grand Total 126.00
    """
    r = parse_text_lines(bill)
    assert r.subtotal == 12000
    assert r.grand_total == 12600


def test_amount_on_next_line_is_attached_to_charge():
    bill = """
    Item Amount
    Masala Dosa 120.00
    CGST 2.5%
    3.00
    SGST 2.5%
    3.00
    Total 126.00
    """
    r = parse_text_lines(bill)
    assert [c.amount for c in r.charges] == [300, 300]
    assert r.grand_total == 12600


def test_total_gst_summary_not_double_counted():
    bill = """
    Item Amount
    Thali 200.00
    CGST 2.5% 5.00
    SGST 2.5% 5.00
    Total GST 10.00
    Grand Total 210.00
    """
    r = parse_text_lines(bill)
    assert len(r.charges) == 2
    assert r.warnings == []


def test_zero_round_off_is_dropped():
    r = parse_text_lines("Item Amount\nThali 200.00\nRound Off 0.00\nGrand Total 200.00")
    assert r.charges == []


def test_low_confidence_items_flagged_not_dropped():
    lines = [
        OcrLine.from_text("Item Amount"),
        OcrLine.from_text("Paneer Tikka 320.00", confidence=0.3),
        OcrLine.from_text("Total 320.00"),
    ]
    r = parse_lines(lines)
    assert len(r.items) == 1
    assert r.items[0].confidence < 0.6


def test_quantity_and_whole_rupee_columns_in_one_box():
    line = OcrLine([OcrBox("Tea 2 40 80", x_min=10, x_max=230, y_min=0, y_max=30)])
    item = classify_line(line)
    assert (item.qty, item.unit, item.amount) == (2, 4000, 8000)


def test_pos_receipt_decimal_quantity_and_at_rate():
    item = classify_line(OcrLine.from_text("Naan 4.00 60.00 240.00"))
    assert (item.qty, item.unit, item.amount) == (4, 6000, 24000)
    item = classify_line(OcrLine.from_text("Tea 2 @ 30.00"))
    assert (item.qty, item.amount) == (2, 6000)
