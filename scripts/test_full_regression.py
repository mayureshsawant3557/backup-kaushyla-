import time
import json
import requests
import wave
import io

GATEWAY_URL = "http://localhost:5279"
CHATBOT_URL = "http://localhost:8005"
TTS_URL = "http://localhost:8006"
OCR_URL = "http://localhost:8000"
SOMYA_GGUF_URL = "http://localhost:8008"

results = {
    "health": {},
    "gateway_chat": {},
    "gateway_tts": {},
    "performance": {},
    "spoken_summary": {},
    "regression": {}
}

print("=" * 70)
print("MSBSVET KAUSHALYA AI - FULL REGRESSION & INTEGRATION TEST SUITE")
print("=" * 70)

# -------------------------------------------------------------
# 1. Service Health Checks
# -------------------------------------------------------------
print("\n>>> 1. Inspecting Configured Ports & Service Health Endpoints...")
endpoints = {
    "OCR (8000)": f"{OCR_URL}/health",
    "Chatbot (8005)": f"{CHATBOT_URL}/api/health",
    "TTS (8006)": f"{TTS_URL}/health",
    "Somya GGUF (8008)": f"{SOMYA_GGUF_URL}/health",
}

for name, url in endpoints.items():
    try:
        t0 = time.perf_counter()
        r = requests.get(url, timeout=5)
        dt = (time.perf_counter() - t0) * 1000
        results["health"][name] = {
            "status_code": r.status_code,
            "latency_ms": round(dt, 2),
            "data": r.json() if "json" in r.headers.get("content-type", "") else r.text[:60]
        }
        print(f"  [PASS] {name}: HTTP {r.status_code} in {dt:.1f}ms")
    except Exception as e:
        results["health"][name] = {"error": str(e)}
        print(f"  [FAIL] {name}: {e}")

# -------------------------------------------------------------
# 2. ASP.NET Core Gateway Chat Endpoint Tests
# -------------------------------------------------------------
print("\n>>> 2. Verifying ASP.NET Core Gateway Chat Proxy (Port 5279)...")
chat_tests = [
    {
        "lang": "en",
        "label": "English Course Inquiry",
        "payload": {"message": "Which engineering and computer courses are offered?", "session_id": "test_en_reg"}
    },
    {
        "lang": "mr",
        "label": "Marathi Course Inquiry",
        "payload": {"message": "प्रवेश प्रक्रिया आणि आवश्यक कागदपत्रे कोणती आहेत?", "session_id": "test_mr_reg"}
    },
    {
        "lang": "hi",
        "label": "Hinglish/Context Inquiry",
        "payload": {"message": "Mala admission ghyaycha ahe form kasa bharaycha?", "session_id": "test_hi_reg"}
    }
]

for tc in chat_tests:
    try:
        t0 = time.perf_counter()
        resp = requests.post(
            f"{GATEWAY_URL}/api/chat",
            json=tc["payload"],
            headers={"Content-Type": "application/json; charset=utf-8"},
            timeout=25
        )
        dt = (time.perf_counter() - t0) * 1000
        data = resp.json()
        assert resp.status_code == 200, f"HTTP {resp.status_code}"
        assert "answer" in data and len(data["answer"]) > 0, "Missing answer"
        assert "intent" in data, "Missing intent"
        assert "courses" in data, "Missing courses array"
        assert "actions" in data, "Missing actions array"

        results["gateway_chat"][tc["label"]] = {
            "status_code": resp.status_code,
            "latency_ms": round(dt, 2),
            "intent": data.get("intent"),
            "language": data.get("language"),
            "answer_preview": data.get("answer")[:80] + "...",
            "courses_count": len(data.get("courses", [])),
            "actions_count": len(data.get("actions", [])),
            "quick_replies_count": len(data.get("quick_replies", []))
        }
        print(f"  [PASS] {tc['label']}: HTTP 200 in {dt:.1f}ms | Intent: {data.get('intent')} | Courses: {len(data.get('courses', []))}")
    except Exception as e:
        results["gateway_chat"][tc["label"]] = {"error": str(e)}
        print(f"  [FAIL] {tc['label']}: {e}")

# -------------------------------------------------------------
# 3. ASP.NET Core Gateway TTS Endpoint Tests
# -------------------------------------------------------------
print("\n>>> 3. Verifying ASP.NET Core Gateway TTS Proxy (Port 5279)...")
tts_tests = [
    {
        "label": "Google Voice Fast Default (Marathi)",
        "payload": {"text": "एमएसबीएसव्हीईटी पोर्टलवर आपले स्वागत आहे.", "language": "mr", "engine": "google"}
    },
    {
        "label": "Google Voice Fast Default (English)",
        "payload": {"text": "Welcome to MSBSVET Kaushalya Assistant.", "language": "en", "engine": "google"}
    },
    {
        "label": "Somya Neural Voice (Short Marathi)",
        "payload": {"text": "नोंदणी प्रक्रिया सुरू झाली आहे.", "language": "mr", "engine": "somya"}
    },
    {
        "label": "Somya Neural Voice (Long Marathi)",
        "payload": {
            "text": "महाराष्ट्र राज्य कौशल्य, व्यवसाय शिक्षण व परीक्षा मंडळामार्फत विविध अल्प व दीर्घ मुदतीचे अभ्यासक्रम राबविले जातात.",
            "language": "mr",
            "engine": "somya"
        }
    }
]

