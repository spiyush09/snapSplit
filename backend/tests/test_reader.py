"""Engine selection, model integrity and PP-OCR box conversion."""
from io import BytesIO
from unittest.mock import Mock

import numpy as np
import pytest

from app.ocr import easy_reader, reader, weights
from app.ocr.models import OcrBox
from app.ocr.paddle_reader import PaddleReader


def test_paddle_loaded_once(monkeypatch):
    factory = Mock()
    monkeypatch.setattr(reader, "ENGINE", "paddle")
    monkeypatch.setattr(reader, "_paddle", None)
    monkeypatch.setattr(reader, "PaddleReader", factory)
    assert not reader.is_ready()
    assert reader.get_reader() is factory.return_value
    assert reader.is_ready()
    image = np.zeros((40, 60), dtype=np.uint8)
    reader.read_text(image)
    factory.assert_called_once_with()
    factory.return_value.read_text.assert_called_once_with(image)


def test_easy_rollback(monkeypatch):
    monkeypatch.setattr(reader, "ENGINE", "easy")
    monkeypatch.setattr(easy_reader, "_reader", Mock())
    monkeypatch.setattr(easy_reader, "read_text", Mock(return_value=[]))
    assert reader.get_reader() is easy_reader._reader
    assert reader.is_ready()
    assert reader.read_text(np.zeros((40, 60), dtype=np.uint8)) == []


def test_boxes_and_blank(monkeypatch):
    rapid = pytest.importorskip("rapidocr_onnxruntime")
    engine = Mock()
    monkeypatch.setattr(rapid, "RapidOCR", Mock(return_value=engine))
    monkeypatch.setattr("app.ocr.paddle_reader.verify", lambda _: None)
    paddle = PaddleReader()
    corners = [[4, 5], [22, 4], [24, 12], [2, 13]]
    engine.side_effect = [([[corners, " Tea ", 0.9], [corners, " ", 0.4]], []), (None, None)]
    image = np.zeros((40, 60), dtype=np.uint8)
    assert paddle.read_text(image) == [OcrBox("Tea", 0.9, 2, 24, 4, 13)]
    assert paddle.read_text(image) == []


def test_unverified_model_cannot_replace_local_file(tmp_path, monkeypatch):
    path = tmp_path / "model.onnx"
    path.write_bytes(b"existing")
    monkeypatch.setattr(weights, "urlopen", Mock(return_value=BytesIO(b"partial")))
    with pytest.raises(RuntimeError, match="invalid PP-OCRv4"):
        weights.install(path)
    assert path.read_bytes() == b"existing"
    assert list(tmp_path.iterdir()) == [path]
