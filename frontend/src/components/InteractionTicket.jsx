import React from "react";
import ComplianceBadge from "./ComplianceBadge";
import "./InteractionTicket.css";

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

export default function InteractionTicket({ interaction }) {
  const {
    id,
    channel,
    interaction_date,
    summary,
    raw_notes,
    products_discussed = [],
    topics_discussed = [],
    sentiment,
    follow_up_required,
    compliance_flag,
  } = interaction;

  return (
    <article className="ticket">
      <div className="ticket__perforation" aria-hidden="true" />
      <div className="ticket__row ticket__row--head">
        <span className="mono ticket__id">#{String(id).padStart(4, "0")}</span>
        <span className="mono ticket__date">{formatDate(interaction_date)}</span>
        <span className="ticket__hcp" style={{ fontWeight: "700", color: "var(--ink)", marginLeft: "4px" }}>{interaction.hcp_name}</span>
        <span className="ticket__channel">{channel?.replaceAll("_", " ")}</span>
      </div>

      <p className="ticket__summary">{summary || raw_notes || "No summary available."}</p>

      {(products_discussed.length > 0 || topics_discussed.length > 0) && (
        <div className="ticket__chips">
          {products_discussed.map((p) => (
            <span key={p} className="chip chip--product">
              {p}
            </span>
          ))}
          {topics_discussed.map((t) => (
            <span key={t} className="chip chip--topic">
              {t}
            </span>
          ))}
        </div>
      )}

      <div className="ticket__row ticket__row--foot">
        <ComplianceBadge flagged={compliance_flag} />
        {sentiment && sentiment !== "unknown" && (
          <span className={`badge badge--amber`}>{sentiment}</span>
        )}
        {follow_up_required && <span className="badge badge--amber">Follow-up set</span>}
      </div>
    </article>
  );
}
