"""Deterministic conversational calculator. All arithmetic is evaluated in code.

`apply_calculator(text, state, financial)` understands arithmetic phrases, follow-up
instructions on the current result ("now add 500", "reduce it by 10%"), projections
("save 4,300 every month for a year"), affordability questions using the user's real
balance/budget, and EMI estimates. The LLM only explains what this module computes.
"""
import ast
import re
from decimal import Decimal, DivisionByZero, InvalidOperation

from .finance import D, ZERO, inr, q

MAX_VALUE = Decimal("1000000000000000")

SMALL_NUMBERS = {
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "couple": 2, "half": 0.5,
}
FREQ_UNITS = {
    "day": "day", "days": "day", "daily": "day",
    "week": "week", "weeks": "week", "weekly": "week",
    "month": "month", "months": "month", "monthly": "month",
    "year": "year", "years": "year", "yearly": "year", "annually": "year", "annual": "year",
}
UNITS_PER_MONTH = {
    "day": Decimal("30"), "week": Decimal("30") / Decimal("7"),
    "month": Decimal("1"), "year": Decimal("1") / Decimal("12"),
}
MONTHS_PER_UNIT = {
    "day": Decimal("1") / Decimal("30"), "week": Decimal("7") / Decimal("30"),
    "month": Decimal("1"), "year": Decimal("12"),
}
DEFAULT_DURATION = {"day": (30, "day"), "week": (52, "week"), "month": (12, "month"), "year": (1, "year")}


class CalculatorProblem(Exception):
    pass


def _plain(value, decimals=2):
    amount = q(value) if decimals == 2 else D(value)
    text = f"{amount:,.{decimals}f}"
    if decimals == 2 and "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def _amount_from_match(match):
    value = D(match.group(1).replace(",", ""))
    unit = (match.group(2) or "").lower() if match.lastindex and match.lastindex >= 2 else ""
    if unit in ("k", "thousand"):
        value *= 1000
    elif unit in ("lakh", "lac", "l"):
        value *= 100000
    elif unit in ("cr", "crore"):
        value *= 10000000
    return value


NUMBER = r"(\d[\d,]*(?:\.\d+)?)"
UNIT = r"(k|thousand|lakh|lac|l|cr|crore)?"


def _first_amount(text):
    match = re.search(NUMBER + r"\s*" + UNIT, text)
    if not match:
        return None
    try:
        return q(_amount_from_match(match))
    except (InvalidOperation, ValueError):
        return None


def _parse_count(token):
    token = token.strip().lower()
    if token in SMALL_NUMBERS:
        return D(SMALL_NUMBERS[token])
    try:
        return D(token.replace(",", ""))
    except InvalidOperation:
        return None


# ---------------------------------------------------------------- safe expression evaluator
def _eval_node(node):
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return D(repr(node.value) if isinstance(node.value, float) else node.value)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = _eval_node(node.operand)
        return value if isinstance(node.op, ast.UAdd) else -value
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
        left = _eval_node(node.left)
        right = _eval_node(node.right)
        if isinstance(node.op, ast.Add):
            result = left + right
        elif isinstance(node.op, ast.Sub):
            result = left - right
        elif isinstance(node.op, ast.Mult):
            result = left * right
        else:
            if right == 0:
                raise CalculatorProblem("I can't divide by zero.")
            result = left / right
        if abs(result) > MAX_VALUE:
            raise CalculatorProblem("That number is too large for me to calculate safely.")
        return result
    raise CalculatorProblem("I can only calculate arithmetic expressions.")


def evaluate_expression(expression):
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        raise CalculatorProblem("That expression doesn't look complete.") from exc
    try:
        return q(_eval_node(tree))
    except CalculatorProblem:
        raise
    except (DivisionByZero, InvalidOperation, ArithmeticError, ZeroDivisionError) as exc:
        raise CalculatorProblem("I couldn't calculate that.") from exc


def _prepare(raw):
    text = (raw or "").lower()
    text = text.replace("₹", " ").replace(",", "")
    text = re.sub(r"\b(?:rs\.?|inr|rupees?|rupaye|rupay)\b", " ", text)
    text = re.sub(
        r"\b(?:what\s+is|what's|whats|calculate|compute|how\s+much\s+is|how\s+much\s+does|tell\s+me|please|the\s+value\s+of|value\s+of|result\s+of|answer\s+to|equals?)\b",
        " ", text,
    )
    return re.sub(r"\s+", " ", text).strip(" ?!=.")


