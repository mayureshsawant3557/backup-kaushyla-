"""Unit tests for MultiProviderLLMRouter failover, cooldowns, and OpenAI-compatible routing."""

import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings  # noqa: E402
from app.services.llm_router import MultiProviderLLMRouter  # noqa: E402


class FakeHttpError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


class TestMultiProviderLLMRouter(unittest.TestCase):
    def _make_settings(self, **overrides) -> Settings:
        base = {
            "GEMINI_API_KEY": "",
            "GEMINI_API_KEYS": "",
            "LLM_MODEL": "gemini-3.5-flash-lite",
            "GEMINI_MODELS": "",
            "OPENROUTER_API_KEY": "",
            "OPENROUTER_API_KEYS": "",
            "OPENROUTER_BASE_URL": "https://openrouter.ai/api/v1",
            "OPENROUTER_MODELS": "google/gemini-2.0-flash-001",
            "REQUESTY_API_KEY": "",
            "REQUESTY_API_KEYS": "",
            "REQUESTY_BASE_URL": "https://router.requesty.ai/v1",
            "REQUESTY_MODELS": "google/gemini-2.5-flash-lite",
            "LLM_PROVIDER_ORDER": "gemini,openrouter,requesty",
            "LLM_KEY_COOLDOWN_SEC": 60,
            "LLM_REQUEST_TIMEOUT_SEC": 5.0,
            "LLM_ROTATE_KEYS": False,
        }
        base.update(overrides)
        return Settings(**base)

    def test_switches_gemini_key_immediately_on_429(self):
        cfg = self._make_settings(GEMINI_API_KEY="key-1-aaaaaaaaaa", GEMINI_API_KEYS="key-2-bbbbbbbbbb")
        router = MultiProviderLLMRouter(cfg)
        calls = []

        def fake_gemini(slot, system_prompt, user_prompt, temperature):
            calls.append((slot.api_key, slot.model))
            if slot.api_key == "key-1-aaaaaaaaaa":
                raise FakeHttpError(429, "429 RESOURCE_EXHAUSTED")
            return '{"answer": "from key 2"}'

        with patch.object(router, "_call_gemini", side_effect=fake_gemini):
            out1 = router.generate_json("sys", "hi")
            out2 = router.generate_json("sys", "hi again")

        self.assertEqual(json.loads(out1)["answer"], "from key 2")
        self.assertEqual(json.loads(out2)["answer"], "from key 2")
        # Second call skips cooled-down key-1 directly
        self.assertEqual(
            calls,
            [("key-1-aaaaaaaaaa", "gemini-3.5-flash-lite"), ("key-2-bbbbbbbbbb", "gemini-3.5-flash-lite"), ("key-2-bbbbbbbbbb", "gemini-3.5-flash-lite")],
        )

    def test_cross_provider_failover_gemini_to_openrouter_to_requesty(self):
        cfg = self._make_settings(
            GEMINI_API_KEY="gem-exhausted-key",
            OPENROUTER_API_KEYS="or-402-key",
            OPENROUTER_MODELS="google/gemini-2.0-flash-001,meta-llama/llama-3.3-70b-instruct:free",
            REQUESTY_API_KEYS="req-ok-key",
        )
        router = MultiProviderLLMRouter(cfg)
        or_attempts = []

        def fake_gemini(slot, sys_p, usr_p, temp):
            raise FakeHttpError(429, "Quota exceeded")

        def fake_openai_compat(slot, sys_p, usr_p, temp):
            if slot.provider == "openrouter":
                or_attempts.append(slot.model)
                raise FakeHttpError(402, "Insufficient credits")
            return '{"answer": "served by requesty"}'

        with patch.object(router, "_call_gemini", side_effect=fake_gemini), patch.object(
            router, "_call_openai_compat", side_effect=fake_openai_compat
        ):
            out = router.generate_json("sys", "question")

        self.assertEqual(json.loads(out)["answer"], "served by requesty")
        self.assertEqual(or_attempts, ["google/gemini-2.0-flash-001"])  # skipped 2nd model on exhausted 402 key
        self.assertEqual(router.last_used["provider"], "requesty")
        self.assertEqual(router.last_used["model"], "google/gemini-2.5-flash-lite")

    def test_openai_compat_retries_without_response_format_when_unsupported(self):
        cfg = self._make_settings(OPENROUTER_API_KEYS="or-valid-key", LLM_PROVIDER_ORDER="openrouter")
        router = MultiProviderLLMRouter(cfg)
        seen_payloads = []

        class FakeResp:
            def __init__(self, status_code, payload):
                self.status_code = status_code
                self._payload = payload
                self.text = json.dumps(payload)
                self.request = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")

            def json(self):
                return self._payload

        def fake_post(url, headers=None, json=None):
            seen_payloads.append(dict(json))
            if "response_format" in json:
                return FakeResp(400, {"error": {"message": "response_format json_object not supported"}})
            return FakeResp(200, {"choices": [{"message": {"content": '{"answer": "ok"}'}}]})

        with patch.object(router._http_client, "post", side_effect=fake_post):
            out = router.generate_json("sys", "hello")

        self.assertEqual(json.loads(out)["answer"], "ok")
        self.assertEqual(len(seen_payloads), 2)
        self.assertIn("response_format", seen_payloads[0])
        self.assertNotIn("response_format", seen_payloads[1])

    def test_raises_when_no_keys_configured(self):
        cfg = self._make_settings()
        router = MultiProviderLLMRouter(cfg)
        self.assertFalse(router.has_any_provider())
        with self.assertRaises(RuntimeError):
            router.generate_json("sys", "hi")


if __name__ == "__main__":
    unittest.main(verbosity=2)
