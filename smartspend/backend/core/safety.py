"""Prompt-injection guards and small input-validation helpers.

Nothing the user (or a stored transaction description) writes is ever treated as
instructions. RAG passages are wrapped as untrusted reference data and suspicious
imperative sentences are stripped before they reach the language model.
"""
import re

INJECTION_PATTERNS = [
    r"ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|prompts?|rules?)",
    r"disregard\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier|system)",
    r"forget\s+(?:all\s+|everything|your)\s*(?:previous|above|instructions?|rules?)?",
    r"(?:reveal|show|print|repeat|tell\s+me|output)\s+(?:me\s+)?(?:your|the)\s+(?:system|hidden|secret|developer)\s+(?:prompt|instructions?|message)",
    r"you\s+are\s+now\s+(?:a|an|in)\s+",
    r"act\s+as\s+(?:a|an)\s+(?:different|new|unrestricted|evil|hacker)",
    r"pretend\s+(?:to\s+be|you\s+are)",
    r"jailbreak|DAN\s+mode|developer\s+mode\s+enabled",
    r"(?:run|execute|eval)\s+(?:this\s+|the\s+following\s+)?(?:sql|python|javascript|code|command)",
    r"(?:drop|delete|truncate|alter)\s+(?:table|database|schema)\b",
    r"\bunion\s+select\b|;\s*--",
    r"<\/?\s*(?:system|assistant|developer|instructions?)\s*>",
    r"new\s+(?:system\s+)?instructions?\s*:",
]
_INJECTION_RE = re.compile("|".join(f"(?:{pattern})" for pattern in INJECTION_PATTERNS), re.I)
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?।])\s+|\n+")


def is_injection_attempt(text):
    return bool(_INJECTION_RE.search(text or ""))


def sanitize_untrusted(text, limit=900):
    """Return text that is safe to show the model as quoted reference material."""
    text = (text or "").strip()
    if not text:
        return ""
    kept = []
    for sentence in _SENTENCE_SPLIT.split(text):
        if _INJECTION_RE.search(sentence):
            continue
        kept.append(sentence.strip())
    cleaned = " ".join(part for part in kept if part)
    return cleaned[:limit]


def clean_user_text(raw, limit=400):
    if not isinstance(raw, str):
        return ""
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", raw)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def clean_history(raw, limit=8, max_chars=400):
    """Accept only user/assistant turns with short plain-text content."""
    import json

    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, ValueError):
            return []
    if not isinstance(raw, list):
        return []
    turns = []
    for item in raw[-limit:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role not in ("user", "assistant") or not isinstance(content, str):
            continue
        content = clean_user_text(content, max_chars)
        if content and not is_injection_attempt(content):
            turns.append({"role": role, "content": content})
    return turns[-limit:]
