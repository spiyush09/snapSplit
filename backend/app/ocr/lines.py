"""Group OCR boxes into the printed rows of the bill."""

from __future__ import annotations

import statistics

from .models import OcrBox, OcrLine

LINE_TOLERANCE = 0.6  # × median box height


def group_into_lines(boxes: list[OcrBox]) -> list[OcrLine]:
    """Cluster boxes into lines by vertical centre, then order each line left to right.

    Boxes are visited top to bottom. A box joins the current line when its
    y_center is within 0.6 × the median box height of the line's mean y_center;
    otherwise it starts a new line.
    """
    if not boxes:
        return []
    heights = [b.height for b in boxes if b.height > 0]
    tolerance = (statistics.median(heights) if heights else 20.0) * LINE_TOLERANCE

    rows: list[list[OcrBox]] = []
    centres: list[float] = []
    for box in sorted(boxes, key=lambda b: b.y_center):
        if rows and abs(box.y_center - centres[-1]) <= tolerance:
            rows[-1].append(box)
            centres[-1] = sum(b.y_center for b in rows[-1]) / len(rows[-1])
        else:
            rows.append([box])
            centres.append(box.y_center)
    return [OcrLine(sorted(row, key=lambda b: b.x_min or 0.0)) for row in rows]
