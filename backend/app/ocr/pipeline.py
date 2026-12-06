"""The whole scan: image bytes in, structured bill out."""

from __future__ import annotations

import time

from .lines import group_into_lines
from .models import ScanResult
from .parse import parse_lines
from .preprocess import preprocess
from .reader import read_text


def scan_bill(image_bytes: bytes) -> ScanResult:
    """preprocess → read_text → group_into_lines → parse_lines, timing the whole run."""
    started = time.perf_counter()
    image = preprocess(image_bytes)
    lines = group_into_lines(read_text(image))
    result = parse_lines(lines)
    result.processing_ms = int((time.perf_counter() - started) * 1000)
    return result