def _token_value(token):
    match = re.match(r"(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?", token.strip())
    if not match:
        return None
    value = D(match.group(1).replace(",", ""))
    unit = (match.group(2) or "").lower()
    if unit in ("k", "thousand"):
        value *= 1000
    elif unit in ("lakh", "lac", "l"):
        value *= 100000
    elif unit in ("cr", "crore"):
        value *= 10000000
    return value


def _to_expression(prepared):
    text = prepared
    AMT = r"\d[\d,]*(?:\.\d+)?(?:\s*(?:k|thousand|lakh|lac|l|cr|crore))?"
    PCT = r"\d+(?:\.\d+)?"

    def base_form(value_token, pct, sign):
        base = _token_value(value_token)
        if base is None:
            return value_token
        return f"({base:f}*(1{sign}{pct}/100))"

    # "add 10% to 5000" / "increase 20 percent on 1500"
    text = re.sub(
        r"(?:add|increase|raise)\s+(" + PCT + r")\s*(?:%|percent)\s+(?:to|on|of)\s+(" + AMT + r")",
        lambda m: base_form(m.group(2), m.group(1), "+"),
        text,
    )
    # "increase 5000 by 10%" / "reduce 5000 by 10%"
    def change_base(match):
        verb, value, pct = match.group(1), match.group(2), match.group(3)
        sign = "-" if verb in ("reduce", "decrease", "lower", "cut", "drop", "discount") else "+"
        return base_form(value, pct, sign)

    text = re.sub(
        r"(increase|raise|grow|reduce|decrease|lower|cut|drop|discount)\s+(" + AMT + r")\s+by\s+(" + PCT + r")\s*(?:%|percent\b)",
        change_base,
        text,
    )
    # "add 500 to 5000" / "subtract 500 from 5000"
    def add_amount(match):
        left, right = _token_value(match.group(1)), _token_value(match.group(2))
        if left is None or right is None:
            return match.group(0)
        return f"({_plain(right, 2)}+{_plain(left, 2)})"

    def subtract_amount(match):
        left, right = _token_value(match.group(1)), _token_value(match.group(2))
        if left is None or right is None:
            return match.group(0)
        return f"({_plain(right, 2)}-{_plain(left, 2)})"

    text = re.sub(r"(?:add|plus)\s+(" + AMT + r")\s+(?:to|into)\s+(" + AMT + r")", add_amount, text)
    text = re.sub(r"(?:subtract|deduct|remove)\s+(" + AMT + r")\s+from\s+(" + AMT + r")", subtract_amount, text)

    def pct_off(match):
        return f"(1-{match.group(1)}/100)*"

    text = re.sub(r"(\d+(?:\.\d+)?)\s*(?:%|percent)\s+off\s+", pct_off, text)

    def relative(match):
        base, word, percent, tail = match.group(1), match.group(2), match.group(3), match.group(4)
        sign = "+" if word in ("plus", "add", "increase") else "-"
        return f"(({base})*(1{sign}{percent}/100)){tail}"

    text = re.sub(
        r"(.+?)\s+(plus|add|increase|minus|subtract|decrease)\s+(\d+(?:\.\d+)?)\s*(?:%|percent\b)(.*)",
        relative, text,
    )
    text = re.sub(r"(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+", r"(\1/100)*", text)
    text = re.sub(r"(\d+(?:\.\d+)?)\s*(?:%|percent)", r"(\1/100)", text)
    text = text.replace("multiplied by", "*").replace("divided by", "/")
    text = re.sub(r"\bby\b", " ", text)
    words = {
        "plus": "+", "add": "+", "minus": "-", "subtract": "-", "less": "-",
        "times": "*", "multiplied": "*", "into": "*", "x": "*", "multiply": "*",
        "divided": "/", "divide": "/", "over": "/",
    }
    text = re.sub(r"[a-z]+", lambda match: words.get(match.group(0), match.group(0)), text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or not re.fullmatch(r"[0-9+\-*/().\s]+", text):
        return None
    stripped = text.strip()
    # Reject bare follow-ups such as "add 500" or "multiply by 2" (no left operand).
    if not re.match(r"^[\d(]", stripped):
        return None
    if not re.search(r"[+\-*/]", stripped[1:]):
        return None
    return stripped


def _display_clean(raw):
    text = (raw or "").lower()
    text = re.sub(
        r"\b(?:what\s+is|what's|whats|calculate|compute|how\s+much\s+is|how\s+much\s+does|tell\s+me|please|the\s+value\s+of|result\s+of|answer\s+to)\b",
        " ", text,
    )
    text = text.replace("₹", "").replace("rs.", "").replace("rs", "").replace("rupees", "").replace("inr", "")
    replacements = [
        ("multiplied by", "×"), ("divided by", "÷"), ("times", "×"), ("into", "×"),
        ("plus", "+"), ("add", "+"), ("minus", "−"), ("subtract", "−"),
        ("percent", "%"), (" of ", " × "), ("x", "×"),
    ]
    for old, new in replacements:
        text = text.replace(old, new)
    return re.sub(r"\s+", " ", text).strip(" ?!=.")


# ---------------------------------------------------------------- state helpers
def _entry(expression, value, source="calc"):
    return {"expression": expression, "value": str(q(value)), "display": inr(value)}


def _finish(history, kind, value, speech, expression, extra=None, update_state=True):
    history = list(history)[-7:]
    entry = _entry(expression, value, kind)
    history.append(entry)
    result = {
        "handled": True,
        "kind": kind,
        "value": str(q(value)) if value is not None else None,
        "display": inr(value) if value is not None else None,
        "expression": expression,
        "speech": speech,
        "history": history,
        "state": {"value": str(q(value)) if value is not None else "", "history": history, "last_kind": kind},
        "update_state": update_state,
    }
    if extra:
        result.update(extra)
    return result


def _error(message, history):
    return {
        "handled": True,
        "kind": "error",
        "error": message,
        "speech": message,
        "value": None,
        "history": history,
        "update_state": False,
    }


# ---------------------------------------------------------------- EMI
def _emi(low, history):
    percent_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent)", low)
    duration_match = re.search(r"(\d+)\s*(month|months|year|years)\b", low)
    spans = [m.span() for m in (percent_match, duration_match) if m]
    principal = None
    for match in re.finditer(r"(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?\b", low):
        if any(match.start() < end and match.end() > start for start, end in spans):
            continue
        candidate = _amount_from_match(match)
        if candidate > 0:
            principal = q(candidate)
            break
    rate = D(percent_match.group(1)) if percent_match else None
    months = None
    if duration_match:
        months = int(duration_match.group(1)) * (12 if duration_match.group(2).startswith("year") else 1)
    if principal is None or rate is None or months is None or months <= 0:
        return _error(
            "Tell me the loan amount, annual interest rate and tenure — for example: EMI for 100000 at 10% for 12 months.",
            history,
        )
    monthly = rate / D(1200)
    if monthly == 0:
        emi_value = principal / months
    else:
        growth = (D(1) + monthly) ** months
        emi_value = principal * monthly * growth / (growth - 1)
    total = emi_value * months
    interest = total - principal
    speech = (
        f"For a loan of {inr(principal)} at {_plain(rate, 2)}% annual interest over {months} months, the EMI is about {inr(emi_value)}. "
        f"You would repay {inr(total)} in total, including {inr(interest)} interest."
    )
    return _finish(history, "emi", emi_value, speech, f"EMI({inr(principal)}, {_plain(rate, 2)}%, {months} mo) = {inr(emi_value)}", {
        "emi": {"principal": str(principal), "annual_rate": str(rate), "months": months, "emi": str(q(emi_value)), "total_payment": str(q(total)), "total_interest": str(q(interest))},
    })


