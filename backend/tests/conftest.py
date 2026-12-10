import os
import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_monitor.db"
os.environ["JWT_SECRET"] = "test-secret-key-at-least-32-bytes-long!!"

from app.db import Base, SessionLocal, engine
from app.main import app
from app.services.seed_service import ensure_seeded


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_seeded(db)
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def login_token(client: TestClient, email: str = "admin@example.com", password: str = "admin123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]
