import csv
import gc
import os
import re
import time
from typing import Any

from app.services.ocr.provider_registry import get_ocr_provider

SPLIT_THRESHOLD_BYTES = 50 * 1024 * 1024  # 50 MB RAM-safe slice limit


def _extract_pdf_fallback_text(file_path: str) -> str:
    """Recover readable text fragments from a non-standard/corrupted PDF without crashing."""
    try:
        with open(file_path, "rb") as f:
            raw = f.read(2 * 1024 * 1024)
        # Prefer text literals inside (...) first, then general printable ASCII runs
        paren_runs = re.findall(rb"\(([A-Za-z0-9\s\.,;:/\-]{6,})\)", raw)
        runs = paren_runs or re.findall(rb"[A-Za-z0-9][A-Za-z0-9\s\.,;:/\-]{4,}", raw)
        filtered = []
        for r in runs:
            s = r.decode("ascii", errors="ignore").strip()
            if s and not s.startswith(("PDF-", "endobj", "endstream", "xref", "trailer", "startxref", "FlateDecode")):
                filtered.append(s)
        return "\n".join(filtered[:250]).strip()
    except Exception:
        return ""


def extract_native_document(
    filename: str,
    file_path: str,
    max_pages_scan: int = 75,
) -> tuple[list[dict[str, Any]], str]:
    """Format-specific native parser for PDF, DOCX, XLSX, CSV, and plain text."""
    lower = (filename or "").lower()
    pages: list[dict[str, Any]] = []

    if lower.endswith(".pdf"):
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_path, strict=False)
            total_pages = len(reader.pages)
            indices = list(range(total_pages))
            if total_pages > max_pages_scan:
                indices = list(range(60)) + list(range(max(60, total_pages - 15), total_pages))

            ocr_provider = get_ocr_provider("rapidocr")
            for idx in indices:
                t0 = time.perf_counter()
                page = reader.pages[idx]
                try:
                    txt = (page.extract_text() or "").strip()
                except Exception:
                    txt = ""

                engine = "native-pdf-pypdf"
                conf = 0.97 if len(txt) >= 40 else 0.70

                # If page has little/no digital text, attempt embedded image OCR safely
                if len(txt) < 40:
                    try:
                        imgs = list(getattr(page, "images", []) or [])
                        if imgs:
                            ocr_res = ocr_provider.extract_image(imgs[0].data)
                            if ocr_res.text and len(ocr_res.text.strip()) > len(txt):
                                txt = ocr_res.text.strip()
                                conf = ocr_res.confidence
                                engine = f"pdf-{ocr_res.ocr_provider}"
                    except Exception:
                        pass

                if not txt:
                    txt = f"[Scanned PDF Page {idx + 1} of {filename} — no selectable text layer detected]"
                    conf = 0.65

                ms = max(1, int((time.perf_counter() - t0) * 1000))
                pages.append(
                    {
                        "page": idx + 1,
                        "pageNumber": idx + 1,
                        "text": txt,
                        "confidence": conf,
                        "needsOcr": len(txt) < 40,
                        "box_count": len(txt.splitlines()),
                        "boxCount": len(txt.splitlines()),
                        "inferenceMs": ms,
                        "engine": engine,
                    }
                )
                if len(pages) % 10 == 0:
                    gc.collect()
            if pages:
                return pages, "native_pdf"
        except Exception as exc:
            recovered = _extract_pdf_fallback_text(file_path)
            msg = recovered or (
                f"[PDF '{filename}' could not be parsed with standard xref ({str(exc)[:120]}). "
                "Fallback stream extraction applied.]"
            )
            return [
                {
                    "page": 1,
                    "pageNumber": 1,
                    "text": msg,
                    "confidence": 0.68,
                    "needsOcr": True,
                    "box_count": len(msg.splitlines()),
                    "boxCount": len(msg.splitlines()),
                    "inferenceMs": 5,
                    "engine": "pdf-recovery-fallback",
                }
            ], "pdf_recovery_fallback"

    if lower.endswith(".csv"):
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            rows = list(csv.reader(f))
        text = "\n".join(", ".join(r) for r in rows[:500])
        return [
            {
                "page": 1,
                "pageNumber": 1,
                "text": text,
                "confidence": 0.99,
                "needsOcr": False,
                "box_count": len(rows),
                "boxCount": len(rows),
                "inferenceMs": 2,
                "engine": "native-csv",
            }
        ], "native_csv"

    if lower.endswith(".docx"):
        try:
            import docx  # type: ignore

            doc = docx.Document(file_path)
            text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
            return [
                {
                    "page": 1,
                    "pageNumber": 1,
                    "text": text,
                    "confidence": 0.99,
                    "needsOcr": False,
                    "box_count": len(doc.paragraphs),
                    "boxCount": len(doc.paragraphs),
                    "inferenceMs": 5,
                    "engine": "native-docx",
                }
            ], "native_docx"
        except Exception:
            pass

    if lower.endswith(".xlsx"):
        try:
            import openpyxl  # type: ignore

            wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
            out_pages = []
            for idx, sheet in enumerate(wb.worksheets, start=1):
                lines = [", ".join(str(c or "") for c in row) for row in sheet.iter_rows(values_only=True, max_row=200)]
                out_pages.append(
                    {
                        "page": idx,
                        "pageNumber": idx,
                        "text": "\n".join(lines),
                        "confidence": 0.99,
                        "needsOcr": False,
                        "box_count": len(lines),
                        "boxCount": len(lines),
                        "inferenceMs": 5,
                        "engine": "native-xlsx",
                    }
                )
            return (
                out_pages
                or [
                    {
                        "page": 1,
                        "pageNumber": 1,
                        "text": "",
                        "confidence": 0.8,
                        "needsOcr": False,
                        "box_count": 0,
                        "boxCount": 0,
                        "inferenceMs": 1,
                        "engine": "native-xlsx",
                    }
                ],
                "native_xlsx",
            )
        except Exception:
            pass

    # Fallback: plain text / markdown / unknown text (50 MB slice streaming for large files)
    file_size = os.path.getsize(file_path) if os.path.exists(file_path) else 0
    pages = []
    if file_size > SPLIT_THRESHOLD_BYTES:
        with open(file_path, "rb") as f:
            slice_idx = 0
            while len(pages) < 100:
                raw_slice = f.read(SPLIT_THRESHOLD_BYTES)
                if not raw_slice:
                    break
                slice_idx += 1
                decoded = raw_slice[: 2 * 1024 * 1024].decode("utf-8", errors="ignore").strip()
                if decoded:
                    pages.append(
                        {
                            "page": slice_idx,
                            "pageNumber": slice_idx,
                            "text": decoded,
                            "confidence": 0.96,
                            "needsOcr": False,
                            "box_count": len(decoded.splitlines()),
                            "boxCount": len(decoded.splitlines()),
                            "inferenceMs": 3,
                            "engine": "structured-text-50mb-split",
                        }
                    )
                del raw_slice
                gc.collect()
    else:
        with open(file_path, "rb") as f:
            decoded = f.read(2 * 1024 * 1024).decode("utf-8", errors="ignore")
        chunks = [c.strip() for c in decoded.split("\f") if c.strip()] or [decoded.strip()]
        pages = [
            {
                "page": idx,
                "pageNumber": idx,
                "text": chunk,
                "confidence": 0.98,
                "needsOcr": False,
                "box_count": len(chunk.splitlines()),
                "boxCount": len(chunk.splitlines()),
                "inferenceMs": 2,
                "engine": "structured-text",
            }
            for idx, chunk in enumerate(chunks[:100], start=1)
        ]
    return pages, "structured_text"
