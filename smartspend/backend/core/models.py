from django.contrib.auth.models import AbstractUser
from django.db import models

PAYMENT_CHOICES = [
    ("", "Not specified"),
    ("cash", "Cash"),
    ("upi", "UPI"),
    ("card", "Card"),
    ("netbanking", "Net banking"),
    ("wallet", "Wallet"),
    ("other", "Other"),
]


class User(AbstractUser):
    pass


class Category(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=40)
    icon = models.CharField(max_length=20, blank=True)
    color = models.CharField(max_length=7, default="#D4AF37")
    budget = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        indexes = [models.Index(fields=["user", "is_active"])]


class Transaction(models.Model):
    TYPES = [("expense", "Expense"), ("income", "Income")]
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    category = models.ForeignKey(Category, on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    type = models.CharField(max_length=7, choices=TYPES, default="expense")
    description = models.CharField(max_length=200, blank=True)
    date = models.DateField()
    input_method = models.CharField(max_length=10, default="manual")
    payment_method = models.CharField(max_length=12, choices=PAYMENT_CHOICES, blank=True, default="")

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [
            models.Index(fields=["user", "date"]),
            models.Index(fields=["user", "type", "date"]),
        ]


class UserProfile(models.Model):
    THEMES = [("dark", "Night"), ("light", "Day")]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    currency = models.CharField(max_length=3, default="INR")
    language = models.CharField(max_length=8, default="en-IN")
    theme = models.CharField(max_length=6, choices=THEMES, default="dark")
    monthly_income = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    savings_target = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    monthly_budget = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    priorities = models.JSONField(default=list, blank=True)
    data_version = models.PositiveIntegerField(default=0)
    indexed_version = models.PositiveIntegerField(default=0)
    summary_cache = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class FinancialGoal(models.Model):
    STATUSES = [("active", "Active"), ("achieved", "Achieved"), ("paused", "Paused")]
    PRIORITIES = [("high", "High"), ("medium", "Medium"), ("low", "Low")]
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="goals")
    name = models.CharField(max_length=80)
    target_amount = models.DecimalField(max_digits=12, decimal_places=2)
    saved_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    target_date = models.DateField(null=True, blank=True)
    priority = models.CharField(max_length=6, choices=PRIORITIES, default="medium")
    status = models.CharField(max_length=8, choices=STATUSES, default="active")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "status"])]


class FinancialMemory(models.Model):
    KINDS = [
        ("goal", "Goal"),
        ("preference", "Preference"),
        ("pattern", "Spending pattern"),
        ("analysis", "Analysis"),
        ("summary", "Summary"),
        ("fact", "Fact"),
    ]
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="memories")
    kind = models.CharField(max_length=12, choices=KINDS)
    key = models.CharField(max_length=80)
    content = models.TextField()
    source = models.CharField(max_length=40, blank=True)
    importance = models.PositiveSmallIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "kind", "key"], name="uniq_memory_user_kind_key")
        ]
        indexes = [models.Index(fields=["user", "kind"])]


class Report(models.Model):
    TYPES = [("weekly", "Weekly"), ("monthly", "Monthly"), ("custom", "Custom range")]
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reports")
    period_type = models.CharField(max_length=8, choices=TYPES)
    period_start = models.DateField()
    period_end = models.DateField()
    data = models.JSONField(default=dict)
    narrative = models.TextField(blank=True)
    narrative_source = models.CharField(max_length=24, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-period_end"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "period_type", "period_start", "period_end"],
                name="uniq_report_period",
            )
        ]
        indexes = [models.Index(fields=["user", "period_type", "period_end"])]


class KnowledgeChunk(models.Model):
    SOURCES = [
        ("knowledge", "Financial knowledge"),
        ("transactions", "Transaction summary"),
        ("report", "Financial report"),
        ("goal", "Financial goal"),
        ("memory", "Financial memory"),
    ]
    # user is NULL for the shared financial-literacy knowledge base.
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.CASCADE, related_name="chunks")
    source_type = models.CharField(max_length=14, choices=SOURCES)
    source_id = models.CharField(max_length=60, blank=True)
    title = models.CharField(max_length=160)
    content = models.TextField()
    embedding = models.JSONField(default=list)
    token_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "source_type"]),
            models.Index(fields=["source_type"]),
        ]


class ConversationState(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="conversations")
    session_key = models.CharField(max_length=64, default="default")
    state = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "session_key"], name="uniq_conversation_session")
        ]


def profile_for(user):
    """Return the user's profile, creating it lazily for existing accounts."""
    profile, _ = UserProfile.objects.get_or_create(user=user)
    return profile
