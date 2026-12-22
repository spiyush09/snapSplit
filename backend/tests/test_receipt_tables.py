"""Regressions from real receipt layouts. All values in paise."""
from unittest.mock import Mock

import numpy as np
import pytest

from app.ocr import pipeline
from app.ocr.models import OcrBox, OcrLine
from app.ocr.parse import classify_line, parse_text_lines, should_ignore
from app.ocr.easy_reader import _recover_quantities


def test_whole_rupee_grid_and_container():
    bill = parse_text_lines("""
        Best Cafe Since 1985
        Mumbai 400 001
        Item Qty Rate Amount
        Curry 1 320 320
        PL Container 4 10 40
        Roti 3 100 300
        Sub Total 660
        Packing Charge 15
        Grand Total 675
    """)
    assert [(i.name, i.qty, i.price) for i in bill.items] == [
        ("Curry", 1, 32000), ("Pl Container", 4, 4000), ("Roti", 3, 30000)]
    assert [(c.type, c.amount) for c in bill.charges] == [("other", 1500)]
    assert should_ignore("Mumbai 400 001")
    assert should_ignore("Delhi 110001", in_table=True)
    assert not bill.warnings


def test_hsn_rows_do_not_become_prices():
    bill = parse_text_lines("""
        ITEM HSN Code Qty Rate Amt
        Baked 32 25.00 800.0 0
        Rossogolla
        170490
        Mango Doi 2 30.00 60.00
        040390
        170490 Tea 1 20 20
        Grand Total 880
    """)
    assert [(i.name, i.price) for i in bill.items] == [
        ("Baked Rossogolla", 80000), ("Mango Doi", 6000), ("Tea", 2000)]
    assert not bill.warnings


def test_tax_breakdown_not_double_charged():
    bill = parse_text_lines("""
        Item Qty Amount
        Meal 1 100.00
        Food Taxable Total 100
        GST 5% 5.00
        SGST on Food Taxable 2.50
        CGST on Food Taxable 2.50
        Gross Amount 105
    """)
    assert bill.items[0].name == "Meal"
    assert [(c.id, c.amount) for c in bill.charges] == [("charge_1", 250), ("charge_2", 250)]
    assert (bill.subtotal, bill.grand_total) == (10000, 10500)
    assert not bill.warnings


def test_unrelated_taxes_retained():
    bill = parse_text_lines("Item Amount\nMeal 100\nGST 10\nCGST 2\nSGST 2\nGrand Total 114")
    assert len(bill.charges) == 3


def test_single_box_split_decimal():
    assert classify_line(OcrLine([OcrBox("CGST 2.5%"), OcrBox("29 33")])).amount == 2933
    assert classify_line(OcrLine.from_text("Round Off 035")).amount == 35
    assert classify_line(OcrLine.from_text("Round Off +0.4")).amount == 40


def test_joined_qty_rate_requires_exact_product():
    bill = parse_text_lines("Item Qty Rate Amount\nDosa 2145.00 290.00\nTea 2145.00 291.00")
    assert (bill.items[0].qty, bill.items[0].unit_price) == (2, 14500)
    assert bill.items[1].qty != 2


def test_distinct_subtotal_and_grand_total():
    bill = parse_text_lines("Item Amount\nMeal 100\nSub Total 100\nGST 5\nFood Total 105\nTotal 105")
    assert (bill.subtotal, bill.grand_total) == (10000, 10500)
    partial = parse_text_lines("Item Amount\nMeal 100\nBill Total 100\nG. Total 420.00")
    assert partial.grand_total == 42000
    assert partial.warnings


def test_retry_reconciles_only_unique_matching_rows():
    bill = parse_text_lines("Item Qty Rate Amount\nTea 82 25 800\nCake 10 35 350.60\nSubtotal 1150\nGrand Total 1150")
    alt = parse_text_lines("Item Qty Rate Amount\nTea 32 25 800\nCake 10 35 350.00\nSubtotal 1150\nGrand Total 1150")
    pipeline._reconcile_rows(bill, alt)
    assert bill.items[0].qty == 32
    assert bill.items[1].price == 35000
    duplicate = parse_text_lines("Tea 82 25 800\nTea 1 25 25")
    pipeline._reconcile_rows(duplicate, alt)
    assert duplicate.items[0].qty == 82


