"""
Conversational endpoint for the Log Interaction Screen's chat mode.

Each `session_id` keeps its own running message history in memory so the
agent has context across turns. The new graph architecture uses explicit
intent detection + routing, so the response is always in the final
AIMessage and structured data is in state["extracted"].
"""

import json
import logging

from fastapi import APIRouter, HTTPException
from langchain_core.messages import HumanMessage, AIMessage

from app.agent.graph import compiled_graph
from app.schemas import ChatRequest, ChatResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/chat", tags=["chat"])

# session_id -> list[BaseMessage]
_SESSIONS: dict[str, list] = {}

# Human-readable rate-limit reply
_RATE_LIMIT_REPLY = (
    "⚠️ The AI model has hit its daily token limit (Groq free tier). "
    "Please wait ~20 minutes and try again. "
    "Your existing logged interactions are unaffected."
)


@router.post("", response_model=ChatResponse)
def chat(payload: ChatRequest):
    history = _SESSIONS.get(payload.session_id, [])
    history = history + [HumanMessage(content=payload.message)]

    try:
        result = compiled_graph.invoke({
            "messages": history,
            "intent": "",
            "tool_result": "",
            "extracted": {},
        })
    except Exception as exc:
        exc_str = str(exc)

        # Groq 429 — daily/minute token quota exhausted
        if "rate_limit_exceeded" in exc_str or "429" in exc_str or "RateLimitError" in type(exc).__name__:
            logger.warning("Groq rate limit hit: %s", exc_str[:200])
            return ChatResponse(
                reply=_RATE_LIMIT_REPLY,
                tool_calls=[],
                extracted_data=None,
            )

        logger.exception("Unexpected error in /chat")
        raise HTTPException(status_code=500, detail="Agent encountered an unexpected error. Please try again.")

    # Persist updated history (only human + AI messages, not internal state)
    updated_messages = result.get("messages", history)
    _SESSIONS[payload.session_id] = updated_messages

    # Extract the final AI reply
    final_reply = ""
    for m in reversed(updated_messages):
        if isinstance(m, AIMessage) and m.content:
            final_reply = m.content
            break

    # The intent and tool used — shown in the agent ledger
    intent = result.get("intent", "")
    tool_name_map = {
        "log_interaction":  "log_interaction",
        "edit_interaction": "edit_interaction",
        "search_hcp":       "fetch_hcp_insights",
        "generate_insights":"generate_summary",
        "schedule_followup":"suggest_next_action",
    }
    tool_calls = []
    if intent:
        tool_calls = [{"name": tool_name_map.get(intent, intent), "args": {}}]

    # Structured extracted data for the preview panel
    extracted_data = result.get("extracted") or None
    if isinstance(extracted_data, dict) and not extracted_data:
        extracted_data = None

    return ChatResponse(
        reply=final_reply,
        tool_calls=tool_calls,
        extracted_data=extracted_data,
    )


@router.get("/{session_id}/history")
def get_history(session_id: str):
    history = _SESSIONS.get(session_id, [])
    out = []
    for m in history:
        if isinstance(m, HumanMessage):
            out.append({"role": "user", "content": m.content})
        elif isinstance(m, AIMessage) and m.content:
            out.append({"role": "assistant", "content": m.content})
    return {"session_id": session_id, "history": out}


@router.delete("/{session_id}")
def clear_history(session_id: str):
    _SESSIONS.pop(session_id, None)
    return {"cleared": True}
