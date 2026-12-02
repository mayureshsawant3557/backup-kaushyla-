"""Multi-provider LLM router with automatic key, model, and provider failover."""

from dataclasses import dataclass
import logging
import threading
import time
from typing import Optional

from google import genai
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

# Longer cooldown when a key is invalid or out of paid credits so we stop retrying it immediately.
_HARD_KEY_COOLDOWN_SEC = 3600.0
_TRANSIENT_COOLDOWN_SEC = 15.0


@dataclass(frozen=True)
class LLMSlot:
    """Single executable (provider, key, model) target."""

    provider: str
    api_key: str
    model: str
    base_url: str = ""


def _mask_key(key: str) -> str:
    if len(key) <= 10:
        return "***"
    return f"{key[:6]}...{key[-4:]}"


def _classify_failure(exc: Exception) -> tuple[str, float]:
    """Classify an API failure into scope ('key' | 'model' | 'slot') and cooldown seconds."""
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status is None and isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code

    msg = str(exc).lower()

    if status in (401, 402, 403) or any(
        t in msg
        for t in (
            "api key not valid",
            "api_key_invalid",
            "invalid api key",
            "api key expired",
            "insufficient credits",
            "insufficient_quota",
            "billing",
            "permission denied",
            "unauthorized",
        )
    ):
        return "key", _HARD_KEY_COOLDOWN_SEC

    if status == 404 or ("model" in msg and ("not found" in msg or "does not exist" in msg)):
        return "model", _HARD_KEY_COOLDOWN_SEC

    if status == 429 or any(
        t in msg for t in ("429", "rate limit", "rate_limit", "resource_exhausted", "quota", "too many requests")
    ):
        return "key", float(settings.LLM_KEY_COOLDOWN_SEC)

    return "slot", _TRANSIENT_COOLDOWN_SEC


