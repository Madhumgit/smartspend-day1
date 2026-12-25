from django.urls import include, path
from rest_framework.authtoken.views import obtain_auth_token
from rest_framework.routers import DefaultRouter
from core import agent_views, character_views, entry_views, envelope_views, insight_views, profile_views, views

router = DefaultRouter()
router.register("categories", views.CategoryViewSet, basename="category")
router.register("transactions", views.TransactionViewSet, basename="transaction")

urlpatterns = [
    path("api/auth/register/", views.register),
    path("api/auth/login/", obtain_auth_token),
    path("api/parse/", entry_views.parse_entry),
    path("api/calendar/", entry_views.calendar),
    path("api/envelopes/", envelope_views.envelopes),
    # Legacy envelope-scoped buddy (kept for backwards compatibility).
    path("api/character/", character_views.character),
    path("api/character/voice/", character_views.character_voice),
    path("api/transcribe/", character_views.transcribe),
    path("api/voice/status/", character_views.voice_status),
    # Voice-first assistant (intents -> tools -> RAG -> LLM -> Bulbul).
    path("api/assistant/", agent_views.assistant),
    path("api/assistant/voice/", agent_views.assistant_voice),
    # Dashboard, reports, alerts.
    path("api/dashboard/", insight_views.dashboard),
    path("api/alerts/", insight_views.alerts),
    path("api/analysis/", insight_views.analysis),
    path("api/analysis/download/", insight_views.analysis_download),
    # Profile, goals, structured memory, export, account deletion.
    path("api/profile/", profile_views.profile_view),
    path("api/goals/", profile_views.goals_view),
    path("api/goals/<int:pk>/", profile_views.goal_detail),
    path("api/memories/", profile_views.memories_view),
    path("api/memories/<int:pk>/", profile_views.memory_detail),
    path("api/export/", profile_views.export_data),
    path("api/account/delete/", profile_views.delete_account),
    path("api/", include(router.urls)),
]
