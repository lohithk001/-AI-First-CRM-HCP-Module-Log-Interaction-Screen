# AI-First CRM HCP Module — Log Interaction Screen

A polished, assessment-grade AI-first CRM module built for Healthcare Professional (HCP) interaction logging. This project combines:

- **Frontend**: React + Vite + Redux Toolkit
- **Backend**: Python + FastAPI
- **AI Agent Framework**: LangGraph
- **LLMs**: Groq `gemma2-9b-it` with optional `llama-3.3-70b-versatile` fallback
- **Database**: PostgreSQL (Neon-compatible) via SQLAlchemy
- **Font**: Google Inter style

This repository demonstrates the required dual entry experience:

1. A **structured form** for manual HCP interaction logging.
2. A **conversational chat interface** where reps can speak naturally and the AI agent maps text into structured CRM operations.

---

## 🧠 Project Overview

The core objective is to create a modern HCP Log Interaction Screen that supports both:

- **Direct CRM entry** for field representatives
- **AI-assisted interaction logging** via a LangGraph-driven agent

The system is built as a true AI-first UX with tool-based action handling, so any meaningful chat input can trigger database updates, edits, follow-ups, sentiment capture, or compliance review.

---

## 🚀 Architecture Summary

### Frontend

- `frontend/src/components/LogInteractionScreen.jsx` — main workspace and responsive layout
- `frontend/src/components/ChatPanel.jsx` — conversational chat UI with embedded AI extracted data display
- `frontend/src/features/chat/chatSlice.js` — chat state and tool output storage
- `frontend/src/features/interactions/interactionsSlice.js` — interaction list CRUD state
- `frontend/src/components/InteractionForm.jsx` — structured form logging

### Backend

- `backend/app/main.py` — FastAPI entrypoint
- `backend/app/routers/chat.py` — chat endpoint and session management
- `backend/app/routers/interactions.py` — CRUD for interactions
- `backend/app/agent/graph.py` — LangGraph agent graph with tool binding
- `backend/app/agent/tools.py` — sales and HCP CRM tools exposed to the agent
- `backend/app/models.py` — SQLAlchemy ORM models
- `backend/app/schemas.py` — Pydantic request/response schemas

### Data Flow

- Chat prompt -> `POST /chat` -> LangGraph agent -> tool decision -> tool execution -> return structured reply
- Form submit -> `POST /interactions` -> database save
- Interaction edits update existing records instead of creating duplicates

---

## 🛠️ LangGraph Agent Role

The LangGraph agent is the orchestration layer between the raw chat input and backend CRM operations.

It is responsible for:

- interpreting HCP interaction intent
- selecting the correct tool for the task
- injecting structured tool output back into the conversation
- preserving session context across chat turns
- ensuring edits update existing records instead of creating duplicates

### Key agent responsibilities

- differentiate between **new log**, **edit**, **follow-up**, **insight generation**, and **compliance queries**
- bind the LLM to the tool set and run the tool execution loop
- return a human-friendly assistant response once tool actions complete

---

## 🔧 LangGraph Sales Tools

The agent exposes at least five sales-focused tools. Two mandatory tools are included, plus additional CRM capabilities.

### 1. `log_interaction`
- Converts free-text conversation into a structured HCP interaction record
- Captures: HCP name, channel, summary, products, sentiment, concerns, samples, follow-up

### 2. `edit_interaction`
- Updates an existing interaction record when the user wants to revise details
- Used for edit/update/revert intent instead of creating duplicate logs

### 3. `search_hcp`
- Finds HCP profile data from the CRM
- Supports discovery of institution, specialty, email, and prior engagement notes

### 4. `generate_insights`
- Synthesizes previous HCP interactions into actionable sales guidance
- Example: *"Dr. Rao prefers cardiology efficacy data and is price-sensitive."*

### 5. `schedule_followup`
- Creates a follow-up task tied to a logged interaction
- Supports date, description, and reminder generation

