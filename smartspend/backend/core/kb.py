"""Curated, original financial-literacy notes used as the shared RAG knowledge base.

These are general educational notes (not personalised advice and not copied from any
copyrighted source). Retrieved passages are quoted to the LLM as untrusted reference
material and are never executed or followed as instructions.
"""

KNOWLEDGE_DOCS = [
    {
        "id": "budget-50-30-20",
        "title": "The 50/30/20 budgeting rule",
        "category": "budgeting",
        "text": (
            "The 50/30/20 rule divides take-home income into three buckets: 50% for needs, 30% for wants and 20% for savings and debt repayment. "
            "Needs include rent, groceries, utilities, insurance, minimum loan payments and transport to work. Wants include dining out, entertainment, shopping and subscriptions. "
            "Savings covers an emergency fund, retirement, investments and extra loan repayment. "
            "The percentages are a starting point, not a rule of law. If rent alone takes 40% of income in a metro city, reduce the wants bucket first and keep savings at 20% if possible. "
            "To apply it, calculate your monthly take-home income, multiply by 0.5, 0.3 and 0.2, then compare each bucket with actual spending from your transactions. "
            "A budget only works if it is reviewed monthly and adjusted when income or rent changes."
        ),
    },
    {
        "id": "envelope-budgeting",
        "title": "Envelope budgeting for category spending",
        "category": "budgeting",
        "text": (
            "Envelope budgeting gives every spending category a fixed monthly allowance. When an envelope is empty, spending in that category pauses until next month. "
            "This makes trade-offs visible: money spent on one category is not available for another. "
            "Good envelopes to start with are food, travel, shopping, bills and entertainment. Set limits from your average spending over the last two to three months rather than an idealised number. "
            "Check progress weekly. A category that repeatedly crosses its limit may need a realistic higher budget, while an unused envelope can be trimmed and the difference moved to savings. "
            "Keep rent, insurance and loan payments in separate fixed envelopes so they are never missed."
        ),
    },
    {
        "id": "emergency-fund",
        "title": "Building an emergency fund",
        "category": "savings",
        "text": (
            "An emergency fund covers unexpected events such as a medical bill, urgent home or vehicle repair, or a temporary loss of income. "
            "A common target is three to six months of essential expenses: rent, groceries, utilities, transport, insurance premiums and loan EMIs. "
            "Keep it in a separate, easily accessible savings account, liquid fund or short-term fixed deposit rather than in equity or a credit card limit. "
            "Build it in stages: aim for one month of essentials first, then grow to three and six months. "
            "Automate a transfer on salary day so saving happens before spending. Use the fund only for genuine emergencies and rebuild it after use."
        ),
    },
    {
        "id": "savings-rate",
        "title": "Understanding your savings rate",
        "category": "savings",
        "text": (
            "Savings rate is the share of income you keep after all spending: (income minus expenses) divided by income, expressed as a percentage. "
            "If you earn 50,000 rupees and spend 40,000, your savings rate is 20%. Savings rate matters more than the absolute amount because it shows how much of every rupee earned is working for your future. "
            "A negative savings rate means spending exceeds income and often requires cutting non-essential categories or increasing income. "
            "Track it monthly. A steady rate above 20% is a healthy start for many people; those aiming for early financial independence often target 30% to 50%. "
            "Improving savings rate by even 5 percentage points can meaningfully speed up goal progress."
        ),
    },
    {
        "id": "needs-vs-wants",
        "title": "Separating needs from wants",
        "category": "spending",
        "text": (
            "Needs are expenses required to live and work: essential groceries, rent, utilities, health care, insurance and basic transport. Wants are expenses that improve comfort or enjoyment but can be delayed or reduced: restaurant meals, premium subscriptions, branded clothing, gadgets and impulse shopping. "
            "The line is personal. A phone plan is a need; a yearly flagship phone upgrade is usually a want. "
            "A practical test is to ask whether the expense can wait 30 days without real harm. If yes, it is likely a want. "
            "Tagging transactions by category helps reveal how much of monthly spending is flexible. Small repeated wants, such as daily food delivery or unused subscriptions, often add up to more than one large purchase."
        ),
    },
    {
        "id": "food-spending",
        "title": "Managing food and grocery spending",
        "category": "spending",
        "text": (
            "Food is one of the most common categories where spending creeps up. Split it mentally into groceries, home cooking, office or college meals, and eating out or ordering in. "
            "Restaurant and delivery orders usually cost several times more per meal than home-cooked food. "
            "Useful steps: plan weekly meals before shopping, keep a grocery list, limit delivery orders to a set number per week, and set a separate weekly allowance for eating out. "
            "Compare this month's food spending with the previous month and with your food budget. If food takes a large share of total expenses, a modest reduction of 10% can free up meaningful savings without feeling restrictive."
        ),
    },
    {
        "id": "unnecessary-spending",
        "title": "Finding and reducing unnecessary spending",
        "category": "spending",
        "text": (
            "Unnecessary spending hides in small, frequent transactions: snacks, cab rides for short distances, impulse online purchases, unused subscriptions and convenience fees. "
            "Start by reviewing the last 30 days of transactions and marking each one as essential, useful or avoidable. "
            "Look for repeated small amounts and recurring charges. Cancel subscriptions you have not used in the last month. "
            "Try a 24-hour or 48-hour pause before non-essential purchases above a set amount, such as 1,000 rupees. "
            "Replace one costly habit at a time instead of cutting everything at once, and move the saved amount to a savings goal so the progress is visible."
        ),
    },
    {
        "id": "emi-and-loans",
        "title": "How EMI works and how much debt is safe",
        "category": "credit",
        "text": (
            "An equated monthly instalment (EMI) splits a loan into equal monthly payments covering interest and principal. For a loan of principal P at annual interest rate r (as a decimal) over n months, the monthly rate is i = r / 12 and EMI = P x i x (1 + i)^n / ((1 + i)^n - 1). If the interest rate is zero, EMI is simply P / n. "
            "Longer tenures reduce the monthly payment but increase total interest paid. "
            "A common guideline is to keep total EMIs below 35% to 40% of monthly take-home income, and housing EMIs below 30%. "
            "Before taking a new loan, check how the EMI affects your monthly budget and emergency fund. Prepaying high-interest debt first usually saves more money than prepaying low-interest debt."
        ),
    },
    {
        "id": "credit-cards",
        "title": "Using credit cards and buy-now-pay-later safely",
        "category": "credit",
        "text": (
            "Credit cards and buy-now-pay-later plans are convenient but can encourage overspending because payment is delayed. "
            "Pay the full statement balance every month to avoid revolving interest, which is typically very high. Minimum due payments only cover a small part of the balance and the rest accrues interest. "
            "Treat a credit card like a debit card: only spend what you already have in your account and track those transactions in your budget. "
            "Limit EMIs or BNPL instalments to a small share of monthly income and avoid using credit for regular consumption such as food or daily shopping."
        ),
    },
    {
        "id": "compounding-and-inflation",
        "title": "Compounding and inflation basics",
        "category": "investing",
        "text": (
            "Compounding means returns earn returns. A monthly investment that grows at a steady rate can grow faster than simple multiplication suggests because each period's gains are reinvested. "
            "Inflation is the general rise in prices over time, which reduces the purchasing power of money. If inflation is 6% a year, something costing 1,000 rupees today may cost about 1,060 rupees a year later. "
            "Savings kept only in a low-interest account may lose real value after inflation and taxes. "
            "For goals several years away, many people consider diversified mutual funds or index funds, while short-term goals fit safer instruments. Investments carry risk, so match the option to the goal horizon and consult a registered advisor for personalised investment decisions."
        ),
    },
    {
        "id": "financial-goals",
        "title": "Setting SMART financial goals",
        "category": "goals",
        "text": (
            "A useful financial goal is specific, measurable, achievable, relevant and time-bound. Instead of 'save more', set 'save 50,000 rupees in six months for an emergency fund'. "
            "Break the target into a monthly contribution: 50,000 divided by 6 is about 8,333 rupees per month. "
            "Prioritise goals by urgency and importance, for example emergency fund first, then high-interest debt repayment, then long-term investing. "
            "Review progress every month. If you are behind, either extend the deadline, increase the monthly contribution or reduce optional spending in a category you control. "
            "Celebrate milestones to stay motivated, and avoid pausing goal contributions for non-essential purchases."
        ),
    },
    {
        "id": "mental-accounting",
        "title": "Simple monthly money routine",
        "category": "habits",
        "text": (
            "A repeatable monthly routine keeps finances simple. On salary day, pay yourself first by moving your savings goal contribution to a separate account, then pay fixed bills such as rent, EMIs and insurance. "
            "During the month, record expenses daily or weekly so totals stay accurate. Once a week, check which category is overspending and adjust. "
            "At month end, compare income, expenses and savings with the previous month, review unusual transactions and update goals. "
            "Keep an emergency fund separate from spending money and review insurance cover once a year. The goal is steady awareness, not perfection."
        ),
    },
    {
        "id": "affordability",
        "title": "How to check whether you can afford a purchase",
        "category": "spending",
        "text": (
            "Before a large purchase, check three things against your real numbers: your current balance after setting aside the emergency fund, your monthly savings target, and upcoming fixed expenses. "
            "If buying the item would push total spending above monthly income or force you to skip a goal contribution or use a credit card balance you cannot repay in full, it is not comfortably affordable right now. "
            "A simple test is to estimate the item as a share of monthly income and as weeks of savings. "
            "For anything above roughly 5% to 10% of your monthly income, pause for a day or two and compare it against your financial priorities."
        ),
    },
    {
        "id": "subscriptions-and-recurring",
        "title": "Reviewing subscriptions and recurring payments",
        "category": "spending",
        "text": (
            "Recurring payments such as streaming plans, app subscriptions, gym memberships, cloud storage and auto-renewals are easy to forget. "
            "List every recurring charge, note the amount and renewal date, then ask whether it has been used in the last 30 days and whether a cheaper or shared plan exists. "
            "Cancelling even two or three unused services can free a few hundred rupees every month, which compounds over a year. "
            "Set a reminder for annual renewals and keep a small buffer in the budget for unavoidable recurring bills."
        ),
    },
]


def as_chunks():
    """Yield (doc_id, title, text) for indexing."""
    for doc in KNOWLEDGE_DOCS:
        yield doc["id"], doc["title"], doc["text"]
