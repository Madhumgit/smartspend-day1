"""Profile, structured financial memory, goals, data export and account deletion."""
import csv
import io
import json
import re
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import finance, sarvam
from .models import (
    Category,
    FinancialGoal,
    FinancialMemory,
    Report,
    Transaction,
    UserProfile,
    profile_for,
)

CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"]
THEMES = ["dark", "light"]
PRIORITY_CHOICES = ["high", "medium", "low"]
GOAL_STATUSES = ["active", "achieved", "paused"]
NOTE_KINDS = ["fact", "preference", "pattern"]
MAX_MONEY = Decimal("9999999999.99")
AVATAR_COLORS = ["#48d8b0", "#f2a65a", "#7c8cf8", "#f27d9d", "#4fb6e8", "#b18cf2"]


# ---------------------------------------------------------------- helpers
def _dec(value, label, errors, *, allow_none=True, minimum=Decimal("0")):
    if value is None or value == "":
        if allow_none:
            return None
        errors[label] = "This field is required."
        return None
    if isinstance(value, bool):
        errors[label] = "Enter a valid amount."
        return None
    try:
        amount = Decimal(str(value).replace(",", "").strip())
    except (InvalidOperation, ValueError, AttributeError):
        errors[label] = "Enter a valid amount."
        return None
    if not amount.is_finite():
        errors[label] = "Enter a valid amount."
        return None
    if amount < minimum:
        errors[label] = "Amount cannot be negative."
        return None
    if amount > MAX_MONEY:
        errors[label] = "That amount is too large."
        return None
    return finance.q(amount)


def _money(value):
    return str(finance.q(value)) if value is not None else None


def _initials(user):
    source = (user.first_name or user.username or "S").strip()
    parts = [part for part in re.split(r"[\s._-]+", source) if part]
    if len(parts) >= 2:
        return (parts[0][0] + parts[1][0]).upper()
    return source[:1].upper()


def serialize_profile(user):
    profile = profile_for(user)
    index = sum(ord(char) for char in (user.username or "s")) % len(AVATAR_COLORS)
    memory_count = FinancialMemory.objects.filter(user=user).count()
    return {
        "id": user.id,
        "username": user.username,
        "name": user.first_name or user.username,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "avatar": {"initials": _initials(user), "color": AVATAR_COLORS[index]},
        "language": profile.language,
        "currency": profile.currency,
        "theme": profile.theme,
        "monthly_income": _money(profile.monthly_income),
        "savings_target": _money(profile.savings_target),
        "monthly_budget": _money(profile.monthly_budget),
        "priorities": profile.priorities or [],
        "account_created": user.date_joined.date().isoformat() if user.date_joined else None,
        "goals_count": FinancialGoal.objects.filter(user=user).count(),
        "memory_count": memory_count,
        "data_version": profile.data_version,
    }


