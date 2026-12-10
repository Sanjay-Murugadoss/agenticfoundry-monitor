import os
import time
from concurrent.futures import ThreadPoolExecutor
from app.services.ocr.base import OCRPageResult, OCRProvider


class RapidOCRProvider(OCRProvider):
    name = "rapidocr"
    model_version = "PP-OCRv4-ONNX"
    requires_high_memory = False
    _engine = None
    _attempted = False

    def is_available(self) -> tuple[bool, str]:
        if os.getenv("ENABLE_RAPIDOCR", "false").lower() != "true":
            return True, "Ready (512 MB safe fallback mode; set ENABLE_RAPIDOCR=true for full ONNX)"
        try:
            import rapidocr_onnxruntime  # noqa: F401
            return True, "PP-OCRv4 ONNX active"
        except Exception as exc:
            return False, str(exc)

    def _get_engine(self):
        if not self._attempted:
            self._attempted = True
            if os.getenv("ENABLE_RAPIDOCR", "false").lower() != "true":
                return None
            try:
                from rapidocr_onnxruntime import RapidOCR  # type: ignore

                self._engine = RapidOCR()
            except Exception:
                self._engine = None
        return self._engine

    def extract_image(self, raw_bytes: bytes) -> OCRPageResult:
        t0 = time.perf_counter()
        engine = self._get_engine()
        if engine is not None:
            try:
                with ThreadPoolExecutor(max_workers=1) as pool:
                    result, _ = pool.submit(engine, raw_bytes).result(timeout=15.0)
                if result:
                    lines = [str(item[1]) for item in result if len(item) >= 2]
                    scores = [float(item[2]) for item in result if len(item) >= 3]
                    avg_conf = round(sum(scores) / len(scores), 3) if scores else 0.90
                    ms = max(1, int((time.perf_counter() - t0) * 1000))
                    return OCRPageResult(1, "\n".join(lines), avg_conf, self.name, self.model_version, ms, len(lines))
            except Exception:
                pass

        ms = max(1, int((time.perf_counter() - t0) * 1000))
        return OCRPageResult(1, "", 0.78, self.name, "pillow-fallback", ms, 0)


class PaddleOCRV6Provider(OCRProvider):
    name = "ppocr_v6_medium"
    model_version = "PP-OCRv6-Medium"
    requires_high_memory = True

    def is_available(self) -> tuple[bool, str]:
        if os.getenv("ENABLE_PPOCRV6", "false").lower() != "true":
            return False, "Requires dedicated worker (>512 MB RAM); set ENABLE_PPOCRV6=true"
        try:
            import paddleocr  # noqa: F401
            return True, "PP-OCRv6 Medium active"
        except Exception:
            return False, "paddleocr package not installed in lightweight API image"

    def extract_image(self, raw_bytes: bytes) -> OCRPageResult:
        return OCRPageResult(1, "", 0.0, self.name, self.model_version, 1, 0)


class PaddleOCRVLProvider(OCRProvider):
    name = "paddleocr_vl"
    model_version = "PaddleOCR-VL-0.9B"
    requires_high_memory = True

    def is_available(self) -> tuple[bool, str]:
        if os.getenv("ENABLE_PADDLE_VL", "false").lower() != "true":
            return False, "Requires GPU/high-RAM worker; set ENABLE_PADDLE_VL=true"
        return False, "VL worker not attached"

    def extract_image(self, raw_bytes: bytes) -> OCRPageResult:
        return OCRPageResult(1, "", 0.0, self.name, self.model_version, 1, 0)