# ---------------------------------------------------------------- afford / balance
def _afford(low, financial, history):
    amount = _first_amount(low)
    if amount is None:
        return None
    balance = q(financial.get("total_balance", 0))
    remaining = financial.get("budget_remaining")
    after = q(balance - amount)
    parts = []
    if after < 0:
        verdict = "no"
        speech = f"Not right now. A purchase of {inr(amount)} is more than your current balance of {inr(balance)} by {inr(abs(after))}."
    else:
        verdict = "yes"
        speech = f"Yes, you can afford {inr(amount)}. Your current balance of {inr(balance)} would become {inr(after)}."
        if remaining is not None and remaining != "":
            budget_left = q(D(remaining) - amount)
            if budget_left < 0:
                verdict = "budget"
                speech = (
                    f"{inr(amount)} fits your balance of {inr(balance)}, but it would exceed your remaining monthly budget of {inr(remaining)} by {inr(abs(budget_left))}."
                )
            else:
                parts.append(f"You would still have {inr(budget_left)} of your monthly budget left.")
    speech = " ".join([speech] + parts)
    return {
        "verdict": verdict,
        "amount": str(amount),
        "balance": str(balance),
        "balance_after": str(after),
        "budget_remaining": str(remaining) if remaining is not None else None,
    }


def _spend_from_balance(low, financial, history):
    match = re.search(
        r"(?:spend|spending|pay|buy|purchase|withdraw)\s+(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?(?:\s*rupees?)?\s*(?:from|out of|off)\s+(?:my|the)?\s*(?:current\s+|available\s+|total\s+)?(?:balance|savings|account|money)",
        low,
    )
    if not match and ("left" in low or "remaining" in low or "balance" in low):
        match = re.search(
            r"(?:spend|spending|pay|buy|purchase)\s+(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?",
            low,
        )
    if not match:
        return None
    amount = q(_amount_from_match(match))
    balance = q(financial.get("total_balance", 0))
    after = q(balance - amount)
    if after >= 0:
        speech = f"If you spend {inr(amount)} from your current balance of {inr(balance)}, you will have {inr(after)} left."
    else:
        speech = f"Your current balance is {inr(balance)}. Spending {inr(amount)} would leave you short by {inr(abs(after))}."
    return _finish(history, "balance", after, speech, f"{inr(balance)} − {inr(amount)} = {inr(after)}", {
        "afford": {"amount": str(amount), "balance": str(balance), "balance_after": str(after)},
    })


