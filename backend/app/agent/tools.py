"""
The five tools available to the HCP CRM LangGraph agent.

Assessment mapping:
  Tool 1 — log_interaction      : Save a new HCP visit/call from free-text
  Tool 2 — edit_interaction     : Correct/update a previously logged record
  Tool 3 — fetch_hcp_insights   : Show doctor profile + past interactions + preferences
  Tool 4 — generate_summary     : Produce a daily/weekly activity report OR preferences analysis
  Tool 5 — suggest_next_action  : Recommend + optionally schedule a follow-up action

Each tool opens its own short-lived DB session and returns a plain string
which LangGraph appends as a ToolMessage back to the LLM.
"""

import json
import datetime as dt
import re
from typing import Optional
from collections import Counter

from langchain_core.tools import tool

from app.database import SessionLocal
from app.models import HCP, Interaction, FollowUp, ComplianceFlag
from app.llm import get_primary_llm

# ---------------------------------------------------------------------------
# Prompts
# ---------------------------------------------------------------------------
EXTRACTION_PROMPT = """You are a data-extraction assistant for a pharma CRM.
Read the field rep's note about a visit/call with a doctor (HCP) and return
ONLY a JSON object (no markdown, no commentary) with these exact keys:

{{
  "hcp_name": "extracted name of the doctor (e.g. Dr. Sharma)",
  "product": "extracted main product or drug discussed",
  "sentiment": "one of: Positive, Neutral, Negative, Concerned",
  "concern": "extracted main concern (e.g. Pricing, Side effects) or null",
  "follow_up": true | false,
  "summary": "one or two sentence summary of the interaction",
  "topics_discussed": ["list", "of", "topics"],
  "samples_distributed": [{{"product": "...", "qty": <int>}}]
}}

Note:
\"\"\"{note}\"\"\"
"""


def _safe_json_parse(raw: str) -> dict:
    """Strip markdown fences that LLMs sometimes add despite instructions."""
    cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return json.loads(cleaned)


def _normalize_hcp_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", (name or "")).strip().lower()


def _get_or_create_hcp(db, hcp_name: str) -> HCP:
    hcp = db.query(HCP).filter(HCP.name.ilike(hcp_name.strip())).first()
    if not hcp:
        hcp = HCP(name=hcp_name.strip())
        db.add(hcp)
        db.commit()
        db.refresh(hcp)
    return hcp


def _normalize_update_value(key: str, value):
    if isinstance(value, str):
        normalized = value.strip()
        if not normalized or normalized.lower() in {"null", "none", "nil"}:
            return None
        if normalized.lower() in {"true", "false"}:
            return normalized.lower() == "true"
        if key in {"topics_discussed", "products_discussed", "samples_distributed"}:
            try:
                parsed = json.loads(normalized)
                if isinstance(parsed, (list, dict)):
                    return parsed
            except Exception:
                pass
    if key == "follow_up_required":
        if isinstance(value, int):
            return bool(value)
    return value


def _find_hcp_fuzzy(db, hcp_name: str) -> Optional[HCP]:
    """Try exact match first, then partial match in normalized HCP names."""
    name = hcp_name.strip()
    if not name:
        return None

    normalized_query = _normalize_hcp_name(name)
    if not normalized_query:
        return None

    # Prefer exact normalized match first.
    for hcp in db.query(HCP).all():
        if _normalize_hcp_name(hcp.name) == normalized_query:
            return hcp

    # Then partial normalized match.
    for hcp in db.query(HCP).all():
        if normalized_query in _normalize_hcp_name(hcp.name):
            return hcp

    # Finally try a bare last name search if the message contains a prefix like Dr.
    bare_name = re.sub(r"^dr\.?\s*", "", name, flags=re.I).strip()
    if bare_name:
        bare_normalized = _normalize_hcp_name(bare_name)
        for hcp in db.query(HCP).all():
            if bare_normalized in _normalize_hcp_name(hcp.name):
                return hcp

    return None