### 6. `sentiment_analysis` (bonus)
- Reviews notes and assigns a sentiment label to the interaction
- Ideal for rapid rep coaching and compliance filtering

### 7. `delete_interaction` (bonus)
- Removes an interaction safely while preserving referential integrity
- Clears any follow-up or compliance records first

---

## 📦 Setup Instructions

### Prerequisites

- Node.js 18+
- Python 3.10+
- Groq API key for `gemma2-9b-it`
- PostgreSQL-compatible database (Neon recommended)

### Backend Setup

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/.env` with:

```env
DATABASE_URL=postgresql+psycopg://username:password@hostname/dbname?sslmode=require
GROQ_API_KEY=gsk_...
PRIMARY_MODEL=gemma2-9b-it
FALLBACK_MODEL=llama-3.3-70b-versatile
FRONTEND_ORIGIN=http://localhost:5173
```

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

### Frontend Setup

```bash
cd frontend
npm install
```

Create `frontend/.env` with:

```env
VITE_API_URL=http://localhost:8000
```

Start the frontend:

```bash
npm run dev
```

Open `http://localhost:5173`

---

## 🧪 How to Validate the Assessment

### 1. Structured Form Logging
- Open the Log Interaction screen.
- Complete the fields for HCP name, channel, notes, and save.
- Confirm the interaction appears in the recent interactions feed.

### 2. Conversational Chat Logging
- Send a chat message like:
  > "Met Dr. Patel, discussed the new oncology regimen, asked about dosing, asked for 2 sample kits, and wants a follow-up in two weeks."
- Verify the AI agent logs the interaction and returns a summarized response.

### 3. Edit Interaction Flow
- Trigger an edit intent via chat or the edit form.
- Confirm the system updates the existing interaction record instead of creating a new one.

### 4. LangGraph Tool Execution
- Validate the agent enters the tool loop in the backend.
- Confirm tool actions such as `log_interaction`, `edit_interaction`, `search_hcp`, `generate_insights`, and `schedule_followup` are executed.

### 5. Responsive UI / Viewport Behavior
- Resize the browser window.
- Confirm the `LogInteractionScreen` layout remains usable and fits within the viewport.

---

## 📁 Project Structure

```text
hcp-crm/
├── backend/
│   ├── app/
│   │   ├── agent/
│   │   │   ├── graph.py
│   │   │   ├── tools.py
│   │   ├── routers/
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── main.py
│   ├── requirements.txt
│   └── README.md
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   ├── api/
│   ├── package.json
│   └── vite.config.js
└── README.md
```

---

## 📌 Submission Notes

- This repository contains both frontend and backend code in the same GitHub repository.
- The root `README.md` explains the architecture, setup, LangGraph tools, and validation steps.
- Use the Google Form below to submit the repository link:

[https://forms.gle/XdvLNBJkbdVDGADM8](https://forms.gle/XdvLNBJkbdVDGADM8)

---

## 🎯 What This Project Demonstrates

- AI-first HCP interaction logging using LangGraph and Groq
- Full frontend/backend integration with React, Redux, FastAPI, and PostgreSQL
- Structured form and conversational chat workflows
- Tool-based agent design for sales operations
- Responsive and practical CRM developer experience

If you want, I can also add a short `backend/README.md` and `frontend/README.md` to make submission even more polished.

### 2. Conversational Deletions
- **User Prompt**: *"Actually, delete interaction #12."*
- **Outcome**: The agent will call `DELETE INTERACTION` for ID 12. The card will slide out of the feed and disappear.

### 3. Name-Sync Syncing
- Select an interaction. Change the doctor's name from **Dr. Smith** to **Dr. Watson** (using the form or chat: *"actually change the doctor to Dr. Watson"*).
- **Outcome**: Both the metadata and the mentions of `"Smith"` inside the notes/summary text are updated to `"Watson"`.

### 4. Database Reset
- Click the **⚠️ Reset Database** button in the header, confirm the alert prompt.
- **Outcome**: Database drops/recreates, Redux resets, page refreshes to 0 records.
