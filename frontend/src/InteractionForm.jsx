import React from "react";

const CHANNELS = [
  { value: "in_person_visit", label: "In-person visit" },
  { value: "phone_call", label: "Phone call" },
  { value: "video_call", label: "Video call" },
  { value: "email", label: "Email" },
];

const SENTIMENTS = [
  { value: "positive", label: "Positive" },
  { value: "neutral", label: "Neutral" },
  { value: "negative", label: "Negative" },
];

/** Small sparkle mark shown next to a label when the AI filled that field. */
function AutoFillMark() {
  return (
    <span className="field__ai-mark" title="Filled by the AI assistant">
      ✦
    </span>
  );
}

export default function InteractionForm({ value, filledFields, onChange, onSubmit, saving, error }) {
  const isFilled = (name) => filledFields.has(name);

  const fieldClass = (name) => `field__input${isFilled(name) ? " field__input--ai" : ""}`;

  return (
    <form className="lis-form" onSubmit={onSubmit}>
      <div className="lis-form__head">
        <span className="lis-form__title">Interaction details</span>
        <span className="lis-form__hint">✦ auto-fills as you chat</span>
      </div>

      <div className="lis-form__row">
        <label className="field field--wide">
          <span className="field__label">
            HCP name {isFilled("hcp_name") && <AutoFillMark />}
          </span>
          <input
            className={fieldClass("hcp_name")}
            value={value.hcp_name}
            onChange={(e) => onChange({ hcp_name: e.target.value })}
            placeholder="Search or enter HCP name..."
            required
          />
        </label>

        <label className="field">
          <span className="field__label">Type</span>
          <select
            className={fieldClass("channel")}
            value={value.channel}
            onChange={(e) => onChange({ channel: e.target.value })}
          >
            {CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="lis-form__row">
        <label className="field">
          <span className="field__label">Date</span>
          <input
            type="date"
            className={fieldClass("date")}
            value={value.date}
            onChange={(e) => onChange({ date: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field__label">Time</span>
          <input
            type="time"
            className={fieldClass("time")}
            value={value.time}
            onChange={(e) => onChange({ time: e.target.value })}
          />
        </label>
      </div>

      <label className="field field--wide">
        <span className="field__label">
          Topics discussed {isFilled("topics_discussed") && <AutoFillMark />}
        </span>
        <textarea
          rows={2}
          className={fieldClass("topics_discussed")}
          value={value.topics_discussed}
          onChange={(e) => onChange({ topics_discussed: e.target.value })}
          placeholder="Enter key discussion points..."
        />
      </label>

      <div className="field field--wide">
        <span className="field__label">
          Sentiment {isFilled("sentiment") && <AutoFillMark />}
        </span>
        <div className="lis-form__sentiment">
          {SENTIMENTS.map((s) => (
            <label key={s.value} className="lis-form__sentiment-opt">
              <input
                type="radio"
                name="sentiment"
                checked={value.sentiment === s.value}
                onChange={() => onChange({ sentiment: s.value })}
              />
              {s.label}
            </label>
          ))}
        </div>
      </div>

      {error && <p className="lis-form__error">{error}</p>}

      <div className="lis-form__actions">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? "Saving..." : "Save interaction"}
        </button>
      </div>
    </form>
  );
}
