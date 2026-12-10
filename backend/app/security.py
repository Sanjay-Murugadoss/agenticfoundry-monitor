import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import ActivityLog, User, WorkflowAccess

PBKDF2_ITERATIONS = 600_000
security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def create_access_token(user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "name": user.name,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.JWT_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token_user(token: str, db: Session) -> User:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account disabled or not found")
    return user


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def log_activity(
    db: Session,
    event_type: str,
    details: str,
    user: Optional[User] = None,
    ip_address: Optional[str] = None,
) -> None:
    entry = ActivityLog(
        user_id=user.id if user else None,
        user_name=user.name if user else None,
        user_email=user.email if user else None,
        event_type=event_type,
        details=details,
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()


def _default_operator(db: Session) -> User:
    user = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).order_by(User.id.asc()).first()
    if user:
        return user
    return User(
        id=1,
        name="Fleet Operator",
        email="operator@agenticfoundry.org",
        password_hash="",
        role="admin",
        is_active=True,
    )


def _auth_required() -> bool:
    return os.getenv("REQUIRE_AUTH", "false").lower() in ("1", "true", "yes")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    if credentials and credentials.scheme.lower() == "bearer":
        try:
            return decode_token_user(credentials.credentials, db)
        except HTTPException:
            if _auth_required():
                raise
    if _auth_required():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return _default_operator(db)


def get_stream_user(
    token: Optional[str] = Query(default=None),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    raw = credentials.credentials if credentials and credentials.scheme.lower() == "bearer" else token
    if raw:
        try:
            return decode_token_user(raw, db)
        except HTTPException:
            pass
    return _default_operator(db)


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user


def get_allowed_workflow_ids(user: User, db: Session) -> Optional[list[str]]:
    if user.role == "admin":
        return None
    rows = db.query(WorkflowAccess.workflow_id).filter(WorkflowAccess.user_id == user.id).all()
    return [r[0] for r in rows]


def assert_workflow_access(user: User, workflow_id: str, db: Session) -> None:
    allowed = get_allowed_workflow_ids(user, db)
    if allowed is not None and workflow_id not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied for this workflow")
