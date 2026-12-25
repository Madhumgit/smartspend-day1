from decimal import Decimal

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import PAYMENT_CHOICES, Category, Transaction, User

PALETTE = ["#F59E0B", "#38BDF8", "#F472B6", "#A78BFA", "#34D399", "#FB7185", "#22D3EE"]


class RegisterSerializer(serializers.ModelSerializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, validators=[validate_password])

    class Meta:
        model = User
        fields = ["username", "email", "password"]

    def create(self, data):
        return User.objects.create_user(**data)


class CategorySerializer(serializers.ModelSerializer):
    budget = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("9999999999.99"),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Category
        fields = ["id", "name", "icon", "color", "budget", "is_active"]

    def validate_name(self, name):
        name = name.strip()
        if not name:
            raise serializers.ValidationError("Enter a category name.")
        same = Category.objects.filter(user=self.context["request"].user, name__iexact=name)
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError("You already have this category.")
        return name


class OwnCategory(serializers.PrimaryKeyRelatedField):
    def get_queryset(self):
        return Category.objects.filter(user=self.context["request"].user)


class TransactionSerializer(serializers.ModelSerializer):
    category = OwnCategory(required=False, allow_null=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    new_category_name = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=40)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"), max_value=Decimal("9999999999.99"))
    payment_method = serializers.ChoiceField(choices=PAYMENT_CHOICES, required=False, allow_blank=True)
    input_method = serializers.ChoiceField(
        choices=[("manual", "Manual"), ("text", "Text"), ("voice", "Voice"), ("assistant", "Assistant")],
        required=False,
    )

    class Meta:
        model = Transaction
        fields = [
            "id", "category", "category_name", "new_category_name", "amount", "type",
            "description", "date", "input_method", "payment_method",
        ]

    def validate_new_category_name(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        new_name = (attrs.pop("new_category_name", "") or "").strip()
        user = self.context["request"].user
        if attrs.get("category") is None:
            if self.instance is not None:
                attrs.pop("category", None)  # partial update keeps the existing category
            else:
                if not new_name:
                    raise serializers.ValidationError(
                        {"category": ["Choose one of your categories or send new_category_name."]}
                    )
                existing = Category.objects.filter(user=user, name__iexact=new_name).first()
                if existing is None:
                    count = Category.objects.filter(user=user).count()
                    existing = Category.objects.create(
                        user=user, name=new_name[:40], color=PALETTE[count % len(PALETTE)]
                    )
                attrs["category"] = existing
        return attrs
