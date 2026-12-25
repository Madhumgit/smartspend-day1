from datetime import date
from decimal import Decimal

from django.db.models import Sum
from django.utils import timezone

from .models import Category, Transaction


def envelopes_for(user):
    today = timezone.localdate()
    spent = dict(
        Transaction.objects.filter(
            user=user,
            type="expense",
            date__year=today.year,
            date__month=today.month,
        )
        .values_list("category_id")
        .annotate(total=Sum("amount"))
        .order_by()
    )
    result = []
    for category in Category.objects.filter(user=user, is_active=True):
        used = spent.get(category.id, Decimal("0"))
        budget = category.budget
        status = (
            "no_budget" if not budget
            else "over" if used > budget
            else "low" if used * 5 >= budget * 4
            else "ok"
        )
        result.append({
            "id": category.id,
            "name": category.name,
            "color": category.color,
            "budget": str(budget) if budget is not None else None,
            "spent": str(used),
            "remaining": str(budget - used) if budget is not None else None,
            "status": status,
        })
    return result


def clean(entry, envelopes, opened):
    try:
        amount = Decimal(str(entry["amount"]).replace(",", "")).quantize(Decimal("0.01"))
        if not 0 < amount < 10**9:
            return None
        day = date.fromisoformat(entry.get("date") or str(timezone.localdate()))
    except (KeyError, ValueError, TypeError, ArithmeticError):
        return None
    name = str(entry.get("category") or opened or "")
    match = next((envelope for envelope in envelopes if envelope["name"].lower() == name.lower()), None)
    return {
        "amount": str(amount),
        "date": day.isoformat(),
        "type": "income" if entry.get("type") == "income" else "expense",
        "category": match["id"] if match else None,
        "category_name": match["name"] if match else name or None,
        "description": str(entry.get("description") or "")[:200],
    }
