import { useState } from "react";
import {
  CheckCircle2,
  FolderInput,
  FolderOpen,
  Grid,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import type { MediaItem } from "../types";
import { formatBytes, formatDate, formatDuration } from "../utils/format";

interface PreviewPaneProps {
  item: MediaItem | null;
  checkedCount: number;
  onTrashSingleOrChecked: () => void;
  onKeepAndNext: () => void;
  onMoveToFolder: () => void;
  onReveal: (path: string) => void;
}

export function PreviewPane({
  item,
  checkedCount,
  onTrashSingleOrChecked,
  onKeepAndNext,
  onMoveToFolder,
  onReveal,
}: PreviewPaneProps) {
  const [checkerboard, setCheckerboard] = useState(false);

  if (!item) {
    return (
      <aside className="panel">
        <div className="preview-header">
          <span style={{ fontWeight: 600 }}>Окно предпросмотра</span>
        </div>
        <div className="empty-state">
          <Sparkles size={32} color="#64748b" />
          <div style={{ fontWeight: 600, color: "#cbd5e1" }}>
            Выберите файл слева
          </div>
          <div style={{ maxWidth: 280, lineHeight: 1.5 }}>
            Здесь сразу откроется картинка в полном качестве или начнёт проигрываться короткое видео. Работают стрелки ← ↑ ↓ → и клавиша Del.
          </div>
        </div>
      </aside>
    );
  }

  const mediaUrl = toMediaUrl(item.path);

  return (
    <aside className="panel">
      <div className="preview-header">
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: 13.5,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={item.name}
          >
            {item.name}
          </div>
          <div style={{ fontSize: 11, color: "#64748b" }}>
            {item.ext.toUpperCase()} · {formatBytes(item.sizeBytes)}
          </div>
        </div>

        {item.mediaKind === "image" && (
          <button
            className={`btn ${checkerboard ? "btn-cyan" : ""}`}
            style={{ padding: "5px 8px" }}
            onClick={() => setCheckerboard((v) => !v)}
            title="Показать шахматный фон для прозрачных PNG"
          >
            <Grid size={14} />
          </button>
        )}
      </div>

      <div className={`preview-stage ${checkerboard ? "checkerboard" : ""}`}>
        {item.mediaKind === "image" ? (
          <img src={mediaUrl} alt={item.name} className="preview-media" />
        ) : (
          <video
            key={item.path}
            src={mediaUrl}
            controls
            autoPlay
            loop
            muted
            className="preview-media"
          />
        )}
      </div>

      <div className="preview-actions">
        <button className="btn btn-danger" onClick={onTrashSingleOrChecked}>
          <Trash2 size={15} />
          {checkedCount > 1
            ? `В корзину (${checkedCount})`
            : "В корзину (Del)"}
        </button>

        <button className="btn btn-cyan" onClick={onKeepAndNext}>
          <CheckCircle2 size={15} />
          Оставить (Space)
        </button>

        <button className="btn" onClick={onMoveToFolder}>
          <FolderInput size={15} />
          Перенести в...
        </button>

        <button className="btn" onClick={() => onReveal(item.path)}>
          <FolderOpen size={15} />
          В проводнике
        </button>
      </div>

      <div className="preview-meta">
        <div className="reason-tag">
          <Sparkles size={12} />
          {item.reason}
          {item.isDuplicate ? " · Есть дубликат" : ""}
        </div>

        <div className="meta-row">
          <span className="meta-key">Папка</span>
          <span className="meta-val">{item.folderName}</span>
        </div>

        {item.width && item.height && (
          <div className="meta-row">
            <span className="meta-key">Разрешение</span>
            <span className="meta-val">
              {item.width} × {item.height} px
            </span>
          </div>
        )}

        {item.durationSecs !== null && (
          <div className="meta-row">
            <span className="meta-key">Длительность</span>
            <span className="meta-val">
              {formatDuration(item.durationSecs)}
            </span>
          </div>
        )}

        <div className="meta-row">
          <span className="meta-key">Изменён</span>
          <span className="meta-val">{formatDate(item.modifiedMs)}</span>
        </div>

        <div className="meta-row">
          <span className="meta-key">Путь</span>
          <span className="meta-val" style={{ fontSize: 11, color: "#94a3b8" }}>
            {item.path}
          </span>
        </div>
      </div>
    </aside>
  );
}
