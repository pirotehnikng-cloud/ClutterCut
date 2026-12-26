import { useEffect } from "react";
import { History, Trash2, X } from "lucide-react";
import { openSystemRecycleBin } from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { SessionLogEntry } from "../types";
import { formatDate } from "../utils/format";

interface SessionLogModalProps {
  lang: Lang;
  entries: SessionLogEntry[];
  onClose: () => void;
}

export function SessionLogModal({
  lang,
  entries,
  onClose,
}: SessionLogModalProps) {
  const t = UI_TEXT[lang];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="about-modal settings-modal" role="dialog" aria-modal="true">
        <button
          type="button"
          className="icon-btn-sm about-close"
          onClick={onClose}
          title={t.closeEsc}
        >
          <X size={18} />
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <History size={20} color="#38bdf8" />
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            {t.logTitle} ({entries.length})
          </h2>
        </div>

        <div className="update-box">
          {entries.length === 0 ? (
            <div className="update-msg muted">{t.noLogActions}</div>
          ) : (
            <div className="settings-list" style={{ maxHeight: 280 }}>
              {entries.map((entry) => (
                <div key={entry.id} className="settings-list-row">
                  <span className="settings-path" title={entry.summary}>
                    {entry.summary}
                  </span>
                  <span style={{ fontSize: 11, color: "#64748b", flexShrink: 0 }}>
                    {formatDate(entry.timestampMs, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="about-footer">
          <button
            type="button"
            className="btn"
            onClick={() => void openSystemRecycleBin()}
          >
            <Trash2 size={14} />
            {t.openRecycleBinBtn}
          </button>
          <button type="button" className="btn btn-cyan" onClick={onClose}>
            {t.closeEsc}
          </button>
        </div>
      </div>
    </div>
  );
}
