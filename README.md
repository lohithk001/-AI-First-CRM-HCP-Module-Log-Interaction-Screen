# AI-First Medical CRM — HCP Module Dashboard

An enterprise-grade, AI-first Customer Relationship Management (CRM) dashboard designed for life science sales representatives. This application features a dual-pathway logging interface: a **manual structured entry form** and a **conversational AI agent powered by LangGraph** that executes database operations, triggers compliance audits, and updates logs dynamically.

```
hcp-crm/
├── backend/       FastAPI Web Server + LangGraph Agent Node + PostgreSQL (Neon)
└── frontend/      React (Vite) + Redux Toolkit + Responsive Glassmorphic Layout
```

---

## 🏗️ System Architecture

The application is structured to ensure that business logic is completely unified between the structured UI form and the conversational agent interface.

### 1. Request Lifecycles & Data Flow

```mermaid
graph TD
    A[Sales Rep Client] -->|Conversational Chat| B(FastAPI Chat Router)
    A -->|Structured Form UI| C(FastAPI Interactions Router)
    
    B -->|State Session ID| D[LangGraph Agent Node]
    D -->|Executes LLM Decision| E{Tool Bound?}
    E -->|Yes| F[agent_tools.py]
    E -->|No| G[Return Markdown Text Response]
    
    F -->|CRUD & SQL Queries| H[(PostgreSQL Database)]
    C -->|CRUD & SQL Queries| H
    
    H -->|Refreshes List| A
```

### 2. LangGraph State Machine Loop

The conversational agent is implemented as a cyclical state graph using `langgraph`.

```mermaid
stateDiagram-v2
    [*] --> START
    START --> AgentNode : Bind LLM + Tools
    AgentNode --> DecideAction : LLM Evaluation
    DecideAction --> ToolExecutionNode : Tool Call Required
    DecideAction --> END : Return plain text reply
    ToolExecutionNode --> AgentNode : Return tool outcome as ToolMessage
    END --> [*]
```

---

## 🛠️ The 7 Agentic Tools (API Contracts)

The conversational agent has access to 7 custom tools. Each tool returns structured text or JSON to the LLM to guide its response.

