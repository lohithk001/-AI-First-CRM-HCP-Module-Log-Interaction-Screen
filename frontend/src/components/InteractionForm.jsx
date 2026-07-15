import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  createInteraction,
  editInteraction,
  deleteInteraction,
  setSelectedInteraction,
} from "../features/interactions/interactionsSlice";
import ConfirmModal from "./ConfirmModal";
import { useToast } from "../context/ToastContext";
import "./InteractionForm.css";

const CHANNELS = [
  { value: "in_person_visit", label: "In-Person Visit" },
  { value: "phone_call", label: "Phone Call" },
  { value: "video_call", label: "Video Call" },
  { value: "email", label: "Email" },
  { value: "conference_booth", label: "Conference Booth" },
  { value: "other", label: "Other" },
];

const emptyForm = {
  hcp_name: "",
  channel: "in_person_visit",
  date: "",
  time: "",
  attendees: "",
  topics_discussed: "",
  materials_shared: [],
  samples_distributed: [],
  sentiment: "Neutral",
  concern: "",
  outcomes: "",
  notes: "",
  follow_up_required: false,
};

function parseHcpName(interaction) {
  const raw = interaction.raw_notes || interaction.summary || "";
  const match =
    raw.match(/(Dr\.\s+[A-Z][a-zA-Z]+(\s+[A-Z][a-zA-Z]+)?)/) ||
    raw.match(/(Dr\s+[A-Z][a-zA-Z]+(\s+[A-Z][a-zA-Z]+)?)/);
  if (match) return match[1];
  const withMatch = raw.match(/with\s+([A-Z][a-zA-Z]+\s+[A-Z][a-zA-Z]+)/);
  if (withMatch) return withMatch[1];
  return "";
}

function parseRawNotes(raw) {
  let attendees = "";
  let outcomes = "";
  let notes = raw || "";

  if (raw && raw.startsWith("Attendees:")) {
    const parts = raw.split("\n\n");
    for (const part of parts) {
      if (part.startsWith("Attendees:")) {
        attendees = part.replace("Attendees:", "").trim();
      } else if (part.startsWith("Outcomes:")) {
        outcomes = part.replace("Outcomes:", "").trim();
      } else if (part.startsWith("Notes:")) {
        notes = part.replace("Notes:", "").trim();
      }
    }
  }
  return { attendees, outcomes, notes };
}

