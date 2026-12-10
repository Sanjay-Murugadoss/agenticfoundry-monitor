import json
from typing import Any
from app.models import Execution


def _flatten_json(obj: Any, prefix: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            path = f"{prefix}.{k}" if prefix else str(k)
            if isinstance(v, (dict, list)):
                out.update(_flatten_json(v, path))
            else:
                out[path] = v
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            path = f"{prefix}[{idx}]"
            if isinstance(item, (dict, list)):
                out.update(_flatten_json(item, path))
            else:
                out[path] = item
    elif prefix:
        out[prefix] = obj
    return out


def compare_executions(exec_a: Execution, exec_b: Execution) -> dict[str, Any]:
    nodes_a = json.loads(exec_a.node_timeline_json) if exec_a.node_timeline_json else []
    nodes_b = json.loads(exec_b.node_timeline_json) if exec_b.node_timeline_json else []

    map_a = {n["nodeName"]: n for n in nodes_a if "nodeName" in n}
    map_b = {n["nodeName"]: n for n in nodes_b if "nodeName" in n}
    all_names = list(dict.fromkeys([n.get("nodeName") for n in nodes_a] + [n.get("nodeName") for n in nodes_b]))

    node_diffs = []
    for name in all_names:
        if not name:
            continue
        na = map_a.get(name)
        nb = map_b.get(name)
        ms_a = na.get("executionTimeMs", 0) if na else 0
        ms_b = nb.get("executionTimeMs", 0) if nb else 0
        tok_a = na.get("totalTokens", 0) if na else 0
        tok_b = nb.get("totalTokens", 0) if nb else 0
        node_diffs.append(
            {
                "nodeName": name,
                "aMs": ms_a,
                "bMs": ms_b,
                "deltaMs": ms_b - ms_a,
                "aTokens": tok_a,
                "bTokens": tok_b,
                "deltaTokens": tok_b - tok_a,
                "aStatus": na.get("status") if na else "missing",
                "bStatus": nb.get("status") if nb else "missing",
            }
        )

    out_a = json.loads(exec_a.final_output_json) if exec_a.final_output_json else {}
    out_b = json.loads(exec_b.final_output_json) if exec_b.final_output_json else {}
    flat_a = _flatten_json(out_a)
    flat_b = _flatten_json(out_b)

    added = {k: flat_b[k] for k in flat_b if k not in flat_a}
    removed = {k: flat_a[k] for k in flat_a if k not in flat_b}
    changed = {
        k: {"from": flat_a[k], "to": flat_b[k]}
        for k in flat_a
        if k in flat_b and flat_a[k] != flat_b[k]
    }

    return {
        "a": {
            "id": exec_a.id,
            "workflow_id": exec_a.workflow_id,
            "status": exec_a.status,
            "duration_ms": exec_a.duration_ms,
            "total_tokens": exec_a.total_tokens,
            "estimated_cost_usd": exec_a.estimated_cost_usd,
        },
        "b": {
            "id": exec_b.id,
            "workflow_id": exec_b.workflow_id,
            "status": exec_b.status,
            "duration_ms": exec_b.duration_ms,
            "total_tokens": exec_b.total_tokens,
            "estimated_cost_usd": exec_b.estimated_cost_usd,
        },
        "deltas": {
            "duration_ms": exec_b.duration_ms - exec_a.duration_ms,
            "total_tokens": exec_b.total_tokens - exec_a.total_tokens,
            "estimated_cost_usd": round(exec_b.estimated_cost_usd - exec_a.estimated_cost_usd, 6),
        },
        "nodeDiffs": node_diffs,
        "outputDiff": {"added": added, "removed": removed, "changed": changed},
    }
