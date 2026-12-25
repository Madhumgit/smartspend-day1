# SmartSpend — Money Management Using LLM

SmartSpend is a voice-first personal money companion built with **React + Vite** (frontend) and **Django + DRF** (backend). All figures, budgets, projections, EMIs and report numbers are computed deterministically on the server; **Sarvam AI** is the only LLM / speech provider and is used for language understanding, grounded explanations, Saaras speech-to-text and Bulbul text-to-speech.

## The four pages

| Page | What it does |
| --- | --- |
| **Dashboard** | Month summary cards, budget progress, alerts with reasons, category breakdown, recent entries, quick links. |
| **Expenses & calculator** | Month/week calendar with daily details, filters, unusually-high-day highlight, add/edit/delete entries, natural-language quick add with a confirmation draft, and a conversational calculator (arithmetic, %, EMI, projections, affordability using real balance/budget, follow-ups, history). |
| **AI analysis** | Weekly / monthly / custom-range reports, charts, deterministic observations + recommendations, Sarvam narrative, alerts, and downloadable MD / JSON / CSV reports. |
| **Profile & memory** | Personal info, avatar, language, currency, theme; financial profile (income, savings target, budget, priorities, preferred categories); category budgets; goals; structured memories (auto + manual notes); export all data; delete account and data. |

A single global 2D mascot, **Money Buddy**, floats over every page: intro line per page, voice/text conversation, confirmation drafts (never auto-saved), mic, stop, interrupt, repeat and language selection.

## Run locally (Windows)

Backend — terminal 1, inside `backend`:

    python -m venv venv
    venv\Scripts\activate
    pip install -r requirements.txt
    copy .env.example .env        # then paste your Sarvam key into SARVAM_API_KEY
    python manage.py migrate
    python manage.py runserver 127.0.0.1:8000

Frontend — terminal 2, inside `frontend`:

    npm install
    npm run dev

Open http://127.0.0.1:5173. The frontend calls the API at `http://localhost:8000/api` by default (override at build/dev time with the `VITE_API_URL` environment variable in `frontend`); CORS is allowed for `localhost:5173` and `127.0.0.1:5173`, so you can open either host name.

> If PowerShell blocks venv activation, run `venv\Scripts\python.exe manage.py ...` directly or use a Command Prompt.

## Environment variables (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `SARVAM_API_KEY` | empty | Sarvam AI subscription key. Read only from the environment / `backend/.env`; never hard-coded. Empty = text-only mode (mic disabled, deterministic local replies, `audio: null`). |
| `SARVAM_API_BASE` | SDK default | Optional custom Sarvam API base URL. |
| `SARVAM_TTS_MODEL` | `bulbul:v4-flash` | Bulbul text-to-speech model. |
| `SARVAM_TTS_SPEAKER` | empty | Overrides the per-language v4 voice from `core/sarvam.py`. |
| `SARVAM_STT_MODEL` | `saaras:v4` | Saaras speech-to-text model. |
| `SARVAM_CHAT_MODEL` | `sarvam-105b-conversations` | Sarvam chat model for intent extraction and grounded replies. |
| `SARVAM_TIMEOUT` | `30` | Sarvam client timeout (seconds). |
| `SECRET_KEY` | dev fallback | Django secret key (set in production). |
| `FRONTEND_URL` | empty | Extra allowed CORS origin. |
| `RENDER_EXTERNAL_HOSTNAME` | empty | Host added to `ALLOWED_HOSTS`; setting `RENDER` disables `DEBUG`. |

`backend/.env` is git-ignored. Keep it that way and rotate any key that was ever committed or shared.

## How the assistant works

`POST /api/assistant/` → `run_assistant()` in `core/agent/engine.py`:

1. Clean input/history (length caps, control chars, prompt-injection patterns).
2. **Intent** recognition: fast deterministic rules first; Sarvam LLM only for unknowns.
3. **Deterministic tools** gather verified facts (spending, budgets, goals, reports, calendar, calculator).
4. **RAG**: user-scoped retrieval over transactions, reports, budgets, goals, spending patterns, FAQ and financial-literacy chunks; embeddings via Sarvam when configured, otherwise deterministic local hashed embeddings. Retrieved text is sanitized as untrusted data.
5. **Grounded reply**: Sarvam LLM receives `VERIFIED_FACTS` + untrusted `REFERENCE_CONTEXT` + recent conversation; the reply must only use the given numbers, and draft drafts are validated by deterministic code. If the LLM is missing/unavailable, a deterministic fallback answer is returned.
6. **Context** is stored per user/session (`ConversationState`).
7. **Bulbul TTS** returns inline audio (`data:audio/wav;base64,...`). Audio and raw recordings are never written to disk or the database.

`POST /api/assistant/voice/` (`multipart/form-data`: `audio`, optional `session_key`, `language`, `month`, `page`, `history`) transcribes with Saaras, then runs the same pipeline.

Expense drafts always require confirmation: save via `POST /api/transactions/` (or "Confirm & save" on the draft card).

## API (send `Authorization: Token <token>` after login)

- `POST /api/auth/register/` (username, email, password) → token
- `POST /api/auth/login/` (username, password) → token
- `POST /api/assistant/` — text turn (`text`, optional `voice`, `language`, `page`, `month`, `session_key`, `history`); calculator requests use the same endpoint (`intent: "calculator"`)
- `POST /api/assistant/voice/` — speech turn (multipart `audio`, ...)
- `GET /api/dashboard/`, `GET /api/alerts/`, `GET /api/analysis/?period=...`, `GET /api/analysis/download/?period=...&format=md|json|csv`
- `GET, PATCH /api/profile/`
- `GET, POST /api/goals/` ; `PATCH, DELETE /api/goals/<id>/`
- `GET, POST /api/memories/` ; `PATCH, DELETE /api/memories/<id>/`
- `GET /api/export/?format=json|csv`
- `POST /api/account/delete/` (password + confirm phrase)
- `GET /api/voice/status/` — models + whether a key is configured
- `GET /api/calendar/?month=YYYY-MM`, `GET /api/envelopes/`
- `GET, POST /api/categories/` ; `PATCH, DELETE /api/categories/<id>/`
- `GET, POST /api/transactions/` ; `PATCH, DELETE /api/transactions/<id>/`
- Legacy (kept for compatibility): `POST /api/parse/`, `POST /api/character/`, `POST /api/character/voice/`, `POST /api/transcribe/`

## Tests

Backend (hermetic — the test settings ignore the real key in `.env`; Sarvam calls are mocked):

    cd backend
    venv\Scripts\python.exe manage.py test core

Frontend production build:

    cd frontend
    npm run build

## Safety and scope

- Every record is scoped to the authenticated user; goals, memories, reports, categories, transactions, RAG chunks and conversation state are ownership-checked.
- Rate limits on auth, assistant text (120/min) and assistant voice (60/min).
- Numbers come from deterministic code; the LLM only interprets and explains them. No guaranteed returns; educational guidance only.
- Search/download/export inputs are validated; no raw SQL or code is ever produced from LLM output.
