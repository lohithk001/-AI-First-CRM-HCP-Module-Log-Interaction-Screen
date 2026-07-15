import React from "react";
import "./ModeToggle.css";

export default function ModeToggle({ mode, onChange }) {
  return (
    <div className="mode-toggle" role="tablist" aria-label="Log interaction mode">
      <button
        role="tab"
        aria-selected={mode === "form"}
        className={`mode-toggle__btn ${mode === "form" ? "is-active" : ""}`}
        onClick={() => onChange("form")}
      >
        Structured form
      </button>
      <button
        role="tab"
        aria-selected={mode === "chat"}
        className={`mode-toggle__btn ${mode === "chat" ? "is-active" : ""}`}
        onClick={() => onChange("chat")}
      >
        Chat with agent
      </button>
    </div>
  );
}
