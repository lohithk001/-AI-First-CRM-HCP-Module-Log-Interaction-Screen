import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import InteractionForm from "./InteractionForm";
import ChatPanel from "./ChatPanel";
import { useToast } from "../context/ToastContext";
import { fetchInteractions, setSelectedInteraction, createInteraction, editInteraction, deleteInteraction } from "../features/interactions/interactionsSlice";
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

  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => { dispatch(fetchInteractions()); }, [dispatch]);

  useEffect(() => {
    if (chat.status === "succeeded") dispatch(fetchInteractions());
  }, [chat.status, dispatch]);

  useEffect(() => {
    if (chat.lastExtracted?.interaction_id && items.length > 0) {
      const matched = items.find((item) => item.id === chat.lastExtracted.interaction_id);
      if (matched) {
        dispatch(setSelectedInteraction(matched));
        dispatch(clearLastExtracted());
      }
    }
  }, [chat.lastExtracted, items, dispatch]);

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
  const { addToast } = useToast();

  const handleSaveExtracted = async (data) => {
    if (!data) {
      addToast("No extracted interaction available to log.", "warning");
      return;
    }

    const normalizedHcp = data.hcp_name?.trim();
    const hasValidHcp = Boolean(normalizedHcp && normalizedHcp.toLowerCase() !== "unknown");
    const selectedMatchesHcp = hasValidHcp && selectedInteraction
      ? selectedInteraction.hcp_name?.trim().toLowerCase() === normalizedHcp.toLowerCase()
      : false;

    const isEditHint = chat.lastExtractedTool === "edit_interaction" || chat.lastExtractedTool === "fetch_hcp_insights";

    const existingInteraction = data.interaction_id
      ? items.find((item) => item.id === data.interaction_id)
      : isEditHint && selectedInteraction
        ? selectedInteraction
        : selectedMatchesHcp
          ? selectedInteraction
          : !hasValidHcp && selectedInteraction
            ? selectedInteraction
            : null;

    if (!hasValidHcp && !existingInteraction) {
      addToast("No valid HCP name found and no previous interaction selected.", "warning");
      return;
    }

    const commonPayload = {
      hcp_name: hasValidHcp ? normalizedHcp : existingInteraction?.hcp_name,
      channel: data.channel || existingInteraction?.channel || "in_person_visit",
      interaction_date: data.interaction_date || existingInteraction?.interaction_date || new Date().toISOString(),
      products_discussed: Array.isArray(data.products_discussed)
        ? data.products_discussed
        : data.product
          ? [data.product]
          : existingInteraction?.products_discussed || [],
      topics_discussed: Array.isArray(data.topics_discussed)
        ? data.topics_discussed
        : existingInteraction?.topics_discussed || [],
      samples_distributed: Array.isArray(data.samples_distributed)
        ? data.samples_distributed
        : existingInteraction?.samples_distributed || [],
      raw_notes: data.raw_notes || data.summary || existingInteraction?.raw_notes || "",
      follow_up_required: data.follow_up || existingInteraction?.follow_up_required || false,
      concern: data.concern ?? existingInteraction?.concern ?? "",
    };

    try {
      if (existingInteraction) {
        const updated = await dispatch(editInteraction({ id: existingInteraction.id, updates: commonPayload })).unwrap();
        dispatch(setSelectedInteraction(updated));
        addToast("Extracted interaction updated successfully!", "success");
      } else {
        const created = await dispatch(createInteraction(commonPayload)).unwrap();
        dispatch(setSelectedInteraction(created));
        addToast("Extracted interaction logged successfully!", "success");
      }

      await dispatch(fetchInteractions());
      dispatch(clearLastExtracted());
    } catch (err) {
      addToast("Failed to save extracted interaction: " + (err.message || "unknown error"), "error");
    }
  };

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



        {/* ── Workspace Grid ── */}
        <div className="medcrm-workspace">
          <div className="workspace-row workspace-row--top">
            <div className="workspace-col col-form">
              <div className="col-header">
                <h3>Interaction Details</h3>
                <span className="badge-auto-suggest">⚡ Auto-fill</span>
              </div>
              <div className="col-scroll">
                <InteractionForm onSaved={() => dispatch(fetchInteractions())} />
              </div>
            </div>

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
          </div>

          <div className="workspace-row workspace-row--bottom">
            <div className="workspace-col col-recorded">
              <div className="col-header">
                <h3>Recorded Interaction</h3>
              </div>
              <div className="col-scroll">
                {selectedInteraction ? (
                  <div className="recorded-interaction-card">
                    <div className="recorded-interaction-row">
                      <span>HCP Name</span>
                      <strong>{selectedInteraction.hcp_name || "Unknown"}</strong>
                    </div>
                    <div className="recorded-interaction-row">
                      <span>Type</span>
                      <strong>{channelLabel(selectedInteraction.channel)}</strong>
                    </div>
                    <div className="recorded-interaction-row">
                      <span>Sentiment</span>
                      <strong>{selectedInteraction.sentiment || "Neutral"}</strong>
                    </div>
                    <div className="recorded-interaction-row recorded-interaction-row--full">
                      <span>Notes</span>
                      <p>{selectedInteraction.summary || selectedInteraction.raw_notes || "No notes available."}</p>
                    </div>
                    <div className="recorded-interaction-actions">
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => setActiveLog(selectedInteraction)}
                      >
                        View full record
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="recorded-interaction-empty">
                    <p>No recorded interaction selected yet.</p>
                    <p>Start chatting with AI to log an interaction and it will appear here.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="workspace-col col-logs">
              <div className="col-header">
                <h3>Recent Logs</h3>
              </div>
              <div className="col-scroll">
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
                        onClick={() => {
                          dispatch(setSelectedInteraction(interaction));
                          dispatch(clearLastExtracted());
                          setActiveLog(interaction);
                        }}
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
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

