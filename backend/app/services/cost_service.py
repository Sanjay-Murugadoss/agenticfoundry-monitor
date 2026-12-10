from sqlalchemy.orm import Session
from app.models import ModelPricing


def get_model_pricing(db: Session, model_name: str | None = None) -> tuple[str, float, float]:
    if model_name:
        row = db.query(ModelPricing).filter(ModelPricing.model_name == model_name).first()
        if row:
            return row.model_name, row.prompt_price_per_1m, row.completion_price_per_1m
    default_row = db.query(ModelPricing).filter(ModelPricing.is_default.is_(True)).first()
    if default_row:
        return default_row.model_name, default_row.prompt_price_per_1m, default_row.completion_price_per_1m
    return "gpt-4o-mini", 0.15, 0.60


def calculate_cost_usd(
    prompt_tokens: int,
    completion_tokens: int,
    prompt_price_per_1m: float,
    completion_price_per_1m: float,
) -> float:
    cost = (prompt_tokens / 1_000_000.0) * prompt_price_per_1m + (
        completion_tokens / 1_000_000.0
    ) * completion_price_per_1m
    return round(cost, 6)
