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
    return boxes
