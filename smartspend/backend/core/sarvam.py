"""Sarvam AI integration: Saaras (speech -> text), Sarvam LLM (reply), Bulbul (text -> speech)."""
import base64
import re

from django.conf import settings
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError
from sarvamai.environment import SarvamAIEnvironment

# Languages accepted by Bulbul text-to-speech.
TTS_LANGUAGES = (
    "bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN",
    "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
)

# Bulbul v4 Flash persona voices keyed by language (overridable with SARVAM_TTS_SPEAKER).
# Picks follow Sarvam's "Recommended voices by use case" (customer care / companion).
V4_SPEAKERS = {
    "en-IN": "aparna_en_companion",
    "hi-IN": "aparna_hi_customer",
    "bn-IN": "roopa_bn_conversational",
    "gu-IN": "pooja_gu_customer",
    "kn-IN": "chaitra_kn_conversation",
    "ml-IN": "sreejith_ml_customer",
    "mr-IN": "ishita_mr_conversational",
    "od-IN": "ipsita_or_customer",
    "pa-IN": "anand_pa_customer",
    "ta-IN": "gokul_ta_narration",
    "te-IN": "kavitha_te_conversation",
}
V3_DEFAULT_SPEAKER = "ishita"

_SCRIPT_TO_LANGUAGE = (
    (r"[\u0900-\u097F]", "hi-IN"),   # Devanagari
    (r"[\u0980-\u09FF]", "bn-IN"),   # Bengali
    (r"[\u0A80-\u0AFF]", "gu-IN"),   # Gujarati
    (r"[\u0C80-\u0CFF]", "kn-IN"),   # Kannada
    (r"[\u0D00-\u0D7F]", "ml-IN"),   # Malayalam
    (r"[\u0A00-\u0A7F]", "pa-IN"),   # Gurmukhi
    (r"[\u0B00-\u0B7F]", "od-IN"),   # Odia
    (r"[\u0B80-\u0BFF]", "ta-IN"),   # Tamil
    (r"[\u0C00-\u0C7F]", "te-IN"),   # Telugu
)


class SarvamError(Exception):
    """A user-facing Sarvam failure."""

    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def api_key():
    """Read the key from Django settings only (loaded from SARVAM_API_KEY in the environment/.env).

    Going through settings keeps override_settings(SARVAM_API_KEY="") authoritative for tests and
    for deployments that blank the setting, instead of silently falling back to a process env var.
    """
    return (getattr(settings, "SARVAM_API_KEY", "") or "").strip()


def voice_ready():
    return bool(api_key())


def voice_status():
    return {
        "provider": "sarvam",
        "ready": voice_ready(),
        "tts_model": settings.SARVAM_TTS_MODEL,
        "stt_model": settings.SARVAM_STT_MODEL,
        "chat_model": settings.SARVAM_CHAT_MODEL,
    }


def _client():
    key = api_key()
    if not key:
        raise SarvamError("Sarvam voice is not configured. Add SARVAM_API_KEY to backend/.env.", 503)
    options = {"api_subscription_key": key, "timeout": settings.SARVAM_TIMEOUT}
    base = (getattr(settings, "SARVAM_API_BASE", "") or "").strip().rstrip("/")
    if base:
        options["environment"] = SarvamAIEnvironment(
            base=base, creative=f"{base}/dubbing", production=base
        )
    return SarvamAI(**options)


def _friendly(exc):
    status = getattr(exc, "status_code", None)
    body = getattr(exc, "body", None)
    detail = ""
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):
            detail = str(err.get("message") or err.get("code") or "")
        elif isinstance(err, str):
            detail = err
        detail = detail or str(body.get("detail") or body.get("message") or "")
    elif isinstance(body, str):
        detail = body[:160]
    if status == 402:
        return "Sarvam AI credits are exhausted. Please top up your Sarvam account.", status
    if status in (401, 403):
        return "Sarvam AI rejected the API key. Check SARVAM_API_KEY in backend/.env.", status
    if status == 429:
        return "Sarvam AI is busy right now. Please try again in a moment.", status
    if status == 503:
        return "Sarvam AI is temporarily overloaded. Please try again shortly.", status
    if status:
        return f"Sarvam AI error ({status}): {detail or 'request failed'}.", status
    return "Could not reach Sarvam AI. Check your internet connection and try again.", None


