import React from "react";
import { useSelector } from "react-redux";
import "./AgentLedger.css";

const TOOL_LABELS = {
  log_interaction: "LOG INTERACTION",
  edit_interaction: "EDIT INTERACTION",
  fetch_hcp_insights: "FETCH HCP INSIGHTS",
  suggest_next_action: "SUGGEST NEXT ACTION",
  generate_summary: "GENERATE SUMMARY",
};

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatArgs(args) {
  if (!args) return "";
  const entries = Object.entries(args);
  if (entries.length === 0) return "";
  return entries.map(([k, v]) => `${k}=${typeof v === "string" ? v.slice(0, 40) : JSON.stringify(v)}`).join(" · ");
}

export default function AgentLedger() {
  const ledger = useSelector((s) => s.chat.ledger);

  return (
    <aside className="ledger">
      <div className="ledger__perforation" aria-hidden="true" />
      <h3 className="ledger__title">Agent activity</h3>
      <p className="ledger__subtitle">Tool calls the LangGraph agent has fired this session</p>

      {ledger.length === 0 ? (
        <p className="ledger__empty">Nothing logged yet - start chatting to see the agent work.</p>
      ) : (
        <ol className="ledger__list">
          {ledger.map((entry) => (
            <li key={entry.id} className="ledger__entry">
              <div className="ledger__entry-head">
                <span className="ledger__check">✓</span>
                <span className="mono ledger__name">{TOOL_LABELS[entry.name] || entry.name}</span>
                <span className="mono ledger__time">{formatTime(entry.ts)}</span>
              </div>
              {formatArgs(entry.args) && (
                <div className="mono ledger__args">{formatArgs(entry.args)}</div>
              )}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
