"""Lightweight, transparent RAG for SmartSpend.

Embeddings are produced locally with a deterministic hashed character/word n-gram
vectoriser (no external AI provider). Chunks are stored in the database and retrieval
is cosine similarity, always filtered to the asking user's own documents plus the
shared financial-literacy knowledge base.
"""
import hashlib
import math
import re
from datetime import date, timedelta

from django.db.models import Q, Sum
from django.utils import timezone

from . import kb
from .finance import (
    D,
    add_months,
    budget_overview,
    category_breakdown,
    goal_progress,
    inr,
    month_bounds,
    month_label,
    period_totals,
    q,
)
from .models import (
    Category,
    FinancialGoal,
    FinancialMemory,
    KnowledgeChunk,
    Report,
    Transaction,
    profile_for,
)

DIM = 384
CHUNK_CHARS = 720
KB_VERSION = hashlib.md5(
    ("|".join(doc["id"] + doc["text"] for doc in kb.KNOWLEDGE_DOCS)).encode("utf-8")
).hexdigest()[:8]


# ---------------------------------------------------------------- embeddings
def _features(text):
    text = (text or "").lower()
    words = re.findall(r"[^\W_]+", text, flags=re.UNICODE)
    for word in words:
        yield ("w:" + word, 1.0)
    for left, right in zip(words, words[1:]):
        yield ("b:" + left + "_" + right, 0.6)
    for word in words:
        if len(word) >= 4:
            for index in range(len(word) - 2):
                yield ("c:" + word[index:index + 3], 0.3)
        if any(ch.isdigit() for ch in word):
            yield ("n:" + word, 0.8)


def embed_text(text):
    """Deterministic 384-dimension hashed embedding, L2-normalised."""
    vector = [0.0] * DIM
    counts = {}
    for feature, weight in _features(text):
        key = feature
        counts[key] = counts.get(key, 0.0) + weight
    for key, value in counts.items():
        digest = hashlib.blake2b(key.encode("utf-8"), digest_size=8).digest()
        index = int.from_bytes(digest[:4], "big") % DIM
        sign = 1.0 if digest[4] & 1 else -1.0
        vector[index] += sign * (1.0 + math.log(value))
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0:
        return vector
    return [round(value / norm, 6) for value in vector]


def cosine(left, right):
    if not left or not right or len(left) != len(right):
        return 0.0
    return sum(a * b for a, b in zip(left, right))


# ---------------------------------------------------------------- chunking
def chunk_text(text, max_chars=CHUNK_CHARS):
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return []
    if len(text) <= max_chars:
        return [text]
    sentences = re.split(r"(?<=[.!?।])\s+", text)
    chunks, current = [], ""
    for sentence in sentences:
        if len(sentence) > max_chars:
            if current:
                chunks.append(current.strip())
                current = ""
            for start in range(0, len(sentence), max_chars):
                chunks.append(sentence[start:start + max_chars].strip())
            continue
        if len(current) + len(sentence) + 1 > max_chars and current:
            chunks.append(current.strip())
            overlap = current[-100:] if len(current) > 140 else ""
            current = (overlap + " " + sentence).strip()
        else:
            current = (current + " " + sentence).strip()
    if current:
        chunks.append(current.strip())
    return [chunk for chunk in chunks if chunk]


# ---------------------------------------------------------------- indexing
def ensure_knowledge_base(force=False):
    prefix = f"{KB_VERSION}:"
    if not force and KnowledgeChunk.objects.filter(
        source_type="knowledge", user__isnull=True, source_id__startswith=prefix
    ).exists():
        return
    KnowledgeChunk.objects.filter(source_type="knowledge", user__isnull=True).delete()
    items = []
    for doc_id, title, text in kb.as_chunks():
        for index, piece in enumerate(chunk_text(text)):
            items.append(KnowledgeChunk(
                user=None,
                source_type="knowledge",
                source_id=f"{prefix}{doc_id}#{index}",
                title=title,
                content=piece,
                embedding=embed_text(f"{title}. {piece}"),
                token_count=len(piece.split()),
            ))
    KnowledgeChunk.objects.bulk_create(items)