# ---------------------------------------------------------------- projections
def _projection(low, current, history):
    words = re.findall(r"[a-z]+", low)
    cue = any(phrase in low for phrase in ("how much", "what if", "will i", "would i", "if i", "if we", "i will", "i would", "how many", "project", "estimate", "over the next", "in the next"))
    saving_word = bool(re.search(r"\b(?:save|saving|savings|invest|investing|put aside|set aside|keep aside)\b", low))
    spending_word = bool(re.search(r"\b(?:spend|spending|expense|expenses|cost|pay|paying)\b", low))
    if not (cue or saving_word):
        return None

    freq = None
    freq_match = re.search(r"\b(?:every|each|per)\s+(day|week|month|year)\b", low)
    if freq_match:
        freq = freq_match.group(1)
    if freq is None:
        freq_match = re.search(r"\b(daily|weekly|monthly|yearly|annually)\b", low)
        if freq_match and not re.search(r"for\s+(?:a|an|one)\s+year", low):
            freq = FREQ_UNITS[freq_match.group(1)]
    if freq is None:
        freq_match = re.search(r"(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:rupees?\s+)?(?:a|an)\s+(day|week|month|year)\b", low)
        if freq_match and not re.search(r"\b(?:for|in|over)\s+" + re.escape(freq_match.group(0).lstrip()), low):
            freq = freq_match.group(2)
    if freq is None:
        loose = re.search(r"(?:save|saving|invest|investing|spend|spending)\s+(?:this|it|that|the amount|the result|the same)[^.]*?(?:for|in|over)\s+(?:a|an|one|\d+)?\s*(day|week|month|year)s?", low)
        if loose:
            freq = "month"
    # duration
    duration = None
    dur_match = re.search(r"\b(?:for|in|over|within|next)\s+(?:the\s+next\s+)?(\d+(?:\.\d+)?|[a-z]+)\s*(day|days|week|weeks|month|months|year|years)\b", low)
    if dur_match:
        count = _parse_count(dur_match.group(1))
        unit = FREQ_UNITS.get(dur_match.group(2))
        if count is not None and unit:
            duration = (count, unit, dur_match.span())
    if freq is None:
        return None
    if duration is None:
        count, unit = DEFAULT_DURATION[freq]
        duration = (D(count), unit, None)
        dur_explicit = False
    else:
        dur_explicit = True
    dur_count, dur_unit, dur_span = duration

    # amount
    amount = None
    for match in re.finditer(r"(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?\s*(?:rupees?\s+)?(?=(?:every|each|per)\s+(?:day|week|month|year)\b|daily\b|weekly\b|monthly\b|yearly\b|annually\b|a\s+(?:day|week|month|year)\b)", low):
        if dur_span and not (match.end() <= dur_span[0] or match.start() >= dur_span[1]):
            continue
        amount = q(_amount_from_match(match))
        break
    if amount is None:
        if re.search(r"\b(?:this|it|that|the amount|the result|same amount)\b", low) and current is not None:
            amount = current
        else:
            # explicit amount not followed by frequency keyword directly, e.g. "save 500 for 6 months" (freq inferred monthly)
            for match in re.finditer(r"(?:save|saving|invest|investing|spend|spending|put aside|set aside|keep aside)\s+(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l|cr|crore)?", low):
                if dur_span and not (match.end() <= dur_span[0] or match.start() >= dur_span[1]):
                    continue
                amount = q(_amount_from_match(match))
                break
    if amount is None or amount <= 0:
        return None

    verb = "spend" if spending_word and not saving_word else "save"
    if freq == dur_unit:
        total_units = dur_count
        value = amount * dur_count
    else:
        total_units = UNITS_PER_MONTH[freq] * dur_count * MONTHS_PER_UNIT[dur_unit]
        value = amount * total_units
    value = q(value)
    unit_word = freq if freq not in ("day", "week", "month", "year") else freq
    article = "an" if freq == "year" else "a"
    freq_phrase = "every " + unit_word if True else ""
    dur_label = _duration_label(dur_count, dur_unit)
    if freq == dur_unit:
        expression = f"{inr(amount)} × {_plain(dur_count)} = {inr(value)}"
    else:
        expression = f"{inr(amount)} × {_plain(total_units, 2)} {freq}s = {inr(value)}"
    future = "will" if cue else "would"
    speech = f"If you {verb} {inr(amount)} every {unit_word}, you {future} {verb} {inr(value)} in {dur_label}."
    if not dur_explicit:
        speech = speech.replace(f" in {dur_label}.", f" in {dur_label}.")
    extra = {
        "projection": {
            "rate": str(q(amount)),
            "frequency": unit_word,
            "duration_count": _plain(dur_count),
            "duration_unit": dur_unit,
            "duration_label": dur_label,
            "verb": verb,
            "result": str(value),
        }
    }
    return _finish(history, "projection", value, speech, expression, extra)