def _latest_interaction(db, hcp_id: int) -> Optional[Interaction]:
    return (
        db.query(Interaction)
        .filter(Interaction.hcp_id == hcp_id)
        .order_by(Interaction.interaction_date.desc())
        .first()
    )


def _latest_interaction_any(db) -> Optional[Interaction]:
    return (
        db.query(Interaction)
        .order_by(Interaction.interaction_date.desc())
        .first()
    )


# ---------------------------------------------------------------------------
# TOOL 1 — Log Interaction
# ---------------------------------------------------------------------------
@tool
def log_interaction(hcp_name: str, raw_note: str, channel: str = "in_person_visit") -> str:
    """
    Log a new HCP interaction from a free-text note typed or dictated by the rep.
    Use this IMMEDIATELY when the rep describes a meeting, visit, or call that
    has not been logged yet. Extracts products, topics, sentiment, concerns,
    samples, and a summary automatically.

    Args:
        hcp_name: Name of the doctor/HCP (e.g. "Dr. Sharma")
        raw_note: The rep's free-text description of the interaction
        channel: One of in_person_visit, phone_call, video_call, email, other
    """
    db = SessionLocal()
    try:
        hcp = _get_or_create_hcp(db, hcp_name)

        # Use LLM to extract structured data
        llm = get_primary_llm()
        try:
            raw = llm.invoke(EXTRACTION_PROMPT.format(note=raw_note)).content
            extracted = _safe_json_parse(raw)
        except Exception:
            extracted = {
                "hcp_name": hcp_name,
                "product": None,
                "sentiment": "Neutral",
                "concern": None,
                "follow_up": False,
                "summary": raw_note[:200],
                "topics_discussed": [],
                "samples_distributed": [],
            }

        product = extracted.get("product")
        products = [product] if product else []

        interaction = Interaction(
            hcp_id=hcp.id,
            channel=channel,
            raw_notes=raw_note,
            topics_discussed=extracted.get("topics_discussed", []),
            products_discussed=products,
            samples_distributed=extracted.get("samples_distributed", []),
            sentiment=extracted.get("sentiment", "Neutral"),
            concern=extracted.get("concern"),
            follow_up_required=bool(extracted.get("follow_up", False)),
            summary=extracted.get("summary"),
            interaction_date=dt.datetime.utcnow(),
        )
        db.add(interaction)
        db.commit()
        db.refresh(interaction)

        result = {
            "interaction_id": interaction.id,
            "hcp_name": hcp.name,
            "channel": interaction.channel.value if hasattr(interaction.channel, "value") else str(interaction.channel),
            "interaction_date": interaction.interaction_date.isoformat(),
            "raw_notes": interaction.raw_notes,
            "products_discussed": interaction.products_discussed,
            "topics_discussed": interaction.topics_discussed,
            "samples_distributed": interaction.samples_distributed,
            "sentiment": interaction.sentiment,
            "concern": interaction.concern,
            "follow_up": interaction.follow_up_required,
            "summary": interaction.summary,
        }
        return json.dumps(result)
    finally:
        db.close()


# ---------------------------------------------------------------------------
# TOOL 1b — Extract Interaction (no save)
# ---------------------------------------------------------------------------
@tool
def extract_interaction(hcp_name: str, raw_note: str, channel: str = "in_person_visit") -> str:
    """Extract structured interaction data from free text without persisting it."""
    llm = get_primary_llm()
    try:
        raw = llm.invoke(EXTRACTION_PROMPT.format(note=raw_note)).content
        extracted = _safe_json_parse(raw)
    except Exception:
        extracted = {
            "hcp_name": hcp_name,
            "product": None,
            "sentiment": "Neutral",
            "concern": None,
            "follow_up": False,
            "summary": raw_note[:200],
            "topics_discussed": [],
            "samples_distributed": [],
        }

    result = {
        "hcp_name": hcp_name,
        "product": extracted.get("product"),
        "sentiment": extracted.get("sentiment", "Neutral"),
        "concern": extracted.get("concern"),
        "follow_up": bool(extracted.get("follow_up", False)),
        "summary": extracted.get("summary"),
        "topics_discussed": extracted.get("topics_discussed", []),
        "samples_distributed": extracted.get("samples_distributed", []),
        "raw_notes": raw_note,
    }
    return json.dumps(result)


