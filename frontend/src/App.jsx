import React, { useState } from "react";
import LogInteractionScreen from "./components/LogInteractionScreen";
import ConfirmModal from "./components/ConfirmModal";
import { useToast } from "./context/ToastContext";
import { api } from "./api/client";
import "./App.css";

export default function App() {
  const { addToast } = useToast();
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  const handleResetDb = async () => {
    setIsResetModalOpen(false);
    try {
      addToast("Resetting database...", "info");
      await api.post("/reset-db", {});
      addToast("Database reset successfully!", "success");
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (err) {
      addToast("Failed to reset database: " + err.message, "error");
    }
  };

  return (
    <div className="app-shell-fullscreen">
      <LogInteractionScreen onResetClick={() => setIsResetModalOpen(true)} />

      <ConfirmModal
        isOpen={isResetModalOpen}
        title="Reset Database?"
        message="Are you sure you want to completely reset the database? This will clear all HCP records, interactions, and follow-ups."
        onConfirm={handleResetDb}
        onCancel={() => setIsResetModalOpen(false)}
      />
    </div>
  );
}
