import base64
import os
import time
import httpx
from app.services.ocr.base import OCRPageResult, OCRProvider


class MistralOCRProvider(OCRProvider):
    name = "mistral_ocr"
    model_version = "mistral-ocr-latest"
    requires_high_memory = False

    def is_available(self) -> tuple[bool, str]:
        key = os.getenv("MISTRAL_API_KEY", "").strip()
        if not key:
            return False, "MISTRAL_API_KEY not configured"
        return True, "Mistral Cloud OCR ready"

    def extract_image(self, raw_bytes: bytes) -> OCRPageResult:
        t0 = time.perf_counter()
        key = os.getenv("MISTRAL_API_KEY", "").strip()
        if not key:
            return OCRPageResult(1, "", 0.0, self.name, self.model_version, 1, 0)
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        try:
            resp = httpx.post(
                "https://api.mistral.ai/v1/ocr",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json={"model": self.model_version, "document": {"type": "image_url", "image_url": f"data:image/png;base64,{b64}"}},
                timeout=30.0,
            )
            resp.raise_for_status()
            data = resp.json()
            pages = data.get("pages") or []
            txt = "\n".join(p.get("markdown", "") for p in pages)
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return OCRPageResult(1, txt, 0.94, self.name, self.model_version, ms, len(txt.splitlines()))
        except Exception:
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return OCRPageResult(1, "", 0.0, self.name, self.model_version, ms, 0)
