from pathlib import Path
import os
import sys
import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent


def load_env(path):
    """Load KEY=VALUE lines from a local .env file without extra packages."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        os.environ.setdefault(key.strip(), value)


load_env(BASE_DIR / ".env")

SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-change-before-deploy")
DEBUG = os.environ.get("RENDER") is None
ALLOWED_HOSTS = ["localhost", "127.0.0.1"] + [os.environ.get("RENDER_EXTERNAL_HOSTNAME", "")]
CORS_ALLOWED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"] + [
    origin for origin in [os.environ.get("FRONTEND_URL")] if origin
]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "rest_framework",
    "rest_framework.authtoken",
    "corsheaders",
    "core.apps.CoreConfig",
]
MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]
ROOT_URLCONF = "config.urls"
DATABASES = {
    "default": dj_database_url.config(default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}")
}
AUTH_USER_MODEL = "core.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"}
]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
TIME_ZONE = "Asia/Kolkata"
USE_TZ = True
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.TokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    # Our endpoints use ?format=md|csv|json for downloads; keep DRF from treating it as a renderer suffix.
    "URL_FORMAT_OVERRIDE": None,
    "DEFAULT_THROTTLE_RATES": {
        "character": "40/min",
        "transcribe": "40/min",
        "assistant": "120/min",
        "assistant_voice": "60/min",
    },
}

# --- Sarvam AI voice + language models (only provider used for voice/LLM) ---
# `manage.py test` runs hermetically: a real key in .env must never turn unit tests into
# live network calls. Tests that exercise Sarvam paths opt in with override_settings(SARVAM_API_KEY="test-key")
# and mock the client.
TESTING = "test" in sys.argv
SARVAM_API_KEY = "" if TESTING else os.environ.get("SARVAM_API_KEY", "").strip()
SARVAM_API_BASE = os.environ.get("SARVAM_API_BASE", "").strip()
SARVAM_TTS_MODEL = os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-flash").strip()
SARVAM_TTS_SPEAKER = os.environ.get("SARVAM_TTS_SPEAKER", "").strip()
SARVAM_STT_MODEL = os.environ.get("SARVAM_STT_MODEL", "saaras:v4").strip()
SARVAM_CHAT_MODEL = os.environ.get("SARVAM_CHAT_MODEL", "sarvam-105b-conversations").strip()
SARVAM_TIMEOUT = float(os.environ.get("SARVAM_TIMEOUT", "30"))
