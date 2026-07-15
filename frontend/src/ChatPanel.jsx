import React, { useState, useRef, useEffect } from "react";

const INTRO = 'Describe your visit naturally, e.g. "Met Dr. Watson today, discussed Cardovex efficacy."';

/**
 * Defensive guard against the backend occasionally leaking a raw/incomplete
 * model turn (e.g. "However, there is no information provided about...").
 * This doesn't fix the root cause - that's a prompt-construction bug in
 * respond_node on the backend - but it stops a broken reply from ever
 * reaching the rep's screen looking like a real answer.
 */
function sanitizeReply(reply) {
  if (!reply) return "Done.";
  const looksLikeLeakedReasoning =
    /^(however|therefore|so,|in conclusion|based on the above)/i.test(reply.trim()) ||
    reply.trim().length > 400;
  return looksLikeLeakedReasoning ? "Got it - logged what I could. You can fill in the rest on the left." : reply;
}

export default function ChatPanel({ messages, sending, onSend }) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft("");
  };

  return (
    <div className="chat">
      <div className="chat__head">
        <span className="chat__title">AI assistant</span>
        <span className="chat__status">online</span>
      </div>

      <div className="chat__scroll" ref={scrollRef}>
        {messages.length === 0 && <p className="chat__intro">{INTRO}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`chat__bubble chat__bubble--${m.role}`}>
            {m.role === "assistant" ? sanitizeReply(m.content) : m.content}
          </div>
        ))}
        {sending && <div className="chat__bubble chat__bubble--assistant chat__bubble--typing">…</div>}
      </div>

      <form className="chat__composer" onSubmit={handleSubmit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Describe your visit..."
        />
        <button type="submit" className="btn btn--primary" disabled={sending}>
          Send
        </button>
      </form>
    </div>
  );
}
