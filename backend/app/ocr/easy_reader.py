"""The EasyOCR reader: loaded once per process and reused for every request."""

from __future__ import annotations

import os
import threading
from typing import Any

import numpy as np

from .models import OcrBox

_reader: Any = None
_load_lock = threading.Lock()
# PyTorch on CPU isn't safe to run concurrently on one reader, so inference is serialised.
_infer_lock = threading.Lock()


def get_reader() -> Any:
    """Return the module-level EasyOCR reader, loading the English model on first call (CPU only)."""
    global _reader
    with _load_lock:
        if _reader is None:
            import easyocr  # heavy import (pulls in torch), so keep it lazy

            model_dir = os.environ.get("EASYOCR_MODULE_PATH")
            kwargs = {"model_storage_directory": f"{model_dir}/model"} if model_dir else {}
            _reader = easyocr.Reader(["en"], gpu=False, verbose=False, **kwargs)
        return _reader


def is_ready() -> bool:
    """True once the model is in memory."""
    return _reader is not None


def read_text(image: np.ndarray) -> list[OcrBox]:
    """Run EasyOCR on a preprocessed grayscale image and return one OcrBox per detected text box."""
    reader = get_reader()
    with _infer_lock:
        results = reader.readtext(image, detail=1, paragraph=False, mag_ratio=1.0)
    boxes: list[OcrBox] = []
    for corners, text, conf in results:
        text = str(text).strip()
        if not text:
            continue
        xs = [float(p[0]) for p in corners]
        ys = [float(p[1]) for p in corners]
        boxes.append(OcrBox(text, float(conf), min(xs), max(xs), min(ys), max(ys)))
    return _recover_quantities(reader, image, boxes)


def _recover_quantities(reader: Any, image: np.ndarray, boxes: list[OcrBox]) -> list[OcrBox]:
    """Re-read missing counts from a clearly separated left-hand Qty column."""
    from .lines import group_into_lines

    if not any(b.text.lower() == "qty" for b in boxes):
        return boxes
    rows = group_into_lines(boxes)
    for i, header in enumerate(rows):
        if header.text.lower() not in ("qty description amount", "qty item amount"):
            continue
        if len(header.boxes) != 3 or not header.height:
            continue
        qty, description, amount = header.boxes
        left, right = int(qty.x_min), int(description.x_min - header.height / 4)
        if right <= left or left < 0 or right >= amount.x_min:
            continue
        regions = []
        for line in rows[i+1:]:
            if "tota" in line.text.lower() or len(regions) >= 100:
                break
            if len(line.boxes) < 2 or line.x0 < right:
                continue
            last = line.boxes[-1]
            if last.x_max < amount.x_min or not any(c.isdigit() for c in last.text):
                continue
            # A small detached trailing zero can sit above the baseline.
            if last.text == "0" and line.boxes[-2].x_min >= amount.x_min:
                last = line.boxes[-2]
            y = int(last.y_center)
            half = int(header.height * 0.4)
            if half > 0 and y >= half and y + half <= image.shape[0]:
                # On skewed bills the quantity and amount baselines may differ.
                # Check adjacent crops and reject conflicting confident digits.
                offset = max(1, half // 3)
                for shift in (-offset, 0, offset):
                    regions.append([left, right, max(0, y - half + shift),
                                    min(image.shape[0], y + half + shift)])
        if not regions:
            continue
        with _infer_lock:
            counts = reader.recognize(image, horizontal_list=regions, free_list=[],
                                      allowlist="0123456789", detail=1)
        if len(counts) != len(regions):
            # Missing boxes make positional correspondence ambiguous.
            break
        for index in range(0, len(regions), 3):
            candidates = {text: float(confidence) for _, text, confidence in counts[index:index + 3]
                          if confidence >= 0.95 and text.isdigit() and 1 <= int(text) <= 99}
            if len(candidates) == 1:
                text, confidence = candidates.popitem()
                _, _, top, bottom = regions[index + 1]
                boxes.append(OcrBox(text, confidence, left, right, top, bottom))
        break
    return boxes
