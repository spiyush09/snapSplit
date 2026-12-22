"""CPU-only PaddleOCR PP-OCRv4 via RapidOCR and ONNX Runtime."""
from pathlib import Path
from threading import Lock

import numpy as np

from .models import OcrBox
from .weights import MODEL, verify


class PaddleReader:
    def __init__(self, model: Path = MODEL):
        verify(model)
        from rapidocr_onnxruntime import RapidOCR

        # The pinned RapidOCR wheel supplies the PP-OCRv4 detector.
        self._engine = RapidOCR(rec_model_path=str(model.resolve()), use_cls=False,
                                intra_op_num_threads=4, inter_op_num_threads=1)
        self._lock = Lock()

    def read_text(self, image: np.ndarray) -> list[OcrBox]:
        # RapidOCR keeps request state. Serialize calls to this shared instance.
        with self._lock:
            rows, _ = self._engine(image)
        boxes = []
        for corners, text, score in rows or []:
            if text.strip():
                xs, ys = zip(*corners)
                boxes.append(OcrBox(text.strip(), float(score), float(min(xs)), float(max(xs)),
                                    float(min(ys)), float(max(ys))))
        return boxes
