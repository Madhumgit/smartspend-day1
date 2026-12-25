import json
import random
import re
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from rest_framework.decorators import api_view, parser_classes, throttle_classes
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from . import sarvam
from .assistant import clean, envelopes_for
from .parser import parse

OPENINGS = [
    "Hi {name}! Your {envelope} envelope is open. What are you planning?",
    "{name}, let's take a look at {envelope}. What should we add?",
    "Hello {name}! Tell me what's happening with {envelope}.",
    "Your {envelope} envelope is ready, {name}. What's the plan?",
]
MAX_HISTORY = 8
MAX_HISTORY_CHARS = 500
MAX_AUDIO_BYTES = 15 * 1024 * 1024


class CharacterSpeakThrottle(UserRateThrottle):
    scope = "character"


class TranscribeThrottle(UserRateThrottle):
    scope = "transcribe"


def inr(value):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return "₹0"
    if amount == amount.to_integral_value():
        return f"₹{amount:,.0f}"
    return f"₹{amount:,.2f}"


def spending_summary(envelope):
    summary = f"You've spent {inr(envelope['spent'])} in {envelope['name']} this month."
    if envelope["budget"] is not None:
        remaining = Decimal(envelope["remaining"])
        if envelope["status"] == "over":
            summary += f" That's {inr(abs(remaining))} over budget."
        elif remaining == 0:
            summary += " Your budget is fully used."
        else:
            summary += f" {inr(remaining)} remains."
    return summary


def envelope_line(envelope):
    budget = "no budget set" if envelope["budget"] is None else f"budget {inr(envelope['budget'])}"
    status = {
        "over": "over budget",
        "low": "close to the limit",
        "ok": "on track",
        "no_budget": "no budget set",
    }.get(envelope["status"], envelope["status"])
    remaining = ""
    if envelope["budget"] is not None:
        left = Decimal(envelope["remaining"])
        remaining = f", {inr(abs(left))} {'over' if left < 0 else 'left'}"
    return f"- {envelope['name']}: spent {inr(envelope['spent'])}, {budget}{remaining}, status: {status}"


def sanitize_history(raw):
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, ValueError):
            return []
    if not isinstance(raw, list):
        return []
    history = []
    for item in raw[-MAX_HISTORY:]:
        if not isinstance(item, dict):
            continue
        role, content = item.get("role"), item.get("content")
        if role not in ("user", "assistant") or not isinstance(content, str):
            continue
        content = re.sub(r"\s+", " ", content).strip()[:MAX_HISTORY_CHARS]
        if content:
            history.append({"role": role, "content": content})
    return history[-MAX_HISTORY:]


def plain_reply(text):
    text = re.sub(r"```.*?```", " ", text or "", flags=re.S)
    text = re.sub(r"[*_#`>]+", "", text)
    text = re.sub(r"^\s*[-•]\s*", "", text, flags=re.M)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:450]


def build_system_prompt(user, opened, envelopes, drafts, today):
    name = user.first_name or user.username
    lines = [
        "You are Money Buddy, the cheerful 2D mascot inside SmartSpend, a personal spending-calendar app for Indian users.",
        "Reply as a warm, encouraging money buddy.",
        "Rules:",
        "- Reply in the same language and style the user used (English, Hindi, Hinglish, or any Indian language).",
        "- Keep it to at most 2 short sentences and under 35 words, because your reply is read aloud by text-to-speech.",
        "- Write plain spoken text only: no markdown, no bullet points, no emojis, no special symbols like * or #.",
        "- Use only the financial data below. Never invent amounts, budgets, or categories. If something is missing, say so.",
        "- If a draft entry is listed, mention its amount and category and ask the user to tap Save draft to add it to the calendar.",
        "- Never claim you saved something yourself; the user confirms drafts.",
        "",
        f"Today: {today.isoformat()}",
        f"User name: {name}",
    ]
    if opened:
        lines.append(f"Active envelope (opened by user): {envelope_line(opened)[2:]}")
    else:
        lines.append("Active envelope: none selected yet")
    if envelopes:
        lines.append("All category envelopes this month:")
        lines.extend(envelope_line(item) for item in envelopes)
    else:
        lines.append("The user has no category envelopes yet.")
    if drafts:
        draft_lines = []
        for draft in drafts:
            kind = "income" if draft["type"] == "income" else "expense"
            draft_lines.append(
                f"{inr(draft['amount'])} for {draft['category_name']} ({kind}) on {draft['date']}"
            )
        lines.append("Draft waiting for confirmation: " + "; ".join(draft_lines))
    else:
        lines.append("Draft waiting for confirmation: none")
    return "\n".join(lines)


def fallback_reply(name, opened, envelopes, text, parsed, drafts):
    """Deterministic buddy reply used when Sarvam is not configured or fails."""
    if not text:
        if opened:
            opening = random.choice(OPENINGS).format(name=name, envelope=opened["name"])
            return f"{opening} {spending_summary(opened)}"
        count = len(envelopes)
        reply = (
            f"Hi {name}! I'm your Money Buddy. Tap an envelope to check its spending, "
            "or ask me anything about your money."
        )
        if count:
            reply += f" You have {count} envelopes this month."
        return reply
    if parsed and parsed.get("amount"):
        if drafts:
            draft = drafts[0]
            return (
                f"I heard {inr(draft['amount'])} for {draft['category_name']}. "
                "Check the draft and save it when it looks right."
            )
        return "I heard the amount, but couldn't match it to an envelope. Open a category and try again."
    if opened:
        return spending_summary(opened) + " Tell me an amount if you'd like to add a draft."
    return "Tell me what you spent and on which category, like '500 on food', and I'll make a draft for you."