# ---------------------------------------------------------------------------
# TOOL 2 — Edit Interaction
# ---------------------------------------------------------------------------
@tool
def edit_interaction(
    updates_json: str,
    interaction_id: int = 0,
    hcp_name: str = "",
) -> str:
    """
    Edit or correct a previously logged interaction.

    You can identify the record either by:
    - interaction_id (non-zero numeric ID from a prior log_interaction call), OR
    - hcp_name (non-empty string — uses the most recent interaction for that HCP)

    `updates_json` must be a JSON string of the fields to change, e.g.:
      '{"sentiment": "Neutral", "concern": null}'
      '{"products_discussed": ["CardioZest"], "follow_up_required": true}'

    Valid keys: channel, products_discussed, topics_discussed,
    samples_distributed, sentiment, concern, summary, follow_up_required,
    raw_notes, hcp_name.

    Use this when the rep says "change...", "update...", "actually...", or
    "I made a mistake in that last entry".
    """
    db = SessionLocal()
    try:
        # Resolve which interaction to update
        interaction = None

        if interaction_id and interaction_id > 0:
            interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
        elif hcp_name and not hcp_name.strip().lower().startswith("unknown"):
            hcp = _find_hcp_fuzzy(db, hcp_name)
            if hcp:
                interaction = _latest_interaction(db, hcp.id)
            else:
                interaction = _latest_interaction_any(db)
        else:
            interaction = _latest_interaction_any(db)

        if not interaction:
            return (
                "Could not find an interaction to edit. Please provide either "
                "interaction_id or hcp_name of the doctor whose last interaction to update."
            )

        try:
            updates = json.loads(updates_json)
        except Exception:
            return "Could not parse updates_json — please provide valid JSON, e.g. '{\"sentiment\": \"Neutral\"}'."

        allowed_fields = {
            "channel", "products_discussed", "topics_discussed",
            "samples_distributed", "sentiment", "concern", "summary",
            "follow_up_required", "raw_notes", "hcp_name",
        }
        changed = []
        for key, value in updates.items():
            if key in allowed_fields:
                normalized_value = _normalize_update_value(key, value)
                if key == "hcp_name":
                    hcp = _get_or_create_hcp(db, normalized_value or "")
                    interaction.hcp_id = hcp.id
                elif normalized_value is None and key in {"concern", "summary", "raw_notes", "channel"}:
                    setattr(interaction, key, None)
                else:
                    setattr(interaction, key, normalized_value)
                changed.append(key)

        # Re-summarise if notes changed
        if "raw_notes" in updates and updates["raw_notes"]:
            try:
                llm = get_primary_llm()
                prompt = f"Summarize this pharma field call note in 1-2 sentences: {interaction.raw_notes}"
                interaction.summary = llm.invoke(prompt).content.strip()
            except Exception:
                pass

        interaction.updated_at = dt.datetime.utcnow()
        db.commit()
        db.refresh(interaction)

        products = interaction.products_discussed or []
        result = {
            "interaction_id": interaction.id,
            "hcp_name": interaction.hcp.name if interaction.hcp else "",
            "product": products[0] if products else None,
            "sentiment": interaction.sentiment,
            "concern": interaction.concern,
            "follow_up": interaction.follow_up_required,
            "changed_fields": changed,
        }
        return json.dumps(result)
    finally:
        db.close()


