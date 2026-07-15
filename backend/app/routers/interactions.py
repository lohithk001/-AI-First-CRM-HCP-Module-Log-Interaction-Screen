"""
Structured-form endpoints for the Log Interaction Screen.

This path is deliberately independent of the LangGraph agent: when a rep
fills out the form (rather than chatting), the fields are already
structured, so we just persist them directly.
"""

import datetime as dt
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import HCP, Interaction, FollowUp, ComplianceFlag
from app.schemas import InteractionFormCreate, InteractionUpdate, InteractionOut
from app.llm import get_primary_llm

router = APIRouter(prefix="/interactions", tags=["interactions"])


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _get_or_create_hcp(db: Session, name: str) -> HCP:
    hcp = db.query(HCP).filter(HCP.name.ilike(name.strip())).first()
    if not hcp:
        hcp = HCP(name=name.strip())
        db.add(hcp)
        db.commit()
        db.refresh(hcp)
    return hcp


def _sync_name_in_text(old_name: str, new_name: str, text: str) -> str:
    if not text or not old_name or not new_name:
        return text
    updated = text.replace(old_name, new_name)
    # Also replace bare last name (e.g. "Sharma" -> "Patel")
    old_bare = old_name.replace("Dr.", "").replace("Dr ", "").strip()
    new_bare = new_name.replace("Dr.", "").replace("Dr ", "").strip()
    if old_bare and new_bare:
        updated = updated.replace(old_bare, new_bare)
    return updated


def _generate_summary(raw_notes: str) -> Optional[str]:
    try:
        llm = get_primary_llm()
        prompt = f"Summarize this pharma field call report note in 1 or 2 clean sentences: {raw_notes}"
        return llm.invoke(prompt).content.strip()
    except Exception:
        return raw_notes[:200] if raw_notes else None


def _cascade_delete(db: Session, interaction_id: int) -> bool:
    """Delete dependent FK rows then the interaction itself. Returns True if found."""
    db.query(FollowUp).filter(FollowUp.interaction_id == interaction_id).delete()
    db.query(ComplianceFlag).filter(ComplianceFlag.interaction_id == interaction_id).delete()
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        return False
    db.delete(interaction)
    db.commit()
    return True


# ---------------------------------------------------------------------------
# POST /interactions — Create
# ---------------------------------------------------------------------------
@router.post("", response_model=InteractionOut)
def create_interaction(payload: InteractionFormCreate, db: Session = Depends(get_db)):
    hcp = _get_or_create_hcp(db, payload.hcp_name)

    summary = _generate_summary(payload.raw_notes) if payload.raw_notes else None

    interaction = Interaction(
        hcp_id=hcp.id,
        rep_id=payload.rep_id,
        channel=payload.channel,
        interaction_date=payload.interaction_date,
        raw_notes=payload.raw_notes,
        products_discussed=payload.products_discussed,
        topics_discussed=payload.topics_discussed,
        samples_distributed=payload.samples_distributed,
        follow_up_required=payload.follow_up_required,
        summary=summary,
    )
    db.add(interaction)
    db.commit()
    db.refresh(interaction)
    return interaction


# ---------------------------------------------------------------------------
# GET /interactions — List all
# ---------------------------------------------------------------------------
@router.get("", response_model=list[InteractionOut])
def list_interactions(db: Session = Depends(get_db)):
    return db.query(Interaction).order_by(Interaction.interaction_date.desc()).all()


# ---------------------------------------------------------------------------
# GET /interactions/{id} — Single record
# ---------------------------------------------------------------------------
@router.get("/{interaction_id}", response_model=InteractionOut)
def get_interaction(interaction_id: int, db: Session = Depends(get_db)):
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        raise HTTPException(status_code=404, detail="Interaction not found")
    return interaction


# ---------------------------------------------------------------------------
# PUT /interactions/{id} — Update
# ---------------------------------------------------------------------------
@router.put("/{interaction_id}", response_model=InteractionOut)
def update_interaction(interaction_id: int, payload: InteractionUpdate, db: Session = Depends(get_db)):
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        raise HTTPException(status_code=404, detail="Interaction not found")

    old_hcp_name = interaction.hcp.name if interaction.hcp else ""
    payload_dict = payload.model_dump(exclude_unset=True)

    for field, value in payload_dict.items():
        if field == "hcp_name":
            hcp = _get_or_create_hcp(db, value)
            interaction.hcp_id = hcp.id
        else:
            setattr(interaction, field, value)

    # Sync HCP name in text fields if it changed
    if "hcp_name" in payload_dict:
        new_hcp_name = payload_dict["hcp_name"]
        if old_hcp_name and old_hcp_name.lower() != new_hcp_name.lower():
            if interaction.raw_notes:
                interaction.raw_notes = _sync_name_in_text(old_hcp_name, new_hcp_name, interaction.raw_notes)
            if interaction.summary:
                interaction.summary = _sync_name_in_text(old_hcp_name, new_hcp_name, interaction.summary)

    # Re-generate summary if raw_notes changed
    if "raw_notes" in payload_dict and payload_dict["raw_notes"]:
        interaction.summary = _generate_summary(payload_dict["raw_notes"])

    interaction.updated_at = dt.datetime.utcnow()
    db.commit()
    db.refresh(interaction)
    return interaction


# ---------------------------------------------------------------------------
# DELETE /interactions/{id}
# ---------------------------------------------------------------------------
@router.delete("/{interaction_id}")
def delete_interaction_endpoint(interaction_id: int, db: Session = Depends(get_db)):
    found = _cascade_delete(db, interaction_id)
    if not found:
        raise HTTPException(status_code=404, detail=f"Interaction {interaction_id} not found")
    return {"status": "success", "message": f"Interaction {interaction_id} deleted"}


# ---------------------------------------------------------------------------
# GET /interactions/hcp/{hcp_name}/history — HCP insight summary
# ---------------------------------------------------------------------------
@router.get("/hcp/{hcp_name}/history")
def hcp_history(hcp_name: str, db: Session = Depends(get_db)):
    from app.agent.tools import fetch_hcp_insights
    result = fetch_hcp_insights.invoke({"hcp_name": hcp_name})
    return {"result": result}


# ---------------------------------------------------------------------------
# POST /interactions/{id}/follow-up — Create a follow-up reminder
# ---------------------------------------------------------------------------
@router.post("/{interaction_id}/follow-up")
def create_follow_up(
    interaction_id: int,
    due_date: str,
    description: str,
    db: Session = Depends(get_db),
):
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        raise HTTPException(status_code=404, detail="Interaction not found")

    try:
        parsed_due = dt.datetime.fromisoformat(due_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="due_date must be in YYYY-MM-DD format")

    follow_up = FollowUp(
        interaction_id=interaction_id,
        due_date=parsed_due,
        description=description,
    )
    db.add(follow_up)
    interaction.follow_up_required = True
    db.commit()
    db.refresh(follow_up)
    return {"status": "success", "follow_up_id": follow_up.id, "due_date": due_date, "description": description}
