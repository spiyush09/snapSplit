"""Line grouping: OCR boxes -> rows of the bill."""

from __future__ import annotations

from app.ocr.lines import group_into_lines
from app.ocr.models import OcrBox


def box(text: str, x: float, y: float, h: float = 26, conf: float = 0.9) -> OcrBox:
    return OcrBox(text, conf, x, x + 10 * len(text), y, y + h)


def test_same_row_with_jitter_is_one_line():
    boxes = [box("Paneer", 10, 100), box("Tikka", 90, 103), box("320.00", 300, 106)]
    lines = group_into_lines(boxes)
    assert len(lines) == 1
    assert lines[0].text == "Paneer Tikka 320.00"


def test_two_rows_are_two_lines():
    boxes = [box("Paneer", 10, 100), box("320.00", 300, 102), box("Naan", 10, 140), box("60.00", 300, 141)]
    lines = group_into_lines(boxes)
    assert [ln.text for ln in lines] == ["Paneer 320.00", "Naan 60.00"]


def test_boxes_ordered_left_to_right():
    boxes = [box("320.00", 300, 100), box("Tikka", 90, 101), box("Paneer", 10, 99)]
    (line,) = group_into_lines(boxes)
    assert line.tokens == ["Paneer", "Tikka", "320.00"]


def test_line_fields():
    boxes = [box("Cold", 10, 100, conf=0.95), box("Coffee", 70, 102, conf=0.6)]
    (line,) = group_into_lines(boxes)
    assert line.confidence == 0.6  # weakest box
    assert abs(line.y - 114) < 0.01  # mean of the y centres 113 and 115


def test_tolerance_is_point_six_of_median_height():
    # median height 20 -> tolerance 12px: a centre 11px lower joins, 13px lower starts a new line
    assert len(group_into_lines([box("a", 0, 100, 20), box("b", 50, 111, 20)])) == 1
    assert len(group_into_lines([box("a", 0, 100, 20), box("b", 50, 113, 20)])) == 2


def test_empty():
    assert group_into_lines([]) == []
