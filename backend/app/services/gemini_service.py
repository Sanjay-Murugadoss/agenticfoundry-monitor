from __future__ import annotations

import asyncio
import hashlib
import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

from app.config import is_api_key_configured


class GeminiService:
    """Server-side Gemini client with budget, concurrency, caching, and usage tracking."""

    def __init__(self) -> None:
        self._testing_mode: str = "demo_mock"  # demo_mock | live_gemini
        self._usage_date: str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        self._input_tokens: int = 0
        self._output_tokens: int = 0
        self._daily_cost_usd: float = 0.0
        self._requests_count: int = 0
        self._last_success_at: Optional[str] = None
        self._last_error: Optional[str] = None
        self._connection_status: str = "untested"
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._semaphore: Optional[asyncio.Semaphore] = None

    def _roll_day_if_needed(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if today != self._usage_date:
            self._usage_date = today
            self._input_tokens = 0
            self._output_tokens = 0
            self._daily_cost_usd = 0.0
            self._requests_count = 0

    def _cfg(self) -> dict[str, Any]:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        enabled = os.getenv("GEMINI_ENABLED", "false").lower() in ("1", "true", "yes")
        budget = float(os.getenv("GEMINI_DAILY_BUDGET_USD", "1.00") or 1.00)
        max_tokens = int(os.getenv("GEMINI_MAX_OUTPUT_TOKENS", "2048") or 2048)
        max_conc = max(1, int(os.getenv("GEMINI_MAX_CONCURRENT_REQUESTS", "2") or 2))
        in_price = float(os.getenv("GEMINI_INPUT_PRICE_PER_1M", "0.10") or 0.10)
        out_price = float(os.getenv("GEMINI_OUTPUT_PRICE_PER_1M", "0.40") or 0.40)
        return {
            "api_key": api_key,
            "configured": is_api_key_configured(api_key),
            "model": model,
            "enabled": enabled,
            "daily_budget_usd": budget,
            "max_output_tokens": max_tokens,
            "max_concurrent": max_conc,
            "in_price": in_price,
            "out_price": out_price,
        }

    def get_testing_mode(self) -> str:
        return self._testing_mode

    def set_testing_mode(self, mode: str) -> str:
        if mode not in ("demo_mock", "live_gemini"):
            raise ValueError("testingMode must be 'demo_mock' or 'live_gemini'")
        self._testing_mode = mode
        return self._testing_mode

    def reset_usage(self) -> dict[str, Any]:
        self._input_tokens = 0
        self._output_tokens = 0
        self._daily_cost_usd = 0.0
        self._requests_count = 0
        self._cache.clear()
        return self.get_status()

    def get_status(self) -> dict[str, Any]:
        self._roll_day_if_needed()
        cfg = self._cfg()
        remaining = max(0.0, round(cfg["daily_budget_usd"] - self._daily_cost_usd, 6))
        return {
            "testingMode": self._testing_mode,
            "configured": cfg["configured"],
            "enabled": cfg["enabled"],
            "model": cfg["model"],
            "connectionStatus": self._connection_status if cfg["configured"] else "not_configured",
            "lastSuccessAt": self._last_success_at,
            "lastError": self._last_error,
            "usageDate": self._usage_date,
            "requestsCount": self._requests_count,
            "inputTokens": self._input_tokens,
            "outputTokens": self._output_tokens,
            "estimatedCostUsd": round(self._daily_cost_usd, 6),
            "dailyBudgetUsd": cfg["daily_budget_usd"],
            "budgetRemainingUsd": remaining,
            "budgetExhausted": self._daily_cost_usd >= cfg["daily_budget_usd"],
            "maxOutputTokens": cfg["max_output_tokens"],
            "maxConcurrentRequests": cfg["max_concurrent"],
        }

    async def _generate_raw(self, prompt: str, response_mime_type: str = "text/plain") -> dict[str, Any]:
        self._roll_day_if_needed()
        cfg = self._cfg()

        if not cfg["configured"]:
            self._connection_status = "not_configured"
            self._last_error = "GEMINI_API_KEY is not configured in environment variables."
            return {"ok": False, "error": self._last_error, "usageAvailable": False}

        if self._daily_cost_usd >= cfg["daily_budget_usd"]:
            self._last_error = f"Daily Gemini test budget (${cfg['daily_budget_usd']:.2f}) reached."
            return {"ok": False, "error": self._last_error, "usageAvailable": False, "budgetExhausted": True}

        cache_key = hashlib.sha256(f"{cfg['model']}|{response_mime_type}|{prompt}".encode("utf-8")).hexdigest()
        cached = self._cache.get(cache_key)
        if cached and (time.time() - cached[0]) < 120:
            return {**cached[1], "cached": True}

        if self._semaphore is None:
            self._semaphore = asyncio.Semaphore(cfg["max_concurrent"])

        async with self._semaphore:
            t0 = time.perf_counter()
            try:
                text = ""
                in_tok: Optional[int] = None
                out_tok: Optional[int] = None

                # Prefer official google-genai SDK when installed, fallback cleanly to REST
                used_sdk = False
                try:
                    from google import genai  # type: ignore
                    from google.genai import types  # type: ignore

                    def _call_sdk():
                        client = genai.Client(api_key=cfg["api_key"])
                        gen_cfg = types.GenerateContentConfig(
                            max_output_tokens=cfg["max_output_tokens"],
                            response_mime_type=response_mime_type,
                        )
                        return client.models.generate_content(
                            model=cfg["model"],
                            contents=prompt,
                            config=gen_cfg,
                        )

                    resp = await asyncio.wait_for(asyncio.to_thread(_call_sdk), timeout=30.0)
                    text = getattr(resp, "text", "") or ""
                    um = getattr(resp, "usage_metadata", None)
                    if um is not None:
                        in_tok = getattr(um, "prompt_token_count", None)
                        out_tok = getattr(um, "candidates_token_count", None)
                    used_sdk = True
                except ImportError:
                    used_sdk = False

                if not used_sdk:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{cfg['model']}:generateContent"
                    payload = {
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "maxOutputTokens": cfg["max_output_tokens"],
                            "responseMimeType": response_mime_type,
                        },
                    }
                    async with httpx.AsyncClient(timeout=30.0) as client:
                        r = await client.post(url, params={"key": cfg["api_key"]}, json=payload)
                    if r.status_code != 200:
                        err_msg = f"Gemini HTTP {r.status_code}: {r.text[:220]}"
                        self._connection_status = "error"
                        self._last_error = err_msg
                        return {"ok": False, "error": err_msg, "usageAvailable": False}
                    data = r.json()
                    cands = data.get("candidates") or []
                    if cands:
                        parts = (cands[0].get("content") or {}).get("parts") or []
                        text = "".join(str(p.get("text", "")) for p in parts)
                    um = data.get("usageMetadata") or {}
                    if um:
                        in_tok = um.get("promptTokenCount")
                        out_tok = um.get("candidatesTokenCount")

                latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
                usage_available = in_tok is not None and out_tok is not None
                call_cost = 0.0
                if usage_available:
                    self._input_tokens += int(in_tok or 0)
                    self._output_tokens += int(out_tok or 0)
                    call_cost = (int(in_tok or 0) / 1_000_000) * cfg["in_price"] + (
                        int(out_tok or 0) / 1_000_000
                    ) * cfg["out_price"]
                    self._daily_cost_usd += call_cost

                self._requests_count += 1
                self._connection_status = "connected"
                self._last_success_at = datetime.now(timezone.utc).isoformat()
                self._last_error = None

                result = {
                    "ok": True,
                    "model": cfg["model"],
                    "text": text,
                    "latencyMs": latency_ms,
                    "usageAvailable": usage_available,
                    "inputTokens": in_tok,
                    "outputTokens": out_tok,
                    "estimatedCostUsd": round(call_cost, 6) if usage_available else None,
                    "cached": False,
                }
                self._cache[cache_key] = (time.time(), result)
                return result
            except Exception as exc:
                self._connection_status = "error"
                self._last_error = str(exc)[:240]
                return {"ok": False, "error": self._last_error, "usageAvailable": False}

    async def test_connection(self) -> dict[str, Any]:
        res = await self._generate_raw("Reply with exactly: OK")
        return {**res, "status": self.get_status()}

    async def extract_marine_structured(self, ocr_text: str, vessel_name: str) -> dict[str, Any]:
        prompt = (
            "Extract marine spare parts and preventive maintenance jobs from this ship manual text.\n"
            f"Vessel: {vessel_name}\n"
            'Return valid JSON with keys "parts" (list of {part_number, part_name, equipment_system, quantity_required, criticality}) '
            'and "jobs" (list of {job_title, equipment_system, frequency, estimated_hours}).\n'
            f"Text:\n{ocr_text[:6000]}"
        )
        res = await self._generate_raw(prompt, response_mime_type="application/json")
        if not res.get("ok"):
            return res
        try:
            parsed = json.loads(res["text"])
            return {**res, "parsed": parsed}
        except Exception:
            return {**res, "parsed": None}

    async def answer_rag_question(self, question: str, citations: list[dict[str, Any]]) -> dict[str, Any]:
        context_block = "\n\n".join(
            f"[{c['manual_name']} · Page {c['page_number']} | Vessel: {c['vessel_name']}]\n{c['excerpt']}"
            for c in citations
        )
        prompt = (
            "You are a Marine Engineering Assistant. Answer ONLY using the provided manual excerpts. "
            "Cite exact manual names and page numbers. If evidence is insufficient, say so clearly and do not invent specs.\n\n"
            f"Context:\n{context_block}\n\nQuestion: {question}"
        )
        return await self._generate_raw(prompt, response_mime_type="text/plain")


gemini_service = GeminiService()
