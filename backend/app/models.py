from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from app.db import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="user")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    workflow_access = relationship("WorkflowAccess", back_populates="user", cascade="all, delete-orphan")


class Workflow(Base):
    __tablename__ = "workflows"

    id = Column(String(100), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    active = Column(Boolean, nullable=False, default=False)
    webhook_path = Column(String(255), nullable=True)
    is_default = Column(Boolean, nullable=False, default=False)
    raw_json = Column(Text, nullable=True)
    synced_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    executions = relationship("Execution", back_populates="workflow", cascade="all, delete-orphan")
    access_rules = relationship("WorkflowAccess", back_populates="workflow", cascade="all, delete-orphan")


class WorkflowAccess(Base):
    __tablename__ = "workflow_access"
    __table_args__ = (UniqueConstraint("workflow_id", "user_id", name="uq_workflow_user"),)

    id = Column(Integer, primary_key=True, index=True)
    workflow_id = Column(String(100), ForeignKey("workflows.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    user = relationship("User", back_populates="workflow_access")
    workflow = relationship("Workflow", back_populates="access_rules")


class Execution(Base):
    __tablename__ = "executions"

    id = Column(String(100), primary_key=True, index=True)
    workflow_id = Column(String(100), ForeignKey("workflows.id", ondelete="CASCADE"), index=True, nullable=False)
    workflow_name = Column(String(255), nullable=True)
    status = Column(String(30), index=True, nullable=False, default="running")
    mode = Column(String(50), nullable=True, default="webhook")
    started_at = Column(DateTime(timezone=True), index=True, nullable=True)
    stopped_at = Column(DateTime(timezone=True), nullable=True)
    duration_ms = Column(Integer, nullable=False, default=0)

    prompt_tokens = Column(Integer, nullable=False, default=0)
    completion_tokens = Column(Integer, nullable=False, default=0)
    total_tokens = Column(Integer, nullable=False, default=0)
    estimated_cost_usd = Column(Float, nullable=False, default=0.0)
    model_name = Column(String(120), nullable=True)

    triggered_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    triggered_by_name = Column(String(120), nullable=True)

    input_payload_json = Column(Text, nullable=True)
    final_output_json = Column(Text, nullable=True)
    node_timeline_json = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)

    is_anomaly = Column(Boolean, nullable=False, default=False)
    anomaly_reason = Column(String(255), nullable=True)
    review_status = Column(String(30), nullable=True)  # pending | approved | rejected
    reviewer_notes = Column(Text, nullable=True)
    has_full_data = Column(Boolean, nullable=False, default=False)
    synced_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    workflow = relationship("Workflow", back_populates="executions")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    alert_type = Column(String(50), nullable=False)  # duration_spike | failure_burst | budget_warning
    severity = Column(String(20), nullable=False, default="warning")  # warning | critical
    workflow_id = Column(String(100), nullable=True)
    execution_id = Column(String(100), nullable=True)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="open")  # open | acknowledged | resolved
    created_at = Column(DateTime(timezone=True), index=True, default=utcnow, nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)


class RunPreset(Base):
    __tablename__ = "run_presets"

    id = Column(Integer, primary_key=True, index=True)
    workflow_id = Column(String(100), index=True, nullable=True)
    name = Column(String(120), nullable=False)
    mode = Column(String(20), nullable=False, default="ticket")  # direct | ticket | json
    payload_json = Column(Text, nullable=False, default="{}")
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ModelPricing(Base):
    __tablename__ = "model_pricing"

    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String(120), unique=True, nullable=False)
    prompt_price_per_1m = Column(Float, nullable=False, default=0.15)
    completion_price_per_1m = Column(Float, nullable=False, default=0.60)
    is_default = Column(Boolean, nullable=False, default=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    user_name = Column(String(120), nullable=True)
    user_email = Column(String(255), nullable=True)
    event_type = Column(String(50), index=True, nullable=False)
    details = Column(Text, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), index=True, default=utcnow, nullable=False)


