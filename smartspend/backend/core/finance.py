"""Deterministic financial calculations. Every number shown or spoken comes from here."""
import re
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from statistics import median

from django.db.models import Count, Q, Sum
from django.utils import timezone

from .models import Category, FinancialGoal, FinancialMemory, Transaction, profile_for

ZERO = Decimal("0")
CENT = Decimal("0.01")
MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


def D(value):
    if value in (None, ""):
        return ZERO
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value).replace(",", "").strip())
    except (InvalidOperation, ValueError, TypeError):
        return ZERO


def q(value):
    return D(value).quantize(CENT, rounding="ROUND_HALF_UP")


def _group_indian(whole):
    if len(whole) <= 3:
        return whole
    head, tail = whole[:-3], whole[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def inr(value, decimals=None):
    """Format a number as Indian rupees: ₹1,50,000 or ₹1,250.50."""
    amount = D(value)
    negative = amount < 0
    amount = abs(amount)
    if decimals is None:
        decimals = 2 if amount % 1 else 0
    text = f"{amount:.{decimals}f}"
    whole, _, frac = text.partition(".")
    whole = _group_indian(whole)
    body = f"{whole}.{frac}" if frac else whole
    return f"{'-' if negative else ''}₹{body}"


def pct(part, whole):
    whole = D(whole)
    if whole == 0:
        return None
    return q(D(part) / whole * 100)


def change_pct(current, previous):
    current, previous = D(current), D(previous)
    if previous == 0:
        return None
    return q((current - previous) / abs(previous) * 100)


def month_bounds(year, month):
    return date(year, month, 1), date(year, month, monthrange(year, month)[1])


def add_months(year, month, delta):
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def week_bounds(day):
    start = day - timedelta(days=day.weekday())
    return start, start + timedelta(days=6)


def month_label(year, month):
    return f"{MONTH_NAMES[month - 1]} {year}"


def pretty_date(day):
    return f"{day.day} {MONTH_NAMES[day.month - 1]} {day.year}"


# ---------------------------------------------------------------- totals
def period_totals(user, start, end):
    agg = Transaction.objects.filter(user=user, date__gte=start, date__lte=end).aggregate(
        income=Sum("amount", filter=Q(type="income")),
        expense=Sum("amount", filter=Q(type="expense")),
        count=Count("id"),
    )
    income, expense = q(agg["income"] or ZERO), q(agg["expense"] or ZERO)
    net = q(income - expense)
    rate = pct(net, income) if income > 0 else ZERO
    return {
        "income": str(income),
        "expense": str(expense),
        "net": str(net),
        "savings_rate": str(q(rate)),
        "count": agg["count"] or 0,
    }


def category_breakdown(user, start, end, tx_type="expense"):
    rows = (
        Transaction.objects.filter(user=user, type=tx_type, date__gte=start, date__lte=end)
        .values("category_id", "category__name", "category__color", "category__budget")
        .annotate(total=Sum("amount"), count=Count("id"))
        .order_by("-total")
    )
    grand = sum((D(row["total"]) for row in rows), ZERO)
    result = []
    for row in rows:
        total = D(row["total"])
        budget = row["category__budget"]
        remaining = q(budget - total) if budget is not None else None
        if budget is None:
            status = "no_budget"
        elif total > budget:
            status = "over"
        elif total * 5 >= budget * 4:
            status = "low"
        else:
            status = "ok"
        result.append({
            "category_id": row["category_id"],
            "name": row["category__name"],
            "color": row["category__color"],
            "total": str(q(total)),
            "count": row["count"],
            "share": str(q(pct(total, grand) or ZERO)),
            "budget": str(q(budget)) if budget is not None else None,
            "remaining": str(remaining) if remaining is not None else None,
            "status": status,
        })
    return result


def budget_overview(user, year, month):
    profile = profile_for(user)
    start, end = month_bounds(year, month)
    spent_map = dict(
        Transaction.objects.filter(
            user=user, type="expense", date__gte=start, date__lte=end
        ).values_list("category_id").annotate(total=Sum("amount")).order_by()
    )
    categories = []
    budget_sum = ZERO
    for category in Category.objects.filter(user=user, is_active=True).order_by("id"):
        spent = q(spent_map.get(category.id, ZERO))
        budget = q(category.budget) if category.budget is not None else None
        if budget is not None and budget > 0:
            budget_sum += budget
        if budget is None or budget <= 0:
            status = "no_budget"
            used = ZERO
            remaining = None
        else:
            remaining = q(budget - spent)
            used = q(min(D("100"), spent / budget * 100))
            status = "over" if spent > budget else "low" if spent * 5 >= budget * 4 else "ok"
        categories.append({
            "id": category.id,
            "name": category.name,
            "color": category.color,
            "budget": str(budget) if budget is not None else None,
            "spent": str(spent),
            "remaining": str(remaining) if remaining is not None else None,
            "used_percent": str(used),
            "status": status,
        })
    profile_budget = q(profile.monthly_budget) if profile.monthly_budget is not None else None
    effective = profile_budget if profile_budget and profile_budget > 0 else (q(budget_sum) if budget_sum > 0 else None)
    month_spend = q(
        Transaction.objects.filter(user=user, type="expense", date__gte=start, date__lte=end)
        .aggregate(total=Sum("amount"))["total"] or ZERO
    )
    if effective is None:
        remaining = None
        used = None
        status = "no_budget"
    else:
        remaining = q(effective - month_spend)
        used = q(min(D("100"), month_spend / effective * 100))
        status = "over" if month_spend > effective else "low" if month_spend * 5 >= effective * 4 else "ok"
    return {
        "month": f"{year:04d}-{month:02d}",
        "monthly_budget": str(effective) if effective is not None else None,
        "budget_source": "profile" if profile_budget and profile_budget > 0 else ("categories" if budget_sum > 0 else None),
        "month_spend": str(month_spend),
        "budget_remaining": str(remaining) if remaining is not None else None,
        "budget_used_percent": str(used) if used is not None else None,
        "status": status,
        "categories": categories,
    }


# ---------------------------------------------------------------- goals
def goal_progress(goal, today=None):
    today = today or timezone.localdate()
    target = q(goal.target_amount)
    saved = q(goal.saved_amount)
    remaining = q(max(target - saved, ZERO))
    percent = q(saved / target * 100) if target > 0 else ZERO
    months_left = None
    required_monthly = None
    on_track = True
    if goal.status == "achieved" or saved >= target:
        on_track = True
        required_monthly = "0.00"
    elif goal.target_date:
        days_left = (goal.target_date - today).days
        months_left = max(1, (days_left + 29) // 30) if days_left > 0 else 0
        if days_left < 0:
            on_track = False
            required_monthly = str(remaining)
        else:
            required_monthly = str(q(remaining / months_left))
    return {
        "id": goal.id,
        "name": goal.name,
        "target_amount": str(target),
        "saved_amount": str(saved),
        "remaining": str(remaining),
        "percent": str(min(percent, D("100"))),
        "raw_percent": str(percent),
        "target_date": goal.target_date.isoformat() if goal.target_date else None,
        "months_left": months_left,
        "required_monthly": required_monthly,
        "priority": goal.priority,
        "status": goal.status,
        "achieved": saved >= target or goal.status == "achieved",
        "on_track": on_track,
    }


def goals_overview(user, today=None):
    goals = [goal_progress(goal, today) for goal in FinancialGoal.objects.filter(user=user)]
    total_target = sum((D(g["target_amount"]) for g in goals), ZERO)
    total_saved = sum((D(g["saved_amount"]) for g in goals), ZERO)
    return {
        "goals": goals,
        "count": len(goals),
        "active": sum(1 for g in goals if g["status"] == "active"),
        "achieved": sum(1 for g in goals if g["achieved"]),
        "total_target": str(q(total_target)),
        "total_saved": str(q(total_saved)),
    }


# ---------------------------------------------------------------- series
def monthly_trend(user, today=None, months=6):
    today = today or timezone.localdate()
    series = []
    for offset in range(months - 1, -1, -1):
        year, month = add_months(today.year, today.month, -offset)
        start, end = month_bounds(year, month)
        totals = period_totals(user, start, end)
        series.append({
            "key": f"{year:04d}-{month:02d}",
            "label": MONTH_NAMES[month - 1][:3],
            "full_label": month_label(year, month),
            "income": totals["income"],
            "expense": totals["expense"],
            "savings": totals["net"],
        })
    return series


def weekly_trend(user, today=None, weeks=8):
    today = today or timezone.localdate()
    _, this_sunday = week_bounds(today)
    series = []
    for offset in range(weeks - 1, -1, -1):
        end = this_sunday - timedelta(days=7 * offset)
        start = end - timedelta(days=6)
        totals = period_totals(user, start, end)
        series.append({
            "key": start.isoformat(),
            "label": f"{start.day} {MONTH_NAMES[start.month - 1][:3]}",
            "start": start.isoformat(),
            "end": end.isoformat(),
            "income": totals["income"],
            "expense": totals["expense"],
            "savings": totals["net"],
        })
    return series


def daily_series(user, start, end):
    rows = (
        Transaction.objects.filter(user=user, date__gte=start, date__lte=end)
        .values("date", "type")
        .annotate(total=Sum("amount"))
        .order_by()
    )
    bucket = {}
    for row in rows:
        key = row["date"].isoformat()
        bucket.setdefault(key, {"income": ZERO, "expense": ZERO})[row["type"]] += D(row["total"])
    days = []
    cursor = start
    while cursor <= end:
        entry = bucket.get(cursor.isoformat(), {"income": ZERO, "expense": ZERO})
        days.append({
            "date": cursor.isoformat(),
            "day": cursor.day,
            "weekday": cursor.strftime("%a"),
            "income": str(q(entry["income"])),
            "expense": str(q(entry["expense"])),
        })
        cursor += timedelta(days=1)
    return days


def top_transactions(user, start, end, limit=5):
    rows = (
        Transaction.objects.filter(user=user, type="expense", date__gte=start, date__lte=end)
        .select_related("category").order_by("-amount")[:limit]
    )
    return [
        {
            "id": row.id,
            "date": row.date.isoformat(),
            "amount": str(q(row.amount)),
            "category": row.category.name,
            "description": row.description,
        }
        for row in rows
    ]


# ---------------------------------------------------------------- anomalies
def unusual_days(user, start, end):
    """Days whose spending is far above the user's normal daily spending."""
    daily = daily_series(user, start, end)
    values = [D(day["expense"]) for day in daily if D(day["expense"]) > 0]
    if len(values) < 3:
        return []
    average = sum(values, ZERO) / len(values)
    typical = D(median(values))
    threshold = max(average * 2, typical * 3)
    if threshold <= 0:
        return []
    return [
        {
            "date": day["date"],
            "amount": day["expense"],
            "reason": f"Spent {inr(day['expense'])} in one day, well above your usual {inr(average)} on active days.",
        }
        for day in daily
        if D(day["expense"]) >= threshold and D(day["expense"]) > D("500")
    ]


def unusual_transactions(user, start, end, limit=3):
    rows = list(
        Transaction.objects.filter(user=user, type="expense", date__gte=start, date__lte=end)
        .select_related("category").order_by("-amount")
    )
    if len(rows) < 3:
        return []
    typical = D(median([D(row.amount) for row in rows]))
    threshold = max(typical * 4, D("1000"))
    picked = [row for row in rows if D(row.amount) >= threshold][:limit]
    return [
        {
            "id": row.id,
            "date": row.date.isoformat(),
            "amount": str(q(row.amount)),
            "category": row.category.name,
            "description": row.description,
            "reason": f"{inr(row.amount)} in {row.category.name} is much larger than your typical expense of about {inr(typical)}.",
        }
        for row in picked
    ]


def recurring_patterns(user, start, end, previous_start, previous_end):
    current = {item["category_id"]: item for item in category_breakdown(user, start, end)}
    previous = {item["category_id"]: item for item in category_breakdown(user, previous_start, previous_end)}
    patterns = []
    for key, item in current.items():
        if key not in previous:
            continue
        now, before = D(item["total"]), D(previous[key]["total"])
        if before <= 0:
            continue
        delta = abs(now - before) / before
        if delta <= D("0.2") and item["count"] >= 1:
            patterns.append({
                "category": item["name"],
                "amount": item["total"],
                "previous_amount": previous[key]["total"],
                "change_percent": str(change_pct(now, before)),
                "detail": f"About {inr(item['total'])} in {item['name']} again this period, close to the previous {inr(before)}.",
            })
    return patterns


# ---------------------------------------------------------------- dashboard
def dashboard_summary(user, today=None):
    today = today or timezone.localdate()
    profile = profile_for(user)
    month_start, month_end = month_bounds(today.year, today.month)
    prev_year, prev_month = add_months(today.year, today.month, -1)
    prev_start, prev_end = month_bounds(prev_year, prev_month)
    week_start, week_end = week_bounds(today)
    all_time = Transaction.objects.filter(user=user).aggregate(
        income=Sum("amount", filter=Q(type="income")),
        expense=Sum("amount", filter=Q(type="expense")),
    )
    total_balance = q(D(all_time["income"] or ZERO) - D(all_time["expense"] or ZERO))
    current = period_totals(user, month_start, month_end)
    previous = period_totals(user, prev_start, prev_end)
    week = period_totals(user, week_start, min(week_end, today))
    today_totals = period_totals(user, today, today)
    budget = budget_overview(user, today.year, today.month)
    categories = category_breakdown(user, month_start, month_end)
    goals = goals_overview(user, today)

    month_change = change_pct(current["expense"], previous["expense"])
    income_change = change_pct(current["income"], previous["income"])
    savings_change = change_pct(current["net"], previous["net"])

    return {
        "today": today.isoformat(),
        "month": f"{today.year:04d}-{today.month:02d}",
        "month_label": month_label(today.year, today.month),
        "user": {
            "name": user.first_name or user.username,
            "username": user.username,
            "email": user.email,
            "currency": profile.currency,
            "language": profile.language,
            "theme": profile.theme,
        },
        "totals": {
            "total_balance": str(total_balance),
            "total_income": current["income"],
            "total_expenses": current["expense"],
            "available_savings": current["net"],
            "savings_rate": current["savings_rate"],
            "monthly_budget": budget["monthly_budget"],
            "budget_remaining": budget["budget_remaining"],
            "budget_used_percent": budget["budget_used_percent"],
            "daily_spending": today_totals["expense"],
            "weekly_spending": week["expense"],
            "monthly_spending": current["expense"],
            "income": current["income"],
        },
        "comparison": {
            "previous_month": prev_month,
            "previous_label": month_label(prev_year, prev_month),
            "previous_income": previous["income"],
            "previous_expense": previous["expense"],
            "previous_savings": previous["net"],
            "expense_change_percent": str(month_change) if month_change is not None else None,
            "income_change_percent": str(income_change) if income_change is not None else None,
            "savings_change_percent": str(savings_change) if savings_change is not None else None,
        },
        "budget": budget,
        "categories": categories,
        "monthly_trend": monthly_trend(user, today, 6),
        "weekly_trend": weekly_trend(user, today, 8),
        "daily_spending_this_month": daily_series(user, month_start, today),
        "goals": goals,
        "insights": insights(user, today),
    }


def data_summary_text(data):
    """Deterministic, data-only dashboard summary used when Sarvam is unavailable."""
    totals = data["totals"]
    comparison = data["comparison"]
    parts = [
        f"This month you received {inr(totals['total_income'])} and spent {inr(totals['total_expenses'])}, "
        f"leaving {inr(totals['available_savings'])} in savings."
    ]
    change = comparison["expense_change_percent"]
    if change is not None:
        direction = "higher" if D(change) > 0 else "lower" if D(change) < 0 else "the same as"
        if D(change) == 0:
            parts.append(f"Spending is the same as {comparison['previous_label']}.")
        else:
            parts.append(
                f"Spending is {abs(D(change)):.0f}% {direction} than {comparison['previous_label']}."
            )
    if data["categories"]:
        top = data["categories"][0]
        parts.append(f"Your largest expense category is {top['name']} at {inr(top['total'])} ({D(top['share']):.0f}% of spending).")
    budget = data["budget"]
    if budget["monthly_budget"]:
        remaining = D(budget["budget_remaining"])
        if remaining < 0:
            parts.append(f"You are {inr(abs(remaining))} over your monthly budget.")
        else:
            parts.append(f"You have {inr(remaining)} left of your {inr(budget['monthly_budget'])} budget.")
    if not data["categories"]:
        parts.append("Add your first expense or income to see personalised insights.")
    return " ".join(parts)


# ---------------------------------------------------------------- insights
def insights(user, today=None):
    today = today or timezone.localdate()
    profile = profile_for(user)
    month_start, month_end = month_bounds(today.year, today.month)
    prev_year, prev_month = add_months(today.year, today.month, -1)
    prev_start, prev_end = month_bounds(prev_year, prev_month)
    current = period_totals(user, month_start, today)
    previous = period_totals(user, prev_start, min(prev_end, prev_start.replace(day=min(today.day, monthrange(prev_year, prev_month)[1]))))
    alerts = []

    month_change = change_pct(current["expense"], previous["expense"])
    if month_change is not None and previous["expense"] != "0.00" and abs(month_change) >= 15:
        rising = month_change > 0
        alerts.append({
            "id": "spending-change",
            "severity": "warning" if rising else "positive",
            "title": f"Spending is {'up' if rising else 'down'} {abs(month_change):.0f}% vs last month",
            "message": f"You spent {inr(current['expense'])} so far this month against {inr(previous['expense'])} by the same point last month.",
            "reason": f"Compared this month's {current['count']} transactions with the same part of {month_label(prev_year, prev_month)}.",
            "page": "analysis",
        })

    budget = budget_overview(user, today.year, today.month)
    for category in budget["categories"]:
        if category["status"] == "over":
            alerts.append({
                "id": f"budget-over-{category['id']}",
                "severity": "critical",
                "title": f"{category['name']} is over budget",
                "message": f"You've spent {inr(category['spent'])} against a {inr(category['budget'])} budget, {inr(abs(D(category['remaining'])))} over.",
                "reason": f"Based on this month's recorded {category['name']} expenses and its budget limit.",
                "page": "analysis",
            })
        elif category["status"] == "low":
            alerts.append({
                "id": f"budget-low-{category['id']}",
                "severity": "warning",
                "title": f"{category['name']} is near its limit",
                "message": f"{category['used_percent'].split('.')[0]}% of the {inr(category['budget'])} budget is used; only {inr(category['remaining'])} remains.",
                "reason": f"More than 80% of the {category['name']} budget has been used this month.",
                "page": "analysis",
            })
    if not any(a["severity"] == "critical" for a in alerts) and budget["status"] in ("low", "over"):
        title = "Monthly budget exceeded" if budget["status"] == "over" else "Approaching your monthly budget"
        alerts.append({
            "id": "monthly-budget",
            "severity": "critical" if budget["status"] == "over" else "warning",
            "title": title,
            "message": f"You've used {inr(budget['month_spend'])} of your {inr(budget['monthly_budget'])} budget.",
            "reason": "Your total spending this month is compared with the monthly budget you set.",
            "page": "dashboard",
        })

    if current["income"] != "0.00" and D(current["net"]) < 0:
        alerts.append({
            "id": "negative-savings",
            "severity": "warning",
            "title": "You are spending more than you earn this month",
            "message": f"Expenses of {inr(current['expense'])} are {inr(abs(D(current['net'])))} more than income of {inr(current['income'])}.",
            "reason": "Total recorded expenses are higher than total recorded income this month.",
            "page": "dashboard",
        })
    elif current["income"] != "0.00" and D(previous["income"]) > 0 and D(previous["net"]) > 0:
        savings_change = change_pct(current["net"], previous["net"])
        if savings_change is not None and savings_change <= -20:
            alerts.append({
                "id": "savings-down",
                "severity": "warning",
                "title": f"Savings are down {abs(savings_change):.0f}% vs last month",
                "message": f"You've saved {inr(current['net'])} this month vs {inr(previous['net'])} by the same point last month.",
                "reason": "Income minus expenses for the same number of days each month.",
                "page": "analysis",
            })

    if profile.savings_target and current["income"] != "0.00":
        target = q(profile.savings_target)
        saved = D(current["net"])
        if saved < target:
            alerts.append({
                "id": "savings-target",
                "severity": "info",
                "title": "Behind your monthly savings target",
                "message": f"You're {inr(target - saved)} short of your {inr(target)} savings target this month.",
                "reason": "Your savings target is set in your financial profile.",
                "page": "profile",
            })

    top = None
    if budget["categories"]:
        spent_total = D(budget["month_spend"])
        over_window = [c for c in budget["categories"] if c["status"] in ("over", "low")]
        if spent_total > 0 and len(over_window) == 0 and budget["status"] in ("ok", "no_budget"):
            pass
    # Goal reminders (only for active goals with a target date and real progress).
    for item in goals_overview(user, today)["goals"]:
        if item["achieved"] or item["status"] != "active":
            continue
        if item["target_date"] and item["months_left"] is not None and item["months_left"] <= 12:
            if not item["on_track"]:
                alerts.append({
                    "id": f"goal-{item['id']}",
                    "severity": "warning",
                    "title": f"Goal '{item['name']}' needs attention",
                    "message": f"{inr(item['remaining'])} left to reach {inr(item['target_amount'])}.",
                    "reason": "The goal's target date has passed while the saved amount is still below target.",
                    "page": "profile",
                })
            elif D(item["remaining"]) > 0 and item["months_left"] <= 6:
                alerts.append({
                    "id": f"goal-{item['id']}",
                    "severity": "info",
                    "title": f"Goal '{item['name']}': {item['percent'].split('.')[0]}% funded",
                    "message": f"Save about {inr(item['required_monthly'])} per month for the next {item['months_left']} month(s) to stay on track.",
                    "reason": f"Based on {inr(item['remaining'])} remaining and the target date {item['target_date']}.",
                    "page": "profile",
                })
    order = {"critical": 0, "warning": 1, "info": 2, "positive": 3}
    alerts.sort(key=lambda alert: order.get(alert["severity"], 4))
    return alerts[:5]


# ---------------------------------------------------------------- reports
def _period_compare(current, previous):
    return {
        "income_change_percent": _num_or_none(change_pct(current["income"], previous["income"])),
        "expense_change_percent": _num_or_none(change_pct(current["expense"], previous["expense"])),
        "savings_change_percent": _num_or_none(change_pct(current["net"], previous["net"])),
    }


def _num_or_none(value):
    return str(value) if value is not None else None


def weekly_report(user, anchor=None, today=None):
    today = today or timezone.localdate()
    anchor = anchor or today
    start, end = week_bounds(anchor)
    prev_start, prev_end = start - timedelta(days=7), end - timedelta(days=7)
    current = period_totals(user, start, end)
    previous = period_totals(user, prev_start, prev_end)
    categories = category_breakdown(user, start, end)
    daily = daily_series(user, start, end)
    anomalies = unusual_days(user, start, end)
    comparison = _period_compare(current, previous)
    budget = budget_overview(user, end.year, end.month)
    report = {
        "period_type": "weekly",
        "start": start.isoformat(),
        "end": end.isoformat(),
        "label": f"{pretty_date(start)} – {pretty_date(end)}",
        "totals": current,
        "previous": previous,
        "previous_label": f"{pretty_date(prev_start)} – {pretty_date(prev_end)}",
        "comparison": comparison,
        "categories": categories,
        "highest_category": categories[0] if categories else None,
        "lowest_category": categories[-1] if categories else None,
        "daily": daily,
        "weekly_totals": [],
        "unusual_days": anomalies,
        "unusual_transactions": unusual_transactions(user, start, end),
        "recurring": recurring_patterns(user, start, end, prev_start, prev_end),
        "budget": budget,
        "top_transactions": top_transactions(user, start, end),
        "observations": [],
    }
    report["observations"] = report_observations(report)
    return report


def monthly_report(user, year, month, today=None):
    today = today or timezone.localdate()
    start, end = month_bounds(year, month)
    prev_year, prev_month = add_months(year, month, -1)
    prev_start, prev_end = month_bounds(prev_year, prev_month)
    current = period_totals(user, start, end)
    previous = period_totals(user, prev_start, prev_end)
    categories = category_breakdown(user, start, end)
    daily = daily_series(user, start, end)
    weeks = []
    cursor = start
    while cursor <= end:
        week_end = min(cursor + timedelta(days=6 - cursor.weekday()), end)
        totals = period_totals(user, cursor, week_end)
        weeks.append({
            "start": cursor.isoformat(),
            "end": week_end.isoformat(),
            "label": f"{cursor.day}–{week_end.day} {MONTH_NAMES[week_end.month - 1][:3]}",
            "income": totals["income"],
            "expense": totals["expense"],
            "savings": totals["net"],
        })
        cursor = week_end + timedelta(days=1)
    comparison = _period_compare(current, previous)
    report = {
        "period_type": "monthly",
        "start": start.isoformat(),
        "end": end.isoformat(),
        "label": month_label(year, month),
        "month": f"{year:04d}-{month:02d}",
        "totals": current,
        "previous": previous,
        "previous_label": month_label(prev_year, prev_month),
        "comparison": comparison,
        "categories": categories,
        "highest_category": categories[0] if categories else None,
        "lowest_category": categories[-1] if categories else None,
        "daily": daily,
        "weekly_totals": weeks,
        "unusual_days": unusual_days(user, start, end),
        "unusual_transactions": unusual_transactions(user, start, end),
        "recurring": recurring_patterns(user, start, end, prev_start, prev_end),
        "budget": budget_overview(user, year, month),
        "top_transactions": top_transactions(user, start, end),
        "observations": [],
    }
    report["observations"] = report_observations(report)
    return report


def custom_report(user, start, end, today=None):
    days = (end - start).days + 1
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)
    current = period_totals(user, start, end)
    previous = period_totals(user, prev_start, prev_end)
    categories = category_breakdown(user, start, end)
    report = {
        "period_type": "custom",
        "start": start.isoformat(),
        "end": end.isoformat(),
        "label": f"{pretty_date(start)} – {pretty_date(end)}",
        "totals": current,
        "previous": previous,
        "previous_label": f"{pretty_date(prev_start)} – {pretty_date(prev_end)}",
        "comparison": _period_compare(current, previous),
        "categories": categories,
        "highest_category": categories[0] if categories else None,
        "lowest_category": categories[-1] if categories else None,
        "daily": daily_series(user, start, end) if days <= 62 else [],
        "weekly_totals": [],
        "unusual_days": unusual_days(user, start, end) if days <= 62 else [],
        "unusual_transactions": unusual_transactions(user, start, end),
        "recurring": recurring_patterns(user, start, end, prev_start, prev_end),
        "budget": None,
        "top_transactions": top_transactions(user, start, end),
        "observations": [],
    }
    report["observations"] = report_observations(report)
    return report


def report_observations(report):
    """Data-backed observations (no LLM needed)."""
    obs = []
    totals = report["totals"]
    comparison = report["comparison"]
    change = comparison.get("expense_change_percent")
    if totals["count"] == 0:
        return ["No transactions were recorded in this period."]
    if change is not None:
        if D(change) > 0:
            obs.append(
                f"You spent {inr(totals['expense'])} this period, {abs(D(change)):.0f}% higher than the previous period ({inr(report['previous']['expense'])})."
            )
        elif D(change) < 0:
            obs.append(
                f"You spent {inr(totals['expense'])} this period, {abs(D(change)):.0f}% lower than the previous period ({inr(report['previous']['expense'])})."
            )
        else:
            obs.append(f"Spending of {inr(totals['expense'])} matched the previous period.")
    else:
        obs.append(f"You spent {inr(totals['expense'])} and received {inr(totals['income'])} this period.")
    top = report.get("highest_category")
    if top:
        obs.append(f"{top['name']} was your highest spending category at {inr(top['total'])} ({D(top['share']):.0f}% of expenses).")
    if totals["income"] != "0.00":
        obs.append(f"Your savings rate for the period was {D(totals['savings_rate']):.0f}%, leaving {inr(totals['net'])}.")
    for day in report.get("unusual_days", [])[:1]:
        obs.append(f"Unusual spending on {pretty_date(date.fromisoformat(day['date']))}: {inr(day['amount'])}.")
    for pattern in report.get("recurring", [])[:1]:
        obs.append(f"Recurring spending: {pattern['category']} cost about {inr(pattern['amount'])} again, similar to the previous period.")
    for tx in report.get("unusual_transactions", [])[:1]:
        obs.append(f"Largest unusual transaction: {inr(tx['amount'])} in {tx['category']} on {pretty_date(date.fromisoformat(tx['date']))}.")
    return obs


def improvement_opportunities(user, report, today=None):
    today = today or timezone.localdate()
    profile = profile_for(user)
    items = []
    totals = report["totals"]
    if totals["count"] == 0:
        return items
    budget = report.get("budget")
    if budget:
        for category in budget["categories"]:
            if category["status"] == "over":
                items.append(f"Reduce {category['name']} spending by {inr(abs(D(category['remaining'])))} to return within its {inr(category['budget'])} budget.")
            elif category["status"] == "low":
                items.append(f"Slow down on {category['name']}: only {inr(category['remaining'])} of its budget remains.")
    top = report.get("highest_category")
    if top and D(top["share"]) >= 35:
        items.append(f"{top['name']} takes {D(top['share']):.0f}% of your spending. A weekly cap on it could free up more savings.")
    income = D(totals["income"])
    if income > 0 and D(totals["savings_rate"]) < 20:
        gap = q(income * D("0.2") - D(totals["net"]))
        if gap > 0:
            items.append(f"A 20% savings rate would mean saving about {inr(gap)} more this period. Try trimming your top category first.")
    if profile.savings_target and report["period_type"] == "monthly":
        target = q(profile.savings_target)
        if D(totals["net"]) < target:
            items.append(f"You're {inr(target - D(totals['net']))} short of your {inr(target)} monthly savings target.")
    if income == 0 and D(totals["expense"]) > 0 and report["period_type"] in ("weekly", "monthly"):
        items.append("Record your income so savings rate and goal insights are accurate.")
    for tx in report.get("unusual_transactions", [])[:1]:
        items.append(f"Review the {inr(tx['amount'])} expense in {tx['category']} on {pretty_date(date.fromisoformat(tx['date']))} to check whether it was planned.")
    return items[:5]


# ---------------------------------------------------------------- extraction (rules)
INCOME_WORDS = {"received", "received", "earned", "salary", "stipend", "income", "credited", "got", "bonus", "refund", "cashback", "dividend", "interest", "freelance", "paid me"}
PAYMENT_WORDS = {
    "cash": "cash",
    "upi": "upi", "gpay": "upi", "phonepe": "upi", "paytm": "upi", "bhim": "upi",
    "card": "card", "debit card": "card", "credit card": "card",
    "netbanking": "netbanking", "net banking": "netbanking", "bank transfer": "netbanking", "neft": "netbanking", "imps": "netbanking",
    "wallet": "wallet",
}
CATEGORY_KEYWORDS = {
    "Food": "food lunch dinner breakfast snack snacks tea coffee grocery groceries restaurant hotel swiggy zomato canteen mess meal meals pizza burger biryani tiffin",
    "Travel": "travel petrol diesel bus auto cab taxi train metro flight uber ola ticket tickets fuel toll parking",
    "Shopping": "shopping clothes shoes shirt dress amazon flipkart myntra ajio kurta saree",
    "Bills": "bill bills electricity water recharge internet wifi broadband gas cylinder mobile dth phone",
    "Rent": "rent rent",
    "Entertainment": "movie movies cinema game games netflix prime hotstar spotify concert party",
    "Pet Care": "pet dog cat vet",
    "Healthcare": "doctor medicine hospital pharmacy medical clinic tablet tablets lab test",
    "Salary": "salary stipend",
    "Education": "course book books fee fees tuition exam college school udemy",
    "Gifts": "gift gifts donated donation",
    "Savings": "sip mutual fund investment stocks shares fd rd ppf nps",
}


def extract_transaction(text, today=None, categories=None):
    """Rule-based extraction used as fallback and as a sanity check for LLM extraction."""
    from .parser import find_date  # local import to avoid circular import at module load

    today = today or timezone.localdate()
    original = (text or "").strip()
    low = original.lower()
    when, used_phrase = find_date(low, today)
    rest = low.replace(used_phrase, " ") if used_phrase else low
    amount = None
    for match in re.finditer(r"(?<![\w.])(?:₹|rs\.?|inr)?\s*(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)\s*(k|thousand|lakh|lac|l|cr)?\b", rest):
        value = D(match.group(1).replace(",", ""))
        unit = match.group(2)
        if unit == "k" or unit == "thousand":
            value *= 1000
        elif unit in ("lakh", "lac", "l"):
            value *= 100000
        elif unit == "cr":
            value *= 10000000
        if value > 0:
            amount = q(value)
            break
    words = set(re.findall(r"[a-z]+", rest))
    income = bool(words & INCOME_WORDS) or "salary" in low or "received" in low
    payment = ""
    for phrase, method in PAYMENT_WORDS.items():
        if re.search(rf"\b{re.escape(phrase)}\b", low):
            payment = method
            break

    category_name = None
    category = None
    if categories is not None:
        for candidate in categories:
            if candidate.name.lower() in low:
                category, category_name = candidate, candidate.name
                break
    if category is None:
        for name, keys in CATEGORY_KEYWORDS.items():
            if words & set(keys.split()):
                category_name = name
                break
    # "spent on X" / "for X" noun phrase becomes the description category hint.
    description = original[:200]
    kind = "income" if income else "expense"
    if income and category_name is None:
        if words & {"salary", "stipend"}:
            category_name = "Salary"
        else:
            category_name = "Other Income"
    return {
        "amount": str(amount) if amount is not None else None,
        "type": kind,
        "category_id": category.id if category else None,
        "category_name": category_name,
        "date": when.isoformat() if when else today.isoformat(),
        "description": description,
        "payment_method": payment,
        "confidence": "high" if amount is not None and category_name else "medium" if amount is not None else "low",
    }
