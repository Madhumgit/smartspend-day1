import random
from decimal import Decimal

from django.utils import timezone
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from .assistant import clean, envelopes_for
from .parser import parse

OPENINGS = [
    "Hi {name}! Your {envelope} envelope is open. What are you planning?",
    "{name}, let's take a look at {envelope}. What should we add?",
    "Hello {name}! Tell me what's happening with {envelope}.",
    "Your {envelope} envelope is ready, {name}. What's the plan?",
]


class CharacterSpeakThrottle(UserRateThrottle):
    rate = "20/min"


def spending_summary(envelope):
    summary = f"You've spent ₹{envelope['spent']} in {envelope['name']} this month."
    if envelope["budget"] is not None:
        remaining = Decimal(envelope["remaining"])
        if envelope["status"] == "over":
            summary += f" That's ₹{abs(remaining):,.0f} over budget."
        else:
            summary += f" ₹{remaining:,.0f} remains."
    return summary


@api_view(["POST"])
@throttle_classes([CharacterSpeakThrottle])
def character(request):
    text = request.data.get("text", "")
    if not isinstance(text, str):
        return Response({"text": ["Enter a text message."]}, status=400)
    text = text.strip()[:300]

    envelopes = envelopes_for(request.user)
    opened = next(
        (item for item in envelopes if str(item["id"]) == str(request.data.get("category"))),
        None,
    )
    name = request.user.first_name or request.user.username
    emotion = "worried" if opened and opened["status"] in ("low", "over") else "happy"
    gesture = "wave"
    drafts = []

    if not text:
        speech = random.choice(OPENINGS).format(
            name=name,
            envelope=opened["name"] if opened else "money",
        )
        if opened:
            speech += " " + spending_summary(opened)
    else:
        draft = parse(text, timezone.localdate())
        if draft["amount"]:
            draft["category"] = opened["name"] if opened else draft["category_name"]
            parsed = clean(draft, envelopes, opened["name"] if opened else None)
            if parsed and parsed["category"]:
                drafts = [parsed]
                emotion = "happy"
                gesture = "point"
                speech = (
                    f"I heard ₹{parsed['amount']} for {parsed['category_name']}. "
                    "Check the draft and save it when it looks right."
                )
            else:
                speech = "I heard the amount, but couldn't match it to an envelope. Open a category and try again."
                gesture = "nod"
        elif opened:
            speech = spending_summary(opened) + " Tell me an amount if you'd like to add a draft."
            gesture = "point"
        else:
            speech = "Open a category envelope first, then tell me what you'd like to add."
            gesture = "wave"

    return Response({
        "speech": speech,
        "emotion": emotion,
        "gesture": gesture,
        "drafts": drafts,
        "audio": None,
    })
