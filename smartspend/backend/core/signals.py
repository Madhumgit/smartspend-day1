"""Keep derived data (profiles, RAG index version) in sync with financial records."""
from django.db import models
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import (
    Category,
    FinancialGoal,
    FinancialMemory,
    Report,
    Transaction,
    User,
    UserProfile,
)


@receiver(post_save, sender=User)
def create_profile(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        UserProfile.objects.get_or_create(user=instance)


def _bump(user_id):
    UserProfile.objects.filter(user_id=user_id).update(
        data_version=models.F("data_version") + 1
    )


@receiver(post_save, sender=Transaction)
@receiver(post_delete, sender=Transaction)
@receiver(post_save, sender=Category)
@receiver(post_delete, sender=Category)
def bump_financial_data(sender, instance, **kwargs):
    _bump(instance.user_id)


@receiver(post_save, sender=FinancialGoal)
@receiver(post_delete, sender=FinancialGoal)
def bump_goals(sender, instance, **kwargs):
    _bump(instance.user_id)


@receiver(post_save, sender=FinancialMemory)
@receiver(post_delete, sender=FinancialMemory)
def bump_memory(sender, instance, **kwargs):
    _bump(instance.user_id)


@receiver(post_save, sender=Report)
@receiver(post_delete, sender=Report)
def bump_reports(sender, instance, **kwargs):
    _bump(instance.user_id)
