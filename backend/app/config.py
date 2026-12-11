import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str = "sqlite:///./n8n_monitor.db"
    JWT_SECRET: str = "dev-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_HOURS: int = 24
    FRONTEND_URL: str = "http://localhost:5173"

    N8N_BASE_URL: str = "https://sanjayagenticfoundry.app.n8n.cloud"
    N8N_API_KEY: str = ""
    N8N_TICKET_WEBHOOK_URL: str = "https://sanjayagenticfoundry.app.n8n.cloud/webhook/smart-support-ticket"
    N8N_WEBHOOK_SECRET: str = ""

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_ENABLED: bool = False
    GEMINI_DAILY_BUDGET_USD: float = 1.00
    GEMINI_MAX_OUTPUT_TOKENS: int = 2048
    GEMINI_MAX_CONCURRENT_REQUESTS: int = 2
    GEMINI_INPUT_PRICE_PER_1M: float = 0.10
    GEMINI_OUTPUT_PRICE_PER_1M: float = 0.40


_UNCONFIGURED_KEYS = {"", "none", "null", "disabled"}


def is_api_key_configured(raw: str | None) -> bool:
    return (raw or "").strip().lower() not in _UNCONFIGURED_KEYS


@lru_cache
def get_settings() -> Settings:
    return Settings()


def parse_cors_origins(raw_origins: str) -> list[str]:
    origins: list[str] = [
        "https://agenticfoundry-frontend.onrender.com",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    for item in (raw_origins or "").split(","):
        cleaned = item.strip().rstrip("/")
        if not cleaned:
            continue
        if not cleaned.startswith("http://") and not cleaned.startswith("https://"):
            cleaned = f"https://{cleaned}"
        if cleaned not in origins:
            origins.append(cleaned)
    return origins
