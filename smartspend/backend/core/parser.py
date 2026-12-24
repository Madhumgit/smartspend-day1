import re
from datetime import date, timedelta
from decimal import Decimal

MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
MONTH = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
KEYWORDS = {
    "Food": "food lunch dinner breakfast snack snacks tea coffee grocery groceries restaurant",
    "Travel": "travel petrol diesel bus auto cab taxi train metro flight uber ola",
    "Shopping": "shopping clothes shoes shirt dress amazon flipkart",
    "Bills": "bill bills electricity water recharge internet wifi",
    "Rent": "rent",
    "Entertainment": "movie cinema game netflix concert",
    "Pet Care": "pet dog cat vet",
    "Healthcare": "doctor medicine hospital pharmacy",
    "Salary": "salary stipend",
}


def find_date(text, today):
    """Return (date, the words that described it)."""
    for words, days in (("day before yesterday", 2), ("yesterday", 1), ("today", 0)):
        if words in text:
            return today - timedelta(days=days), words
    day = r"(\d{1,2})(?:st|nd|rd|th)?"
    for pattern, day_group, month_group in (
        (rf"\b{day}\s+(?:of\s+)?{MONTH}\b", 1, 2),
        (rf"\b{MONTH}\s+{day}\b", 2, 1),
    ):
        match = re.search(pattern, text)
        if match:
            month = MONTHS.index(match[month_group][:3]) + 1
            try:
                found = date(today.year, month, int(match[day_group]))
                if found > today:
                    found = found.replace(year=today.year - 1)
                return found, match[0]
            except ValueError:
                return None, match[0]
    match = re.search(r"\bon (?:the )?(\d{1,2})(?:st|nd|rd|th)\b", text)
    if match:
        try:
            found = today.replace(day=int(match[1]))
            if found > today:
                found = (today.replace(day=1) - timedelta(days=1)).replace(day=int(match[1]))
            return found, match[0]
        except ValueError:
            return None, match[0]
    return today, ""


def parse(text, today):
    low = text.lower()
    when, used = find_date(low, today)
    rest = low.replace(used, " ") if used else low
    amount = re.search(r"(?<![\w.])(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*([kK])?\b", rest)
    words = set(re.findall(r"[a-z]+", rest))
    category = next((name for name, keys in KEYWORDS.items() if words & set(keys.split())), None)
    income = words & {"received", "earned", "salary", "stipend", "income", "credited"}
    amount_value = None
    if amount:
        amount_value = Decimal(amount[1].replace(",", ""))
        if amount[2]:
            amount_value *= 1000
        amount_value = format(amount_value, "f")
    return {
        "amount": amount_value,
        "date": when.isoformat() if when else None,
        "type": "income" if income else "expense",
        "category_name": category,
        "description": text.strip()[:200],
    }
