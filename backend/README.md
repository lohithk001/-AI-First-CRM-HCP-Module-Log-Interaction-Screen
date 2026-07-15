# HCP CRM - Backend (FastAPI + LangGraph)

Backend for the "Log Interaction Screen" of an AI-first CRM HCP module.
Supports both entry points required by the task:

1. **Structured form** -> `POST /interactions` (plain CRUD, no LLM needed to save).
2. **Conversational chat** -> `POST /chat` (LangGraph agent decides which tool(s) to call).

## Setup

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# then edit .env:
#   GROQ_API_KEY=<your key from https://console.groq.com>
#   DATABASE_URL=<your Neon/Postgres or MySQL connection string>
```

**Using Neon (Postgres):** create a project at neon.tech, copy the connection
string from the console, and use it as-is (it already includes `sslmode=require`):

```
DATABASE_URL=postgresql+psycopg2://neondb_owner:<password>@ep-xxxx.neon.tech/neondb?sslmode=require
```

Tables are auto-created on first run - no manual `CREATE DATABASE` step needed
with Neon, since the database already exists in your project.

**Using MySQL instead:** swap `psycopg2-binary` for `pymysql` in
`requirements.txt`, and use `DATABASE_URL=mysql+pymysql://<user>:<pass>@localhost:3306/hcp_crm`
after creating the DB once:

```sql
CREATE DATABASE hcp_crm CHARACTER SET utf8mb4;
```

Run the server:

```bash
uvicorn app.main:app --reload --port 8000
```

Docs available at `http://localhost:8000/docs`.

## The LangGraph Agent

The agent lives in `app/agent/graph.py`. It's a small loop:

```
START -> agent (Groq gemma2-9b-it, tools bound) -> tools? -> agent -> ... -> END
```

The LLM reads the rep's message, decides whether a tool is needed, and if so
LangGraph routes to the `ToolNode`, runs it, feeds the result back as a
`ToolMessage`, and loops back to the LLM - which then either calls another
tool or replies in plain language to the rep. This lets one chat message like
*"Just met Dr. Mehta, discussed Cardovex dosing, left 2 samples, seemed
positive, remind me to follow up in 2 weeks"* result in **three** tool calls
in a single turn: `log_interaction` -> `check_compliance` -> `schedule_follow_up`.

### The 5 tools (`app/agent/tools.py`)

| Tool | Purpose |
|---|---|
| `log_interaction` | Extracts topics/products/samples/sentiment/summary from free text via the LLM and saves a new `Interaction` row. |
| `edit_interaction` | Patches specific fields on an already-logged interaction (used for corrections). |
| `get_interaction_history` | Pulls the last N interactions for a named HCP, for context before a visit. |
| `schedule_follow_up` | Creates a `FollowUp` task tied to an interaction. |
| `check_compliance` | Runs the note through a compliance-review prompt (off-label talk, excess sampling, adverse events, misleading claims) using the heavier `llama-3.3-70b-versatile` model, and writes `ComplianceFlag` rows. |

Both entry points (form and chat) end up calling the same tool functions, so
business logic isn't duplicated.

## API surface

- `POST /interactions` - create from structured form
- `GET /interactions` - list all
- `GET /interactions/{id}` - fetch one
- `PUT /interactions/{id}` - edit
- `GET /interactions/hcp/{hcp_name}/history` - past interactions for an HCP
- `POST /interactions/{id}/follow-up?due_date=...&description=...`
- `POST /interactions/{id}/compliance-check`
- `POST /chat` - `{ "session_id": "...", "message": "..." }` -> conversational agent turn
- `GET /chat/{session_id}/history` - replay a chat session
- `GET /health`

## Data model (`app/models.py`)

`HCP` 1--N `Interaction` 1--N `FollowUp`, `Interaction` 1--N `ComplianceFlag`.

## Notes / things to swap for production

- Chat session history is in-memory (`app/routers/chat.py`) - move to Redis/DB for multi-instance deployments.
- Table creation uses `Base.metadata.create_all` - swap to Alembic migrations.
- Neon's free tier auto-suspends idle databases; the first request after a
  suspend takes a little longer while it wakes up - this is expected.
- `GROQ_MODEL` / `GROQ_FALLBACK_MODEL` are read from `.env` so you can flip models without touching code.
