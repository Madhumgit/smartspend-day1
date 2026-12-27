import json
import random
import re
from decimal import Decimal, InvalidOperation

from django.db import transaction as db_transaction
from django.utils import timezone
from rest_framework.decorators import api_view, parser_classes, throttle_classes
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from . import sarvam
from .assistant import clean, envelopes_for
from .models import Category, ConversationState, Transaction
from .parser import parse
from .serializers import TransactionSerializer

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


# ---------------------------------------------------------------------------
# Voice pipeline helpers (Prism intent + 105B tool-calling extraction)
# ---------------------------------------------------------------------------

def _nav_page_from_text(text):
    """Determine navigation page and period from free text (keyword rules)."""
    low = (text or "").lower()
    page = "home"
    if any(w in low for w in ("analysis", "analyse", "analyze", "report", "summary", "trend")):
        page = "analysis"
    elif any(w in low for w in ("envelope", "category", "categories", "budget")):
        page = "envelopes"
    elif "calendar" in low:
        page = "calendar"
    elif any(w in low for w in ("home", "dashboard", "overview")):
        page = "home"
    period = "month"
    if "week" in low:
        period = "week"
    elif "month" in low:
        period = "month"
    return page, period


def _match_category(user, name, envelopes):
    """Match a category name to an existing envelope. Returns (category_id_or_None, matched_name_or_None, suggested_new_name)."""
    if not name:
        return None, None, None
    for env in envelopes:
        if env["name"].lower() == name.lower():
            return env["id"], env["name"], None
    for env in envelopes:
        if name.lower() in env["name"].lower() or env["name"].lower() in name.lower():
            return env["id"], env["name"], None
    return None, None, name  # no match -> suggest creating


def _save_entry(user, entry, envelopes):
    """Validate and save a single entry. Returns (saved_dict_or_None, error_message_or_None, category_id_or_None, is_new_category_bool)."""
    amount = entry.get("amount")
    category_name = entry.get("category") or ""
    entry_type = entry.get("type", "expense")
    date_str = entry.get("date") or str(timezone.localdate())
    description = entry.get("description", "")

    try:
        amount = Decimal(str(amount))
        if amount <= 0:
            return None, "Amount must be greater than zero.", None, False
    except (InvalidOperation, ValueError, TypeError):
        return None, "Invalid amount.", None, False

    try:
        entry_date = timezone.datetime.fromisoformat(date_str).date()
    except ValueError:
        entry_date = timezone.localdate()

    cat_id, matched_name, suggested = _match_category(user, category_name, envelopes)
    if cat_id is None:
        # Ask before creating a category (per spec).
        return None, f"I don't have a category '{category_name}'. Shall I create it and save {inr(amount)} there?", None, True
        # caller handles the suggested new category

    with db_transaction.atomic():
        category = Category.objects.get(id=cat_id, user=user, is_active=True)
        tx = Transaction.objects.create(
            user=user,
            category=category,
            amount=amount,
            type=entry_type,
            description=description,
            date=entry_date,
            input_method="voice",
        )
        serializer = TransactionSerializer(tx)
        return serializer.data, None, cat_id, False


def _ask_one_question(intent, entries, envelopes, text):
    """Build a single clarifying spoken question when auto-save is not confident enough."""
    low = (text or "").lower()
    if intent == "delete":
        return "Which entry would you like me to delete? Please tell me the amount or category."
    # add intent: find what's missing
    unclear = []
    for entry in entries:
        cat_id, matched, suggested = _match_category(None, entry.get("category", ""), envelopes)
        if not entry.get("amount"):
            unclear.append("amount")
        if suggested:
            unclear.append(f"category '{entry.get('category')}'")
    if not unclear:
        return "Please confirm the amount and category for this entry."
    if len(unclear) == 1:
        return f"Could you clarify {unclear[0]} so I can save it correctly?"
    return f"Could you clarify {unclear[0]} and {unclear[1]} so I can save it correctly?"


def _clear_pending(conv):
    try:
        st = conv.state if isinstance(conv.state, dict) else {}
        st.pop("pending_question", None)
        conv.state = st
        conv.save(update_fields=["state", "updated_at"])
    except Exception:
        pass


def _store_pending(conv, pending):
    try:
        st = conv.state if isinstance(conv.state, dict) else {}
        st["pending_question"] = pending
        conv.state = st
        conv.save(update_fields=["state", "updated_at"])
    except Exception:
        pass


def _final_audio(result, user):
    """Generate Bulbul audio for the result speech."""
    audio, audio_error = None, None
    if sarvam.voice_ready() and result["speech"]:
        try:
            audio = sarvam.text_to_speech(result["speech"])
        except sarvam.SarvamError as exc:
            audio_error = str(exc)
    result["audio"] = audio
    if audio_error:
        result["audio_error"] = audio_error
    result["voice_ready"] = sarvam.voice_ready()
    result["provider"] = "sarvam"