def test_bad_arithmetic_triggers_retry_and_warning(monkeypatch):
    bill = parse_text_lines("Tea 3 25 50\nGrand Total 50")
    monkeypatch.setattr(pipeline, "preprocess", lambda _: np.zeros((60, 80), dtype=np.uint8))
    read = Mock(return_value=bill)
    monkeypatch.setattr(pipeline, "_read", read)
    assert pipeline.scan_bill(b"").warnings
    assert read.call_count == 2


@pytest.mark.parametrize("confidence,count", [(0.98, 1), (0.5, 0)])
def test_digit_reread_only_in_missing_qty_cells(confidence, count):
    reader = Mock()
    reader.recognize.return_value = [([[10, 42], [45, 42], [45, 58], [10, 58]], "2", confidence)] * 3
    boxes = [OcrBox(text, 1, x, x+30, y, y+20) for text, x, y in [
        ("Qty", 10, 0), ("Description", 50, 0), ("Amount", 200, 0),
        ("Tea", 50, 40), ("80", 200, 40),
        ("1", 10, 80), ("Coffee", 50, 80), ("60", 200, 80),
        ("Subtotal", 50, 120), ("140", 200, 120)]]
    result = _recover_quantities(reader, np.zeros((160, 250)), boxes)
    assert len(reader.recognize.call_args.kwargs["horizontal_list"]) == 3
    assert len(result) == 10 + count


def test_rate_before_quantity_changes_meaning_even_when_totals_agree():
    rate_first = parse_text_lines("Item Rate Qty Amount\nSoup 150.00 4 600.00\nGrand Total 600")
    count_first = parse_text_lines("Item Qty Rate Amount\nSoup 150.00 4 600.00\nGrand Total 600")
    assert (rate_first.items[0].qty, rate_first.items[0].unit_price) == (4, 15000)
    assert (count_first.items[0].qty, count_first.items[0].unit_price) == (150, 400)


def test_inclusive_tax_requires_both_totals_to_reconcile():
    lines = "Item Amount\nSoup 105\nSubtotal Excluding GST 100\nCGST 2.50\nSGST 2.50\nGrand Total 105.Q0"
    bill = parse_text_lines(lines)
    assert bill.grand_total == 10500 and not bill.charges
    assert "include tax" in bill.warnings[0]
    different = parse_text_lines(lines.replace("GST 100", "GST 90"))
    assert len(different.charges) == 2


def test_headerless_aligned_prices_after_check_metadata():
    rows = [OcrLine.from_text("CHK 1234 GST 4")]
    for index, name in enumerate(["Tea", "Cake", "Soda"]):
        y = 30 * index
        rows.append(OcrLine([OcrBox(name, 0.8, 10, 70, y, y+18),
                             OcrBox("20.00", 0.9, 230, 300, y, y+18)]))
    rows.extend([OcrLine.from_text("Subtotal 60"), OcrLine.from_text("Total Due INR60-00")])
    result = pipeline.parse_lines(rows)
    assert len(result.items) == 3
    assert result.grand_total == 6000 and not result.charges
    assert any("No item header" in warning for warning in result.warnings)


def test_fused_currency_columns_and_multiplier():
    bill = parse_text_lines("Item Qty Rate Amount\nPasta 12500.02500.0\nTea\n2x35.00 70.00")
    assert [(i.name, i.qty, i.unit_price, i.price) for i in bill.items] == [
        ("Pasta", 1, 250000, 250000), ("Tea", 2, 3500, 7000)]


def test_fused_grand_total_takes_priority_over_section_total():
    result = parse_text_lines("Item Amount\nSoda 100\n5%VAT on Drinks 5\nBill Total 105\nG.Tota1:1,450.00")
    assert result.charges[0].amount == 500
    assert result.grand_total == 145000 and result.warnings
