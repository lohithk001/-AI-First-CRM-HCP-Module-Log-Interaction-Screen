import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import InteractionForm from "./InteractionForm";
import ChatPanel from "./ChatPanel";
import AgentLedger from "./AgentLedger";
import { fetchInteractions, setSelectedInteraction } from "../features/interactions/interactionsSlice";
import { clearLastExtracted } from "../features/chat/chatSlice";
import "./LogInteractionScreen.css";

// Generate consistent initials + color from a name
function getAvatarProps(name) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  const initials = parts.length >= 2
    ? parts[0][0].toUpperCase() + parts[parts.length - 1][0].toUpperCase()
    : (parts[0] || "?")[0].toUpperCase();
  const colors = [
    ["#6366f1", "#eef2ff"], ["#0ea5e9", "#e0f2fe"], ["#10b981", "#ecfdf5"],
    ["#f59e0b", "#fef3c7"], ["#8b5cf6", "#f5f3ff"], ["#ef4444", "#fee2e2"],
    ["#06b6d4", "#ecfeff"], ["#ec4899", "#fdf2f8"],
  ];
  let hash = 0;
  for (let i = 0; i < (name || "").length; i++) hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  const [fg, bg] = colors[Math.abs(hash) % colors.length];
  return { initials, fg, bg };
}

function HcpAvatar({ name, size = 56 }) {
  const { initials, fg, bg } = getAvatarProps(name);
  return (
    <div
      className="hcp-avatar-initials"
      style={{
        width: size, height: size, background: bg, color: fg,
        fontSize: size * 0.36, borderRadius: "50%",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontWeight: 800, flexShrink: 0, border: `2px solid ${fg}22`,
        letterSpacing: "-0.02em",
      }}
    >
      {initials}
    </div>
  );
}

function sentimentColor(s) {
  const v = (s || "").toLowerCase();
  if (v === "positive" || v === "very positive" || v === "interested") return "#10b981";
  if (v === "negative" || v === "concerned") return "#ef4444";
  return "#f59e0b";
}

function channelLabel(ch) {
  return { in_person_visit: "In-Person Visit", phone_call: "Phone Call", email: "Email" }[ch] || "Visit";
}

