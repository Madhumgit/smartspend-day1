from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Category, Transaction
from .parser import parse
from .serializers import TransactionSerializer


@api_view(["POST"])
def parse_entry(request):
    """Turn a sentence into a draft without saving it."""
    text = request.data.get("text", "")
    if not isinstance(text, str):
        return Response({"text": ["Enter a text spending plan."]}, status=400)
    text = text[:200]
    draft = parse(text, timezone.localdate())
    mine = Category.objects.filter(user=request.user, is_active=True)
    match = next((category for category in mine if category.name.lower() in text.lower()), None)
    if not match and draft["category_name"]:
        match = mine.filter(name__iexact=draft["category_name"]).first()
    draft["category"] = match.id if match else None
    if match:
        draft["category_name"] = match.name
    return Response(draft)


@api_view(["GET"])
def calendar(request):
    """Return each day's totals and entries for a YYYY-MM month."""
    month = request.query_params.get("month") or timezone.localdate().strftime("%Y-%m")
    try:
        year, number = map(int, month.split("-"))
        if not 1 <= year <= 9999 or not 1 <= number <= 12:
            raise ValueError
    except ValueError:
        return Response({"month": ["Use a valid YYYY-MM month."]}, status=400)

    rows = Transaction.objects.filter(
        user=request.user,
        date__year=year,
        date__month=number,
    ).select_related("category")
    days = {}
    for row in rows:
        day = days.setdefault(
            row.date.isoformat(),
            {"expense": 0, "income": 0, "entries": []},
        )
        day[row.type] += row.amount
        day["entries"].append(
            TransactionSerializer(row, context={"request": request}).data
        )
    for day in days.values():
        day["expense"] = str(day["expense"])
        day["income"] = str(day["income"])
    return Response(days)
