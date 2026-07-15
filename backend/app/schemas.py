import datetime as dt
from typing import Optional, List, Dict, Any

from pydantic import BaseModel, ConfigDict


class HCPCreate(BaseModel):
    name: str
    specialty: Optional[str] = None
    institution: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None


class HCPOut(HCPCreate):
    id: int
    model_config = ConfigDict(from_attributes=True)


class InteractionFormCreate(BaseModel):
    """Payload sent when the rep uses the structured FORM (not chat)."""

    hcp_name: str
    rep_id: str = "demo_rep"
    channel: str = "other"
    interaction_date: Optional[dt.datetime] = None
    products_discussed: List[str] = []
    topics_discussed: List[str] = []
    samples_distributed: List[Dict[str, Any]] = []
    raw_notes: Optional[str] = None
    follow_up_required: bool = False
    concern: Optional[str] = None


class InteractionUpdate(BaseModel):
    """Any subset of fields can be updated."""

    hcp_name: Optional[str] = None
    channel: Optional[str] = None
    interaction_date: Optional[dt.datetime] = None
    products_discussed: Optional[List[str]] = None
    topics_discussed: Optional[List[str]] = None
    samples_distributed: Optional[List[Dict[str, Any]]] = None
    raw_notes: Optional[str] = None
    sentiment: Optional[str] = None
    summary: Optional[str] = None
    follow_up_required: Optional[bool] = None
    concern: Optional[str] = None


class InteractionOut(BaseModel):
    id: int
    hcp_id: int
    hcp_name: str
    rep_id: str
    channel: str
    interaction_date: dt.datetime
    raw_notes: Optional[str]
    products_discussed: List[str]
    topics_discussed: List[str]
    samples_distributed: List[Dict[str, Any]]
    sentiment: str
    concern: Optional[str]
    summary: Optional[str]
    follow_up_required: bool
    compliance_flag: bool
    compliance_notes: Optional[str]

    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    session_id: str
    message: str


class ChatResponse(BaseModel):
    reply: str
    tool_calls: List[Dict[str, Any]] = []
    extracted_data: Optional[Dict[str, Any]] = None