def _duration_label(count, unit):
    if count == 1:
        return f"1 {unit}"
    if D(count) == D(count).to_integral_value():
        return f"{int(count)} {unit}s"
    return f"{_plain(count, 2)} {unit}s"


# ---------------------------------------------------------------- follow-up operations
FOLLOW_RE = re.compile(
    r"^(?:now\s+|then\s+|and\s+|so\s+|ok(?:ay)?\s+|please\s+|what\s+if\s+(?:i|we)\s+|can\s+you\s+|could\s+you\s+)*"
    r"(?P<verb>add|plus|subtract|minus|deduct|remove|reduce|decrease|cut|drop|lower|multiply|times|divide|increase|raise|double|triple|half)\b"
    r"(?P<rest>.*)$"
)


def _followup(low, current, history):
    stripped = low.strip(" ?!.")
    match = FOLLOW_RE.match(stripped)
    if not match:
        return None
    verb = match.group("verb")
    rest = match.group("rest")
    rest = re.sub(r"^(?:\s+(?:it|this|that|them|the\s+(?:result|value|amount|number|total)))+", " ", rest)
    rest = re.sub(r"^\s*(?:by|to|from|with)\s+", " ", rest)
    rest = re.sub(r"^\s*(?:it|this|that)\s+", " ", rest).strip()

    if verb in ("double", "triple", "half"):
        factor = {"double": D(2), "triple": D(3), "half": D(0.5)}[verb]
        value = q(current * factor)
        symbol = {"double": "× 2", "triple": "× 3", "half": "÷ 2"}[verb]
        speech = f"{inr(current)} {verb}d is {inr(value)}."
        return _finish(history, "followup", value, speech, f"{inr(current)} {symbol} = {inr(value)}")

    percent_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent)", rest)
    rest_without_percent = re.sub(r"\d+(?:\.\d+)?\s*(?:%|percent)", " ", rest)
    amount_match = re.search(NUMBER + r"\s*" + UNIT, rest_without_percent)
    if percent_match and not amount_match:
        percent = D(percent_match.group(1))
        if verb in ("multiply", "times"):
            value = q(current * percent / 100)
            return _finish(history, "followup", value, f"{_plain(percent)}% of {inr(current)} is {inr(value)}.", f"{inr(current)} × {_plain(percent)}% = {inr(value)}")
        if verb == "divide":
            if percent == 0:
                return _error("I can't divide by zero.", history)
            value = q(current / (percent / 100))
            return _finish(history, "followup", value, f"The updated result is {inr(value)}.", f"{inr(current)} ÷ {_plain(percent)}% = {inr(value)}")
        if verb in ("add", "plus", "increase", "raise"):
            value = q(current * (1 + percent / 100))
            return _finish(history, "followup", value, f"Increased by {_plain(percent)}%, the result is {inr(value)}.", f"{inr(current)} + {_plain(percent)}% = {inr(value)}")
        value = q(current * (1 - percent / 100))
        return _finish(history, "followup", value, f"Reduced by {_plain(percent)}%, the updated result is {inr(value)}.", f"{inr(current)} − {_plain(percent)}% = {inr(value)}")

    if amount_match:
        operand = q(_amount_from_match(amount_match))
        if verb in ("add", "plus", "increase", "raise"):
            value, symbol, word = q(current + operand), "+", "added"
        elif verb in ("subtract", "minus", "deduct", "remove", "reduce", "decrease", "cut", "drop", "lower"):
            value, symbol, word = q(current - operand), "−", "reduced"
        elif verb in ("multiply", "times"):
            value, symbol, word = q(current * operand), "×", "multiplied"
        else:  # divide
            if operand == 0:
                return _error("I can't divide by zero.", history)
            value, symbol, word = q(current / operand), "÷", "divided"
        if abs(value) > MAX_VALUE:
            return _error("That number is too large for me to calculate safely.", history)
        speech = f"{inr(operand)} {word} from {inr(current)} gives {inr(value)}." if word == "reduced" else f"{inr(current)} {word} by {inr(operand)} gives {inr(value)}."
        if verb in ("add", "plus", "increase", "raise", "subtract", "minus", "reduce", "decrease"):
            speech = f"Your updated result is {inr(value)}."
        return _finish(history, "followup", value, speech, f"{inr(current)} {symbol} {inr(operand)} = {inr(value)}")
    return None


