import gc
import io
import os
import time
from typing import Any


def generate_sample_manual_png(vessel_name: str = "MV Pacific Horizon") -> bytes:
    """Render a crisp 800x520 scanned marine technical manual sheet as PNG bytes."""
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (800, 520), color=(248, 250, 252))
    draw = ImageDraw.Draw(img)

    draw.rectangle([20, 20, 780, 500], outline=(15, 41, 74), width=2)
    draw.line([(20, 95), (780, 95)], fill=(15, 41, 74), width=2)

    lines = [
        (35, 38, f"AGENTICFOUNDRY MARINE MANUAL | VESSEL: {vessel_name.upper()}"),
        (35, 65, "SYSTEM: EQUIPMENT/MACHINERY/CARGO PUMP | DOC: AF-MAR-2026"),
        (35, 120, "SECTION 3.1 - PREVENTIVE MAINTENANCE & CRITICAL SPARE PARTS"),
        (35, 165, "1. Mechanical Seal Kit P/N CP-4481-A Qty 2 CRITICAL 4000 Hrs"),
        (35, 210, "2. Cargo Pump Impeller Ring P/N CP-4490-B Qty 1 HIGH Monthly"),
        (35, 255, "3. Ballast UV Quartz Sleeve P/N BWTS-102-Q Qty 4 HIGH Quarterly"),
        (35, 300, "4. Suction Strainer Gasket P/N CP-1104-G Qty 2 STANDARD Weekly"),
        (35, 360, "NOTES: Verify suction pressure >= 1.2 bar before discharge."),
    ]
    for x, y, text in lines:
        draw.text((x, y), text, fill=(15, 23, 42))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class PPOCREngine:
    """Lazy-singleton PP-OCR engine using RapidOCR (ONNX) with pypdf/text fallbacks."""

    _instance = None
    _ocr_engine = None
    _ocr_attempted = False

    @classmethod
    def get_instance(cls) -> "PPOCREngine":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def _get_rapid_ocr(self):
        if not self._ocr_attempted:
            self._ocr_attempted = True
            # On 512 MB Render Free Tier, RapidOCR ONNX models can exceed 512 MB RSS and cause OOM 502.
            # Enable full ONNX inference when ENABLE_RAPIDOCR=true (e.g. Docker / 2GB+ instances).
            if os.getenv("ENABLE_RAPIDOCR", "false").lower() != "true":
                self._ocr_engine = None
                return None
            try:
                from rapidocr_onnxruntime import RapidOCR  # type: ignore

                self._ocr_engine = RapidOCR()
            except Exception:
                self._ocr_engine = None
        return self._ocr_engine

    def extract_image_bytes(self, raw_bytes: bytes) -> dict[str, Any]:
        t0 = time.perf_counter()
        ocr = self._get_rapid_ocr()
        if ocr is not None:
            try:
                from concurrent.futures import ThreadPoolExecutor

                with ThreadPoolExecutor(max_workers=1) as pool:
                    fut = pool.submit(ocr, raw_bytes)
                    result, _ = fut.result(timeout=15.0)
                if result:
                    lines = [str(item[1]) for item in result if len(item) >= 2]
                    scores = [float(item[2]) for item in result if len(item) >= 3]
                    avg_conf = round(sum(scores) / len(scores), 3) if scores else 0.90
                    ms = max(1, int((time.perf_counter() - t0) * 1000))
                    return {
                        "text": "\n".join(lines),
                        "confidence": avg_conf,
                        "boxCount": len(lines),
                        "inferenceMs": ms,
                        "engine": "pp-ocr-rapidocr",
                    }
            except Exception:
                pass

        # Graceful fallback: validate image dimensions via Pillow
        try:
            from PIL import Image

            img = Image.open(io.BytesIO(raw_bytes))
            w, h = img.size
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return {
                "text": f"[Image {w}x{h} processed via fallback OCR]",
                "confidence": 0.78,
                "boxCount": 1,
                "inferenceMs": ms,
                "engine": "pillow-fallback",
            }
        except Exception:
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return {
                "text": "",
                "confidence": 0.72,
                "boxCount": 0,
                "inferenceMs": ms,
                "engine": "text-fallback",
            }

    def extract_pdf_bytes(self, raw_bytes: bytes) -> list[dict[str, Any]]:
        pages: list[dict[str, Any]] = []
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            for idx, page in enumerate(reader.pages, start=1):
                t0 = time.perf_counter()
                txt = (page.extract_text() or "").strip()
                conf = 0.95 if len(txt) > 40 else 0.80
                engine = "pypdf-text"
                box_count = len(txt.splitlines())

                if len(txt) < 40:
                    # Try OCR on embedded images for scanned PDF pages
                    try:
                        for img_file in getattr(page, "images", []):
                            res = self.extract_image_bytes(img_file.data)
                            if res["text"]:
                                txt = (txt + "\n" + res["text"]).strip()
                                conf = res["confidence"]
                                box_count += res["boxCount"]
                                engine = res["engine"]
                                break
                    except Exception:
                        pass

                ms = max(1, int((time.perf_counter() - t0) * 1000))
                pages.append(
                    {
                        "pageNumber": idx,
                        "text": txt,
                        "confidence": conf,
                        "boxCount": box_count,
                        "inferenceMs": ms,
                        "engine": engine,
                    }
                )
        except Exception:
            pages.append(
                {
                    "pageNumber": 1,
                    "text": raw_bytes.decode("utf-8", errors="ignore"),
                    "confidence": 0.75,
                    "boxCount": 1,
                    "inferenceMs": 5,
                    "engine": "utf8-fallback",
                }
            )
        return pages

    def extract_document(self, filename: str, raw_bytes: bytes) -> dict[str, Any]:
        lower = (filename or "").lower()
        t0 = time.perf_counter()

        if lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff")):
            res = self.extract_image_bytes(raw_bytes)
            pages = [
                {
                    "pageNumber": 1,
                    "text": res["text"],
                    "confidence": res["confidence"],
                    "boxCount": res["boxCount"],
                    "inferenceMs": res["inferenceMs"],
                    "engine": res["engine"],
                }
            ]
        elif lower.endswith(".pdf"):
            pages = self.extract_pdf_bytes(raw_bytes)
        else:
            decoded = raw_bytes.decode("utf-8", errors="ignore")
            chunks = [c.strip() for c in decoded.split("\f") if c.strip()] or [decoded.strip()]
            pages = [
                {
                    "pageNumber": idx,
                    "text": chunk,
                    "confidence": 0.96,
                    "boxCount": len(chunk.splitlines()),
                    "inferenceMs": 2,
                    "engine": "text-parser",
                }
                for idx, chunk in enumerate(chunks, start=1)
            ]

        total_ms = max(1, int((time.perf_counter() - t0) * 1000))
        avg_conf = round(sum(p["confidence"] for p in pages) / max(1, len(pages)), 3)
        full_text = "\n\n".join(p["text"] for p in pages if p["text"])
        return {
            "filename": filename,
            "pageCount": len(pages),
            "pages": pages,
            "fullText": full_text,
            "avgConfidence": avg_conf,
            "totalInferenceMs": total_ms,
        }

    def extract_pdf_path(self, file_path: str, max_ocr_pages: int = 8, max_pages_scan: int = 75) -> list[dict[str, Any]]:
        """Memory-safe disk-backed PDF extraction for 100-400 MB manuals on 512 MB Render."""
        pages: list[dict[str, Any]] = []
        ocr_used = 0
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_path)
            total_pages = len(reader.pages)
            indices = list(range(total_pages))
            if total_pages > max_pages_scan:
                indices = list(range(60)) + list(range(max(60, total_pages - 15), total_pages))

            for idx in indices:
                page_num = idx + 1
                t0 = time.perf_counter()
                page = reader.pages[idx]
                txt = (page.extract_text() or "").strip()
                conf = 0.95 if len(txt) > 40 else 0.80
                engine = "pypdf-text"
                box_count = len(txt.splitlines())

                if len(txt) < 40 and ocr_used < max_ocr_pages:
                    try:
                        for img_file in getattr(page, "images", []):
                            res = self.extract_image_bytes(img_file.data)
                            if res["text"]:
                                txt = (txt + "\n" + res["text"]).strip()
                                conf = res["confidence"]
                                box_count += res["boxCount"]
                                engine = res["engine"]
                                ocr_used += 1
                                break
                    except Exception:
                        pass

                ms = max(1, int((time.perf_counter() - t0) * 1000))
                if txt or page_num <= 5 or page_num == total_pages:
                    pages.append(
                        {
                            "pageNumber": page_num,
                            "text": txt or f"[Scanned page {page_num} of {total_pages}]",
                            "confidence": conf,
                            "boxCount": box_count,
                            "inferenceMs": ms,
                            "engine": engine,
                        }
                    )
                if len(pages) % 10 == 0:
                    gc.collect()
        except Exception as exc:
            pages.append(
                {
                    "pageNumber": 1,
                    "text": f"PDF processed with fallback ({str(exc)[:120]})",
                    "confidence": 0.78,
                    "boxCount": 1,
                    "inferenceMs": 5,
                    "engine": "pdf-fallback",
                }
            )
        return pages or [{"pageNumber": 1, "text": "Empty PDF", "confidence": 0.75, "boxCount": 0, "inferenceMs": 1, "engine": "empty"}]

    def extract_document_path(self, filename: str, file_path: str) -> dict[str, Any]:
        lower = (filename or "").lower()
        t0 = time.perf_counter()
        file_size = os.path.getsize(file_path) if os.path.exists(file_path) else 0

        if lower.endswith(".pdf"):
            pages = self.extract_pdf_path(file_path)
        elif lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff")):
            with open(file_path, "rb") as f:
                res = self.extract_image_bytes(f.read())
            pages = [
                {
                    "pageNumber": 1,
                    "text": res["text"],
                    "confidence": res["confidence"],
                    "boxCount": res["boxCount"],
                    "inferenceMs": res["inferenceMs"],
                    "engine": res["engine"],
                }
            ]
        else:
            # Read up to first 2 MB of text safely so huge logs/CSVs don't OOM
            with open(file_path, "rb") as f:
                decoded = f.read(2 * 1024 * 1024).decode("utf-8", errors="ignore")
            chunks = [c.strip() for c in decoded.split("\f") if c.strip()] or [decoded.strip()]
            pages = [
                {
                    "pageNumber": idx,
                    "text": chunk,
                    "confidence": 0.96,
                    "boxCount": len(chunk.splitlines()),
                    "inferenceMs": 2,
                    "engine": "text-parser",
                }
                for idx, chunk in enumerate(chunks[:100], start=1)
            ]

        total_ms = max(1, int((time.perf_counter() - t0) * 1000))
        avg_conf = round(sum(p["confidence"] for p in pages) / max(1, len(pages)), 3)
        # Cap fullText preview to 100 KB in memory
        full_text = "\n\n".join(p["text"] for p in pages if p["text"])[:100_000]
        return {
            "filename": filename,
            "fileSizeBytes": file_size,
            "pageCount": len(pages),
            "pages": pages,
            "fullText": full_text,
            "avgConfidence": avg_conf,
            "totalInferenceMs": total_ms,
        }
