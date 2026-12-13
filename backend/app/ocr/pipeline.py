"""The whole scan: image bytes in, structured bill out."""

from __future__ import annotations

import time

import cv2
import numpy as np

from .lines import group_into_lines
from .models import ScanResult
from .parse import MATCH_TOLERANCE, NoTextFound, parse_lines
from .preprocess import preprocess
from .reader import read_text


def _read(image: np.ndarray) -> ScanResult:
    return parse_lines(group_into_lines(read_text(image)))


def _checks(bill: ScanResult) -> tuple[int, int]:
    """Count matching and conflicting printed totals, ignoring missing values."""
    items = sum(item.price for item in bill.items)
    total = items + sum(charge.amount for charge in bill.charges)
    checks = [abs(actual - printed) <= MATCH_TOLERANCE
              for actual, printed in ((items, bill.subtotal), (total, bill.grand_total))
              if printed is not None]
    return checks.count(True), checks.count(False)


def _quality(bill: ScanResult) -> tuple:
    matches, conflicts = _checks(bill)
    confidence = sum(item.confidence for item in bill.items) / len(bill.items)
    return (matches, -conflicts, len(bill.items), confidence)


def scan_bill(image_bytes: bytes) -> ScanResult:
    """Retry difficult receipts at a different text scale, without altering printed amounts."""
    started = time.perf_counter()
    image = preprocess(image_bytes)
    try:
        result = _read(image)
    except NoTextFound:
        result = None

    if result is None or _checks(result)[1] or result.grand_total is None:
        # Enlarge tiny text, but use a smaller second pass on already large photos.
        scale = 1.45 if max(image.shape) <= 1400 else 0.82
        alternate = cv2.resize(image, None, fx=scale, fy=scale,
                               interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
        try:
            retry = _read(alternate)
        except NoTextFound:
            if result is None:
                raise
        else:
            # Missing totals must not win simply by hiding a mismatch.
            if result is None or (
                (result.grand_total is None or retry.grand_total is not None)
                and _quality(retry) > _quality(result)
            ):
                result = retry

    result.processing_ms = int((time.perf_counter() - started) * 1000)
    return result