# ---------------------------------------------------------------------------
# TOOL 3 — Fetch HCP Insights
# ---------------------------------------------------------------------------
@tool
def fetch_hcp_insights(hcp_name: str) -> str:
    """
    Fetch a doctor's full profile and interaction history.
    Returns specialty, institution, past visits, products discussed,
    key topics, sentiment history, and inferred preferences.

    Use this when the rep asks:
    - "Show me Dr Sharma details"
    - "What do I know about Dr Patel?"
    - "What are his preferences / history?"
    - "Give me context before my next visit"

    Args:
        hcp_name: Name or partial name of the HCP (e.g. "Dr. Sharma" or "Sharma")
    """
    db = SessionLocal()
    try:
        hcp = _find_hcp_fuzzy(db, hcp_name)
        if not hcp:
            return f"No HCP found matching '{hcp_name}'. They may not have been logged yet."

        rows = (
            db.query(Interaction)
            .filter(Interaction.hcp_id == hcp.id)
            .order_by(Interaction.interaction_date.desc())
            .all()
        )

        # Build profile section
        profile_lines = [f"👤 HCP Profile: {hcp.name}"]
        if hcp.specialty:
            profile_lines.append(f"   Specialty     : {hcp.specialty}")
        if hcp.institution:
            profile_lines.append(f"   Institution   : {hcp.institution}")
        if hcp.email:
            profile_lines.append(f"   Email         : {hcp.email}")
        profile_lines.append(f"   Total Visits  : {len(rows)}")

        if not rows:
            return "\n".join(profile_lines) + "\n\nNo interactions logged yet."

        # Aggregate preferences
        all_products = []
        all_topics = []
        all_sentiments = []
        all_concerns = []

        for r in rows:
            all_products.extend(r.products_discussed or [])
            all_topics.extend(r.topics_discussed or [])
            if r.sentiment and r.sentiment.lower() not in ("unknown", "none"):
                all_sentiments.append(r.sentiment)
            if r.concern:
                all_concerns.append(r.concern)

        top_products = [p for p, _ in Counter(all_products).most_common(3)] if all_products else []
        top_topics = [t for t, _ in Counter(all_topics).most_common(3)] if all_topics else []
        dominant_sentiment = Counter(all_sentiments).most_common(1)[0][0] if all_sentiments else "Unknown"
        top_concern = Counter(all_concerns).most_common(1)[0][0] if all_concerns else None

        preference_lines = [
            "\n📊 Preferences & Insights:",
            f"   Favoured Products : {', '.join(top_products) if top_products else 'None recorded'}",
            f"   Key Topics        : {', '.join(top_topics) if top_topics else 'None recorded'}",
            f"   Overall Sentiment : {dominant_sentiment}",
        ]
        if top_concern:
            preference_lines.append(f"   Recurring Concern : {top_concern}")

        # Recent visit history (last 5)
        history_lines = ["\n📋 Recent Visit History:"]
        for r in rows[:5]:
            date_str = r.interaction_date.strftime("%d %b %Y") if r.interaction_date else "Unknown"
            channel_str = (r.channel or "visit").replace("_", " ").title()
            summary_str = r.summary or (r.raw_notes[:80] + "..." if r.raw_notes else "No notes")
            history_lines.append(
                f"   • [{date_str}] {channel_str} — {summary_str}"
            )

        return "\n".join(profile_lines + preference_lines + history_lines)
    finally:
        db.close()


