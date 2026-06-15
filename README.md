# Chromaprint Delivery Intelligence

A full-stack production tracking and delivery prediction system for Chromaprint.

- **Backend**: FastAPI + SQLite
- **Frontend**: React + TypeScript + Vite + Tailwind CSS
- **AI**: LiteLLM via Groq

---

## Prerequisites

- Python 3.10+
- Node.js 18+

---

## First-Time Setup

### Backend

```bash
cd backend
python -m venv venv

# Windows
.\venv\Scripts\Activate.ps1

# macOS / Linux
source venv/bin/activate

pip install fastapi uvicorn "python-jose[cryptography]" pydantic sqlalchemy litellm python-dotenv tzdata
```

Create `backend/.env`:

```
GROQ_API_KEY=your_groq_api_key_here
```

### Frontend

```bash
cd frontend
npm install
```

---

## Running the App

Open **two terminals**:

**Terminal 1 — Backend**
```bash
cd backend

# Windows
.\venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000

# macOS / Linux
source venv/bin/activate
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Login Credentials

| Username   | Password    | Role     |
|------------|-------------|----------|
| kumar      | kumar123    | Planner  |
| priya      | priya123    | Planner  |
| operator1  | op1pass     | Operator |
| operator2  | op2pass     | Operator |
| qcteam     | qcpass      | QC       |
| dispatch   | disppass    | Dispatch |
| sales      | salespass   | Sales    |

---

## Project Structure

```
Chromaprint_sample1/
├── backend/
│   ├── main.py          # FastAPI app
│   ├── chromaprint.db   # SQLite database
│   ├── .env             # API keys (not committed)
│   └── venv/            # Python virtual environment (not committed)
└── frontend/
    ├── src/
    │   ├── api.ts        # API client
    │   └── ...
    ├── vite.config.ts
    └── package.json
```

---

## API

Backend runs at `http://localhost:8000`. Interactive docs available at `http://localhost:8000/docs`.