export default function LogInteractionScreen({ onResetClick }) {
  const dispatch = useDispatch();
  const { items, status, selectedInteraction } = useSelector((s) => s.interactions);
  const chat = useSelector((s) => s.chat);

  const [activeMode, setActiveMode] = useState("chat");
  const [rightTab, setRightTab] = useState("preview");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => { dispatch(fetchInteractions()); }, [dispatch]);

  useEffect(() => {
    if (chat.status === "succeeded") dispatch(fetchInteractions());
  }, [chat.status, dispatch]);

  useEffect(() => {
    if (items.length > 0) {
      if (!selectedInteraction) {
        dispatch(setSelectedInteraction(items[0]));
      } else {
        const updated = items.find((i) => i.id === selectedInteraction.id);
        if (updated && JSON.stringify(updated) !== JSON.stringify(selectedInteraction))
          dispatch(setSelectedInteraction(updated));
      }
    }
  }, [items, selectedInteraction, dispatch]);

  const handlePushToForm = (data) => {
    if (!data) return;
    dispatch(setSelectedInteraction({
      id: data.id || null,
      hcp_name: data.hcp_name || "",
      products_discussed: Array.isArray(data.products_discussed)
        ? data.products_discussed : data.product ? [data.product] : [],
      sentiment: data.sentiment || "Neutral",
      concern: data.concern || "",
      follow_up_required: data.follow_up_required !== undefined ? data.follow_up_required : !!data.follow_up,
      raw_notes: data.raw_notes || "",
      summary: data.summary || "",
      channel: data.channel || "in_person_visit",
      interaction_date: data.interaction_date || new Date().toISOString(),
    }));
    dispatch(clearLastExtracted());
    setActiveMode("form");
  };

  const filteredItems = items.filter((item) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      item.hcp_name?.toLowerCase().includes(q) ||
      item.summary?.toLowerCase().includes(q) ||
      item.raw_notes?.toLowerCase().includes(q) ||
      (item.products_discussed || []).some((p) => p.toLowerCase().includes(q))
    );
  });

  const si = selectedInteraction;
  const sentColor = si ? sentimentColor(si.sentiment) : "#f59e0b";

  return (
    <div className="medcrm-container">
      <main className="medcrm-main">

        {/* ── Top Header Bar ── */}
        <header className="medcrm-topbar">
          <div className="topbar-brand">
            <div className="topbar-brand-icon">💙</div>
            <div>
              <h1>MedCRM <span className="brand-ai">AI</span></h1>
              <p>Log &amp; manage HCP interactions</p>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="topbar-search">
              <svg className="search-svg-icon" viewBox="0 0 20 20" fill="none">
                <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.6"/>
                <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
              </svg>
              <input
                type="text"
                placeholder="Search HCPs, interactions..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="topbar-icon-group">
              <button type="button" className="topbar-icon-btn" title="Notifications">
                <svg viewBox="0 0 20 20" fill="none">
                  <path d="M10 2a6 6 0 00-6 6v2.5L2.5 13h15L16 10.5V8a6 6 0 00-6-6z" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M8 16a2 2 0 004 0" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
                {items.filter(i => i.follow_up_required).length > 0 && (
                  <span className="icon-badge">{items.filter(i => i.follow_up_required).length}</span>
                )}
              </button>

              <button type="button" className="topbar-icon-btn topbar-icon-btn--danger" onClick={onResetClick} title="Reset Database">
                <svg viewBox="0 0 20 20" fill="none">
                  <path d="M9 2L2 7l7 5 7-5-7-5z" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M2 13l7 5 7-5" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
              </button>
            </div>
          </div>
        </header>



        {/* ── Mode Toggle ── */}
        <div className="medcrm-mode-toggle-bar">
          <div className="mode-toggle-tabs">
            <button
              type="button"
              className={`mode-tab-btn ${activeMode === "form" ? "is-active" : ""}`}
              onClick={() => setActiveMode("form")}
            >
              <svg viewBox="0 0 16 16" fill="none" className="mode-icon">
                <rect x="2" y="2" width="12" height="2" rx="1" fill="currentColor"/>
                <rect x="2" y="7" width="8" height="2" rx="1" fill="currentColor"/>
                <rect x="2" y="12" width="10" height="2" rx="1" fill="currentColor"/>
              </svg>
              Form Mode
            </button>
            <button
              type="button"
              className={`mode-tab-btn ${activeMode === "chat" ? "is-active" : ""}`}
              onClick={() => setActiveMode("chat")}
            >
              <svg viewBox="0 0 16 16" fill="none" className="mode-icon">
                <path d="M2 3h12a1 1 0 011 1v6a1 1 0 01-1 1H5l-3 3V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.4"/>
              </svg>
              AI Chat Mode
            </button>
          </div>
          <span className="mode-toggle-hint">
            {activeMode === "chat" ? "💡 Describe your visit naturally — AI handles the rest" : "📝 Fill in structured fields manually"}
          </span>
        </div>

        {/* ── Workspace Grid ── */}
        <div className="medcrm-workspace">
          {activeMode === "form" && (
            <div className="workspace-col col-form">
              <div className="col-header">
                <h3>Interaction Details</h3>
                <span className="badge-auto-suggest">⚡ Auto-fill</span>
              </div>
              <div className="col-scroll">
                <InteractionForm onSaved={() => dispatch(fetchInteractions())} />
              </div>
            </div>
          )}

          {activeMode === "chat" && (
            <div className="workspace-col col-chat">
              <div className="col-header col-header--chat">
                <div className="col-header-title-wrapper">
                  <h3>AI Chat – Log Interaction</h3>
                  <p className="col-header-subtitle">Describe your visit naturally. AI will capture the details.</p>
                </div>
                <span className="badge-ai-online">AI Online</span>
              </div>
              <div className="col-scroll" style={{ padding: 0 }}>
                <ChatPanel />
              </div>
            </div>
          )}

          {/* Right Panel */}
          <div className="workspace-col col-preview">
            <div className="col-header col-header--tabs">
              <button
                type="button"
                className={`right-tab-btn ${rightTab === "preview" ? "is-active" : ""}`}
                onClick={() => setRightTab("preview")}
              >
                <svg className="tab-header-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" style={{ width: 15, height: 15, marginRight: 6 }}>
                  <rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 8h8M21 16h1M2 16h1"/>
                </svg>
                Extracted Data
              </button>
              <button
                type="button"
                className={`right-tab-btn ${rightTab === "logs" ? "is-active" : ""}`}
                onClick={() => setRightTab("logs")}
              >
                📂 Recent Logs ({items.length})
              </button>
            </div>
            
            <div className="col-scroll col-scroll--preview">
              {rightTab === "preview" ? (
                <>
                  <ExtractedDataPreview
                    interaction={chat.lastExtracted || si || items[0]}
                    onEditClick={() => handlePushToForm(chat.lastExtracted || si || items[0])}
                  />
                  <div className="preview-ledger-wrapper">
                    <AgentLedger />
                  </div>
                </>
              ) : (
                <div className="recent-logs-tab-content">
                  <div className="tab-logs-list">
                    {status === "loading" && items.length === 0 && (
                      <div className="logs-loading">
                        <div className="loading-shimmer" />
                        <div className="loading-shimmer" />
                        <div className="loading-shimmer" />
                      </div>
                    )}
                    {status === "succeeded" && filteredItems.length === 0 && (
                      <div className="logs-empty-state">
                        <p className="logs-empty-icon">📭</p>
                        <p className="logs-empty-text">No interactions yet. Start a chat to log your first one.</p>
                      </div>
                    )}
                    {filteredItems.map((interaction) => {
                      const isSelected = si?.id === interaction.id;
                      const dateObj = new Date(interaction.interaction_date);
                      const dateStr = isNaN(dateObj.getTime()) ? ""
                        : dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" });
                      const sc = sentimentColor(interaction.sentiment);

                      return (
                        <div
                          key={interaction.id}
                          className={`tab-log-card ${isSelected ? "is-selected" : ""}`}
                          onClick={() => { dispatch(setSelectedInteraction(interaction)); dispatch(clearLastExtracted()); }}
                        >
                          <div className="tab-log-card-header">
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <HcpAvatar name={interaction.hcp_name} size={28} />
                              <span className="tab-log-hcp">{interaction.hcp_name}</span>
                            </div>
                            <span className="tab-log-date">{dateStr}</span>
                          </div>
                          <p className="tab-log-snippet">{interaction.summary || interaction.raw_notes || ""}</p>
                          <div className="tab-log-footer">
                            <span className="tab-sentiment-dot" style={{ background: sc, color: sc }}>●</span>
                            <span className="tab-sentiment-label" style={{ color: sc }}>{interaction.sentiment || "Neutral"}</span>
                            {interaction.follow_up_required && <span className="tab-flag-pill tab-flag-pill--followup">⏰ Follow-up</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ── */}
        <footer className="medcrm-footer">
          <div className="footer-status">
            {status === "loading" && <span className="footer-loading">Syncing…</span>}
            {status === "succeeded" && items.length > 0 && (
              <span className="footer-count">{items.length} interaction{items.length !== 1 ? "s" : ""} logged</span>
            )}
          </div>
          <button
            type="button"
            className="btn-footer btn-footer--primary"
            onClick={() => { dispatch(setSelectedInteraction(null)); dispatch(clearLastExtracted()); setActiveMode("form"); }}
          >
            ＋ Log New Interaction
          </button>
        </footer>
      </main>
    </div>
  );
}

// ── Extracted Data Preview ──
function ExtractedDataPreview({ interaction, onEditClick }) {
  if (!interaction) {
    return (
      <div className="preview-empty-state">
        <div className="preview-empty-icon">🤖</div>
        <p>Chat with the AI to log an interaction — extracted data will appear here in real time.</p>
      </div>
    );
  }

  const products = interaction.products_discussed || [];
  const dateObj = new Date(interaction.interaction_date);
  const formattedDate = isNaN(dateObj.getTime()) ? "—"
    : dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const formattedTime = isNaN(dateObj.getTime()) ? "" : dateObj.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  const sc = sentimentColor(interaction.sentiment);

  const specialty = interaction.hcp?.specialty || "Cardiologist";
  const institution = interaction.hcp?.institution || "Apollo Hospital";

  return (
    <div className="preview-table-container">
      <table className="preview-data-table">
        <tbody>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                HCP Name
              </div>
            </td>
            <td><strong>{interaction.hcp_name || "—"}</strong></td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
                Specialty
              </div>
            </td>
            <td>{specialty}</td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><line x1="9" y1="22" x2="9" y2="16"/><line x1="15" y1="22" x2="15" y2="16"/><line x1="9" y1="16" x2="15" y2="16"/><path d="M8 6h2v2H8V6zm4 0h2v2h-2V6zm-4 4h2v2H8v-2zm4 0h2v2h-2v-2z"/></svg>
                Institution
              </div>
            </td>
            <td>{institution}</td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                Product Discussed
              </div>
            </td>
            <td>
              <div className="preview-tag-grid">
                {products.map((p, i) => <span key={i} className="preview-tag">{p}</span>)}
                {products.length === 0 && <span className="preview-tag-empty">None recorded</span>}
              </div>
            </td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
                Sentiment
              </div>
            </td>
            <td>
              <span className="preview-sentiment-pill-dot" style={{ background: sc }} />
              <span className="preview-sentiment-pill-text" style={{ color: sc }}>
                {sc === "#10b981" ? "Positive" : sc === "#ef4444" ? "Concerned" : "Neutral"}
                {interaction.sentiment && ` · ${interaction.sentiment}`}
              </span>
            </td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                Key Takeaway
              </div>
            </td>
            <td>{interaction.summary || interaction.raw_notes || "—"}</td>
          </tr>
          <tr>
            <td>
              <div className="preview-row-label">
                <svg className="preview-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                Date & Time
              </div>
            </td>
            <td>
              {formattedDate} {formattedTime && `• ${formattedTime}`}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Sparkle AI Summary card at the bottom */}
      <div className="preview-summary-card">
        <div className="summary-card-header">
          <svg className="sparkle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ width: 14, height: 14 }}>
            <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m11.314 11.314l.707-.707M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z" fill="currentColor"/>
          </svg>
          <h4>AI Summary</h4>
        </div>
        <p>
          {interaction.summary || interaction.raw_notes || "AI Summary will appear here after analyzing the visit conversation notes."}
        </p>
      </div>

      <button type="button" className="btn-push-form" onClick={onEditClick}>
        🔄 Push to Form
      </button>
    </div>
  );
}
