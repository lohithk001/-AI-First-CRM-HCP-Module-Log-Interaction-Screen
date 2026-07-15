import React from "react";
import "./ComplianceBadge.css";

export default function ComplianceBadge({ flagged }) {
  if (!flagged) {
    return <span className="badge badge--clear">Compliant</span>;
  }
  return <span className="badge badge--flag">Compliance flag</span>;
}
