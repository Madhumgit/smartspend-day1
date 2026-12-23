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
- GET, POST /api/categories/  ; PATCH, DELETE /api/categories/{id}/
- GET, POST /api/transactions/ ; PATCH, DELETE /api/transactions/{id}/
