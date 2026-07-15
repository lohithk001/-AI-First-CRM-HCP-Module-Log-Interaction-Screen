import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchHcpHistory, clearHcpHistory } from "../features/interactions/interactionsSlice";
import "./HistoryPanel.css";

export default function HistoryPanel() {
  const dispatch = useDispatch();
  const { hcpHistory } = useSelector((s) => s.interactions);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLookup = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      await dispatch(fetchHcpHistory(name.trim())).unwrap();
    } catch {
      // swallow - result panel already handles the "not found" case via message text
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="history-panel">
      <h3 className="history-panel__title">HCP context lookup</h3>
      <p className="history-panel__subtitle">
        Pull an HCP's last interactions before you log a new one - the agent uses the same tool.
      </p>
      <form className="history-panel__form" onSubmit={handleLookup}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="HCP name, e.g. Dr. Mehta"
        />
        <button type="submit" className="btn btn--ghost" disabled={loading}>
          {loading ? "..." : "Look up"}
        </button>
      </form>
      {hcpHistory && (
        <div className="history-panel__result mono">
          {hcpHistory}
          <button
            type="button"
            className="history-panel__clear"
            onClick={() => dispatch(clearHcpHistory())}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
