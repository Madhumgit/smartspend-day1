from datetime import date
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Category, Transaction, User
from .parser import parse


class SpendingParserTests(TestCase):
    def test_parses_rent_and_thousands_amount(self):
        draft = parse("I am going to spend on rent with 15k", date(2026, 12, 24))

        self.assertEqual(Decimal(draft["amount"]), Decimal("15000"))
        self.assertEqual(draft["category_name"], "Rent")
        self.assertEqual(draft["type"], "expense")

    def test_parses_comma_separated_amount(self):
        draft = parse("paid 12,500 for groceries", date(2026, 12, 24))

        self.assertEqual(Decimal(draft["amount"]), Decimal("12500"))
        self.assertEqual(draft["category_name"], "Food")


class CalendarApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username="planner", password="test-password")
        self.category = Category.objects.create(user=self.user, name="Rent")
        self.client.force_authenticate(self.user)

    def test_parse_endpoint_returns_draft_without_saving(self):
        response = self.client.post(
            "/api/parse/",
            {"text": "rent with 15k"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["category"], self.category.id)
        self.assertEqual(Decimal(response.data["amount"]), Decimal("15000"))
        self.assertFalse(Transaction.objects.exists())

    def test_calendar_endpoint_returns_only_current_users_month_entries(self):
        Transaction.objects.create(
            user=self.user,
            category=self.category,
            amount=Decimal("15000"),
            date=date(2026, 12, 24),
        )
        other_user = User.objects.create_user(username="other", password="test-password")
        other_category = Category.objects.create(user=other_user, name="Rent")
        Transaction.objects.create(
            user=other_user,
            category=other_category,
            amount=Decimal("5000"),
            date=date(2026, 12, 24),
        )

        response = self.client.get("/api/calendar/?month=2026-12")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(Decimal(response.data["2026-12-24"]["expense"]), Decimal("15000"))
        self.assertEqual(len(response.data["2026-12-24"]["entries"]), 1)

    def test_calendar_endpoint_rejects_invalid_month(self):
        response = self.client.get("/api/calendar/?month=2026-13")

        self.assertEqual(response.status_code, 400)

    def test_envelopes_endpoint_returns_budget_status_and_monthly_spend(self):
        self.category.budget = Decimal("20000")
        self.category.save()
        Transaction.objects.create(
            user=self.user,
            category=self.category,
            amount=Decimal("16000"),
            date=timezone.localdate(),
        )

        response = self.client.get("/api/envelopes/")

        self.assertEqual(response.status_code, 200)
        envelope = next(item for item in response.data if item["id"] == self.category.id)
        self.assertEqual(Decimal(envelope["spent"]), Decimal("16000"))
        self.assertEqual(Decimal(envelope["remaining"]), Decimal("4000"))
        self.assertEqual(envelope["status"], "low")

    def test_character_opens_selected_envelope_with_local_summary(self):
        response = self.client.post(
            "/api/character/",
            {"category": self.category.id, "text": ""},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(self.category.name, response.data["speech"])
        self.assertIn(response.data["emotion"], ("happy", "worried"))
        self.assertIsNone(response.data["audio"])

    def test_character_returns_unsaved_confirmable_draft(self):
        response = self.client.post(
            "/api/character/",
            {"category": self.category.id, "text": "I spent 1,500 on rent"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["drafts"]), 1)
        draft = response.data["drafts"][0]
        self.assertEqual(Decimal(draft["amount"]), Decimal("1500"))
        self.assertEqual(draft["category"], self.category.id)
        self.assertFalse(Transaction.objects.exists())
