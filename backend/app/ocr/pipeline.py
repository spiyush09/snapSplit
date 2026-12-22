"""The whole scan: image bytes in, structured bill out."""

from __future__ import annotations

import time
from collections import Counter

import cv2
import numpy as np

from .lines import group_into_lines
from .models import ScanItem, ScanResult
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


def _inconsistent(item: ScanItem) -> bool:
    return item.unit_price is not None and item.qty * item.unit_price != item.price


def _reconcile_rows(bill: ScanResult, alternate: ScanResult) -> None:
    """Accept a retry reading only with independent evidence from the printed bill."""
    names = Counter(item.name for item in bill.items)
    other_names = Counter(item.name for item in alternate.items)
    options = {item.name: item for item in alternate.items if other_names[item.name] == 1}
    total = sum(item.price for item in bill.items)
    for item in bill.items:
        if not _inconsistent(item) or names[item.name] != 1:
            continue
        other = options.get(item.name)
        if not other or other.unit_price != item.unit_price or _inconsistent(other):
            continue
        if item.price == other.price:
            item.qty = other.qty
        elif (item.qty == other.qty and bill.subtotal is not None and bill.subtotal == alternate.subtotal
              and abs(other.price - item.price) <= MATCH_TOLERANCE
              and total - item.price + other.price == bill.subtotal
              and bill.grand_total == bill.subtotal + sum(c.amount for c in bill.charges)):
            total += other.price - item.price
            item.price = other.price


def scan_bill(image_bytes: bytes) -> ScanResult:
    """Retry difficult receipts at a different text scale, checking conflicting readings against printed totals."""
    started = time.perf_counter()
    image = preprocess(image_bytes)
    try:
        result = _read(image)
    except NoTextFound:
        result = None

    if (result is None or _checks(result)[1] or result.grand_total is None
            or any(_inconsistent(item) for item in result.items)):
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
                result, retry = retry, result
            if retry is not None:
                _reconcile_rows(result, retry)

    if any(_inconsistent(item) for item in result.items):
        result.warnings.append("Check quantities and unit prices. Some rows do not add up.")
    result.processing_ms = int((time.perf_counter() - started) * 1000)
    return result