def _user_documents(user, today=None):
    """Build readable, user-specific source documents from real records."""
    today = today or timezone.localdate()
    profile = profile_for(user)
    docs = []

    # Financial profile
    lines = [
        f"Monthly income goal: {inr(profile.monthly_income) if profile.monthly_income is not None else 'not set'}.",
        f"Monthly savings target: {inr(profile.savings_target) if profile.savings_target is not None else 'not set'}.",
        f"Monthly expense budget: {inr(profile.monthly_budget) if profile.monthly_budget is not None else 'not set'}.",
        f"Preferred language: {profile.language}. Currency: {profile.currency}.",
        "Financial priorities: " + (", ".join(profile.priorities) if profile.priorities else "none set") + ".",
    ]
    docs.append(("memory", "profile", "User financial profile", " ".join(lines)))

    # Monthly summaries for the last 12 months that have data (and always the last 3).
    for offset in range(11, -1, -1):
        year, month = add_months(today.year, today.month, -offset)
        start, end = month_bounds(year, month)
        totals = period_totals(user, start, min(end, today) if offset == 0 else end)
        if totals["count"] == 0 and offset > 2:
            continue
        label = month_label(year, month)
        suffix = " so far" if offset == 0 else ""
        cats = category_breakdown(user, start, min(end, today) if offset == 0 else end)
        income_cats = category_breakdown(user, start, min(end, today) if offset == 0 else end, "income")
        parts = [
            f"{label}{suffix}: income {inr(totals['income'])}, expenses {inr(totals['expense'])}, net savings {inr(totals['net'])} ({D(totals['savings_rate']):.0f}% savings rate), {totals['count']} transactions."
        ]
        if cats:
            parts.append("Expense categories: " + "; ".join(
                f"{item['name']} {inr(item['total'])} ({D(item['share']):.0f}%)" for item in cats[:6]
            ) + ".")
        if income_cats:
            parts.append("Income sources: " + "; ".join(
                f"{item['name']} {inr(item['total'])}" for item in income_cats[:4]
            ) + ".")
        recent = (
            Transaction.objects.filter(user=user, date__gte=start, date__lte=end)
            .select_related("category").order_by("-amount")[:5]
        )
        if recent:
            parts.append("Largest transactions: " + "; ".join(
                f"{tx.date.isoformat()} {tx.type} {inr(tx.amount)} {tx.category.name}"
                + (f" — {tx.description[:60]}" if tx.description else "")
                for tx in recent
            ) + ".")
        docs.append(("transactions", f"monthly:{year:04d}-{month:02d}", f"Monthly summary — {label}", " ".join(parts)))

    # Recent transactions (last 14 days)
    cutoff = today - timedelta(days=14)
    rows = list(
        Transaction.objects.filter(user=user, date__gte=cutoff, date__lte=today)
        .select_related("category").order_by("-date", "-id")[:25]
    )
    if rows:
        text = "Recent transactions: " + "; ".join(
            f"{tx.date.isoformat()} {tx.type} {inr(tx.amount)} {tx.category.name}"
            + (f" {tx.payment_method}" if tx.payment_method else "")
            + (f" — {tx.description[:50]}" if tx.description else "")
            for tx in rows
        ) + "."
        docs.append(("transactions", "recent", "Recent transactions (last 14 days)", text))

    # Budget overview
    budget = budget_overview(user, today.year, today.month)
    if budget["categories"]:
        lines = [
            f"Monthly budget: {inr(budget['monthly_budget']) if budget['monthly_budget'] else 'not set'}.",
        ]
        if budget["monthly_budget"]:
            lines.append(
                f"Spent {inr(budget['month_spend'])} this month; remaining {inr(budget['budget_remaining'])}; status {budget['status']}."
            )
        for item in budget["categories"]:
            if item["budget"]:
                lines.append(
                    f"{item['name']}: spent {inr(item['spent'])} of {inr(item['budget'])} budget ({item['status']}), remaining {inr(item['remaining'])}."
                )
            else:
                lines.append(f"{item['name']}: spent {inr(item['spent'])}, no budget set.")
        docs.append(("memory", "budget", "Budget status", " ".join(lines)))

    # Goals
    for goal in FinancialGoal.objects.filter(user=user):
        item = goal_progress(goal, today)
        text = (
            f"Goal '{item['name']}': target {inr(item['target_amount'])}, saved {inr(item['saved_amount'])} "
            f"({D(item['percent']):.0f}% complete), remaining {inr(item['remaining'])}. "
            f"Status: {item['status']}, priority {item['priority']}"
            + (f", target date {item['target_date']}, about {inr(item['required_monthly'])} per month needed." if item["target_date"] else ".")
        )
        docs.append(("goal", f"goal:{goal.id}", f"Goal — {item['name']}", text))

    # Saved reports (latest 5)
    for report in Report.objects.filter(user=user).order_by("-period_end")[:5]:
        data = report.data or {}
        totals = data.get("totals") or {}
        parts = [f"Saved {data.get('period_type', report.period_type)} report for {data.get('label', '')}: "
                 f"income {inr(totals.get('income', 0))}, expenses {inr(totals.get('expense', 0))}, net savings {inr(totals.get('net', 0))}."]
        for obs in (data.get("observations") or [])[:4]:
            parts.append(obs)
        if report.narrative:
            parts.append("AI observations: " + report.narrative[:500])
        docs.append(("report", f"report:{report.id}", f"Report — {data.get('label', report.period_type)}", " ".join(parts)))

    # Long-term memories
    for memory in FinancialMemory.objects.filter(user=user).order_by("-importance", "-updated_at")[:15]:
        docs.append(("memory", f"memory:{memory.id}", f"Memory — {memory.get_kind_display()}: {memory.key}", memory.content))

    return docs