# ---------------------------------------------------------------------------
# TOOL 4 — Generate Summary
# ---------------------------------------------------------------------------
@tool
def generate_summary(timeframe: str = "weekly", hcp_name: str = "") -> str:
    """
    Generate a summary report of logged interactions.

    Two modes:
    1. Activity report — Pass timeframe="daily" or timeframe="weekly" to get
       an executive summary of all rep activity in that period.
    2. HCP preference analysis — Pass hcp_name (non-empty) to get a focused AI
       analysis of that doctor's preferences, communication style, and what resonates.

    Use this when the rep asks:
    - "What are his preferences?" or "What does he like?" → pass hcp_name
    - "Give me a weekly report" → pass timeframe="weekly"
    - "Summarise today's calls" → pass timeframe="daily"

    Args:
        timeframe: "daily" or "weekly" (default "weekly")
        hcp_name: If non-empty, generates an HCP-focused preference analysis
    """
    db = SessionLocal()
    try:
        llm = get_primary_llm()

        # ── Mode 2: HCP Preference Analysis ──
        if hcp_name and hcp_name.strip():
            hcp = _find_hcp_fuzzy(db, hcp_name)
            if not hcp:
                return f"No HCP found matching '{hcp_name}'."

            rows = (
                db.query(Interaction)
                .filter(Interaction.hcp_id == hcp.id)
                .order_by(Interaction.interaction_date.desc())
                .all()
            )
            if not rows:
                return f"No interactions logged for {hcp.name} yet — preferences cannot be inferred."

            interaction_texts = []
            for r in rows:
                text = f"- Date: {r.interaction_date.strftime('%d %b %Y') if r.interaction_date else 'N/A'}"
                text += f" | Sentiment: {r.sentiment}"
                text += f" | Products: {', '.join(r.products_discussed or []) or 'None'}"
                text += f" | Topics: {', '.join(r.topics_discussed or []) or 'None'}"
                text += f" | Concern: {r.concern or 'None'}"
                text += f" | Notes: {r.summary or r.raw_notes[:100] if r.raw_notes else 'None'}"
                interaction_texts.append(text)

            prompt = (
                f"You are a pharma sales strategist. Analyse the following interaction history "
                f"with {hcp.name} and produce a concise Preferences & Communication Profile:\n\n"
                + "\n".join(interaction_texts)
                + "\n\nInclude:\n"
                "1. Preferred topics / areas of interest\n"
                "2. Price sensitivity or clinical data preferences\n"
                "3. Overall communication style\n"
                "4. Products with best reception\n"
                "5. One actionable recommendation for the next visit.\n"
                "Keep the response to 5 bullet points max."
            )
            analysis = llm.invoke(prompt).content.strip()
            return f"📊 Preference Analysis for {hcp.name}:\n\n{analysis}"

        # ── Mode 1: Activity Report ──
        limit_days = 1 if timeframe.lower() == "daily" else 7
        since_date = dt.datetime.utcnow() - dt.timedelta(days=limit_days)

        rows = (
            db.query(Interaction)
            .filter(Interaction.interaction_date >= since_date)
            .order_by(Interaction.interaction_date.desc())
            .all()
        )
        if not rows:
            return f"No interactions logged in the last {limit_days} day(s)."

        summaries = []
        for r in rows:
            line = (
                f"- Doctor: {r.hcp_name} | Channel: {r.channel} "
                f"| Sentiment: {r.sentiment} | Products: {', '.join(r.products_discussed or [])}"
                f" | Summary: {r.summary or r.raw_notes[:80] if r.raw_notes else 'N/A'}"
            )
            summaries.append(line)

        prompt = (
            f"You are a sales operations analyst. Write a concise executive {timeframe} report "
            "for a pharma field rep based on these logged calls:\n\n"
            + "\n".join(summaries)
            + "\n\nStructure with:\n"
            "1. Total Visits\n"
            "2. Key Products & Topics\n"
            "3. Sentiment Overview\n"
            "4. One strategic recommendation.\n"
            "Keep it under 150 words."
        )
        report = llm.invoke(prompt).content.strip()
        return f"📈 {timeframe.upper()} ACTIVITY REPORT\n\n{report}"
    finally:
        db.close()