# ---------------------------------------------------------------- structured memory
def _auto_memories(user, today):
    """Builded deterministic memory entries from the user's own records."""
    today = today or timezone.localdate()
    profile = profile_for(user)
    name = user.first_name or user.username
    amount = lambda value, missing: finance.inr(value) if value is not None else missing  # noqa: E731
    items = [
        {
            "kind": "summary",
            "key": "profile",
            "importance": 5,
            "content": (
                f"{name} uses {profile.language} and {profile.currency}. "
                f"Monthly income goal: {amount(profile.monthly_income, 'not set')}; "
                f"monthly savings target: {amount(profile.savings_target, 'not set')}; "
                f"monthly expense budget: {amount(profile.monthly_budget, 'not set')}. "
                f"Priorities: {', '.join(profile.priorities) if profile.priorities else 'none listed'}."
            ),
        }
    ]
    summary = finance.dashboard_summary(user, today)
    totals = summary["totals"]
    budget = summary["budget"]
    categories = summary["categories"]
    month_line = (
        f"{summary['month_label']} so far: income {finance.inr(totals['income'])}, expenses {finance.inr(totals['total_expenses'])}, "
        f"net savings {finance.inr(totals['available_savings'])} ({finance.D(totals['savings_rate']):.0f}% savings rate). "
    )
    if budget.get("monthly_budget"):
        month_line += (
            f"Monthly budget {finance.inr(budget['monthly_budget'])} with {finance.inr(budget['budget_remaining'])} remaining "
            f"({budget['status']}). "
        )
    if categories:
        month_line += "Top categories: " + ", ".join(
            f"{item['name']} {finance.inr(item['total'])} ({finance.D(item['share']):.0f}%)" for item in categories[:4]
        ) + "."
    else:
        month_line += "No expenses recorded yet this month."
    items.append({"kind": "summary", "key": "current-month", "importance": 4, "content": month_line})

    # Last 3 complete months pattern (only months with data).
    pattern_parts = []
    for offset in (1, 2, 3):
        year, month = finance.add_months(today.year, today.month, -offset)
        start, end = finance.month_bounds(year, month)
        totals_m = finance.period_totals(user, start, end)
        if totals_m["count"] == 0:
            continue
        cats = finance.category_breakdown(user, start, end)
        top = f"; top category {cats[0]['name']} {finance.inr(cats[0]['total'])}" if cats else ""
        pattern_parts.append(
            f"{finance.month_label(year, month)}: income {finance.inr(totals_m['income'])}, "
            f"expenses {finance.inr(totals_m['expense'])}, saved {finance.inr(totals_m['net'])}{top}"
        )
    items.append({
        "kind": "pattern",
        "key": "monthly-pattern",
        "importance": 3,
        "content": ("Recent monthly pattern — " + " | ".join(reversed(pattern_parts)) + ".") if pattern_parts else "No completed months of spending history yet.",
    })

    for goal in FinancialGoal.objects.filter(user=user).order_by("id"):
        item = finance.goal_progress(goal, today)
        line = (
            f"Goal '{item['name']}': saved {finance.inr(item['saved_amount'])} of {finance.inr(item['target_amount'])} "
            f"({finance.D(item['percent']):.0f}%), remaining {finance.inr(item['remaining'])}, priority {item['priority']}, status {item['status']}."
        )
        if item["target_date"]:
            line += f" Target date {item['target_date']}"
            if item["required_monthly"] and not item["achieved"]:
                line += f", needs about {finance.inr(item['required_monthly'])} per month."
            else:
                line += "."
        items.append({"kind": "goal", "key": f"goal-{goal.id}", "importance": 4, "content": line})
    return items


def sync_memories(user, today=None):
    """Upsert auto-generated memories without touching the user's own notes."""
    today = today or timezone.localdate()
    desired = _auto_memories(user, today)
    existing = {row.key: row for row in FinancialMemory.objects.filter(user=user, source="auto")}
    changed = False
    desired_keys = set()
    for item in desired:
        key = item["key"]
        desired_keys.add(key)
        row = existing.get(key)
        if row is None:
            continue
        if row.kind != item["kind"] or row.content != item["content"] or row.importance != item["importance"]:
            FinancialMemory.objects.filter(pk=row.pk).update(
                kind=item["kind"], content=item["content"], importance=item["importance"],
                updated_at=timezone.now(),
            )
            changed = True
    stale = [row.pk for key, row in existing.items() if key not in desired_keys]
    if stale:
        FinancialMemory.objects.filter(pk__in=stale).delete()
        changed = True
    to_create = [
        FinancialMemory(user=user, kind=item["kind"], key=item["key"], content=item["content"], importance=item["importance"], source="auto")
        for item in desired if item["key"] not in existing
    ]
    if to_create:
        FinancialMemory.objects.bulk_create(to_create)
        changed = True
    if changed:
        # update() avoids another signal cascade; the caller's next read sees the new version.
        UserProfile.objects.filter(user=user).update(data_version=F("data_version") + 1)
    return changed