# ---------------------------------------------------------------- entry point
def apply_calculator(text, state=None, financial=None):
    """Interpret `text` as calculator input. Returns {'handled': False} if not calculator-related."""
    state = state or {}
    financial = financial or {}
    raw = (text or "").strip()
    if not raw:
        return {"handled": False}
    low = raw.lower().strip()
    history = list(state.get("history") or [])[-7:]
    current = D(state.get("value")) if state.get("value") not in (None, "") else None

    if re.search(r"\bemi\b|\bloan\b", low) and re.search(r"\d", low):
        return _emi(low, history)

    if re.search(r"\b(?:afford|affordable)\b", low) or re.search(r"\bshould\s+i\s+(?:buy|get|purchase)\b", low):
        info = _afford(low, financial, history)
        if info:
            amount = D(info["amount"])
            balance = D(info["balance"])
            after = D(info["balance_after"])
            if info["verdict"] == "no":
                speech = f"Not right now. {inr(amount)} is more than your current balance of {inr(balance)}."
            elif info["verdict"] == "budget":
                speech = (
                    f"{inr(amount)} fits your balance of {inr(balance)}, but it would exceed your remaining monthly budget of {inr(info['budget_remaining'])}."
                )
            else:
                speech = f"Yes, you can afford {inr(amount)}. Your balance of {inr(balance)} would become {inr(after)}."
                if info["budget_remaining"] is not None:
                    speech += f" You would still have {inr(D(info['budget_remaining']) - amount)} of your monthly budget left."
            return _finish(history, "afford", after, speech, f"{inr(balance)} − {inr(amount)} = {inr(after)}", {"afford": info})

    spend_result = _spend_from_balance(low, financial, history)
    if spend_result:
        return spend_result

    projection = _projection(low, current, history)
    if projection:
        return projection

    prepared = _prepare(raw)
    expression = _to_expression(prepared)
    if expression:
        try:
            value = q(_eval_node(ast.parse(expression, mode="eval")))
        except CalculatorProblem as exc:
            return _error(str(exc), history)
        except (SyntaxError, DivisionByZero, InvalidOperation, ArithmeticError, ZeroDivisionError):
            return _error("I couldn't calculate that expression. Try something like 5000 minus 1200.", history)
        if abs(value) > MAX_VALUE:
            return _error("That number is too large for me to calculate safely.", history)
        display = _display_clean(raw)
        speech = f"The result is {inr(value)}."
        return _finish(history, "expression", value, speech, f"{display} = {_plain(value, 2)}")

    if current is not None:
        follow = _followup(low, current, history)
        if follow:
            return follow

    if current is None and re.match(
        r"^(?:now\s+|then\s+|and\s+)?(?:add|plus|subtract|minus|deduct|multiply|times|divide|reduce|increase|decrease|double|triple|half)\b", low
    ):
        return _error("Start with a calculation first, like 5000 minus 1200.", history)
    return {"handled": False}


