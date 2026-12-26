import { useEffect } from "react";
import { CheckCircle2, FolderInput, Trash2, X } from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import type { MediaItem } from "../types";
import { formatBytes, formatDuration } from "../utils/format";

interface FocusTriageModalProps {
  items: MediaItem[];
  currentIndex: number;
  onClose: () => void;
  onTrashCurrent: (item: MediaItem) => void;
  onKeepCurrent: () => void;
  onMoveCurrent: (item: MediaItem) => void;
}

export function FocusTriageModal({
  items,
  currentIndex,
  onClose,
  onTrashCurrent,
  onKeepCurrent,
  onMoveCurrent,
}: FocusTriageModalProps) {
  const item = items[currentIndex] ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!item) return;
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" || e.key === "Delete") {
        e.preventDefault();
        onTrashCurrent(item);
      } else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        onKeepCurrent();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        onMoveCurrent(item);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose, onTrashCurrent, onKeepCurrent, onMoveCurrent]);

  if (!item) return null;

  const url = toMediaUrl(item.path);

  return (
    <div className="focus-overlay">
      <div className="focus-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              background: "rgba(56, 189, 248, 0.14)",
              color: "#7dd3fc",
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            {currentIndex + 1} / {items.length}
          </span>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{item.name}</div>
            <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
              {item.reason} · {formatBytes(item.sizeBytes)}
              {item.durationSecs !== null
                ? ` · ${formatDuration(item.durationSecs)}`
                : ""}
            </div>
          </div>
        </div>

        <button className="btn" onClick={onClose}>
          <X size={15} />
          Выйти (Esc)
        </button>
      </div>

      <div className="focus-stage">
        {item.mediaKind === "image" ? (
          <img src={url} alt={item.name} />
        ) : (
          <video key={item.path} src={url} controls autoPlay loop />
        )}
      </div>

      <div className="focus-bottom">
        <button
          className="btn btn-danger"
          style={{ padding: "11px 22px", fontSize: 13.5 }}
          onClick={() => onTrashCurrent(item)}
        >
          <Trash2 size={16} />
          В корзину (← / Del)
        </button>

        <button
          className="btn"
          style={{ padding: "11px 18px", fontSize: 13.5 }}
          onClick={() => onMoveCurrent(item)}
        >
          <FolderInput size={16} />
          Перенести (M)
        </button>

        <button
          className="btn btn-cyan"
          style={{ padding: "11px 22px", fontSize: 13.5 }}
          onClick={onKeepCurrent}
        >
          <CheckCircle2 size={16} />
          Оставить (→ / Space)
        </button>
      </div>
    </div>
  );
}