### 1. `log_interaction`
* **Purpose**: Converts natural language logs into structured database records.
* **Arguments**:
  * `hcp_name`: `str` (Doctor's name)
  * `raw_note`: `str` (Meeting summary transcript)
  * `channel`: `str` (Optional: *in_person_visit*, *phone_call*, etc.)
* **Return Contract**:
  ```json
  {
    "hcp_name": "Dr. Sharma",
    "product": "Diabetes Drug",
    "sentiment": "Interested",
    "concern": "Cost",
    "follow_up": true
  }
  ```

### 2. `edit_interaction`
* **Purpose**: Fetches a logged interaction record, applies a JSON diff, and saves it.
* **Arguments**:
  * `interaction_id`: `Union[int, str]`
  * `updates_json`: `str` (e.g. `{"sentiment": "very positive"}`)
* **Features**: Triggers a **Name-Sync Handler** that automatically replaces doctor name mentions in `raw_notes` and `summary` if `hcp_name` changes.

### 3. `search_hcp`
* **Purpose**: Queries the database to retrieve profile details for a doctor.
* **Arguments**:
  * `name`: `str`
* **Return Contract**:
  ```
  HCP Details for Dr. Watson:
  • Specialty: Cardiology
  • Institution: St. Jude Hospital
  • Email: watson@stjude.org
  • Phone: +1-555-0199
  ```

### 4. `generate_insights`
* **Purpose**: Aggregates interaction history for an HCP and uses the LLM to synthesize preferences and concerns.
* **Arguments**:
  * `hcp_name`: `str`
* **Example Output**: `"Dr. Rao prefers cardiac drugs and is price-sensitive."`

### 5. `schedule_followup`
* **Purpose**: Creates a task reminder in the database.
* **Arguments**:
  * `hcp_id`: `Union[int, str]` (ID or Name)
  * `date`: `str` (ISO format: `YYYY-MM-DD`)
  * `description`: `str`

### 6. `sentiment_analysis` (Bonus Tool)
* **Purpose**: Audits call notes, classifies the doctor's sentiment, and updates the database record.
* **Arguments**:
  * `interaction_id`: `Union[int, str]`
* **Workflow**: Automatically invoked by the agent immediately after `log_interaction` completes.

### 7. `delete_interaction`
* **Purpose**: Completely deletes a logged interaction.
* **Arguments**:
  * `interaction_id`: `Union[int, str]`
* **Safety**: Automatically cascades and deletes dependent follow-ups and compliance flags first to prevent database crashes.

---

## 🗄️ Database Schema & Models

The system runs on **PostgreSQL (Neon)**. The schema models relationship links as follows:

```mermaid
erDiagram
    HCP ||--o{ INTERACTION : receives
    INTERACTION ||--o{ FOLLOW_UP : schedules
    INTERACTION ||--o{ COMPLIANCE_FLAG : audits
    
    HCP {
        int id PK
        string name
        string specialty
        string institution
        string email
        string phone
    }
    
    INTERACTION {
        int id PK
        int hcp_id FK
        string rep_id
        string channel
        datetime interaction_date
        text raw_notes
        json products_discussed
        json topics_discussed
        json samples_distributed
        string sentiment
        string concern
        text summary
        boolean follow_up_required
        boolean compliance_flag
        text compliance_notes
    }
    
    FOLLOW_UP {
        int id PK
        int interaction_id FK
        datetime due_date
        text description
        boolean completed
    }
    
    COMPLIANCE_FLAG {
        int id PK
        int interaction_id FK
        string flag_type
        text description
        string severity
        datetime flagged_at
    }
```

---

## 🎨 Layout & Aesthetic Design

The frontend is styled using **Vanilla CSS** following a premium, glassmorphic layout system.

### Balanced 3-Column Dashboard Layout
The user interface is split into three symmetrical vertical panels to maximize viewport space and prevent awkward empty spaces:
1. **Column 1 (Manual Entry)**: Scrollable `InteractionForm` (~720px max height).
2. **Column 2 (AI Conversation)**: Stacked `ChatPanel` (480px) and receipt-style `AgentLedger` (250px).
3. **Column 3 (Context & History)**: Stacked `HistoryPanel` (HCP search) and a scrollable `Recent Interactions Feed` (440px) displaying ticket cards.

### Visual Design Tokens
- **Typography**: Modern typography utilizing Google Fonts' **Inter** (default) and **IBM Plex Mono** (system records/receipts).
- **Glassmorphism**: Soft background gradients, `backdrop-filter` blurs, and transparent outline borders.
- **Micro-Animations**: Keyframe slide-ins for ledger logs, forms, inputs, and selected outline states.

---

## ⚙️ Environment Configuration

### Backend (`backend/.env`)
Create a `.env` file in the `backend/` directory:
```env
DATABASE_URL=postgresql+psycopg://username:password@hostname/dbname?sslmode=require
GROQ_API_KEY=gsk_...
PRIMARY_MODEL=gemma2-9b-it
FALLBACK_MODEL=llama-3.3-70b-versatile
FRONTEND_ORIGIN=http://localhost:5173
```

### Frontend (`frontend/.env`)
Create a `.env` file in the `frontend/` directory:
```env
VITE_API_URL=http://localhost:8000
```

---

## 🚀 Setup & Installation Guide

### Prerequisites
- Python 3.10+
- Node.js 18+
- Active Groq API Key

### 1. Launch Backend (FastAPI + LangGraph)
```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# Unix/macOS:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Launch Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` to access the dashboard.

---

## 🧪 Verification & Testing Scenarios

Use the following scenarios to test the end-to-end functionality of the system:

### 1. Conversational Logging & Sentiment Analysis
- **User Prompt**: *"Just met with Dr. Sharma. We discussed the new Diabetes Drug. He was interested but concerned about the cost."*
- **Outcome**: The agent will run `LOG INTERACTION` (returning the structured JSON output) followed immediately by `SENTIMENT ANALYSIS`. A new interaction card will appear in the feed.

### 2. Conversational Deletions
- **User Prompt**: *"Actually, delete interaction #12."*
- **Outcome**: The agent will call `DELETE INTERACTION` for ID 12. The card will slide out of the feed and disappear.

### 3. Name-Sync Syncing
- Select an interaction. Change the doctor's name from **Dr. Smith** to **Dr. Watson** (using the form or chat: *"actually change the doctor to Dr. Watson"*).
- **Outcome**: Both the metadata and the mentions of `"Smith"` inside the notes/summary text are updated to `"Watson"`.

### 4. Database Reset
- Click the **⚠️ Reset Database** button in the header, confirm the alert prompt.
- **Outcome**: Database drops/recreates, Redux resets, page refreshes to 0 records.
