import json
from datetime import datetime, timezone
from typing import Any, Optional


def parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        cleaned = value.replace("Z", "+00:00")
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def _extract_tokens_from_obj(obj: Any) -> tuple[int, int, int]:
    prompt = 0
    completion = 0
    total = 0

    if isinstance(obj, dict):
        for key in ("tokenUsage", "usage", "tokens"):
            val = obj.get(key)
            if isinstance(val, dict):
                p = int(val.get("promptTokens") or val.get("prompt_tokens") or val.get("prompt") or val.get("input_tokens") or 0)
                c = int(val.get("completionTokens") or val.get("completion_tokens") or val.get("completion") or val.get("output_tokens") or 0)
                t = int(val.get("totalTokens") or val.get("total_tokens") or val.get("total") or (p + c))
                if p or c or t:
                    return p, c, t or (p + c)

        for v in obj.values():
            p, c, t = _extract_tokens_from_obj(v)
            prompt += p
            completion += c
            total += t
    elif isinstance(obj, list):
        for item in obj:
            p, c, t = _extract_tokens_from_obj(item)
            prompt += p
            completion += c
            total += t

    return prompt, completion, total


def parse_execution_data(
    raw: dict[str, Any],
    prompt_price_per_1m: float = 0.15,
    completion_price_per_1m: float = 0.60,
    default_model: str = "gpt-4o-mini",
) -> dict[str, Any]:
    started_at = parse_iso_datetime(raw.get("startedAt"))
    stopped_at = parse_iso_datetime(raw.get("stoppedAt"))
    duration_ms = 0
    if started_at and stopped_at:
        duration_ms = max(0, int((stopped_at - started_at).total_seconds() * 1000))

    status = str(raw.get("status") or ("success" if raw.get("finished") else "running")).lower()
    if status == "crashed":
        status = "error"

    data_block = raw.get("data") or {}
    result_data = data_block.get("resultData") or {}
    run_data = result_data.get("runData") or {}

    node_timeline: list[dict[str, Any]] = []
    total_prompt = 0
    total_completion = 0
    total_tokens = 0
    last_output: Any = None
    error_message: Optional[str] = None
    running_offset_ms = 0

    if isinstance(result_data.get("error"), dict):
        error_message = result_data["error"].get("message") or json.dumps(result_data["error"])

    for node_name, runs in run_data.items():
        if not isinstance(runs, list):
            continue
        for run in runs:
            if not isinstance(run, dict):
                continue
            exec_ms = int(run.get("executionTime") or 0)
            start_offset = running_offset_ms
            if started_at and run.get("startTime"):
                try:
                    start_offset = max(0, int(run["startTime"]) - int(started_at.timestamp() * 1000))
                except Exception:
                    pass
            running_offset_ms += exec_ms

            node_err = run.get("error")
            node_status = "error" if node_err else "success"
            node_err_msg = None
            if node_err:
                node_err_msg = node_err.get("message") if isinstance(node_err, dict) else str(node_err)
                if not error_message:
                    error_message = node_err_msg

            p, c, t = _extract_tokens_from_obj(run)
            total_prompt += p
            total_completion += c
            total_tokens += t

            node_out = None
            main_out = (run.get("data") or {}).get("main")
            if isinstance(main_out, list) and main_out and isinstance(main_out[0], list) and main_out[0]:
                first_item = main_out[0][0]
                node_out = first_item["json"] if isinstance(first_item, dict) and "json" in first_item else first_item
                last_output = node_out

            preview_str = ""
            if node_out is not None:
                try:
                    preview_str = json.dumps(node_out)[:4096]
                except Exception:
                    preview_str = str(node_out)[:4096]

            node_timeline.append(
                {
                    "nodeName": node_name,
                    "startOffsetMs": start_offset,
                    "executionTimeMs": exec_ms,
                    "status": node_status,
                    "promptTokens": p,
                    "completionTokens": c,
                    "totalTokens": t,
                    "outputPreview": preview_str,
                    "error": node_err_msg,
                }
            )

    if total_tokens == 0 and (total_prompt or total_completion):
        total_tokens = total_prompt + total_completion

    cost = (total_prompt / 1_000_000.0) * prompt_price_per_1m + (
        total_completion / 1_000_000.0
    ) * completion_price_per_1m

    return {
        "status": status,
        "mode": str(raw.get("mode") or "webhook"),
        "started_at": started_at,
        "stopped_at": stopped_at,
        "duration_ms": duration_ms,
        "prompt_tokens": total_prompt,
        "completion_tokens": total_completion,
        "total_tokens": total_tokens,
        "estimated_cost_usd": round(cost, 6),
        "model_name": default_model,
        "final_output_json": json.dumps(last_output) if last_output is not None else None,
        "error_message": error_message,
        "node_timeline_json": json.dumps(node_timeline),
        "has_full_data": bool(run_data),
    }