class AppSetting(Base):
    __tablename__ = "app_settings"

    id = Column(Integer, primary_key=True, default=1)
    n8n_base_url = Column(String(500), nullable=False, default="https://sanjayagenticfoundry.app.n8n.cloud")
    n8n_api_key = Column(String(500), nullable=False, default="")
    n8n_webhook_url = Column(String(500), nullable=False, default="https://sanjayagenticfoundry.app.n8n.cloud/webhook/smart-support-ticket")
    n8n_webhook_secret = Column(String(500), nullable=False, default="")
    default_workflow_id = Column(String(100), nullable=True)
    timezone = Column(String(64), nullable=False, default="UTC")
    currency = Column(String(10), nullable=False, default="USD")
    usd_to_inr_rate = Column(Float, nullable=False, default=84.5)
    refresh_interval_sec = Column(Integer, nullable=False, default=30)
    sync_interval_sec = Column(Integer, nullable=False, default=60)
    daily_budget_usd = Column(Float, nullable=False, default=5.0)
    monthly_budget_usd = Column(Float, nullable=False, default=50.0)
    spike_multiplier = Column(Float, nullable=False, default=2.0)
    failure_burst_threshold = Column(Integer, nullable=False, default=3)
    alert_webhook_url = Column(String(500), nullable=False, default="")
    last_sync_at = Column(DateTime(timezone=True), nullable=True)
    last_sync_status = Column(String(30), nullable=True)
    last_sync_error = Column(Text, nullable=True)
    sync_history_json = Column(Text, nullable=True, default="[]")
    orchestrator_mode = Column(String(30), nullable=False, default="native_render")  # native_render | n8n_later
    ticketing_target = Column(String(60), nullable=False, default="Built-in Marine Desk")
    storage_source = Column(String(60), nullable=False, default="Upload / Local")
    scheduler_enabled = Column(Boolean, nullable=False, default=True)
    scheduler_interval_min = Column(Integer, nullable=False, default=15)
    last_scheduler_run_at = Column(DateTime(timezone=True), nullable=True)
    next_scheduler_run_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class SparePart(Base):
    __tablename__ = "spare_parts"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="CASCADE"), index=True, nullable=True)
    vessel_name = Column(String(160), nullable=False, default="MV Pacific Horizon")
    part_number = Column(String(100), index=True, nullable=False)
    part_name = Column(String(255), nullable=False)
    equipment_system = Column(String(180), index=True, nullable=False)
    quantity_required = Column(Integer, nullable=False, default=1)
    criticality = Column(String(20), nullable=False, default="STANDARD")  # CRITICAL | HIGH | STANDARD
    manual_page = Column(Integer, nullable=False, default=1)
    confidence = Column(Float, nullable=False, default=0.92)
    review_status = Column(String(30), nullable=False, default="approved")  # approved | pending | rejected
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MaintenanceJob(Base):
    __tablename__ = "maintenance_jobs"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="CASCADE"), index=True, nullable=True)
    vessel_name = Column(String(160), nullable=False, default="MV Pacific Horizon")
    job_code = Column(String(80), index=True, nullable=False)
    job_title = Column(String(255), nullable=False)
    equipment_system = Column(String(180), index=True, nullable=False)
    frequency = Column(String(40), index=True, nullable=False, default="Monthly")
    estimated_hours = Column(Float, nullable=False, default=2.0)
    assigned_engineer = Column(String(80), index=True, nullable=False, default="Priya")
    ticketing_target = Column(String(60), nullable=False, default="Built-in Marine Desk")
    ticket_id = Column(String(80), nullable=True)
    status = Column(String(40), index=True, nullable=False, default="Scheduled")  # Scheduled | Ticket Dispatched | In Progress | Completed
    manual_page = Column(Integer, nullable=False, default=1)
    confidence = Column(Float, nullable=False, default=0.91)
    review_status = Column(String(30), nullable=False, default="approved")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="CASCADE"), index=True, nullable=True)
    vessel_name = Column(String(160), index=True, nullable=False)
    manual_name = Column(String(255), nullable=False)
    page_number = Column(Integer, nullable=False, default=1)
    equipment_system = Column(String(180), nullable=False, default="EQUIPMENT/GENERAL")
    content = Column(Text, nullable=False)
    keywords = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Vessel(Base):
    __tablename__ = "vessels"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), unique=True, index=True, nullable=False)
    imo_number = Column(String(32), index=True, nullable=True)
    vessel_type = Column(String(80), nullable=False, default="Bulk Carrier")
    flag_state = Column(String(80), nullable=False, default="Marshall Islands")
    fleet_group = Column(String(80), nullable=False, default="Pacific Fleet")
    workflow_id = Column(String(100), nullable=True)
    readiness_score = Column(Float, nullable=False, default=94.0)
    status = Column(String(30), nullable=False, default="active")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class DocumentRecord(Base):
    __tablename__ = "document_records"

    id = Column(String(64), primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="SET NULL"), index=True, nullable=True)
    vessel_name = Column(String(160), index=True, nullable=False, default="MV Pacific Horizon")
    filename = Column(String(255), nullable=False)
    doc_format = Column(String(30), nullable=False, default="pdf")
    source_connector = Column(String(60), nullable=False, default="Manual Upload")
    size_bytes = Column(Integer, nullable=False, default=0)
    page_count = Column(Integer, nullable=False, default=1)
    ocr_provider = Column(String(60), nullable=False, default="native-pdf")
    ocr_model_version = Column(String(60), nullable=False, default="pypdf-v1")
    avg_confidence = Column(Float, nullable=False, default=0.90)
    verification_status = Column(String(30), nullable=False, default="VERIFIED")  # VERIFIED | NEEDS_REVIEW | REJECTED
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class OCRJob(Base):
    __tablename__ = "ocr_jobs"

    id = Column(String(64), primary_key=True, index=True)
    execution_id = Column(String(100), index=True, nullable=True)
    document_id = Column(String(64), index=True, nullable=True)
    filename = Column(String(255), nullable=False)
    vessel_name = Column(String(160), nullable=False, default="MV Pacific Horizon")
    provider_name = Column(String(60), nullable=False, default="auto")
    status = Column(String(30), index=True, nullable=False, default="queued")  # queued | processing | completed | failed | cancelled
    progress_pct = Column(Integer, nullable=False, default=0)
    pages_processed = Column(Integer, nullable=False, default=0)
    total_pages = Column(Integer, nullable=False, default=1)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class IntegrationConfig(Base):
    __tablename__ = "integration_configs"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(60), unique=True, index=True, nullable=False)
    name = Column(String(120), nullable=False)
    category = Column(String(40), nullable=False)  # ocr | storage | ticketing | orchestrator
    enabled = Column(Boolean, nullable=False, default=False)
    status = Column(String(40), nullable=False, default="not_configured")  # active | standby | not_configured | error
    endpoint_url = Column(String(500), nullable=True)
    config_summary = Column(String(255), nullable=True)
    last_checked_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class UsageCostRecord(Base):
    __tablename__ = "usage_cost_records"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="CASCADE"), index=True, nullable=False)
    vessel_name = Column(String(160), nullable=False, default="MV Pacific Horizon")
    model_name = Column(String(60), nullable=False, default="gpt-6-luna")
    ocr_provider = Column(String(60), nullable=False, default="native-pdf")
    pages_processed = Column(Integer, nullable=False, default=1)
    prompt_tokens = Column(Integer, nullable=False, default=0)
    completion_tokens = Column(Integer, nullable=False, default=0)
    llm_cost_usd = Column(Float, nullable=False, default=0.0)
    baseline_cost_usd = Column(Float, nullable=False, default=0.0)
    savings_usd = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ExtractedFieldRecord(Base):
    __tablename__ = "extracted_field_records"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(String(100), ForeignKey("executions.id", ondelete="CASCADE"), index=True, nullable=False)
    entity_type = Column(String(40), nullable=False, default="spare_part")  # spare_part | maintenance_job
    field_name = Column(String(80), nullable=False)
    field_value = Column(Text, nullable=False)
    normalized_value = Column(Text, nullable=False)
    ocr_provider = Column(String(60), nullable=False, default="native-pdf")
    ocr_model_version = Column(String(60), nullable=False, default="pypdf-v1")
    confidence = Column(Float, nullable=False, default=0.90)
    verification_status = Column(String(30), nullable=False, default="VERIFIED")  # VERIFIED | NEEDS_REVIEW | REJECTED
    review_status = Column(String(30), nullable=False, default="approved")  # approved | pending | rejected
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Equipment(Base):
    __tablename__ = "equipment"

    id = Column(Integer, primary_key=True, index=True)
    vessel_name = Column(String(160), index=True, nullable=False, default="MV Pacific Horizon")
    name = Column(String(160), nullable=False)
    manufacturer = Column(String(120), nullable=True)
    model_number = Column(String(80), nullable=True)
    serial_number = Column(String(80), nullable=True)
    equipment_system = Column(String(180), index=True, nullable=False, default="EQUIPMENT/GENERAL")
    status = Column(String(30), nullable=False, default="operational")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
