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

## API (send `Authorization: Token <token>` after login)
- POST /api/auth/register/  (username, email, password)
- POST /api/auth/login/     (username, password)
- POST /api/parse/  (text) returns an unsaved transaction draft; supports amounts such as `15k`
- GET /api/calendar/?month=YYYY-MM  returns the signed-in user's entries and totals by date
- GET /api/envelopes/  returns per-category monthly spend, color, and optional budget status
- POST /api/character/  ({category, text}) returns a data-aware character response and unsaved drafts
- GET, POST /api/categories/  ; PATCH, DELETE /api/categories/{id}/
- GET, POST /api/transactions/ ; PATCH, DELETE /api/transactions/{id}/