def build_response(user, category, text, history=None):
    """Build the buddy reply using Sarvam Prism intent + 105B tool-calling pipeline.

    Routes on Prism intent: navigate / add / delete / analyse / question.
    Auto-saves entries when Prism confidence >= 0.8 and amount+category are clear;
    otherwise asks one spoken question. Asks before creating a category or deleting.
    """
    envelopes = envelopes_for(user)
    opened = next((item for item in envelopes if str(item["id"]) == str(category)), None)
    name = user.first_name or user.username
    text = (text or "").strip()[:300]
    history = history or []

    result = {
        "speech": "",
        "emotion": "happy",
        "gesture": "wave",
        "drafts": [],
        "audio": None,
        "voice_ready": sarvam.voice_ready(),
        "provider": "sarvam",
        "navigate": None,
        "action": None,
        "entries": [],
        "question": None,
        "undo_id": None,
    }

    if not text:
        speech = fallback_reply(name, opened, envelopes, "", None, [])
        result["speech"] = speech
        result["emotion"], result["gesture"] = "happy", "wave"
    else:
        category_objs = [Category.objects.get(id=e["id"], user=user) for e in envelopes]
        # --- Pending-question follow-up (user answers a clarifying question) ---
        conv, _ = ConversationState.objects.get_or_create(user=user, session_key="voice-default")
        st = conv.state if isinstance(conv.state, dict) else {}
        pending = st.get("pending_question") if isinstance(st.get("pending_question"), dict) else None

        if pending:
            # Treat the user's reply as the answer to the pending question.
            ptype = pending.get("type")
            entries = pending.get("entries", [])
            saved = []
            if ptype == "add_amount":
                # User gave an amount for a pending category.
                try:
                    amount = float(text)
                    if amount > 0:
                        cat_id, matched, suggested = _match_category(user, pending.get("category", ""), envelopes)
                        if cat_id is not None:
                            entry = {
                                "amount": amount,
                                "date": str(timezone.localdate()),
                                "category": pending.get("category", ""),
                                "category_name": matched or pending.get("category", ""),
                                "type": "expense",
                                "description": pending.get("description", ""),
                            }
                            saved_data, error, cat_id2, is_new = _save_entry(user, entry, envelopes)
                            if saved_data:
                                saved.append(saved_data)
                        elif suggested:
                            result["speech"] = f"I don't have a category '{pending.get('category')}'. Shall I create it?"
                            result["action"] = "ask"
                            result["question"] = result["speech"]
                            result["emotion"], result["gesture"] = "worried", "nod"
                            _store_pending(conv, {"type": "confirm_create_category", "category_name": pending.get("category", ""), "amount": amount, "description": pending.get("description", "")})
                            _final_audio(result, user)
                            return result
                except (TypeError, ValueError):
                    pass
                if not saved:
                    result["speech"] = "I didn't catch a valid amount. Please say it like '250'."
                    result["action"] = "ask"
                    result["emotion"], result["gesture"] = "worried", "nod"
            elif ptype == "confirm_create_category":
                if text.strip().lower() in ("yes", "yeah", "sure", "ok", "okay", "create"):
                    cat_name = pending.get("category_name", "")
                    amount = pending.get("amount")
                    try:
                        with db_transaction.atomic():
                            cat = Category.objects.create(user=user, name=cat_name)
                            envelopes = envelopes_for(user)
                            entry = {
                                "amount": amount,
                                "date": str(timezone.localdate()),
                                "category": cat_name,
                                "category_name": cat_name,
                                "type": "expense",
                                "description": pending.get("description", ""),
                            }
                            saved_data, error, cat_id2, is_new = _save_entry(user, entry, envelopes)
                            if saved_data:
                                saved.append(saved_data)
                    except Exception:
                        pass
                if not saved:
                    result["speech"] = "Cancelled. Nothing was saved."
                    result["action"] = "ask"
                    result["emotion"], result["gesture"] = "happy", "nod"
            elif ptype == "add":
                # User is replying to a clarification; re-extract from the new text.
                try:
                    new_entries = sarvam.extract_entries_tool(text, category_objs)
                except sarvam.SarvamError:
                    new_entries = []
                # Merge: prefer new entries, fall back to pending entries.
                merged = new_entries if new_entries else entries
                if merged:
                    can_save = True
                    for entry in merged:
                        cat_id, matched, suggested = _match_category(user, entry.get("category", ""), envelopes)
                        if not entry.get("amount") or cat_id is None:
                            can_save = False
                            break
                    if can_save:
                        for entry in merged:
                            saved_data, error, cat_id, is_new = _save_entry(user, entry, envelopes)
                            if saved_data:
                                saved.append(saved_data)
                if not saved:
                    result["speech"] = "I still couldn't catch the amount and category. Say it like '250 on lunch'."
                    result["action"] = "ask"
                    _store_pending(conv, {"type": "add", "entries": merged or entries, "original_text": text})
                    result["emotion"], result["gesture"] = "worried", "nod"
            if saved:
                total = sum(Decimal(s["amount"]) for s in saved)
                result["speech"] = (
                    f"Saved {len(saved)} entr{'y' if len(saved) == 1 else 'ies'} "
                    f"totaling {inr(total)}."
                )
                result["action"] = "saved"
                result["entries"] = saved
                result["undo_id"] = saved[-1].get("id") if saved else None
                result["emotion"], result["gesture"] = "excited", "jump"
            _clear_pending(conv)
            _final_audio(result, user)
            return result

        # --- Prism intent classification ---
        try:
            intent, prob, _ = sarvam.prism_intent(text)
        except sarvam.SarvamError:
            intent, prob = "question", 0.0

        if intent == "navigate" and prob >= sarvam.PRISM_SAVE_THRESHOLD:
            page, period = _nav_page_from_text(text)
            result["speech"] = f"Opening {page}."
            result["navigate"] = {"page": page, "period": period}
            result["action"] = "navigate"
            result["emotion"], result["gesture"] = "happy", "point"

        elif intent == "add" and prob >= sarvam.PRISM_SAVE_THRESHOLD:
            try:
                entries = sarvam.extract_entries_tool(text, category_objs)
            except sarvam.SarvamError:
                entries = []

            if entries:
                # Check whether every entry can be saved without asking.
                can_save_all = True
                save_errors = []
                for entry in entries:
                    amount_ok = bool(entry.get("amount")) and float(entry["amount"]) > 0
                    cat_id, matched, suggested = _match_category(user, entry.get("category", ""), envelopes)
                    if not amount_ok or cat_id is None:
                        can_save_all = False
                        if suggested:
                            save_errors.append(
                                f"I don't have a category '{entry.get('category')}'. Shall I create it?"
                            )
                        else:
                            save_errors.append(
                                f"Missing amount or category for '{entry.get('category', 'this entry')}'."
                            )

                if can_save_all:
                    saved = []
                    for entry in entries:
                        saved_data, error, cat_id, is_new = _save_entry(user, entry, envelopes)
                        if saved_data:
                            saved.append(saved_data)
                    if saved:
                        total = sum(Decimal(s["amount"]) for s in saved)
                        result["speech"] = (
                            f"Saved {len(saved)} entr{'y' if len(saved) == 1 else 'ies'} "
                            f"totaling {inr(total)}."
                        )
                        result["action"] = "saved"
                        result["entries"] = saved
                        result["undo_id"] = saved[-1].get("id") if saved else None
                        result["emotion"], result["gesture"] = "excited", "jump"
                    else:
                        result["speech"] = "I couldn't save those entries. Please try again."
                        result["action"] = "ask"
                        result["emotion"], result["gesture"] = "worried", "nod"
                else:
                    _store_pending(conv, {"type": "add", "entries": entries, "original_text": text})
                    result["speech"] = save_errors[0] if save_errors else _ask_one_question("add", entries, envelopes, text)
                    result["action"] = "ask"
                    result["question"] = result["speech"]
                    result["entries"] = entries
                    result["emotion"], result["gesture"] = "worried", "nod"
            else:
                _store_pending(conv, {"type": "add", "entries": [], "original_text": text})
                result["speech"] = "I didn't catch an amount or category. Say it like '250 on lunch'."
                result["question"] = result["speech"]
                result["action"] = "ask"
                result["emotion"], result["gesture"] = "worried", "nod"

        elif intent == "add":
            # Low Prism confidence: extract then ask one question.
            try:
                entries = sarvam.extract_entries_tool(text, category_objs)
            except sarvam.SarvamError:
                entries = []
            _store_pending(conv, {"type": "add", "entries": entries, "original_text": text})
            result["speech"] = _ask_one_question("add", entries, envelopes, text)
            result["action"] = "ask"
            result["entries"] = entries
            result["emotion"], result["gesture"] = "worried", "nod"

        elif intent == "delete":
            result["speech"] = _ask_one_question("delete", [], envelopes, text)
            result["action"] = "delete_confirm"
            result["emotion"], result["gesture"] = "worried", "nod"

        elif intent == "analyse":
            try:
                from . import finance
                summary = finance.dashboard_summary(user, timezone.localdate())
                totals = summary["totals"]
                result["speech"] = (
                    f"This month: income {inr(totals['total_income'])}, "
                    f"expenses {inr(totals['total_expenses'])}, "
                    f"net {inr(totals['available_savings'])}."
                )
            except Exception:
                result["speech"] = "I don't have any spending data yet."
            result["navigate"] = {"page": "analysis", "period": "month"}
            result["action"] = "navigate"
            result["emotion"], result["gesture"] = "happy", "point"

        else:
            # question or unknown -> helpful fallback reply
            speech = fallback_reply(name, opened, envelopes, text, None, [])
            result["speech"] = speech
            result["emotion"], result["gesture"] = pick_expression(speech, opened, text, [], None)

    # --- Bulbul text-to-speech ---
    audio, audio_error = None, None
    if sarvam.voice_ready() and result["speech"]:
        try:
            audio = sarvam.text_to_speech(result["speech"])
        except sarvam.SarvamError as exc:
            audio_error = str(exc)
    result["audio"] = audio
    if audio_error:
        result["audio_error"] = audio_error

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
