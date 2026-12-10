from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.schemas import CreateUserRequest, ResetPasswordRequest, UpdateUserRequest
from app.security import get_client_ip, hash_password, log_activity, require_admin

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("")
def list_users(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


@router.post("", status_code=201)
def create_user(
    body: CreateUserRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    email = body.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Email already exists")
    role = body.role if body.role in ("admin", "user") else "user"
    u = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password), role=role, is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    log_activity(db, "admin_change", f"Created user {u.email} ({u.role})", user=admin, ip_address=get_client_ip(request))
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "is_active": u.is_active}


@router.patch("/{user_id}")
def update_user(
    user_id: int,
    body: UpdateUserRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    if u.id == admin.id:
        if body.is_active is False:
            raise HTTPException(status_code=400, detail="Cannot disable your own account")
        if body.role and body.role != "admin":
            raise HTTPException(status_code=400, detail="Cannot demote your own account")

    if body.name is not None:
        u.name = body.name.strip()
    if body.role in ("admin", "user"):
        u.role = body.role
    if body.is_active is not None:
        u.is_active = body.is_active
    db.commit()
    log_activity(db, "admin_change", f"Updated user {u.email}", user=admin, ip_address=get_client_ip(request))
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "is_active": u.is_active}


@router.post("/{user_id}/reset-password")
def reset_user_password(
    user_id: int,
    body: ResetPasswordRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    u.password_hash = hash_password(body.password)
    db.commit()
    log_activity(db, "admin_change", f"Reset password for {u.email}", user=admin, ip_address=get_client_ip(request))
    return {"ok": True}