export default function InteractionForm({ onSaved }) {
  const dispatch = useDispatch();
  const selectedInteraction = useSelector((s) => s.interactions.selectedInteraction);

  // Form state
  const [form, setForm] = useState({
    ...emptyForm,
    date: new Date().toISOString().split("T")[0],
    time: new Date().toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const { addToast } = useToast();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Materials Shared
  const [showMaterialInput, setShowMaterialInput] = useState(false);
  const [newMaterial, setNewMaterial] = useState("");

  // Samples Distributed
  const [showSampleInput, setShowSampleInput] = useState(false);
  const [newSampleProduct, setNewSampleProduct] = useState("");
  const [newSampleQty, setNewSampleQty] = useState(1);

  // Sync form when a selected interaction changes
  useEffect(() => {
    if (selectedInteraction) {
      const hcpName = selectedInteraction.hcp_name || parseHcpName(selectedInteraction);
      const { attendees, outcomes, notes } = parseRawNotes(selectedInteraction.raw_notes);

      let dateStr = "";
      let timeStr = "";
      if (selectedInteraction.interaction_date) {
        const d = new Date(selectedInteraction.interaction_date);
        if (!isNaN(d.getTime())) {
          dateStr = d.toISOString().split("T")[0];
          timeStr = d.toTimeString().slice(0, 5);
        }
      }

      setForm({
        hcp_name: hcpName,
        channel: selectedInteraction.channel || "in_person_visit",
        date: dateStr,
        time: timeStr,
        attendees,
        topics_discussed:
          Array.isArray(selectedInteraction.topics_discussed)
            ? selectedInteraction.topics_discussed.join(", ")
            : selectedInteraction.topics_discussed || "",
        materials_shared: selectedInteraction.products_discussed || [],
        samples_distributed: selectedInteraction.samples_distributed || [],
        sentiment: selectedInteraction.sentiment || "Neutral",
        concern: selectedInteraction.concern || "",
        outcomes,
        notes,
        follow_up_required: selectedInteraction.follow_up_required || false,
      });
    } else {
      setForm({
        ...emptyForm,
        date: new Date().toISOString().split("T")[0],
        time: new Date().toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      });
    }
  }, [selectedInteraction]);

  const update = (patch) => setForm((f) => ({ ...f, ...patch }));

  // ── Material handlers ──────────────────────────────────
  const handleAddMaterial = (e) => {
    e.preventDefault();
    if (!newMaterial.trim()) return;
    update({ materials_shared: [...form.materials_shared, newMaterial.trim()] });
    setNewMaterial("");
    setShowMaterialInput(false);
  };
  const handleRemoveMaterial = (idx) =>
    update({ materials_shared: form.materials_shared.filter((_, i) => i !== idx) });

  // ── Sample handlers ────────────────────────────────────
  const handleAddSample = (e) => {
    e.preventDefault();
    if (!newSampleProduct.trim()) return;
    update({
      samples_distributed: [
        ...form.samples_distributed,
        { product: newSampleProduct.trim(), qty: Number(newSampleQty) || 1 },
      ],
    });
    setNewSampleProduct("");
    setNewSampleQty(1);
    setShowSampleInput(false);
  };
  const handleRemoveSample = (idx) =>
    update({ samples_distributed: form.samples_distributed.filter((_, i) => i !== idx) });

  // ── Submit ─────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.hcp_name.trim()) {
      setError("HCP name is required.");
      return;
    }
    setSaving(true);
    setError(null);

    const formattedRawNotes = `Attendees: ${form.attendees.trim()}\n\nOutcomes: ${form.outcomes.trim()}\n\nNotes: ${form.notes.trim()}`;

    let isoDateTime = null;
    if (form.date) {
      isoDateTime = `${form.date}T${form.time || "12:00"}:00`;
    }

    const payload = {
      hcp_name: form.hcp_name.trim(),
      channel: form.channel,
      interaction_date: isoDateTime,
      products_discussed: form.materials_shared,
      topics_discussed: form.topics_discussed
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      samples_distributed: form.samples_distributed,
      raw_notes: formattedRawNotes,
      follow_up_required: form.follow_up_required,
      concern: form.concern,
    };

    try {
      if (selectedInteraction) {
        await dispatch(
          editInteraction({ id: selectedInteraction.id, updates: { ...payload, sentiment: form.sentiment } })
        ).unwrap();
        addToast("Interaction updated successfully!", "success");
      } else {
        const created = await dispatch(createInteraction(payload)).unwrap();
        if (form.sentiment !== "Neutral") {
          await dispatch(
            editInteraction({ id: created.id, updates: { sentiment: form.sentiment } })
          ).unwrap();
        }
        addToast("Interaction logged successfully!", "success");
        dispatch(setSelectedInteraction(null));
      }
      onSaved?.();
    } catch (err) {
      setError(err.message || "Could not save interaction.");
      addToast("Failed to save: " + (err.message || "unknown error"), "error");
    } finally {
      setSaving(false);
    }
  };

  // ── Delete ─────────────────────────────────────────────
  const handleDelete = async () => {
    if (!selectedInteraction) return;
    setIsDeleteModalOpen(false);
    setSaving(true);
    setError(null);
    try {
      await dispatch(deleteInteraction(selectedInteraction.id)).unwrap();
      dispatch(setSelectedInteraction(null));
      onSaved?.();
      addToast("Interaction deleted.", "success");
    } catch (err) {
      setError(err.message || "Failed to delete.");
      addToast("Delete failed: " + (err.message || "unknown error"), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form className="log-form" onSubmit={handleSubmit}>
        {/* ── SECTION: Interaction Details ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Interaction Details</legend>

          <div className="form-grid">
            <label className="field field--two-thirds">
              <span className="field__label">
                HCP Name <span className="field__required">*</span>
              </span>
              <input
                value={form.hcp_name}
                onChange={(e) => update({ hcp_name: e.target.value })}
                placeholder="Search or enter HCP name..."
                required
              />
            </label>

            <label className="field field--one-third">
              <span className="field__label">Type</span>
              <select value={form.channel} onChange={(e) => update({ channel: e.target.value })}>
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-grid">
            <label className="field field--half">
              <span className="field__label">
                Date <span className="field__required">*</span>
              </span>
              <input
                type="date"
                value={form.date}
                onChange={(e) => update({ date: e.target.value })}
                required
              />
            </label>

            <label className="field field--half">
              <span className="field__label">Time</span>
              <input
                type="time"
                value={form.time}
                onChange={(e) => update({ time: e.target.value })}
              />
            </label>
          </div>

          <label className="field field--full">
            <span className="field__label">Attendees</span>
            <input
              value={form.attendees}
              onChange={(e) => update({ attendees: e.target.value })}
              placeholder="Enter names or roles..."
            />
          </label>
        </fieldset>

        {/* ── SECTION: Discussion Topics ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Topics Discussed</legend>
          <label className="field field--full">
            <textarea
              rows={3}
              value={form.topics_discussed}
              onChange={(e) => update({ topics_discussed: e.target.value })}
              placeholder="Enter key discussion topics (comma separated)..."
            />
          </label>
        </fieldset>

        {/* ── SECTION: Materials Shared ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Materials Shared</legend>
          <div className="materials-list-box">
            {form.materials_shared.length === 0 ? (
              <span className="empty-text-info">No materials added.</span>
            ) : (
              <div className="form-chips-container">
                {form.materials_shared.map((m, i) => (
                  <span key={i} className="form-chip">
                    {m}
                    <button type="button" className="form-chip__remove" onClick={() => handleRemoveMaterial(i)}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {showMaterialInput ? (
              <div className="inline-add-row">
                <input
                  type="text"
                  value={newMaterial}
                  onChange={(e) => setNewMaterial(e.target.value)}
                  placeholder="Material name..."
                  autoFocus
                />
                <button type="button" className="btn btn--primary btn--xs" onClick={handleAddMaterial}>
                  Add
                </button>
                <button type="button" className="btn btn--ghost btn--xs" onClick={() => setShowMaterialInput(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="sub-section-actions">
                <button type="button" className="btn-search-add" onClick={() => setShowMaterialInput(true)}>
                  + Add Material
                </button>
              </div>
            )}
          </div>
        </fieldset>

        {/* ── SECTION: Samples Distributed ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Samples Distributed</legend>
          <div className="materials-list-box">
            {form.samples_distributed.length === 0 ? (
              <span className="empty-text-info">No samples added.</span>
            ) : (
              <div className="form-chips-container">
                {form.samples_distributed.map((s, i) => (
                  <span key={i} className="form-chip form-chip--sample">
                    {s.product} × {s.qty}
                    <button type="button" className="form-chip__remove" onClick={() => handleRemoveSample(i)}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {showSampleInput ? (
              <div className="inline-add-row inline-add-row--sample">
                <input
                  type="text"
                  value={newSampleProduct}
                  onChange={(e) => setNewSampleProduct(e.target.value)}
                  placeholder="Product name..."
                  autoFocus
                />
                <input
                  type="number"
                  min="1"
                  value={newSampleQty}
                  onChange={(e) => setNewSampleQty(e.target.value)}
                  placeholder="Qty"
                  className="qty-input"
                />
                <button type="button" className="btn btn--primary btn--xs" onClick={handleAddSample}>
                  Add
                </button>
                <button type="button" className="btn btn--ghost btn--xs" onClick={() => setShowSampleInput(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="sub-section-actions">
                <button type="button" className="btn-search-add" onClick={() => setShowSampleInput(true)}>
                  + Add Sample
                </button>
              </div>
            )}
          </div>
        </fieldset>

        {/* ── SECTION: Key Notes ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Key Notes & Outcomes</legend>
          <label className="field field--full">
            <span className="field__label">
              Meeting Notes <span className="field__required">*</span>
            </span>
            <textarea
              rows={4}
              value={form.notes}
              onChange={(e) => update({ notes: e.target.value })}
              placeholder="Detailed meeting notes..."
            />
          </label>
          <label className="field field--full" style={{ marginTop: "12px" }}>
            <span className="field__label">Key Outcomes</span>
            <textarea
              rows={2}
              value={form.outcomes}
              onChange={(e) => update({ outcomes: e.target.value })}
              placeholder="Key outcomes or agreements reached..."
            />
          </label>
        </fieldset>

        {/* ── SECTION: Sentiment & Follow-up ── */}
        <fieldset className="form-section">
          <legend className="form-section__title">Sentiment & Follow-up</legend>

          <div className="form-grid">
            <label className="field">
              <span className="field__label">Observed Sentiment</span>
              <select value={form.sentiment} onChange={(e) => update({ sentiment: e.target.value })}>
                <option value="Positive">😊 Positive</option>
                <option value="Neutral">😐 Neutral</option>
                <option value="Concerned">😟 Concerned</option>
                <option value="Negative">😡 Negative</option>
              </select>
            </label>

            <label className="field">
              <span className="field__label">Next Step / Concern</span>
              <input
                type="text"
                value={form.concern}
                onChange={(e) => update({ concern: e.target.value })}
                placeholder="e.g. share pricing details..."
              />
            </label>
          </div>

          <label className="field field--check" style={{ marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={form.follow_up_required}
              onChange={(e) => update({ follow_up_required: e.target.checked })}
            />
            <span>Needs follow-up action</span>
          </label>
        </fieldset>

        {error && <p className="log-form__error">{error}</p>}

        {/* ── ACTION BUTTONS ── */}
        <div className="log-form__actions">
          {selectedInteraction && (
            <>
              <button
                type="button"
                className="btn btn--ghost"
                style={{ marginRight: "auto" }}
                onClick={() => dispatch(setSelectedInteraction(null))}
              >
                ＋ New Interaction
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => setIsDeleteModalOpen(true)}
                disabled={saving}
              >
                🗑 Delete
              </button>
            </>
          )}
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? "Saving..." : selectedInteraction ? "✔ Update Interaction" : "✔ Save Interaction"}
          </button>
        </div>
      </form>

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title="Delete Interaction?"
        message="Are you sure you want to delete this interaction? This action cannot be undone."
        onConfirm={handleDelete}
        onCancel={() => setIsDeleteModalOpen(false)}
      />
    </>
  );
}
