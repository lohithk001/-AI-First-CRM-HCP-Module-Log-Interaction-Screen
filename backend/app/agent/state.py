from typing import Annotated, TypedDict
from langgraph.graph.message import add_messages


class AgentState(TypedDict):
    """
    State threaded through every node of the LangGraph agent.

    Assessment graph flow:
        START → detect_intent → route_tool → execute → respond → END

    Fields:
        messages    : Full conversation history (human + AI messages)
        intent      : Classified intent string from detect_intent node
        tool_result : Raw string output from the executed tool node
        extracted   : Optional JSON dict extracted from the tool result
                      (used by /chat to populate the preview panel)
    """

    messages: Annotated[list, add_messages]
    intent: str
    tool_result: str
    extracted: dict
