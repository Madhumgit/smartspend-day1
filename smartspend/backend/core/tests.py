from datetime import date
from decimal import Decimal
import base64
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Category, Transaction, User
from .parser import parse
from .sarvam import SarvamError
from .agent.engine import run_assistant

AUDIO_B64 = base64.b64encode(b"RIFF....WAVEfake-audio").decode()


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


class AssistantMonthContextTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="month-planner", password="test-password")
        self.category = Category.objects.create(user=self.user, name="Food")
        for amount, when in (
            ("200", date(2026, 2, 4)),
            ("500", date(2026, 3, 4)),
            ("999", date(2026, 12, 4)),
        ):
            Transaction.objects.create(
                user=self.user,
                category=self.category,
                amount=Decimal(amount),
                date=when,
            )

    @patch("core.agent.engine.sarvam.voice_ready", return_value=False)
    def test_default_report_uses_the_selected_calendar_month(self, _voice_ready):
        response = run_assistant(
            self.user,
            "How much did I spend?",
            today=date(2026, 12, 24),
            month="2026-03",
            voice=False,
        )

        self.assertEqual(response["report_period"], "March 2026")
        self.assertIn("₹500", " ".join(response["facts"]))
        self.assertNotIn("₹999", " ".join(response["facts"]))

    @patch("core.agent.engine.sarvam.voice_ready", return_value=False)
    def test_previous_data_is_relative_to_the_selected_month(self, _voice_ready):
        response = run_assistant(
            self.user,
            "Show me the previous data",
            today=date(2026, 12, 24),
            month="2026-03",
            voice=False,
        )

        self.assertEqual(response["report_period"], "February 2026")
        self.assertIn("₹200", " ".join(response["facts"]))

    def test_assistant_api_forwards_selected_month(self):
        client = APIClient()
        client.force_authenticate(self.user)
        with patch("core.agent_views.run_assistant", return_value={"speech": "ok"}) as run:
            response = client.post(
                "/api/assistant/",
                {"text": "How much did I spend?", "month": "2026-03"},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(run.call_args.kwargs["month"], "2026-03")

    def test_assistant_api_rejects_invalid_month_context(self):
        client = APIClient()
        client.force_authenticate(self.user)
        response = client.post(
            "/api/assistant/",
            {"text": "How much did I spend?", "month": "2026-13"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)


def fake_sarvam_client(speech="You've spent ₹0 in Rent this month."):
    convert = MagicMock(return_value=SimpleNamespace(audios=[AUDIO_B64]))
    transcribe = MagicMock(
        return_value=SimpleNamespace(transcript="I spent 1,500 on rent", language_code="en-IN")
    )
    completions_v2 = MagicMock(
        return_value=SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=speech),
                    finish_reason="stop",
                )
            ]
        )
    )
    return SimpleNamespace(
        text_to_speech=SimpleNamespace(convert=convert),
        speech_to_text=SimpleNamespace(transcribe=transcribe),
        chat=SimpleNamespace(completions_v2=completions_v2),
    )


