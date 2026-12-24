from decimal import Decimal
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from .models import Category, Transaction, User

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
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Category
        fields = ["id", "name", "icon", "color", "budget", "is_active"]

    def validate_name(self, name):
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
    category = OwnCategory()
    category_name = serializers.CharField(source="category.name", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = Transaction
        fields = ["id", "category", "category_name", "amount", "type", "description", "date", "input_method"]
