# SmartSpend AI, Day 1 (Windows)

Terminal 1 (backend), inside the `backend` folder:

    python -m venv venv
    venv\Scripts\activate
    pip install -r requirements.txt
    python manage.py makemigrations core
    python manage.py migrate
    python manage.py runserver

If PowerShell blocks activation, use a Command Prompt terminal in VS Code.

Terminal 2 (frontend), inside the `frontend` folder:

    npm install
    npm run dev

Open http://localhost:5173

## Money Buddy voice (Sarvam AI)
Money Buddy understands your voice and talks back using Sarvam AI only:
- Speech to text: `saaras:v4`
- Reply generation: `sarvam-105b-conversations`
- Spoken reply: `bulbul:v4-flash`

To switch voice on, copy `backend/.env.example` to `backend/.env`, paste your key from https://indus.sarvam.ai/key-management, and restart Django:

    SARVAM_API_KEY=your_sarvam_api_key_here

`backend/.env.example` is only a template; Django reads the key from `backend/.env`.

Without a key the app still works: text chat uses a local fallback reply and the mic shows a "Voice is off" notice.

## API (send `Authorization: Token <token>` after login)
- POST /api/auth/register/  (username, email, password)
- POST /api/auth/login/     (username, password)
- POST /api/parse/  (text) returns an unsaved transaction draft; supports amounts such as `15k`
- GET /api/calendar/?month=YYYY-MM  returns the signed-in user's entries and totals by date
- GET /api/envelopes/  returns per-category monthly spend, color, and optional budget status
- POST /api/character/  ({category, text, history}) returns a data-aware character reply, unsaved drafts, and Bulbul audio
- POST /api/character/voice/  (multipart: audio, category, history) transcribes with Saaras, replies, and returns Bulbul audio
- POST /api/transcribe/  (multipart: audio) returns a Saaras transcript for the plan dialog mic
- GET /api/voice/status/  reports whether Sarvam voice is configured
- GET, POST /api/categories/  ; PATCH, DELETE /api/categories/{id}/
- GET, POST /api/transactions/ ; PATCH, DELETE /api/transactions/{id}/