def serialize_memory(row):
    return {
        "id": row.id,
        "kind": row.kind,
        "kind_label": row.get_kind_display(),
        "key": row.key,
        "content": row.content,
        "source": row.source or "auto",
        "importance": row.importance,
        "editable": row.source == "user",
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


# ---------------------------------------------------------------- profile
@api_view(["GET", "PATCH"])
def profile_view(request):
    user = request.user
    if request.method == "GET":
        return Response(serialize_profile(user))

    data = request.data if isinstance(request.data, dict) else {}
    errors = {}
    user_fields = {}
    profile_fields = {}

    if "name" in data or "first_name" in data:
        raw = data.get("first_name", data.get("name", ""))
        if not isinstance(raw, str):
            errors["name"] = "Enter your name as text."
        else:
            name = re.sub(r"\s+", " ", raw).strip()
            if len(name) > 60:
                errors["name"] = "Keep your name under 60 characters."
            else:
                user_fields["first_name"] = name
    if "last_name" in data:
        raw = data.get("last_name")
        if not isinstance(raw, str) or len(raw) > 60:
            errors["last_name"] = "Keep your last name under 60 characters."
        else:
            user_fields["last_name"] = raw.strip()
    if "email" in data:
        raw = data.get("email")
        if not isinstance(raw, str) or not raw.strip():
            errors["email"] = "Enter your email address."
        else:
            email = raw.strip()[:254]
            try:
                validate_email(email)
            except ValidationError:
                errors["email"] = "Enter a valid email address."
            else:
                user_fields["email"] = email
    if "language" in data:
        if data.get("language") not in sarvam.TTS_LANGUAGES:
            errors["language"] = "Choose a supported Indian language."
        else:
            profile_fields["language"] = data["language"]
    if "currency" in data:
        if data.get("currency") not in CURRENCIES:
            errors["currency"] = "Choose a supported currency."
        else:
            profile_fields["currency"] = data["currency"]
    if "theme" in data:
        if data.get("theme") not in THEMES:
            errors["theme"] = "Theme must be day or night."
        else:
            profile_fields["theme"] = data["theme"]
    for field in ("monthly_income", "savings_target", "monthly_budget"):
        if field in data:
            value = _dec(data.get(field), field, errors)
            if field not in errors:
                profile_fields[field] = value
    if "priorities" in data:
        raw = data.get("priorities")
        if raw is None:
            raw = []
        if not isinstance(raw, list) or any(not isinstance(item, str) for item in raw):
            errors["priorities"] = "Priorities must be a list of short phrases."
        else:
            cleaned = []
            for item in raw:
                text = re.sub(r"\s+", " ", item).strip()[:40]
                if text and text.lower() not in (existing.lower() for existing in cleaned):
                    cleaned.append(text)
            if len(cleaned) > 8:
                errors["priorities"] = "Choose up to 8 priorities."
            else:
                profile_fields["priorities"] = cleaned
    if errors:
        return Response(errors, status=400)

    with transaction.atomic():
        for field, value in user_fields.items():
            setattr(user, field, value)
        if user_fields:
            user.save(update_fields=list(user_fields.keys()))
        profile = profile_for(user)
        financial_changed = any(
            field in profile_fields and profile_fields[field] != getattr(profile, field)
            for field in ("currency", "monthly_income", "savings_target", "monthly_budget", "priorities")
        )
        for field, value in profile_fields.items():
            setattr(profile, field, value)
        if financial_changed:
            profile.data_version += 1
        if profile_fields:
            profile.save()
    sync_memories(user)
    return Response(serialize_profile(user))


# ---------------------------------------------------------------- goals
def _goal_payload(goal, today=None):
    item = finance.goal_progress(goal, today)
    item["created_at"] = goal.created_at.isoformat() if goal.created_at else None
    item["updated_at"] = goal.updated_at.isoformat() if goal.updated_at else None
    return item


def _apply_goal_data(goal, data, errors, *, partial=False):
    if "name" in data or not partial:
        raw = data.get("name", "")
        if not isinstance(raw, str) or not raw.strip():
            errors["name"] = "Give your goal a name."
        elif len(raw.strip()) > 80:
            errors["name"] = "Keep the goal name under 80 characters."
        else:
            goal.name = re.sub(r"\s+", " ", raw).strip()
    if "target_amount" in data or not partial:
        value = _dec(data.get("target_amount"), "target_amount", errors, allow_none=False, minimum=Decimal("0.01"))
        if value is not None and "target_amount" not in errors:
            goal.target_amount = value
    if "saved_amount" in data:
        value = _dec(data.get("saved_amount") if data.get("saved_amount") not in (None, "") else 0, "saved_amount", errors, allow_none=False)
        if "saved_amount" not in errors:
            goal.saved_amount = value
    if "target_date" in data:
        raw = data.get("target_date")
        if raw in (None, ""):
            goal.target_date = None
        elif isinstance(raw, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw.strip()):
            try:
                parsed = date.fromisoformat(raw.strip())
            except ValueError:
                errors["target_date"] = "Enter a valid date."
            else:
                if parsed.year < 2000 or parsed.year > 2200:
                    errors["target_date"] = "Choose a realistic target date."
                else:
                    goal.target_date = parsed
        else:
            errors["target_date"] = "Enter the target date as YYYY-MM-DD."
    if "priority" in data:
        if data.get("priority") not in PRIORITY_CHOICES:
            errors["priority"] = "Priority must be high, medium or low."
        else:
            goal.priority = data["priority"]
    if "status" in data:
        if data.get("status") not in GOAL_STATUSES:
            errors["status"] = "Status must be active, achieved or paused."
        else:
            goal.status = data["status"]


@api_view(["GET", "POST"])
def goals_view(request):
    user = request.user
    if request.method == "GET":
        return Response(finance.goals_overview(user))
    data = request.data if isinstance(request.data, dict) else {}
    errors = {}
    goal = FinancialGoal(user=user)
    _apply_goal_data(goal, data, errors)
    if errors:
        return Response(errors, status=400)
    if goal.saved_amount >= goal.target_amount and "status" not in data:
        goal.status = "achieved"
    goal.save()
    sync_memories(user)
    return Response(_goal_payload(goal), status=201)


@api_view(["GET", "PATCH", "DELETE"])
def goal_detail(request, pk):
    user = request.user
    goal = get_object_or_404(FinancialGoal, pk=pk, user=user)
    if request.method == "GET":
        return Response(_goal_payload(goal))
    if request.method == "DELETE":
        goal.delete()
        sync_memories(user)
        return Response(status=204)
    data = request.data if isinstance(request.data, dict) else {}
    errors = {}
    _apply_goal_data(goal, data, errors, partial=True)
    if errors:
        return Response(errors, status=400)
    if goal.saved_amount >= goal.target_amount and goal.status == "active":
        goal.status = "achieved"
    goal.save()
    sync_memories(user)
    return Response(_goal_payload(goal))


# ---------------------------------------------------------------- memories
@api_view(["GET", "POST"])
def memories_view(request):
    user = request.user
    if request.method == "GET":
        sync_memories(user)
        rows = list(FinancialMemory.objects.filter(user=user).order_by("kind", "-importance", "-updated_at"))
        order = {"summary": 0, "goal": 1, "pattern": 2, "preference": 3, "fact": 4, "analysis": 5}
        rows.sort(key=lambda row: (row.source == "auto", order.get(row.kind, 9), -row.importance))
        return Response({
            "memories": [serialize_memory(row) for row in rows],
            "auto_count": sum(1 for row in rows if row.source == "auto"),
            "note_count": sum(1 for row in rows if row.source == "user"),
        })
    data = request.data if isinstance(request.data, dict) else {}
    content = data.get("content")
    if not isinstance(content, str) or not content.strip():
        return Response({"content": ["Write something you want Money Buddy to remember."]}, status=400)
    content = re.sub(r"\s+", " ", content).strip()[:500]
    kind = data.get("kind") or "fact"
    if kind not in NOTE_KINDS:
        return Response({"kind": ["Kind must be fact, preference or pattern."]}, status=400)
    importance = data.get("importance", 3)
    try:
        importance = max(1, min(5, int(importance)))
    except (TypeError, ValueError):
        importance = 3
    row = FinancialMemory.objects.create(
        user=user, kind=kind, key=f"note-{uuid4().hex[:10]}", content=content,
        source="user", importance=importance,
    )
    return Response(serialize_memory(row), status=201)


@api_view(["PATCH", "DELETE"])
def memory_detail(request, pk):
    row = get_object_or_404(FinancialMemory, pk=pk, user=request.user)
    if row.source != "user":
        return Response(
            {"detail": "This memory is generated from your records and updates automatically. You can only edit or remove your own notes."},
            status=400,
        )
    if request.method == "DELETE":
        row.delete()
        return Response(status=204)
    data = request.data if isinstance(request.data, dict) else {}
    content = data.get("content")
    if not isinstance(content, str) or not content.strip():
        return Response({"content": ["Write something you want Money Buddy to remember."]}, status=400)
    row.content = re.sub(r"\s+", " ", content).strip()[:500]
    if "importance" in data:
        try:
            row.importance = max(1, min(5, int(data["importance"])))
        except (TypeError, ValueError):
            pass
    row.save()
    return Response(serialize_memory(row))


# ---------------------------------------------------------------- export & delete account
def _csv_transactions(rows):
    buffer = io.StringIO()
    buffer.write("\ufeff")
    writer = csv.writer(buffer)
    writer.writerow(["date", "type", "amount", "category", "description", "payment_method", "input_method"])
    for row in rows:
        writer.writerow([row.date.isoformat(), row.type, str(finance.q(row.amount)), row.category.name, row.description, row.payment_method, row.input_method])
    return buffer.getvalue()


@api_view(["GET"])
def export_data(request):
    user = request.user
    sync_memories(user)
    transactions = list(Transaction.objects.filter(user=user).select_related("category").order_by("date", "id"))
    if (request.query_params.get("format") or "json").lower() == "csv":
        response = HttpResponse(_csv_transactions(transactions), content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="smartspend-transactions-{user.username}-{timezone.localdate().isoformat()}.csv"'
        return response
    profile = profile_for(user)
    goals = list(FinancialGoal.objects.filter(user=user).order_by("id"))
    memories = list(FinancialMemory.objects.filter(user=user).order_by("kind", "id"))
    reports = list(Report.objects.filter(user=user).order_by("-period_end"))
    payload = {
        "exported_at": timezone.now().isoformat(),
        "account": {
            "username": user.username,
            "name": user.first_name or user.username,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "date_joined": user.date_joined.isoformat() if user.date_joined else None,
        },
        "profile": {
            "language": profile.language,
            "currency": profile.currency,
            "theme": profile.theme,
            "monthly_income": _money(profile.monthly_income),
            "savings_target": _money(profile.savings_target),
            "monthly_budget": _money(profile.monthly_budget),
            "priorities": profile.priorities or [],
        },
        "categories": [
            {"id": row.id, "name": row.name, "color": row.color, "budget": _money(row.budget), "is_active": row.is_active}
            for row in Category.objects.filter(user=user).order_by("id")
        ],
        "transactions": [
            {
                "id": row.id, "date": row.date.isoformat(), "type": row.type, "amount": _money(row.amount),
                "category": row.category.name, "description": row.description,
                "payment_method": row.payment_method, "input_method": row.input_method,
            }
            for row in transactions
        ],
        "goals": [
            {
                "id": goal.id, "name": goal.name, "target_amount": _money(goal.target_amount),
                "saved_amount": _money(goal.saved_amount), "target_date": goal.target_date.isoformat() if goal.target_date else None,
                "priority": goal.priority, "status": goal.status,
                **finance.goal_progress(goal),
            }
            for goal in goals
        ],
        "memories": [
            {"kind": row.kind, "key": row.key, "content": row.content, "source": row.source or "auto", "importance": row.importance,
             "updated_at": row.updated_at.isoformat() if row.updated_at else None}
            for row in memories
        ],
        "reports": [
            {"period_type": row.period_type, "period_start": row.period_start.isoformat(), "period_end": row.period_end.isoformat(),
             "narrative": row.narrative, "narrative_source": row.narrative_source, "data": row.data}
            for row in reports
        ],
        "disclaimer": "Educational information only. Not professional financial advice.",
    }
    body = json.dumps(payload, ensure_ascii=False, indent=2)
    response = HttpResponse(body, content_type="application/json; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="smartspend-data-{user.username}-{timezone.localdate().isoformat()}.json"'
    return response


@api_view(["POST"])
def delete_account(request):
    user = request.user
    password = request.data.get("password") if isinstance(request.data, dict) else None
    confirm = request.data.get("confirm") if isinstance(request.data, dict) else None
    errors = {}
    if not isinstance(confirm, str) or confirm.strip().upper() != "DELETE":
        errors["confirm"] = "Type DELETE to confirm account deletion."
    if not isinstance(password, str) or not password or not user.check_password(password):
        errors["password"] = "Password is incorrect."
    if errors:
        return Response(errors, status=400)
    with transaction.atomic():
        # Transaction -> Category is PROTECT, so remove the user's own transactions first.
        Transaction.objects.filter(user=user).delete()
        user.delete()
    return Response({"detail": "Your account and all your data have been permanently deleted."})
