"""
LangGraph agent rebuilt to match the assessment specification exactly.

Assessment Graph Flow:
    START → detect_intent → route_tool → [execute node] → respond → END

Five dedicated execute nodes (one per tool):
    log_node       ← intent: log_interaction
    edit_node      ← intent: edit_interaction
    search_node    ← intent: search_hcp
    insights_node  ← intent: generate_insights
    followup_node  ← intent: schedule_followup

Each execute node:
  1. Uses LLM to extract structured args from the raw user message
  2. Calls the corresponding tool function directly
  3. Stores result in state["tool_result"]

The respond node then formats tool_result into a natural, friendly reply.
"""

import json
import logging
import re

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from langgraph.graph import StateGraph, START, END

from app.agent.state import AgentState
from app.agent.tools import (
    log_interaction,
    extract_interaction,
    edit_interaction,
    fetch_hcp_insights,
    generate_summary,
    suggest_next_action,
)
from app.config import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Model chain — ordered by daily token quota (widest first)
# ---------------------------------------------------------------------------
_MODEL_CHAIN = [
    settings.groq_model,           # llama-3.1-8b-instant  (500K TPD)
    settings.groq_fallback_model,  # gemma2-9b-it           (500K TPD)
    settings.groq_model_heavy,     # llama-3.3-70b-versatile (100K TPD)
]


def _make_llm(model: str, temperature: float = 0.0) -> ChatGroq:
    return ChatGroq(api_key=settings.groq_api_key, model=model, temperature=temperature)


def _invoke_with_fallback(prompt: str, temperature: float = 0.0) -> str:
    """Call LLM with automatic model fallback on 429."""
    last_err = None
    for model_name in _MODEL_CHAIN:
        try:
            llm = _make_llm(model_name, temperature)
            return llm.invoke(prompt).content.strip()
        except Exception as exc:
            if "rate_limit_exceeded" in str(exc) or "429" in str(exc):
                logger.warning("Rate limit on %s, trying next...", model_name)
                last_err = exc
            else:
                raise
    raise last_err or RuntimeError("All Groq models rate-limited.")


def _get_last_user_message(messages: list) -> str:
    for m in reversed(messages):
        if isinstance(m, HumanMessage):
            return m.content
    return ""


def _safe_json(raw: str) -> dict:
    cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        return json.loads(cleaned)
    except Exception:
        return {}


def _keyword_intent(message: str) -> str | None:
    if not message:
        return None

    lower = message.lower()
    if any(word in lower for word in ["change", "update", "edit", "rename", "wrong", "actually", "not this name", "different name", "revert", "rollback", "undo", "turn back", "it back", "put back", "add note", "append note", "add notes", "add a note", "add note that", "correct", "correction"]):
        if any(field in lower for field in ["name", "sentiment", "concern", "topic", "product", "notes", "follow-up", "followup", "interaction", "contact", "doctor", "log", "record", "sample", "samples", "details", "note", "notes"]):
            return "edit_interaction"
        if "not this name" in lower or "wrong name" in lower or "different name" in lower:
            return "edit_interaction"
    if any(phrase in lower for phrase in ["requested samples", "product samples", "sample request"]):
        return "edit_interaction"
    if any(word in lower for word in ["remind", "follow up", "followup", "schedule", "next action"]):
        return "schedule_followup"
    if any(word in lower for word in ["details", "profile", "history", "what do i know", "tell me about", "show me"]):
        return "search_hcp"
    if any(word in lower for word in ["report", "weekly", "daily", "preferences", "summary"]):
        return "generate_insights"
    return None


def _fallback_hcp_name(message: str) -> str:
    """Try to extract an HCP name from plain text if the LLM returned Unknown."""
    if not message:
        return ""

    doctor_match = re.search(
        r"(Dr\.?\s*[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)",
        message,
    )
    if doctor_match:
        return doctor_match.group(1).strip()

    for token in re.findall(r"\b[A-Z][a-zA-Z]+\b", message):
        if token.lower() not in {
            "show", "tell", "me", "about", "details", "any", "his", "her",
            "my", "please", "what", "where", "when", "who", "doctor",
            "dr", "and", "the", "a", "an", "for", "of", "with",
            "on", "to", "from", "logged", "interaction", "visit",
            "change", "name", "contact", "information", "update",
        }:
            return token.strip()
    return ""


