from typing import Any, Optional
from pydantic import AliasChoices, BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class CreateUserRequest(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str = "user"


class UpdateUserRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None


class ResetPasswordRequest(BaseModel):
    password: str


class UpdateAccessRequest(BaseModel):
    user_ids: list[int]
    is_default: Optional[bool] = None


class RunWorkflowRequest(BaseModel):
    workflow_id: Optional[str] = Field(default=None, validation_alias=AliasChoices("workflow_id", "workflowId"))
    mode: str = "direct"
    payload: dict[str, Any] = {}


class CreatePresetRequest(BaseModel):
    workflow_id: Optional[str] = None
    name: str
    mode: str = "ticket"
    payload: dict[str, Any] = {}


class AlertActionRequest(BaseModel):
    action: str  # acknowledge | resolve


class ReviewExecutionRequest(BaseModel):
    status: str  # approved | rejected | pending
    reviewerNotes: Optional[str] = None


class ModelPricingRequest(BaseModel):
    model_name: str
    prompt_price_per_1m: float
    completion_price_per_1m: float
    is_default: bool = False


class UpdateSettingsRequest(BaseModel):
    n8n_base_url: Optional[str] = None
    n8n_api_key: Optional[str] = None
    n8n_webhook_url: Optional[str] = None
    n8n_webhook_secret: Optional[str] = None
    default_workflow_id: Optional[str] = None
    timezone: Optional[str] = None
    currency: Optional[str] = None
    usd_to_inr_rate: Optional[float] = None
    refresh_interval_sec: Optional[int] = None
    sync_interval_sec: Optional[int] = None
    daily_budget_usd: Optional[float] = None
    monthly_budget_usd: Optional[float] = None
    spike_multiplier: Optional[float] = None
    failure_burst_threshold: Optional[int] = None
    alert_webhook_url: Optional[str] = None
    orchestrator_mode: Optional[str] = None
    ticketing_target: Optional[str] = None
    storage_source: Optional[str] = None
    scheduler_enabled: Optional[bool] = None
    scheduler_interval_min: Optional[int] = None
