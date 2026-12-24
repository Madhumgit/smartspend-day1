from decimal import Decimal

from django.db.models import Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Category, Transaction


@api_view(["GET"])
def envelopes(request):
    today = timezone.localdate()
    spent = dict(
        Transaction.objects.filter(
            user=request.user,
            type="expense",
            date__year=today.year,
            date__month=today.month,
        )
        .values_list("category_id")
        .annotate(total=Sum("amount"))
        .order_by()
    )
    result = []
    for category in Category.objects.filter(user=request.user, is_active=True):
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
    return Response(result)