@override_settings(SARVAM_API_KEY="test-key")
class SarvamCharacterTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username="planner", password="test-password")
        self.category = Category.objects.create(user=self.user, name="Rent", color="#F59E0B")
        self.client.force_authenticate(self.user)

    def test_character_uses_sarvam_llm_and_bulbul_audio(self):
        client = fake_sarvam_client("You spent rupees 0 on Rent this month, so you're on track!")
        with patch("core.sarvam._client", return_value=client):
            response = self.client.post(
                "/api/character/",
                {"category": self.category.id, "text": "How is my rent budget?"},
                format="json",
            )
        self.assertEqual(response.status_code, 200)
        self.assertIn("Rent", response.data["speech"])
        self.assertTrue(response.data["audio"].startswith("data:audio/wav;base64,"))
        self.assertEqual(response.data["provider"], "sarvam")
        self.assertTrue(response.data["voice_ready"])
        # LLM request carries the live envelope data.
        messages = client.chat.completions_v2.call_args.kwargs["messages"]
        system = messages[0]["content"]
        self.assertIn("Rent", system)
        self.assertEqual(messages[-1]["content"], "How is my rent budget?")
        # Bulbul TTS request.
        tts_args = client.text_to_speech.convert.call_args.kwargs
        self.assertEqual(tts_args["model"], "bulbul:v4-flash")
        self.assertEqual(tts_args["language_code"], "en-IN")
        self.assertEqual(tts_args["speaker"], "aparna_en_companion")
        self.assertTrue(tts_args["enable_preprocessing"])
        self.assertEqual(tts_args["output_audio_codec"], "wav")

    def test_character_falls_back_to_local_reply_when_llm_fails(self):
        with patch("core.sarvam.chat", side_effect=SarvamError("down")), \
             patch("core.sarvam.text_to_speech", return_value="data:audio/wav;base64," + AUDIO_B64):
            response = self.client.post(
                "/api/character/",
                {"category": self.category.id, "text": ""},
                format="json",
            )
        self.assertEqual(response.status_code, 200)
        self.assertIn("Rent", response.data["speech"])
        self.assertEqual(response.data["audio"], "data:audio/wav;base64," + AUDIO_B64)

    def test_character_voice_transcribes_replies_and_speaks(self):
        audio = SimpleUploadedFile("note.webm", b"fake-webm-audio", content_type="audio/webm")
        client = fake_sarvam_client("Got it! ₹1,500 for Rent is ready as a draft. Tap Save draft to add it.")
        with patch("core.sarvam._client", return_value=client):
            response = self.client.post(
                "/api/character/voice/",
                {
                    "audio": audio,
                    "category": self.category.id,
                    "history": json.dumps([{"role": "user", "content": "Hi"}]),
                },
                format="multipart",
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["transcript"], "I spent 1,500 on rent")
        self.assertEqual(len(response.data["drafts"]), 1)
        self.assertEqual(Decimal(response.data["drafts"][0]["amount"]), Decimal("1500"))
        self.assertTrue(response.data["audio"].startswith("data:audio/wav;base64,"))
        stt_args = client.speech_to_text.transcribe.call_args.kwargs
        self.assertEqual(stt_args["model"], "saaras:v4")
        self.assertEqual(stt_args["language_code"], "unknown")

    def test_transcribe_endpoint_returns_sarvam_transcript(self):
        audio = SimpleUploadedFile("plan.webm", b"fake-webm-audio", content_type="audio/webm")
        with patch("core.sarvam._client", return_value=fake_sarvam_client()):
            response = self.client.post("/api/transcribe/", {"audio": audio}, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["transcript"], "I spent 1,500 on rent")
        self.assertEqual(response.data["language_code"], "en-IN")

    def test_voice_status_reports_ready(self):
        response = self.client.get("/api/voice/status/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["ready"])
        self.assertEqual(response.data["provider"], "sarvam")


@override_settings(SARVAM_API_KEY="")
class VoiceWithoutKeyTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username="planner", password="test-password")
        self.client.force_authenticate(self.user)

    def test_voice_endpoints_explain_missing_key(self):
        audio = SimpleUploadedFile("note.webm", b"fake-webm-audio", content_type="audio/webm")
        voice = self.client.post("/api/character/voice/", {"audio": audio}, format="multipart")
        transcribe = self.client.post("/api/transcribe/", {"audio": audio}, format="multipart")
        status = self.client.get("/api/voice/status/")
        self.assertEqual(voice.status_code, 503)
        self.assertIn("SARVAM_API_KEY", voice.data["detail"])
        self.assertEqual(transcribe.status_code, 503)
        self.assertFalse(status.data["ready"])

    def test_character_still_works_without_key(self):
        category = Category.objects.create(user=self.user, name="Food")
        response = self.client.post("/api/character/", {"category": category.id, "text": ""}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["audio"])
        self.assertFalse(response.data["voice_ready"])
        self.assertIn("Food", response.data["speech"])
