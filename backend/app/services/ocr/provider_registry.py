from app.services.ocr.base import OCRProvider
from app.services.ocr.mistral_provider import MistralOCRProvider
from app.services.ocr.rapidocr_provider import PaddleOCRV6Provider, PaddleOCRVLProvider, RapidOCRProvider

_PROVIDERS: dict[str, OCRProvider] = {
    "rapidocr": RapidOCRProvider(),
    "ppocr_v6_medium": PaddleOCRV6Provider(),
    "paddleocr_vl": PaddleOCRVLProvider(),
    "mistral_ocr": MistralOCRProvider(),
}


def get_ocr_provider(name: str = "rapidocr") -> OCRProvider:
    return _PROVIDERS.get(name, _PROVIDERS["rapidocr"])


def list_ocr_providers() -> list[dict]:
    out = []
    for key, prov in _PROVIDERS.items():
        avail, msg = prov.is_available()
        out.append(
            {
                "id": key,
                "modelVersion": prov.model_version,
                "available": avail,
                "requiresHighMemory": prov.requires_high_memory,
                "statusMessage": msg,
            }
        )
    return out