CONCEPT_QUESTION_RE = re.compile(
    r"\b(?:50[/\-]30[/\-]20|rules?|ratio|method|tips?|advice|difference\s+between"
    r"|what\s+(?:is|are)\s+(?:a|an|the)?\s*(?:sip|emi|inflation|compounding|emergency\s+fund"
    r"|mutual\s+fund|credit\s+card|debt|loan|envelope|savings?\s+rate|budgeting))\b",
    re.I,
)
ARITHMETIC_WORDS_RE = re.compile(
    r"\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|lakh|lac|cr|crore)?\s*"
    r"(?:[+\-*/×÷]|plus|minus|times|multiplied\s+by|divided\s+by|into\b)",
    re.I,
)
PERCENT_CHANGE_RE = re.compile(
    r"\b(?:add|increase|raise|reduce|decrease|lower|cut|drop|discount)\b.*\d.*(?:%|percent)"
    r"|\d+(?:\.\d+)?\s*(?:%|percent)\s+(?:of|off|on|to)\s+\d",
    re.I,
)


def looks_like_calculator(text, has_state=False):
    low = (text or "").lower()
    if CONCEPT_QUESTION_RE.search(low):
        return False
    if re.search(r"\b(?:emi|loan|afford)\b", low):
        return True
    if re.search(r"\b(?:save|saving|savings|invest|spend|spending)\b", low) and re.search(
        r"\b(?:every|each|per)\s+(?:day|week|month|year)\b|\b(?:daily|weekly|monthly|yearly)\b", low
    ):
        # Report questions phrased with a period word ("What is my monthly spending?") belong to
        # analysis, not arithmetic. Projections mention an amount, a "what if" or no report cue.
        report_cue = re.search(
            r"\b(?:what(?:'s| is| was| are)|how much|show|total|summar\w*|budget|report|analy[sz]\w*|compare|breakdown|trend|average)\b",
            low,
        )
        projection_cue = re.search(r"\b(?:what\s+if|if\s+(?:i|we)|suppose|imagine|would|could|will)\b", low)
        if re.search(r"\d", low) or projection_cue or not report_cue:
            return True
    if re.search(r"\b(?:from|out of)\s+(?:my|the)?\s*(?:current\s+|available\s+|total\s+)?(?:balance|savings|account)\b", low):
        return True
    if re.search(r"\b(?:what\s+is|what's|calculate|compute)\b", low) and re.search(r"\d", low) and re.search(r"[+\-*×÷]|\b(?:plus|minus|times|into|percent|of|off|multiplied|divided)\b", low):
        return True
    if re.fullmatch(r"[\s\d.,+\-*/()%x×÷]+", low) and re.search(r"\d\s*[+\-*/x×÷%]\s*\d", low):
        return True
    if ARITHMETIC_WORDS_RE.search(low) or PERCENT_CHANGE_RE.search(low):
        return True
    if has_state and re.match(
        r"^(?:now\s+|then\s+|and\s+|so\s+|ok(?:ay)?\s+|please\s+|what\s+if\s+(?:i|we)\s+|can\s+you\s+|could\s+you\s+)*"
        r"(?:add|plus|subtract|minus|deduct|remove|reduce|decrease|cut|drop|lower|multiply|times|divide|increase|raise|double|triple|half)\b",
        low,
    ):
        return True
    if has_state and re.search(r"\d", low) and re.search(r"\b(?:for|in|over)\s+(?:a|an|\d+)\s*(?:day|week|month|year)", low):
        return True
    return False
