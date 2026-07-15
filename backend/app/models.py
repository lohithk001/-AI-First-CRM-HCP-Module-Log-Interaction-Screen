import datetime as dt
import enum

from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey,
    Enum,
    JSON,
)
from sqlalchemy.orm import relationship

from app.database import Base


class InteractionChannel(str, enum.Enum):
    in_person_visit = "in_person_visit"
    phone_call = "phone_call"
    video_call = "video_call"
    email = "email"
    conference_booth = "conference_booth"
    other = "other"


class Sentiment(str, enum.Enum):
    positive = "positive"
    neutral = "neutral"
    negative = "negative"
    unknown = "unknown"


class FollowUpStatus(str, enum.Enum):
    open = "open"
    completed = "completed"
    cancelled = "cancelled"


class Severity(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"


class HCP(Base):
    """A Healthcare Professional the field rep engages with."""

    __tablename__ = "hcps"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    specialty = Column(String(255), nullable=True)
    institution = Column(String(255), nullable=True)
    email = Column(String(255), nullable=True)
    phone = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    interactions = relationship("Interaction", back_populates="hcp")


class Interaction(Base):
    """A single logged interaction between a rep and an HCP."""

    __tablename__ = "interactions"

    id = Column(Integer, primary_key=True, index=True)
    hcp_id = Column(Integer, ForeignKey("hcps.id"), nullable=False)
    rep_id = Column(String(100), nullable=False, default="demo_rep")

    channel = Column(Enum(InteractionChannel), default=InteractionChannel.other)
    interaction_date = Column(DateTime, default=dt.datetime.utcnow)

    # Raw text the rep typed or dictated (form notes field, or full chat transcript)
    raw_notes = Column(Text, nullable=True)

    # Structured fields, populated either directly from the form
    # or extracted by the LLM from raw_notes in chat mode
    products_discussed = Column(JSON, default=list)
    topics_discussed = Column(JSON, default=list)
    samples_distributed = Column(JSON, default=list)  # [{"product": "...", "qty": 2}]
    sentiment = Column(String(100), default="unknown")
    concern = Column(String(255), nullable=True)

    summary = Column(Text, nullable=True)  # LLM-generated summary
    follow_up_required = Column(Boolean, default=False)

    compliance_flag = Column(Boolean, default=False)
    compliance_notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=dt.datetime.utcnow)
    updated_at = Column(DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow)

    hcp = relationship("HCP", back_populates="interactions")
    follow_ups = relationship("FollowUp", back_populates="interaction")
    compliance_flags = relationship("ComplianceFlag", back_populates="interaction")

    @property
    def hcp_name(self) -> str:
        return self.hcp.name if self.hcp else ""


class FollowUp(Base):
    """A next-best-action / follow-up task generated from an interaction."""

    __tablename__ = "follow_ups"

    id = Column(Integer, primary_key=True, index=True)
    interaction_id = Column(Integer, ForeignKey("interactions.id"), nullable=False)
    due_date = Column(DateTime, nullable=False)
    description = Column(Text, nullable=False)
    status = Column(Enum(FollowUpStatus), default=FollowUpStatus.open)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    interaction = relationship("Interaction", back_populates="follow_ups")


class ComplianceFlag(Base):
    """A compliance concern raised on an interaction (off-label talk, excess samples, AE mention, etc.)."""

    __tablename__ = "compliance_flags"

    id = Column(Integer, primary_key=True, index=True)
    interaction_id = Column(Integer, ForeignKey("interactions.id"), nullable=False)
    flag_type = Column(String(100), nullable=False)
    description = Column(Text, nullable=False)
    severity = Column(Enum(Severity), default=Severity.low)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    interaction = relationship("Interaction", back_populates="compliance_flags")