def pick_expression(speech, opened, text, drafts, parsed):
    emotion, gesture = "happy", "wave"
    if drafts:
        gesture = "point"
    elif opened and opened["status"] in ("low", "over"):
        emotion = "worried"
        gesture = "point" if text else "wave"
    lower = speech.lower()
    if any(word in lower for word in ("congrat", "well done", "great job", "saved", "awesome", "nice work", "proud of you")):
        return "excited", "jump"
    if text and text.rstrip().endswith("?") and not drafts:
        gesture = "nod"
    elif parsed and parsed.get("amount") and not drafts:
        gesture = "nod"
    return emotion, gesture


def build_response(user, category, text, history=None):
    """Build the buddy reply (Sarvam LLM if configured, otherwise local fallback) and Bulbul audio."""
    envelopes = envelopes_for(user)
    opened = next((item for item in envelopes if str(item["id"]) == str(category)), None)
    name = user.first_name or user.username
    text = (text or "").strip()[:300]
    history = history or []

    parsed = parse(text, timezone.localdate()) if text else None
    drafts = []
    if parsed and parsed.get("amount"):
        candidate = dict(parsed)
        candidate["category"] = opened["name"] if opened else parsed.get("category_name")
        cleaned = clean(candidate, envelopes, opened["name"] if opened else None)
        if cleaned and cleaned.get("category"):
            drafts = [cleaned]

    speech, llm_error = None, None
    if sarvam.voice_ready():
        if text:
            user_message = text
        elif opened:
            user_message = f"I just opened the {opened['name']} envelope."
        else:
            user_message = "Hello!"
        messages = [
            {
                "role": "system",
                "content": build_system_prompt(user, opened, envelopes, drafts, timezone.localdate()),
            },
            *history,
            {"role": "user", "content": user_message},
        ]
        try:
            speech = plain_reply(sarvam.chat(messages))
        except sarvam.SarvamError as exc:
            llm_error = str(exc)
    if not speech:
        speech = fallback_reply(name, opened, envelopes, text, parsed, drafts)

    emotion, gesture = pick_expression(speech, opened, text, drafts, parsed)

    audio, audio_error = None, None
    if sarvam.voice_ready():
        try:
            audio = sarvam.text_to_speech(speech)
        except sarvam.SarvamError as exc:
            audio_error = str(exc)

    result = {
        "speech": speech,
        "emotion": emotion,
        "gesture": gesture,
        "drafts": drafts,
        "audio": audio,
        "voice_ready": sarvam.voice_ready(),
        "provider": "sarvam",
    }
    if audio_error:
        result["audio_error"] = audio_error
    if llm_error:
        result["llm_error"] = llm_error
    return result


def _audio_error_response(exc):
    status = 502
    if exc.status in (400, 413, 422):
        status = 400
    elif exc.status == 503:
        status = 503
    return Response({"detail": str(exc)}, status=status)


@api_view(["POST"])
@throttle_classes([CharacterSpeakThrottle])
def character(request):
    text = request.data.get("text", "")
    if not isinstance(text, str):
        return Response({"text": ["Enter a text message."]}, status=400)
    history = sanitize_history(request.data.get("history"))
    result = build_response(request.user, request.data.get("category"), text, history)
    return Response(result)


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
@throttle_classes([CharacterSpeakThrottle])
def character_voice(request):
    upload = request.FILES.get("audio")
    if not upload:
        return Response({"detail": "No audio recording was received."}, status=400)
    if upload.size > MAX_AUDIO_BYTES:
        return Response({"detail": "That recording is too long. Keep voice notes under 20 seconds."}, status=413)
    if not sarvam.voice_ready():
        return Response(
            {"detail": "Voice needs SARVAM_API_KEY on the server. Add it to backend/.env and restart Django."},
            status=503,
        )
    history = sanitize_history(request.data.get("history"))
    try:
        heard = sarvam.speech_to_text(
            upload.read(), upload.name or "recording.webm", upload.content_type or "audio/webm"
        )
    except sarvam.SarvamError as exc:
        return _audio_error_response(exc)
    result = build_response(
        request.user, request.data.get("category"), heard["transcript"][:300], history
    )
    result["transcript"] = heard["transcript"]
    result["language_code"] = heard.get("language_code")
    return Response(result)


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
@throttle_classes([TranscribeThrottle])
def transcribe(request):
    upload = request.FILES.get("audio")
    if not upload:
        return Response({"detail": "No audio recording was received."}, status=400)
    if upload.size > MAX_AUDIO_BYTES:
        return Response({"detail": "That recording is too long. Keep voice notes under 20 seconds."}, status=413)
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
        return _audio_error_response(exc)
    return Response(heard)


@api_view(["GET"])
def voice_status(request):
    return Response(sarvam.voice_status())
