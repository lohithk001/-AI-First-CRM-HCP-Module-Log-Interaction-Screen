import React, { useState, useRef, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { sendChatMessage } from "../features/chat/chatSlice";
import { fetchInteractions } from "../features/interactions/interactionsSlice";
import { useToast } from "../context/ToastContext";
import "./ChatPanel.css";

// Helper to render basic markdown formatting
const renderMessageContent = (content) => {
  if (!content) return "";
  
  // Replace **text** with <strong>text</strong> and *text* with <em>text</em>
  let html = content
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>");
    
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
};

export default function ChatPanel() {
  const dispatch = useDispatch();
  const { addToast } = useToast();
  const { messages, status } = useSelector((s) => s.chat);
  const [draft, setDraft] = useState("");
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const handleSend = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || status === "loading") return;
    setDraft("");
    try {
      const response = await dispatch(sendChatMessage(text)).unwrap();
      const hasDbModifyingTool = response.tool_calls?.some((tc) =>
        ["log_interaction", "edit_interaction"].includes(tc.name)
      );
      if (hasDbModifyingTool) {
        dispatch(fetchInteractions());
        // Custom Toasts for AI actions
        if (response.tool_calls.some((tc) => tc.name === "log_interaction")) {
          addToast("AI logged a new interaction successfully!", "success");
        } else if (response.tool_calls.some((tc) => tc.name === "edit_interaction")) {
          addToast("AI updated the interaction successfully!", "success");
        }
      }
    } catch (err) {
      addToast("Failed to process message: " + err.message, "error");
    }
  };

  const handleKeyDown = (e) => {
    // Submit on Enter (without Shift)
    if (e.key === "Enter" && !e.shiftKey) {
      handleSend(e);
    }
  };

  const renderChannelLabel = (channel) => {
    return {
      in_person_visit: "In-Person Visit",
      phone_call: "Phone Call",
      email: "Email",
    }[channel] || "Visit";
  };

  const renderExtractedDataBlock = (extracted) => {
    if (!extracted) return null;

    const products = Array.isArray(extracted.products_discussed)
      ? extracted.products_discussed
      : extracted.product ? [extracted.product] : [];

    return (
      <div className="chat-extracted-block">
        <div className="chat-extracted-header">Extracted interaction data</div>
        <div className="chat-extracted-row"><span>HCP:</span> {extracted.hcp_name || "Unknown"}</div>
        <div className="chat-extracted-row"><span>Type:</span> {renderChannelLabel(extracted.channel)}</div>
        <div className="chat-extracted-row"><span>Sentiment:</span> {extracted.sentiment || "Neutral"}</div>
        <div className="chat-extracted-row"><span>Products:</span> {products.length ? products.join(", ") : "None"}</div>
        <div className="chat-extracted-row chat-extracted-row--notes"><span>Notes:</span> {extracted.summary || extracted.raw_notes || "No notes yet."}</div>
      </div>
    );
  };

  // Helper to classify tone of assistant replies
  const getAssistantStatus = (content) => {
    const c = content.toLowerCase();
    if (
      c.includes("successfully") ||
      c.includes("logged") ||
      c.includes("saved") ||
      c.includes("updated") ||
      c.includes("deleted") ||
      c.includes("scheduled")
    ) {
      return "success";
    }
    if (
      c.includes("failed") ||
      c.includes("error") ||
      c.includes("flagged") ||
      c.includes("violation") ||
      c.includes("issue")
    ) {
      return "danger";
    }
    return "neutral";
  };

  return (
    <div className="chat-panel">
      {/* Chat scroll content */}
      <div className="chat-panel__scroll" ref={scrollRef}>
        {/* Welcome message bubble */}
        <div className="chat-message-row chat-message-row--assistant">
          <div className="message-avatar message-avatar--assistant">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="avatar-heart-svg">
              <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" fill="currentColor"/>
            </svg>
          </div>
          <div className="chat-bubble chat-bubble--assistant-hint">
            <div className="bubble-body">
              Logged interactions are displayed on the sidebar feed. Ask the copilot to log details (e.g., <em>"Met Dr. Watson today for discussing Cardovex efficiency"</em>), modify logs, fetch insights, or check compliance.
            </div>
          </div>
        </div>

        {messages.map((m) => {
          const isUser = m.role === "user";
          let bubbleClass = `chat-bubble--${m.role}`;
          let statusType = "neutral";
          
          if (m.role === "assistant") {
            statusType = getAssistantStatus(m.content);
            bubbleClass = `chat-bubble--assistant-${statusType}`;
          }

          // Get clean current time for presentation
          const timeStr = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

          return (
            <div key={m.id} className={`chat-message-row ${isUser ? "chat-message-row--user" : "chat-message-row--assistant"}`}>
              {!isUser && (
                <div className="message-avatar message-avatar--assistant">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="avatar-heart-svg">
                    <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" fill="currentColor"/>
                  </svg>
                </div>
              )}
              
              <div className={`chat-bubble ${bubbleClass}`}>
                <div className="bubble-body">
                  {renderMessageContent(m.content)}
                </div>
                {m.extractedData && renderExtractedDataBlock(m.extractedData)}
                <div className="chat-bubble-footer-meta">
                  <span className="bubble-time">{timeStr}</span>
                  {isUser && <span className="bubble-status-checks">✓✓</span>}
                </div>
              </div>

              {isUser && (
                <div className="message-avatar message-avatar--user">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="avatar-user-svg">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                  </svg>
                </div>
              )}
            </div>
          );
        })}

        {status === "loading" && (
          <div className="chat-message-row chat-message-row--assistant">
            <div className="message-avatar message-avatar--assistant">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="avatar-heart-svg">
                <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" fill="currentColor"/>
              </svg>
            </div>
            <div className="chat-bubble chat-bubble--assistant-neutral chat-bubble--typing">
              <span className="dot" />
              <span className="dot" />
              <span className="dot" />
            </div>
          </div>
        )}
      </div>

      {/* Chat composer input styled like the mockup image */}
      <form className="chat-panel__composer" onSubmit={handleSend}>
        <div className="composer-input-wrapper">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type your message..."
            disabled={status === "loading"}
          />
          <div className="composer-right-actions">
            <button type="button" className="composer-mic-toggle-btn" title="Dictate / Speak">
              🎙️
            </button>
            <button
              type="submit"
              className="composer-send-btn"
              disabled={status === "loading" || !draft.trim()}
              title="Send message"
            >
              ✈️
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
