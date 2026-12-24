from django.contrib.auth.models import AbstractUser
from django.db import models

class User(AbstractUser):
    pass

class Category(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=40)
    icon = models.CharField(max_length=20, blank=True)
    color = models.CharField(max_length=7, default="#D4AF37")
    budget = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)

class Transaction(models.Model):
    TYPES = [("expense", "Expense"), ("income", "Income")]
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    category = models.ForeignKey(Category, on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    type = models.CharField(max_length=7, choices=TYPES, default="expense")
    description = models.CharField(max_length=200, blank=True)
    date = models.DateField()
    input_method = models.CharField(max_length=10, default="manual")

    class Meta:
        ordering = ["-date", "-id"]
