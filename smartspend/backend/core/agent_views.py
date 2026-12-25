"""HTTP endpoints for the voice-first Money Buddy assistant."""
from rest_framework.decorators import api_view, parser_classes, throttle_classes
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from . import sarvam
from .agent import tools
from .agent.engine import run_assistant
from .safety import clean_user_text

MAX_AUDIO_BYTES = 15 * 1024 * 1024


class AssistantThrottle(UserRateThrottle):
    scope = "assistant"


class AssistantVoiceThrottle(UserRateThrottle):
    scope = "assistant_voice"


def _error_response(exc):
    if exc.status in (400, 413, 422):
        status = 400
    elif exc.status == 503:
        status = 503
    elif exc.status == 429:
        status = 429
    else:
        status = 502
    return Response({"detail": str(exc)}, status=status)


@api_view(["POST"])
@throttle_classes([AssistantThrottle])
def assistant(request):
    data = request.data if isinstance(request.data, dict) else {}
    text = data.get("text", "")
    if not isinstance(text, str):
        return Response({"text": ["Enter a text message."]}, status=400)
    category = data.get("category")
    if category is not None and not isinstance(category, (int, str)):
        category = None
    session_key = data.get("session_key") if isinstance(data.get("session_key"), str) else "default"
    language = data.get("language") if isinstance(data.get("language"), str) else None
    month_value = data.get("month")
    month = tools.normalize_month_context(month_value) if month_value is not None else None
    if month_value is not None and month is None:
        return Response({"month": ["Enter a valid calendar month in YYYY-MM format."]}, status=400)
    # Text callers can opt out of speech synthesis (e.g. the quick-add parser on the Expenses page).
    voice = data.get("voice", True) is not False
    result = run_assistant(
        request.user,
        text[:400],
        page=clean_user_text(data.get("page") if isinstance(data.get("page"), str) else "", 40),
        category=category,
        history=data.get("history"),
        session_key=session_key or "default",
        language=language,
        input_method="text",
        voice=voice,
        month=month,
    )
    return Response(result)


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
@throttle_classes([AssistantVoiceThrottle])
def assistant_voice(request):
    upload = request.FILES.get("audio")
    if not upload:
        return Response({"detail": "No audio recording was received."}, status=400)
    if upload.size > MAX_AUDIO_BYTES:
        return Response({"detail": "That recording is too long. Keep voice notes under 20 seconds."}, status=413)
    month_value = request.data.get("month")
    month = tools.normalize_month_context(month_value) if month_value is not None else None
    if month_value is not None and month is None:
        return Response({"month": ["Enter a valid calendar month in YYYY-MM format."]}, status=400)
    if not sarvam.voice_ready():
        return Response(
            {"detail": "Voice needs SARVAM_API_KEY on the server. Add it to backend/.env and restart Django."},
            status=503,
        )
    try:
        heard = sarvam.speech_to_text(
            upload.read(), upload.name or "recording.webm", upload.content_type or "audio/webm"
        )
    except sarvam.SarvamError as exc:
        return _error_response(exc)

    raw_history = request.data.get("history")
    try:
        import json

        history = json.loads(raw_history) if isinstance(raw_history, str) and raw_history.strip() else raw_history
    except (TypeError, ValueError):
        history = None
    session_key = request.data.get("session_key") if isinstance(request.data.get("session_key"), str) else "default"
    language = request.data.get("language") if isinstance(request.data.get("language"), str) else None
    page = request.data.get("page") if isinstance(request.data.get("page"), str) else ""
    result = run_assistant(
        request.user,
        heard["transcript"][:400],
        page=page,
        history=history,
        session_key=session_key or "default",
        language=language,
        input_method="voice",
        month=month,
    )
    result["transcript"] = heard["transcript"]
    result["detected_language"] = heard.get("language_code")
    return Response(result)