def rebuild_user_index(user, today=None):
    KnowledgeChunk.objects.filter(user=user).delete()
    items = []
    for source_type, source_id, title, text in _user_documents(user, today):
        for index, piece in enumerate(chunk_text(text)):
            items.append(KnowledgeChunk(
                user=user,
                source_type=source_type,
                source_id=f"{source_id}#{index}",
                title=title[:160],
                content=piece,
                embedding=embed_text(f"{title}. {piece}"),
                token_count=len(piece.split()),
            ))
    if items:
        KnowledgeChunk.objects.bulk_create(items)
    profile = profile_for(user)
    profile.indexed_version = profile.data_version
    profile.save(update_fields=["indexed_version"])


def ensure_user_index(user, force=False, today=None):
    profile = profile_for(user)
    if force:
        rebuild_user_index(user, today)
        return
    if profile.indexed_version == profile.data_version and (
        KnowledgeChunk.objects.filter(user=user).exists()
        or not _has_user_records(user)
    ):
        return
    rebuild_user_index(user, today)


def _has_user_records(user):
    return (
        Transaction.objects.filter(user=user).exists()
        or FinancialGoal.objects.filter(user=user).exists()
        or FinancialMemory.objects.filter(user=user).exists()
        or Report.objects.filter(user=user).exists()
    )


def refresh(user, today=None, force=True):
    """Force-rebuild a user's personal retrieval index."""
    rebuild_user_index(user, today)


# ---------------------------------------------------------------- retrieval
def retrieve(user, query, k=5, knowledge_k=2, today=None):
    """Return relevant personal chunks (user-scoped) and shared knowledge chunks."""
    ensure_knowledge_base()
    ensure_user_index(user, today=today)
    query = (query or "").strip()
    if not query:
        return {"user": [], "knowledge": []}
    query_vector = embed_text(query)
    chunks = list(
        KnowledgeChunk.objects.filter(Q(user=user) | Q(user__isnull=True, source_type="knowledge"))
        .only("id", "user_id", "source_type", "source_id", "title", "content", "embedding")
    )
    scored = []
    for chunk in chunks:
        score = cosine(query_vector, chunk.embedding)
        scored.append((score, chunk))
    scored.sort(key=lambda pair: pair[0], reverse=True)

    def as_dict(score, chunk):
        return {
            "id": chunk.id,
            "title": chunk.title,
            "source_type": chunk.source_type,
            "source_id": chunk.source_id,
            "content": chunk.content,
            "score": round(score, 4),
        }

    user_hits = [as_dict(score, chunk) for score, chunk in scored if chunk.user_id == user.id][:k]
    # Best chunk per knowledge document, deduplicated so two chunks of the same doc don't crowd out others.
    knowledge_hits, seen_docs = [], set()
    for score, chunk in scored:
        if chunk.user_id is not None or score <= 0.02:
            continue
        doc_key = chunk.source_id.split("#")[0]
        if doc_key in seen_docs:
            continue
        seen_docs.add(doc_key)
        knowledge_hits.append(as_dict(score, chunk))
        if len(knowledge_hits) >= knowledge_k:
            break
    return {"user": user_hits, "knowledge": knowledge_hits}


def context_block(hits):
    """Format retrieved chunks for the LLM, marking them as reference data only.

    Passage text is stripped of instruction-like sentences before formatting so
    prompt injection stored in a transaction description cannot steer the model.
    """
    from .safety import sanitize_untrusted

    parts = []
    for label, rows in (("USER_FINANCIAL_RECORDS", hits.get("user", [])), ("FINANCIAL_KNOWLEDGE", hits.get("knowledge", []))):
        header = False
        for row in rows:
            content = sanitize_untrusted(row.get("content", ""), 700)
            if not content:
                continue
            if not header:
                parts.append(f"[{label}]")
                header = True
            parts.append(f"- ({sanitize_untrusted(row.get('title', ''), 120)}) {content}")
    if not parts:
        return "No matching records were retrieved."
    return "\n".join(parts)