class MultiProviderLLMRouter:
    """Executes JSON/text LLM calls with automatic failover across keys, models, and providers."""

    def __init__(self, app_settings=settings):
        self._settings = app_settings
        self._lock = threading.Lock()
        self._gemini_clients: dict[str, genai.Client] = {}
        self._http_client = httpx.Client(timeout=self._settings.LLM_REQUEST_TIMEOUT_SEC)
        # Cooldown map keyed by ("key", provider, api_key), ("model", provider, model), or ("slot", provider, api_key, model)
        self._cooldowns: dict[tuple, float] = {}
        self._cursor = 0
        self.last_used: Optional[dict[str, str]] = None

    def _build_slots(self) -> list[LLMSlot]:
        """Build ordered list of active slots, rotating across keys per model before changing model/provider."""
        slots: list[LLMSlot] = []
        for provider in self._settings.get_provider_order():
            if provider == "gemini":
                keys = self._settings.get_gemini_keys()
                models = self._settings.get_gemini_models()
                for model in models:
                    for key in keys:
                        slots.append(LLMSlot("gemini", key, model))
            elif provider == "openrouter":
                keys = self._settings.get_openrouter_keys()
                models = self._settings.get_openrouter_models()
                base_url = self._settings.OPENROUTER_BASE_URL.strip()
                if base_url:
                    for model in models:
                        for key in keys:
                            slots.append(LLMSlot("openrouter", key, model, base_url))
            elif provider == "requesty":
                keys = self._settings.get_requesty_keys()
                models = self._settings.get_requesty_models()
                base_url = self._settings.REQUESTY_BASE_URL.strip()
                if base_url:
                    for model in models:
                        for key in keys:
                            slots.append(LLMSlot("requesty", key, model, base_url))
        return slots

    def has_any_provider(self) -> bool:
        return len(self._build_slots()) > 0

    def _is_cooled_down(self, slot: LLMSlot, now: float) -> bool:
        checks = (
            ("key", slot.provider, slot.api_key),
            ("model", slot.provider, slot.model),
            ("slot", slot.provider, slot.api_key, slot.model),
        )
        return any(self._cooldowns.get(k, 0.0) > now for k in checks)

    def _mark_cooldown(self, slot: LLMSlot, scope: str, duration: float) -> None:
        until = time.monotonic() + max(1.0, duration)
        if scope == "key":
            k = ("key", slot.provider, slot.api_key)
        elif scope == "model":
            k = ("model", slot.provider, slot.model)
        else:
            k = ("slot", slot.provider, slot.api_key, slot.model)
        with self._lock:
            self._cooldowns[k] = until

    def _ordered_candidates(self) -> list[LLMSlot]:
        """Return healthy slots in priority (or round-robin) order, resetting expired/all cooldowns if empty."""
        slots = self._build_slots()
        if not slots:
            return []

        now = time.monotonic()
        with self._lock:
            # Drop expired cooldowns
            self._cooldowns = {k: exp for k, exp in self._cooldowns.items() if exp > now}
            start = (self._cursor % len(slots)) if self._settings.LLM_ROTATE_KEYS else 0
            if self._settings.LLM_ROTATE_KEYS:
                self._cursor = (self._cursor + 1) % len(slots)
            rotated = slots[start:] + slots[:start]
            healthy = [s for s in rotated if not self._is_cooled_down(s, now)]
            if healthy:
                return healthy
            # If every slot is cooling down, clear cooldowns and make one clean recovery pass.
            logger.warning("[LLMRouter] All provider slots were on cooldown; resetting cooldowns for recovery pass.")
            self._cooldowns.clear()
            return rotated

    def _call_gemini(self, slot: LLMSlot, system_prompt: str, user_prompt: str, temperature: float) -> str:
        with self._lock:
            client = self._gemini_clients.get(slot.api_key)
            if client is None:
                client = genai.Client(api_key=slot.api_key)
                self._gemini_clients[slot.api_key] = client

        response = client.models.generate_content(
            model=slot.model,
            contents=user_prompt,
            config=genai.types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=temperature,
                max_output_tokens=450,
                response_mime_type="application/json",
            ),
        )
        text = (response.text or "").strip()
        if not text:
            raise RuntimeError("Empty response from Gemini")
        return text

    def _call_openai_compat(self, slot: LLMSlot, system_prompt: str, user_prompt: str, temperature: float) -> str:
        url = f"{slot.base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {slot.api_key}",
            "Content-Type": "application/json",
        }
        if slot.provider == "openrouter":
            headers["HTTP-Referer"] = self._settings.WEBSITE_BASE_URL
            headers["X-Title"] = "MSBSVET Kaushalya AI"

        payload = {
            "model": slot.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "max_tokens": 450,
            "response_format": {"type": "json_object"},
        }

        resp = self._http_client.post(url, headers=headers, json=payload)
        # Some free OpenRouter/OmniRouter models reject response_format=json_object with 400; retry once without it.
        if resp.status_code == 400 and "response_format" in resp.text.lower():
            payload.pop("response_format", None)
            resp = self._http_client.post(url, headers=headers, json=payload)

        if resp.status_code >= 400:
            raise httpx.HTTPStatusError(
                f"HTTP {resp.status_code}: {resp.text[:300]}",
                request=resp.request,
                response=resp,
            )

        data = resp.json()
        choices = data.get("choices") or []
        content = (choices[0].get("message") or {}).get("content") if choices else ""
        if isinstance(content, list):
            content = "".join(p.get("text", "") for p in content if isinstance(p, dict))
        text = str(content or "").strip()
        if not text:
            raise RuntimeError(f"Empty response from {slot.provider}/{slot.model}")
        return text

    def generate_json(self, system_prompt: str, user_prompt: str, temperature: float | None = None) -> str:
        """Call configured LLM providers/keys with instant failover on exhaustion or error."""
        temp = self._settings.LLM_TEMPERATURE if temperature is None else temperature
        candidates = self._ordered_candidates()
        if not candidates:
            raise RuntimeError("No LLM API keys configured (set GEMINI_API_KEY/KEYS, OPENROUTER_API_KEYS, or OMNIROUTER_API_KEYS).")

        last_error: Optional[Exception] = None
        for slot in candidates:
            # Skip slots whose key or model was just cooled down by an earlier failure in this pass.
            with self._lock:
                if self._is_cooled_down(slot, time.monotonic()):
                    continue
            try:
                if slot.provider == "gemini":
                    text = self._call_gemini(slot, system_prompt, user_prompt, temp)
                else:
                    text = self._call_openai_compat(slot, system_prompt, user_prompt, temp)

                self.last_used = {
                    "provider": slot.provider,
                    "model": slot.model,
                    "key": _mask_key(slot.api_key),
                }
                return text

            except Exception as exc:
                last_error = exc
                scope, cooldown_sec = _classify_failure(exc)
                self._mark_cooldown(slot, scope, cooldown_sec)
                logger.warning(
                    f"[LLMRouter] {slot.provider}/{slot.model} key={_mask_key(slot.api_key)} failed "
                    f"({scope} cooldown {int(cooldown_sec)}s): {exc}"
                )

        raise RuntimeError(f"All {len(candidates)} configured LLM key/model slots failed. Last error: {last_error}")

    def status(self) -> dict:
        """Return safe non-secret summary of configured providers, keys, and active cooldowns."""
        slots = self._build_slots()
        now = time.monotonic()
        providers = {}
        for p in ("gemini", "openrouter", "requesty"):
            p_slots = [s for s in slots if s.provider == p]
            if not p_slots:
                continue
            unique_keys = {s.api_key for s in p_slots}
            unique_models = list(dict.fromkeys(s.model for s in p_slots))
            healthy = sum(1 for s in p_slots if not self._is_cooled_down(s, now))
            providers[p] = {
                "keys_configured": len(unique_keys),
                "models": unique_models,
                "healthy_slots": healthy,
                "total_slots": len(p_slots),
            }
        return {
            "provider_order": self._settings.get_provider_order(),
            "rotate_keys": self._settings.LLM_ROTATE_KEYS,
            "providers": providers,
            "last_used": self.last_used,
        }


llm_router = MultiProviderLLMRouter(settings)