def _call(method, **kwargs):
    try:
        return method(**kwargs)
    except SarvamError:
        raise
    except ApiError as exc:
        message, status = _friendly(exc)
        raise SarvamError(message, status) from exc
    except Exception as exc:  # network errors, timeouts, bad responses
        raise SarvamError(
            "Could not reach Sarvam AI. Check your internet connection and try again."
        ) from exc


def normalize_language(code, fallback="en-IN"):
    if code == "or-IN":
        code = "od-IN"
    if code in TTS_LANGUAGES:
        return code
    return fallback


def detect_language(text):
    """Pick a Bulbul language from the script used in the reply text."""
    for pattern, code in _SCRIPT_TO_LANGUAGE:
        if re.search(pattern, text or ""):
            return code
    return "en-IN"


def _spoken_text(text):
    """Strip markdown/emoji so the voice reads clean, natural sentences."""
    cleaned = re.sub(r"```.*?```", " ", text or "", flags=re.S)
    cleaned = re.sub(r"[*_#`>~]+", "", cleaned)
    cleaned = re.sub(r"^\s*[-•]\s+", "", cleaned, flags=re.M)
    cleaned = re.sub(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:2500]


def text_to_speech(text, language_code=None):
    """Return a data-URI WAV generated by Sarvam Bulbul, or raise SarvamError."""
    spoken = _spoken_text(text)
    if not spoken:
        raise SarvamError("There is nothing to speak.")
    language = normalize_language(language_code) if language_code else detect_language(spoken)
    model = settings.SARVAM_TTS_MODEL
    speaker = settings.SARVAM_TTS_SPEAKER
    if not speaker:
        speaker = V3_DEFAULT_SPEAKER if model == "bulbul:v3" else V4_SPEAKERS.get(language, V4_SPEAKERS["en-IN"])
    response = _call(
        _client().text_to_speech.convert,
        text=spoken,
        language_code=language,
        model=model,
        speaker=speaker,
        output_audio_codec="wav",
        enable_preprocessing=True,
    )
    audios = getattr(response, "audios", None) or []
    if not audios:
        raise SarvamError("Sarvam Bulbul returned no audio.")
    try:
        base64.b64decode(audios[0], validate=True)
    except Exception as exc:
        raise SarvamError("Sarvam Bulbul returned invalid audio.") from exc
    return f"data:audio/wav;base64,{audios[0]}"


def speech_to_text(audio_bytes, filename="recording.webm", content_type="audio/webm"):
    """Transcribe recorded audio with Sarvam Saaras v4 (auto language detection)."""
    if not audio_bytes:
        raise SarvamError("No audio was received. Please record again.", 400)
    if len(audio_bytes) > 15 * 1024 * 1024:
        raise SarvamError("That recording is too long. Keep voice notes under 20 seconds.", 413)
    response = _call(
        _client().speech_to_text.transcribe,
        file=(filename or "recording.webm", audio_bytes, content_type or "audio/webm"),
        model=settings.SARVAM_STT_MODEL,
        mode="transcribe",
        language_code="unknown",
    )
    transcript = (getattr(response, "transcript", "") or "").strip()
    if not transcript:
        raise SarvamError("I couldn't hear any words. Tap the mic and try again.", 422)
    return {
        "transcript": transcript,
        "language_code": getattr(response, "language_code", None),
    }


def chat(messages, *, temperature=0.4, max_tokens=180):
    """Generate a short conversational reply with Sarvam's own LLM."""
    response = _call(
        _client().chat.completions_v2,
        messages=messages,
        model=settings.SARVAM_CHAT_MODEL,
        temperature=temperature,
        max_tokens=max_tokens,
        stream=False,
    )
    try:
        content = response.choices[0].message.content
    except (AttributeError, IndexError, TypeError):
        content = None
    content = (content or "").strip()
    if not content:
        raise SarvamError("Sarvam AI returned an empty reply.")
    return content
