"""Select the OCR backend once at process startup. Inference stays local."""
import os
import threading

import numpy as np

from .models import OcrBox
from .paddle_reader import PaddleReader

ENGINE = os.environ.get("SNAPSPLIT_OCR_ENGINE", "paddle").strip().lower()
if ENGINE not in {"paddle", "easy"}:
    raise ValueError("SNAPSPLIT_OCR_ENGINE must be 'paddle' or 'easy'")

_paddle: PaddleReader | None = None
_lock = threading.Lock()


def _get_paddle() -> PaddleReader:
    global _paddle
    with _lock:
        if _paddle is None:
            _paddle = PaddleReader()
        return _paddle


def get_reader():
    """Warm up the selected engine before accepting requests."""
    if ENGINE == "easy":
        from . import easy_reader
        return easy_reader.get_reader()
    return _get_paddle()


def is_ready() -> bool:
    if ENGINE == "easy":
        from . import easy_reader
        return easy_reader.is_ready()
    return _paddle is not None


def read_text(image: np.ndarray) -> list[OcrBox]:
    if ENGINE == "easy":
        from . import easy_reader
        return easy_reader.read_text(image)
    return _get_paddle().read_text(image)