# ---------------------------------------------------------------------------
# NODE 1 — detect_intent
# Assessment: "Classify intent from message → return one of 5 labels"
# ---------------------------------------------------------------------------
def detect_intent(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    prompt = f"""You are an intent classifier for a pharma CRM chat assistant.

Classify the user's message into exactly ONE of these intents:

- log_interaction   : Rep describes a new meeting/visit/call with a doctor
- edit_interaction  : Rep wants to change, update, correct, revert, or add details to something already logged
- search_hcp        : Rep wants to see a doctor's profile, history, or contact details
- generate_insights : Rep asks about preferences, behavioral analysis, or wants an activity report
- schedule_followup : Rep wants to schedule/set a reminder or follow-up action

Respond with ONLY the intent label. No explanation, no punctuation.

User message: {message}
"""
    raw_intent = _invoke_with_fallback(prompt, temperature=0.0)
    intent = raw_intent.strip().lower().replace("-", "_")

    # Use keyword fallback if the LLM output is not a valid intent label.
    valid = {"log_interaction", "edit_interaction", "search_hcp", "generate_insights", "schedule_followup"}
    if intent not in valid:
        fallback = _keyword_intent(message)
        if fallback:
            intent = fallback
        else:
            intent = "log_interaction"

    logger.info("detect_intent → %s (raw: %s)", intent, raw_intent)
    return {"intent": intent, "tool_result": "", "extracted": {}}


# ---------------------------------------------------------------------------
# NODE 2a — log_node  (Tool 1: Log Interaction)
# Assessment: "LLM extracts structured data → saved in DB"
# ---------------------------------------------------------------------------
def log_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    # Extract doctor name from message
    name_raw = _invoke_with_fallback(
        f"Extract the doctor or HCP name from this message. "
        f"Return ONLY the name (e.g. 'Dr. Sharma'). If not clear, return 'Unknown HCP'.\n\n"
        f"Message: {message}"
    )
    hcp_name = name_raw.strip() or "Unknown HCP"

    result = log_interaction.invoke({
        "hcp_name": hcp_name,
        "raw_note": message,
        "channel": "in_person_visit",
    })

    extracted = _safe_json(result) if result.startswith("{") else {}

    # After logging, automatically suggest next action
    next_action = ""
    if extracted.get("interaction_id"):
        try:
            next_action = suggest_next_action.invoke({
                "interaction_id": extracted["interaction_id"],
                "hcp_name": "",
                "followup_date": "",
                "followup_description": "",
            })
            next_action = "\n\n💡 " + next_action.split("\n", 1)[-1].strip()
        except Exception:
            pass

    return {"tool_result": result + next_action, "extracted": extracted}


# ---------------------------------------------------------------------------
# NODE 2b — edit_node  (Tool 2: Edit Interaction)
# Assessment: "LLM extracts update fields → DB update"
# ---------------------------------------------------------------------------
def edit_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    # Extract the HCP name and what to change
    extraction_raw = _invoke_with_fallback(
        f"""Extract update instructions from this message. Return ONLY a JSON object with:
{{
  "hcp_name": "doctor name or empty string",
  "updates": {{
    // only include fields being changed:
    // sentiment, concern, products_discussed, topics_discussed,
    // follow_up_required, channel, raw_notes, hcp_name
  }}
}}

Message: {message}
""",
        temperature=0.0,
    )
    parsed = _safe_json(extraction_raw)
    interaction_id = parsed.get("interaction_id", 0)
    if isinstance(interaction_id, str) and interaction_id.isdigit():
        interaction_id = int(interaction_id)

    hcp_name = parsed.get("hcp_name", "") or ""
    if hcp_name.lower().startswith("unknown"):
        hcp_name = ""
    updates = parsed.get("updates", {})

    if not hcp_name:
        hcp_name = _fallback_hcp_name(message)

    # Fallback for name-only updates when the LLM output is incomplete.
    if not updates:
        match = re.search(
            r"(?:change|update|rename|wrong).*name.*to\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*)",
            message,
            re.I,
        )
        if match:
            updates = {"hcp_name": match.group(1).strip()}
        else:
            match = re.search(
                r"(?:not this name|wrong name|different name|actually it(?:'s| is)|it should be)\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*)",
                message,
                re.I,
            )
            if match:
                updates = {"hcp_name": match.group(1).strip()}

    if not updates:
        return {"tool_result": "I couldn't identify what to change. Please specify the field and new value.", "extracted": {}}

    result = edit_interaction.invoke({
        "updates_json": json.dumps(updates),
        "interaction_id": interaction_id,
        "hcp_name": hcp_name,
    })

    extracted = _safe_json(result) if result.startswith("{") else {}
    return {"tool_result": result, "extracted": extracted}


# ---------------------------------------------------------------------------
# NODE 2c — search_node  (Tool 3: Search HCP)
# Assessment: "Search HCP → return profile + interactions"
# ---------------------------------------------------------------------------
def search_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    name_raw = _invoke_with_fallback(
        f"Extract the doctor or HCP name from this message. "
        f"Return ONLY the name (e.g. 'Dr. Sharma').\n\nMessage: {message}"
    )
    hcp_name = name_raw.strip()
    if not hcp_name or hcp_name.lower().startswith("unknown"):
        hcp_name = _fallback_hcp_name(message)

    result = fetch_hcp_insights.invoke({"hcp_name": hcp_name})
    return {"tool_result": result, "extracted": {}}


# ---------------------------------------------------------------------------
# NODE 2d — insights_node  (Tool 4: Generate Insights)
# Assessment: "Analyze interactions → behavioral insights / preferences"
# ---------------------------------------------------------------------------
def insights_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    # Determine if it's an HCP-specific insight or a general report
    context_raw = _invoke_with_fallback(
        f"""From this message, determine:
1. Is the rep asking about a specific doctor? (yes/no)
2. If yes, what is the doctor's name?
3. Is the rep asking for a daily or weekly report? (daily/weekly/none)

Return ONLY JSON:
{{"hcp_name": "name or empty string", "timeframe": "daily or weekly or weekly"}}

Message: {message}
""",
        temperature=0.0,
    )
    ctx = _safe_json(context_raw)
    hcp_name = ctx.get("hcp_name", "")
    timeframe = ctx.get("timeframe", "weekly")
    if not hcp_name:
        hcp_name = _fallback_hcp_name(message)

    result = generate_summary.invoke({
        "hcp_name": hcp_name,
        "timeframe": timeframe,
    })
    return {"tool_result": result, "extracted": {}}


# ---------------------------------------------------------------------------
# NODE 2e — followup_node  (Tool 5: Schedule Follow-up)
# Assessment: "Extract date+task+hcp_name → insert followup → confirm"
# ---------------------------------------------------------------------------
def followup_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])

    today_str = __import__("datetime").date.today().isoformat()

    parsed_raw = _invoke_with_fallback(
        f"""Extract follow-up details from this message.
Today's date is {today_str}.

Return ONLY JSON:
{{
  "hcp_name": "doctor name or empty string",
  "followup_date": "YYYY-MM-DD (compute from relative terms like 'next Monday')",
  "followup_description": "what the follow-up is about"
}}

Message: {message}
""",
        temperature=0.0,
    )
    parsed = _safe_json(parsed_raw)
    hcp_name = parsed.get("hcp_name", "")
    if not hcp_name:
        hcp_name = _fallback_hcp_name(message)

    result = suggest_next_action.invoke({
        "interaction_id": 0,
        "hcp_name": hcp_name,
        "followup_date": parsed.get("followup_date", ""),
        "followup_description": parsed.get("followup_description", ""),
    })
    return {"tool_result": result, "extracted": {}}


