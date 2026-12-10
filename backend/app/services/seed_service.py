import os
from sqlalchemy.orm import Session
from app.config import get_settings, is_api_key_configured
from app.models import AppSetting, ModelPricing, User, Workflow
from app.security import hash_password


DEFAULT_MODELS = [
    ("gpt-6-luna", 0.10, 0.50, False),
    ("gpt-4o-mini", 0.15, 0.60, True),
    ("gpt-4o", 2.50, 10.00, False),
    ("claude-3.5-sonnet", 3.00, 15.00, False),
    ("gemini-2.5-pro", 1.25, 10.00, False),
]


def ensure_seeded(db: Session) -> None:
    cfg = get_settings()

    setting = db.query(AppSetting).filter(AppSetting.id == 1).first()
    if not setting:
        setting = AppSetting(
            id=1,
            n8n_base_url=cfg.N8N_BASE_URL,
            n8n_api_key=cfg.N8N_API_KEY,
            n8n_webhook_url=cfg.N8N_TICKET_WEBHOOK_URL,
            n8n_webhook_secret=cfg.N8N_WEBHOOK_SECRET,
        )
        db.add(setting)
    else:
        if not setting.n8n_base_url and cfg.N8N_BASE_URL:
            setting.n8n_base_url = cfg.N8N_BASE_URL
        if not setting.n8n_api_key and cfg.N8N_API_KEY:
            setting.n8n_api_key = cfg.N8N_API_KEY
        if not setting.n8n_webhook_url and cfg.N8N_TICKET_WEBHOOK_URL:
            setting.n8n_webhook_url = cfg.N8N_TICKET_WEBHOOK_URL
        if not setting.n8n_webhook_secret and cfg.N8N_WEBHOOK_SECRET:
            setting.n8n_webhook_secret = cfg.N8N_WEBHOOK_SECRET

    admin_email = (os.getenv("ADMIN_EMAIL") or "admin@example.com").lower().strip()
    admin_password = os.getenv("ADMIN_PASSWORD") or "admin123"
    admin_user = db.query(User).filter(User.email == admin_email).first()
    if not admin_user:
        db.add(
            User(
                name="Admin",
                email=admin_email,
                password_hash=hash_password(admin_password),
                role="admin",
                is_active=True,
            )
        )
    else:
        admin_user.role = "admin"
        admin_user.is_active = True
        if not admin_user.password_hash or not admin_user.password_hash.startswith("pbkdf2_sha256$"):
            admin_user.password_hash = hash_password(admin_password)
    db.commit()

    for name, p_price, c_price, is_def in DEFAULT_MODELS:
        if not db.query(ModelPricing).filter(ModelPricing.model_name == name).first():
            db.add(
                ModelPricing(
                    model_name=name,
                    prompt_price_per_1m=p_price,
                    completion_price_per_1m=c_price,
                    is_default=is_def,
                )
            )

    if not is_api_key_configured(setting.n8n_api_key) and not db.query(Workflow).filter(Workflow.id == "ijcMebTqkAFHkzd9").first():
        db.add(
            Workflow(
                id="ijcMebTqkAFHkzd9",
                name="AgenticFoundry - Smart Support & Automation",
                active=True,
                webhook_path="smart-support-ticket",
                is_default=True,
            )
        )

    db.commit()
