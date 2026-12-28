<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0a0a0a,50:10b981,100:d4af37&height=200&section=header&text=SmartSpend%20AI&fontSize=54&fontColor=ffffff&fontAlignY=38&desc=Spend%20smarter.%20Save%20more.&descAlignY=60" width="100%" alt="SmartSpend AI. Spend smarter. Save more.">

### 💰 Your money buddy that listens, tracks and talks back

![Sarvam AI](https://img.shields.io/badge/Powered%20by-Sarvam%20AI-ff6b2c?style=for-the-badge)
![React](https://img.shields.io/badge/React-20232a?style=for-the-badge&logo=react)
![Django](https://img.shields.io/badge/Django-092e20?style=for-the-badge&logo=django)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)

**No bank account. No SMS access. Just tell it what you spent.**

[🎬 Demo](#-demo) • [✨ Features](#-features) • [🔄 How it works](#-how-it-works) • [🚀 Setup](#-run-it-yourself)

</div>

**YOUTUBE VIDEO LINK **: https://youtu.be/Ld-WfBTj92U?si=kgU46IFT87XWcPzS

---

## 🎬 Demo

<!-- Edit this file on GitHub and drag your .mp4 onto the empty line below -->

## ✨ Features

<table>
<tr>
<td width="50%" align="center"><h3>✉️ Envelopes</h3>Your own categories,<br>each with a monthly budget</td>
<td width="50%" align="center"><h3>📅 Spending calendar</h3>See daily totals<br>and every entry</td>
</tr>
<tr>
<td align="center"><h3>⚡ Quick entry</h3>Type a sentence; amount, date<br>and category are picked out</td>
<td align="center"><h3>🗣️ Talking buddy</h3>Replies with text, voice<br>and a mood</td>
</tr>
</table>

## 🔄 How it works

> 💬 *“I spent 250 on lunch today”*

```mermaid
flowchart LR
    A([🧑 You]) --> B([✉️ Open envelope]) --> C([🧠 Sarvam 105B]) --> D([✅ Confirm]) --> E([📅 Calendar updates])
    C --> F([🔊 Bulbul speaks])
    classDef gold fill:#d4af37,stroke:#8a6d1d,color:#0a0a0a
    classDef green fill:#10b981,stroke:#065f46,color:#04130c
    class A,B,D,E gold
    class C,F green
```

## 🤖 Built with Sarvam AI

| | Model | Job |
|:-:|---|---|
| 🧠 | **Sarvam 105B** | Understands your message and writes the reply |
| 🔊 | **Bulbul v4 Flash** | Speaks the reply |

> 🔐 Django does all the money maths. You confirm every AI-read entry before it is saved.

## 🗺️ Coming next

- [ ] 🎙️ Indian-language voice input with Saaras
- [ ] 📊 Spoken weekly and monthly analysis
- [ ] 🧭 Voice navigation
- [ ] 🥷 Animated 2D character
- [ ] 🧾 Receipt scanning

## 🚀 Run it yourself

<details>
<summary><b>💻 Setup on Windows</b></summary>

Backend:

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173
</details>

<details>
<summary><b>🔑 Environment variables</b></summary>

| Name | Where | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | Backend | Replies and voice |
| `DATABASE_URL` | Backend | PostgreSQL (SQLite if not set) |
| `SECRET_KEY` | Backend | Django secret |
| `FRONTEND_URL` | Backend | Allowed web address |
| `VITE_API_URL` | Frontend | Backend address ending in `/api` |

Never commit real keys.
</details>

<details>
<summary><b>🔌 API endpoints</b></summary>

All except register and login need `Authorization: Token <token>`.

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/register/`, `/api/auth/login/` | Accounts |
| `/api/categories/` | Envelopes |
| `/api/transactions/` | Add, edit, delete entries |
| `POST /api/parse/` | Sentence to draft entry |
| `GET /api/calendar/?month=YYYY-MM` | Calendar data |
| `GET /api/envelopes/` | Budget, spent, remaining |
| `POST /api/character/` | Buddy reply and audio |
</details>

## 🔒 Privacy

Each user sees only their own data. Messages, your name and category totals are sent to Sarvam AI to create replies.

---

<div align="center">

**Built solo for the Sarvam AI hackathon 💛**

⭐ Star this repo if you like it!

</div>
