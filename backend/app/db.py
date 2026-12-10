from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import get_settings


def normalize_database_url(url: str) -> str:
    cleaned = (url or "").strip()
    if not cleaned:
        return "sqlite:///./n8n_monitor.db"
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://"):]
    if cleaned.startswith("postgresql://") and not cleaned.startswith("postgresql+psycopg://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://"):]
    return cleaned


settings = get_settings()
db_url = normalize_database_url(settings.DATABASE_URL)

connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
engine = create_engine(db_url, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
