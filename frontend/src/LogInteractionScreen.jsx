import React, { useState, useCallback } from "react";
import InteractionForm from "./InteractionForm";
import ChatPanel from "./ChatPanel";
import RecentLogs from "./RecentLogs";
import "./LogInteractionScreen.css";

const EMPTY_FORM = {
  hcp_name: "",
  channel: "in_person_visit",
  date: "",
  time: "",
  topics_discussed: "",
  sentiment: "",
};

/**
 * LogInteractionScreen
 * ---------------------
 * Single-page layout: one unified form (left) that both the rep and the AI
 * agent write into, an AI chat panel (right, top) and a compact recent-logs
 * list (right, bottom). No duplicate "extracted data" panel, no misplaced
 * secondary CTA - this screen's only job is logging one interaction.
 *
 * Integration points (the three props that connect this to your backend):
 *
 * - onSendChatMessage(text) => Promise<{ reply, tool_calls, interaction }>
 *     Call your existing /chat endpoint here (or dispatch your existing
 *     Redux thunk and return its unwrapped result). Shape expected back:
 *       reply: string                    - the assistant's chat-visible reply
 *       interaction: {...} | null         - the saved/edited record, if any
 *
 * - onSaveInteraction(formState) => Promise<savedInteraction>
 *     Call your existing POST /interactions (or its Redux thunk).
 *
 * - recentLogs: array of { id, hcp_name, date, summary, sentiment }
 *     Pass this from wherever you already fetch the interactions list
 *     (e.g. useSelector(state => state.interactions.items)).
 */
export default function LogInteractionScreen({ onSendChatMessage, onSaveInteraction, recentLogs = [] }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [filledFields, setFilledFields] = useState(new Set());
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const patchForm = useCallback((patch, { fromAgent = false } = {}) => {
    setForm((f) => ({ ...f, ...patch }));
    if (fromAgent) {
      setFilledFields((prev) => new Set([...prev, ...Object.keys(patch)]));
    }
  }, []);

  // Once the rep hand-edits a field the AI filled, drop the "auto-filled"
  // highlight on that one field - it's now the rep's own edit.
  const handleManualChange = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setFilledFields((prev) => {
      const next = new Set(prev);
      Object.keys(patch).forEach((k) => next.delete(k));
      return next;
    });
  };

  const handleSendMessage = async (text) => {
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", content: text }]);
    setSending(true);
    try {
      const { reply, interaction } = await onSendChatMessage(text);

      if (reply) {
        setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: reply }]);
      }

      if (interaction) {
        patchForm(interactionToFormPatch(interaction), { fromAgent: true });
      }
    } catch (err) {
      setMessages((m) => [
        ...m,
        { id: crypto.randomUUID(), role: "assistant", content: "Sorry, I couldn't reach the agent. Please try again." },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.hcp_name.trim()) {
      setSaveError("HCP name is required.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveInteraction(form);
      setForm(EMPTY_FORM);
      setFilledFields(new Set());
    } catch (err) {
      setSaveError(err.message || "Could not save interaction.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lis">
      <header className="lis__header">
        <div className="lis__brand">
          <span className="lis__mark" aria-hidden="true">+</span>
          <div>
            <div className="lis__title-row">
              <span className="lis__title">MedCRM</span>
              <span className="lis__ai-badge">AI</span>
            </div>
            <p className="lis__subtitle">Log a new HCP interaction</p>
          </div>
        </div>
      </header>

      <div className="lis__grid">
        <InteractionForm
          value={form}
          filledFields={filledFields}
          onChange={handleManualChange}
          onSubmit={handleSave}
          saving={saving}
          error={saveError}
        />

        <div className="lis__side">
          <ChatPanel messages={messages} sending={sending} onSend={handleSendMessage} />
          <RecentLogs logs={recentLogs} />
        </div>
      </div>
    </div>
  );
}

/** Maps a backend interaction record onto this form's field names. Adjust
 *  the right-hand-side keys if your API uses different field names. */
function interactionToFormPatch(interaction) {
  const d = interaction.interaction_date ? new Date(interaction.interaction_date) : null;
  const patch = {};
  if (interaction.hcp_name) patch.hcp_name = interaction.hcp_name;
  if (interaction.channel) patch.channel = interaction.channel;
  if (d) {
    patch.date = d.toISOString().slice(0, 10);
    patch.time = d.toISOString().slice(11, 16);
  }
  if (Array.isArray(interaction.topics_discussed)) {
    patch.topics_discussed = interaction.topics_discussed.join(", ");
  } else if (interaction.topics_discussed) {
    patch.topics_discussed = interaction.topics_discussed;
  }
  if (interaction.sentiment && interaction.sentiment !== "unknown") {
    patch.sentiment = interaction.sentiment;
  }
  return patch;
}