# ---------------------------------------------------------------------------
# TOOL 5 — Suggest Next Action (+ optional Follow-up scheduling)
# ---------------------------------------------------------------------------
@tool
def suggest_next_action(
    interaction_id: int = 0,
    hcp_name: str = "",
    followup_date: str = "",
    followup_description: str = "",
) -> str:
    """
    Analyse a logged interaction and recommend the next best action.
    If followup_date is provided (YYYY-MM-DD), also saves a real follow-up
    reminder in the database.

    Use this when:
    - A new interaction was just logged → call once with interaction_id to suggest next steps
    - Rep says "what should I do next?"
    - Rep says "remind me to follow up next Monday about pricing" → pass followup_date + followup_description
    - Rep says "schedule a follow-up for 2026-07-21"

    Args:
        interaction_id: Numeric ID of the interaction (use if known, else 0)
        hcp_name: Name of the HCP — uses their most recent interaction (use if interaction_id unknown)
        followup_date: ISO date string e.g. "2026-07-21" — if non-empty, saves a reminder to DB
        followup_description: What the follow-up is about (e.g. "Discuss pricing proposal")
    """
    db = SessionLocal()
    try:
        # Resolve the interaction
        interaction = None
        if interaction_id and interaction_id > 0:
            interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
        if not interaction and hcp_name:
            hcp = _find_hcp_fuzzy(db, hcp_name)
            if hcp:
                interaction = _latest_interaction(db, hcp.id)

        if not interaction:
            return (
                "Could not find an interaction to analyse. "
                "Please provide interaction_id or hcp_name."
            )

        hcp_display = interaction.hcp.name if interaction.hcp else "the HCP"
        note = interaction.raw_notes or interaction.summary or ""
        products = ", ".join(interaction.products_discussed or []) or "None"
        topics = ", ".join(interaction.topics_discussed or []) or "None"
        sentiment = interaction.sentiment or "Unknown"
        concern = interaction.concern or "None"

        # AI recommendation
        llm = get_primary_llm()
        prompt = (
            f"You are a pharma sales strategist. Based on this interaction with {hcp_display}, "
            "recommend the single most impactful Next Best Action in 1-2 sentences.\n\n"
            f"Products discussed : {products}\n"
            f"Topics discussed   : {topics}\n"
            f"Doctor sentiment   : {sentiment}\n"
            f"Key concern        : {concern}\n"
            f"Meeting notes      : {note[:300]}\n\n"
            "Choose from: Follow-up visit, Send clinical data, Provide pricing proposal, "
            "Invite to conference/event, Send product samples, or another specific action."
        )
        recommendation = llm.invoke(prompt).content.strip()

        result_lines = [
            f"💡 Next Best Action for {hcp_display}:",
            recommendation,
        ]

        # If a followup_date was given, persist a real FollowUp record
        if followup_date and followup_date.strip():
            try:
                parsed_due = dt.datetime.fromisoformat(followup_date)
            except ValueError:
                result_lines.append(
                    f"\n⚠️ Could not parse follow-up date '{followup_date}' — "
                    "please use YYYY-MM-DD format. No reminder was saved."
                )
                return "\n".join(result_lines)

            desc = followup_description or recommendation[:200]
            follow_up = FollowUp(
                interaction_id=interaction.id,
                due_date=parsed_due,
                description=desc,
            )
            db.add(follow_up)
            interaction.follow_up_required = True
            db.commit()
            db.refresh(follow_up)

            result_lines.append(
                f"\n✅ Follow-up reminder saved for {parsed_due.strftime('%d %b %Y')}: {desc}"
            )

        return "\n".join(result_lines)
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Internal helper (not in ALL_TOOLS — called from REST API, not by LLM)
# ---------------------------------------------------------------------------
def _delete_interaction_internal(db, interaction_id: int) -> str:
    """Cascade-delete an interaction with its dependent FK rows."""
    db.query(FollowUp).filter(FollowUp.interaction_id == interaction_id).delete()
    db.query(ComplianceFlag).filter(ComplianceFlag.interaction_id == interaction_id).delete()
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        return f"No interaction found with id {interaction_id}."
    hcp_name = interaction.hcp.name if interaction.hcp else "HCP"
    db.delete(interaction)
    db.commit()
    return f"Deleted interaction #{interaction_id} with {hcp_name}."


# The 5 tools exposed to the LangGraph agent
ALL_TOOLS = [
    log_interaction,
    edit_interaction,
    fetch_hcp_insights,
    generate_summary,
    suggest_next_action,
]
