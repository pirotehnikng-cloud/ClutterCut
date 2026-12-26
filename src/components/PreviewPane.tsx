import { useState } from "react";
import {
  CheckCircle2,
  FolderInput,
  FolderOpen,
  Grid,
  Package,
  ShieldAlert,
  ShieldCheck,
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
  onWhitelist: (item: MediaItem) => void;
  onReveal: (path: string) => void;
}

export function PreviewPane({
  item,
  checkedCount,
  onTrashSingleOrChecked,
  onKeepAndNext,
  onMoveToFolder,
  onWhitelist,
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
            Здесь сразу откроется картинка в полном качестве или начнёт
            проигрываться короткое видео. Работают стрелки ← ↑ ↓ → и клавиша Del.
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
        ) : item.mediaKind === "video" ? (
          <video
            key={item.path}
            src={mediaUrl}
            controls
            autoPlay
            loop
            muted
            className="preview-media"
          />
        ) : (
          <div className="package-preview">
            <Package size={56} color="#f472b6" />
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              .{item.ext.toUpperCase()} · {formatBytes(item.sizeBytes)}
            </div>
            <div
              style={{
                maxWidth: 270,
                fontSize: 12,
                color: "#94a3b8",
                textAlign: "center",
                lineHeight: 1.45,
              }}
            >
              {item.reason}. Если программа уже установлена или архив распакован,
              файл обычно можно смело убрать в корзину.
            </div>
          </div>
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

        <button
          className="btn"
          onClick={() => onWhitelist(item)}
          title="Добавить в белый список и больше не считать мусором"
        >
          <ShieldCheck size={15} color="#34d399" />
          В белый список
        </button>

        <button
          className="btn"
          style={{ gridColumn: "1 / -1" }}
          onClick={() => onReveal(item.path)}
        >
          <FolderOpen size={15} />
          Показать в Проводнике
        </button>
      </div>

      <div className="preview-meta">
        {item.isDocumentLikely && (
          <div className="doc-warning">
            <ShieldAlert size={14} />
            <span>{item.ocrHint ?? "Похоже на документ — проверьте перед удалением"}</span>
          </div>
        )}

        <div className="reason-tag">
          <Sparkles size={12} />
          {item.reason}
          {item.isDuplicate
            ? " · Точный дубликат"
            : item.isSimilar
            ? " · Визуально похоже"
            : ""}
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
          <span
            className="meta-val"
            style={{ fontSize: 11, color: "#94a3b8" }}
          >
            {item.path}
          </span>
        </div>
      </div>
    </aside>
  );
}
