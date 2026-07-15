import React from "react";

function initials(name) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return (parts[0] || "?")[0].toUpperCase();
}

const SENTIMENT_COLOR = {
  positive: "#0f6e56",
  negative: "#a32d2d",
  neutral: "#854f0b",
};

export default function RecentLogs({ logs }) {
  return (
    <div className="recent-logs">
      <span className="recent-logs__title">Recent logs</span>
      {logs.length === 0 ? (
        <p className="recent-logs__empty">Nothing logged yet.</p>
      ) : (
        logs.slice(0, 5).map((log) => (
          <div key={log.id} className="recent-logs__row">
            <div className="recent-logs__avatar">{initials(log.hcp_name)}</div>
            <div className="recent-logs__body">
              <div className="recent-logs__line">
                <span className="recent-logs__name">{log.hcp_name || "Unknown HCP"}</span>
                <span className="recent-logs__date">{log.date}</span>
              </div>
              <p className="recent-logs__summary">{log.summary || "No summary available."}</p>
            </div>
            {log.sentiment && (
              <span
                className="recent-logs__sentiment"
                style={{ color: SENTIMENT_COLOR[log.sentiment] || "var(--text-secondary)" }}
              >
                {log.sentiment}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}
