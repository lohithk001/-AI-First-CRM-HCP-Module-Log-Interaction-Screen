from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, engine
from app.routers import interactions, chat

from sqlalchemy import text

# Create tables on startup if they don't exist yet
Base.metadata.create_all(bind=engine)

# Run raw SQL on startup to ensure table has concern column and sentiment is VARCHAR
with engine.begin() as conn:
    try:
        conn.execute(text("ALTER TABLE interactions ADD COLUMN IF NOT EXISTS concern VARCHAR(255);"))
    except Exception:
        pass
    try:
        conn.execute(text("ALTER TABLE interactions ALTER COLUMN sentiment TYPE VARCHAR(100);"))
    except Exception:
        pass

app = FastAPI(
    title="AI-First CRM - HCP Module API",
    description="Backend for the Log Interaction Screen: structured form + LangGraph chat agent.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(interactions.router)
app.include_router(chat.router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/reset-db")
def reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        try:
            conn.execute(text("ALTER TABLE interactions ADD COLUMN IF NOT EXISTS concern VARCHAR(255);"))
        except Exception:
            pass
        try:
            conn.execute(text("ALTER TABLE interactions ALTER COLUMN sentiment TYPE VARCHAR(100);"))
        except Exception:
            pass
    return {"status": "success", "message": "Database reset successfully"}