# ---------------------------------------------------------------------------
# NODE 3 — respond
# Assessment: "Format tool result into natural language reply"
# ---------------------------------------------------------------------------
def respond_node(state: AgentState) -> AgentState:
    message = _get_last_user_message(state["messages"])
    tool_result = state.get("tool_result", "")
    intent = state.get("intent", "")

    prompt = f"""You are a friendly pharma CRM assistant named MedBot.

The rep sent this message: "{message}"

The system performed the following action (intent: {intent}):
{tool_result}

Write a brief, professional 1-3 sentence confirmation of what was done.
Rules:
- Do NOT expose raw JSON, interaction IDs, or field names
- Speak naturally as if you are a helpful assistant confirming the action
- If it was a search or report, you may relay the key facts in plain English
- If a follow-up was scheduled, confirm the date and topic
"""
    reply = _invoke_with_fallback(prompt, temperature=0.3)
    return {"messages": [AIMessage(content=reply)]}


# ---------------------------------------------------------------------------
# Routing function — maps intent to execute node name
# ---------------------------------------------------------------------------
def route_tool(state: AgentState) -> str:
    intent_map = {
        "log_interaction":  "log_node",
        "edit_interaction": "edit_node",
        "search_hcp":       "search_node",
        "generate_insights":"insights_node",
        "schedule_followup":"followup_node",
    }
    return intent_map.get(state.get("intent", ""), "log_node")


# ---------------------------------------------------------------------------
# Build the graph
# ---------------------------------------------------------------------------
def build_graph():
    graph = StateGraph(AgentState)

    # Add all nodes
    graph.add_node("detect_intent", detect_intent)
    graph.add_node("log_node",      log_node)
    graph.add_node("edit_node",     edit_node)
    graph.add_node("search_node",   search_node)
    graph.add_node("insights_node", insights_node)
    graph.add_node("followup_node", followup_node)
    graph.add_node("respond",       respond_node)

    # START → detect_intent
    graph.add_edge(START, "detect_intent")

    # detect_intent → [route] → execute node
    graph.add_conditional_edges(
        "detect_intent",
        route_tool,
        {
            "log_node":      "log_node",
            "edit_node":     "edit_node",
            "search_node":   "search_node",
            "insights_node": "insights_node",
            "followup_node": "followup_node",
        },
    )

    # All execute nodes → respond
    for node in ["log_node", "edit_node", "search_node", "insights_node", "followup_node"]:
        graph.add_edge(node, "respond")

    # respond → END
    graph.add_edge("respond", END)

    return graph.compile()


# Compiled once at import time — reused across all requests
compiled_graph = build_graph()