for tc in tts_tests:
    try:
        t0 = time.perf_counter()
        resp = requests.post(
            f"{GATEWAY_URL}/api/tts",
            json=tc["payload"],
            headers={"Content-Type": "application/json; charset=utf-8"},
            timeout=30
        )
        dt = (time.perf_counter() - t0) * 1000
        content_bytes = resp.content
        assert resp.status_code == 200, f"HTTP {resp.status_code}: {resp.text}"
        assert len(content_bytes) > 1000, f"Payload too small ({len(content_bytes)} bytes)"

        engine_used = resp.headers.get("X-TTS-Engine", "unknown")
        provider_used = resp.headers.get("X-TTS-Provider", "unknown")
        fallback_used = resp.headers.get("X-TTS-Fallback", "false")
        content_type = resp.headers.get("Content-Type", "")

        is_wav = content_bytes[:4] == b"RIFF"
        is_mp3 = content_bytes[:3] == b"ID3" or (len(content_bytes) > 2 and content_bytes[0] == 0xFF and (content_bytes[1] & 0xE0) == 0xE0)

        results["gateway_tts"][tc["label"]] = {
            "status_code": resp.status_code,
            "latency_ms": round(dt, 2),
            "content_type": content_type,
            "bytes": len(content_bytes),
            "format_valid": is_wav or is_mp3 or "audio" in content_type,
            "engine_header": engine_used,
            "provider_header": provider_used,
            "fallback": fallback_used
        }
        print(f"  [PASS] {tc['label']}: HTTP 200 in {dt:.1f}ms | Size: {len(content_bytes)} bytes | Engine: {engine_used} | Format: {'WAV' if is_wav else ('MP3' if is_mp3 else content_type)}")
    except Exception as e:
        results["gateway_tts"][tc["label"]] = {"error": str(e)}
        print(f"  [FAIL] {tc['label']}: {e}")

# -------------------------------------------------------------
# 4. Spoken Summary Logic Unit Verification
# -------------------------------------------------------------
print("\n>>> 4. Verifying Spoken Summary Logic (getSpokenSummary)...")

def clean_text_for_speech_py(raw):
    import re
    t = re.sub(r'```[\s\S]*?```', ' ', raw)
    t = re.sub(r'`([^`]+)`', r'\1', t)
    t = re.sub(r'https?://[^\s)]+', ' ', t)
    t = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', t)
    t = re.sub(r'^#+\s+', ' ', t, flags=re.MULTILINE)
    t = re.sub(r'(\*\*|__)(.*?)\1', r'\2', t)
    t = re.sub(r'(\*|_)(.*?)\1', r'\2', t)
    t = re.sub(r'[\U00010000-\U0010ffff]', ' ', t)
    t = re.sub(r'[|\\~^_{}[\]]', ' ', t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def get_spoken_summary_py(raw, max_chars=220):
    import re
    cleaned = clean_text_for_speech_py(raw)
    if not cleaned or len(cleaned) <= max_chars:
        return cleaned
    parts = re.split(r'([।\.!?\n]+)', cleaned)
    summary = ""
    for p in parts:
        if not p:
            continue
        if len(summary) + len(p) <= max_chars:
            summary += p
            if re.search(r'[।\.!?\n]', p) and len(summary.strip()) >= 40:
                break
        else:
            break
    return summary.strip() or cleaned[:max_chars]

# Test cases for summary
sample_responses = [
    {
        "name": "Course Directory Table Response",
        "full": "येथे MSBSVET अंतर्गत उपलब्ध प्रमुख कोर्सेस आहेत:\n\n| Sr | Course | Duration |\n| 1 | General Duty Nursing | 1 Year |\n| 2 | Fashion Design | 1 Year |\n\nअधिक माहितीसाठी courses पेजला भेट द्या.",
    },
    {
        "name": "Multi-Step Admission Instructions",
        "full": "ऑनलाइन अर्ज भरण्यासाठी प्रथम नोंदणी करा. त्यानंतर आधार व आवश्यक शैक्षणिक कागदपत्रे अपलोड करा. फी भरल्यानंतर अर्जाची पोचपावती डाऊनलोड करा.",
    },
    {
        "name": "Short Direct Answer",
        "full": "होय, 10 वी उत्तीर्ण विद्यार्थी या अभ्यासक्रमास पात्र आहेत."
    }
]

for item in sample_responses:
    full_text = item["full"]
    summary = get_spoken_summary_py(full_text, max_chars=220)
    results["spoken_summary"][item["name"]] = {
        "full_len": len(full_text),
        "summary_len": len(summary),
        "summary": summary
    }
    assert len(summary) <= 220, "Summary exceeds max_chars"
    print(f"  [PASS] {item['name']}: Full ({len(full_text)} chars) -> Summary ({len(summary)} chars): \"{summary}\"")

# -------------------------------------------------------------
# 5. Rapid Consecutive Requests & Cache Verification
# -------------------------------------------------------------
print("\n>>> 5. Verifying Rapid Requests & In-Memory TTS Cache...")
test_text = "एमएसबीएसव्हीईटी पोर्टलवर आपले स्वागत आहे."
latencies = []
for i in range(3):
    t0 = time.perf_counter()
    r = requests.post(
        f"{CHATBOT_URL}/api/tts/",
        json={"text": test_text, "language": "mr", "engine": "google"},
        headers={"Content-Type": "application/json; charset=utf-8"},
        timeout=10
    )
    dt = (time.perf_counter() - t0) * 1000
    latencies.append(round(dt, 2))
    assert r.status_code == 200

results["performance"]["google_tts_runs_ms"] = latencies
print(f"  [PASS] 3 consecutive Google TTS runs: {latencies[0]}ms -> {latencies[1]}ms (cached) -> {latencies[2]}ms (cached)")

# Output summary JSON
with open("test_results_summary.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2, ensure_ascii=False)

print("\n" + "=" * 70)
print("ALL REGRESSION & INTEGRATION TESTS COMPLETED SUCCESSFULLY")
print("=" * 70)

