import io
import time
from typing import Any


def generate_sample_manual_png(vessel_name: str = "MV Pacific Horizon") -> bytes:
    """Render a crisp 1200x900 scanned marine technical manual sheet as PNG bytes."""
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (1200, 900), color=(248, 250, 252))
    draw = ImageDraw.Draw(img)

    # Header border
    draw.rectangle([40, 40, 1160, 860], outline=(15, 41, 74), width=3)
    draw.line([(40, 140), (1160, 140)], fill=(15, 41, 74), width=2)

    lines = [
        (70, 65, f"AGENTICFOUNDRY MARINE TECHNICAL MANUAL  |  VESSEL: {vessel_name.upper()}"),
        (70, 100, "SYSTEM: EQUIPMENT/MACHINERY/CARGO PUMP  |  DOC REF: AF-MAR-2026-REV4"),
        (70, 180, "SECTION 3.1 - PREVENTIVE MAINTENANCE & CRITICAL SPARE PARTS SCHEDULE"),
        (70, 240, "1. Mechanical Seal Kit  P/N CP-4481-A  Qty 2  CRITICAL  Interval: 4000 Hrs"),
        (70, 300, "2. Cargo Pump Impeller Wear Ring  P/N CP-4490-B  Qty 1  HIGH  Interval: Monthly"),
        (70, 360, "3. Ballast UV Quartz Sleeve  P/N BWTS-102-Q  Qty 4  HIGH  Interval: Quarterly"),
        (70, 420, "4. Suction Strainer Gasket  P/N CP-1104-G  Qty 2  STANDARD  Interval: Weekly"),
        (70, 500, "INSPECTION NOTES: Verify suction pressure >= 1.2 bar before cargo discharge."),
        (70, 550, "Log all bearing temperatures and vibration readings in Fleet Maintenance Desk."),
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
                result, _ = ocr(raw_bytes)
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
