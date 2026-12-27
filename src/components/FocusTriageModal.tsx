import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  FileWarning,
  Film,
  FolderInput,
  Package,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { isTauriEnv, previewTextFile, toMediaUrl } from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { MediaItem, QuickFolder } from "../types";
import { formatBytes, formatDuration, quickFolderIndexFromKey, quickFolderKeyLabel } from "../utils/format";

const TEXT_EXTS = new Set(["txt", "log", "json", "csv", "md"]);

interface FocusTriageModalProps {
  lang: Lang;
  items: MediaItem[];
  currentIndex: number;
  quickFolders: QuickFolder[];
  undoCount: number;
  onClose: () => void;
  onTrashCurrent: (item: MediaItem) => void;
  onKeepCurrent: () => void;
  onMoveCurrent: (item: MediaItem) => void;
  onMoveToQuickFolder: (item: MediaItem, folder: QuickFolder) => void;
  onWhitelistCurrent: (item: MediaItem) => void;
  onRenameCurrent: (item: MediaItem, newName: string) => void;
  onCopyImage: (item: MediaItem) => void;
  onOpenDefault: (path: string) => void;
  onUndo: () => void;
}

export function FocusTriageModal({
  lang,
  items,
  currentIndex,
  quickFolders,
  undoCount,
  onClose,
  onTrashCurrent,
  onKeepCurrent,
  onMoveCurrent,
  onMoveToQuickFolder,
  onWhitelistCurrent,
  onRenameCurrent,
  onCopyImage,
  onOpenDefault,
  onUndo,
}: FocusTriageModalProps) {
  const t = UI_TEXT[lang];
  const item = items[currentIndex] ?? null;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [videoErrId, setVideoErrId] = useState<string | null>(null);
  const [textCache, setTextCache] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editing = Boolean(item && editingId === item.id);

  useEffect(() => {
    if (!item || item.mediaKind !== "doc" || !TEXT_EXTS.has(item.ext)) return;
    if (textCache[item.path] !== undefined) return;
    let cancelled = false;
    previewTextFile(item.path)
      .then((txt) => {
        if (!cancelled) setTextCache((prev) => ({ ...prev, [item.path]: txt }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [item, textCache]);

  useEffect(() => {
    if (!editing || !inputRef.current) return;
    const el = inputRef.current;
    el.focus();
    const dot = el.value.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : el.value.length);
  }, [editing]);

  const commitRename = () => {
    if (!item) return;
    const trimmed = draftName.trim();
    setEditingId(null);
    if (trimmed && trimmed !== item.name) {
      onRenameCurrent(item, trimmed);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!item || editing) return;
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "F2") {
        e.preventDefault();
        setDraftName(item.name);
        setEditingId(item.id);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        onUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "c" &&
        item.mediaKind === "image" &&
        !(window.getSelection()?.toString() ?? "")
      ) {
        e.preventDefault();
        onCopyImage(item);
      } else if (quickFolderIndexFromKey(e.key) !== null) {
        const idx = quickFolderIndexFromKey(e.key)!;
        const qf = quickFolders[idx];
        if (qf) {
          e.preventDefault();
          onMoveToQuickFolder(item, qf);
        }
      } else if (e.key === "ArrowLeft" || e.key === "Delete") {
        e.preventDefault();
        onTrashCurrent(item);
      } else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        onKeepCurrent();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        onMoveCurrent(item);
      } else if (e.key.toLowerCase() === "w") {
        e.preventDefault();
        onWhitelistCurrent(item);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    item,
    editing,
    quickFolders,
    onClose,
    onTrashCurrent,
    onKeepCurrent,
    onMoveCurrent,
    onMoveToQuickFolder,
    onWhitelistCurrent,
    onCopyImage,
    onUndo,
  ]);

  if (!item) return null;

  const url = `${toMediaUrl(item.path)}${
    item.path.startsWith("data:") ? "" : `?v=${item.modifiedMs}`
  }`;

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
            {editing ? (
              <input
                ref={inputRef}
                className="rename-inline-input"
                style={{ width: 320 }}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setEditingId(null);
                  }
                }}
              />
            ) : (
              <div
                className="preview-name-row"
                onClick={() => {
                  setDraftName(item.name);
                  setEditingId(item.id);
                }}
                title="F2"
              >
                <span style={{ fontWeight: 600, fontSize: 14 }}>{item.name}</span>
                <Pencil size={12} className="preview-edit-icon" />
              </div>
            )}
            <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
              {item.reason} · {formatBytes(item.sizeBytes, lang)}
              {item.durationSecs !== null
                ? ` · ${formatDuration(item.durationSecs)}`
                : ""}
            </div>
          </div>
          {item.isDocumentLikely && (
            <span className="doc-warning" style={{ padding: "4px 10px" }}>
              <ShieldAlert size={13} />
              {item.ocrHint ?? t.docBadge}
            </span>
          )}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {item.mediaKind === "image" && (
            <button className="btn" onClick={() => onCopyImage(item)}>
              <Copy size={14} />
              {t.copyImageBtn}
            </button>
          )}
          {undoCount > 0 && (
            <button className="btn" onClick={onUndo}>
              <Undo2 size={14} />
              {t.undoBtn} (Ctrl+Z)
            </button>
          )}
          <button className="btn" onClick={onClose}>
            <X size={15} />
            {t.exitEsc}
          </button>
        </div>
      </div>

      <div className="focus-stage">
        {item.mediaKind === "image" ? (
          <img src={url} alt={item.name} />
        ) : item.mediaKind === "video" ? (
          videoErrId === item.id ? (
            <div className="package-preview">
              <Film size={64} color="#a78bfa" />
              <div style={{ fontWeight: 600 }}>{t.videoFallbackTitle}</div>
              <button
                type="button"
                className="btn btn-cyan"
                onClick={() => onOpenDefault(item.path)}
              >
                <ExternalLink size={14} />
                {t.videoFallbackBtn}
              </button>
            </div>
          ) : (
            <video
              key={item.path}
              src={url}
              controls
              autoPlay
              loop
              onError={() => setVideoErrId(item.id)}
            />
          )
        ) : item.mediaKind === "broken" ? (
          <div className="package-preview">
            <FileWarning size={72} color="#f87171" />
            <div style={{ fontWeight: 700, fontSize: 20 }}>
              {item.name} ({formatBytes(item.sizeBytes, lang)})
            </div>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>{item.reason}</div>
          </div>
        ) : item.mediaKind === "doc" ? (
          item.ext === "pdf" && isTauriEnv() && !item.path.startsWith("data:") ? (
            <iframe
              key={item.path}
              src={url}
              title={item.name}
              style={{ width: "85%", height: "100%", border: "none", borderRadius: 10, background: "#fff" }}
            />
          ) : TEXT_EXTS.has(item.ext) ? (
            <div className="doc-text-wrap" style={{ width: "min(760px, 92%)", height: "90%" }}>
              <div className="doc-text-header">
                <span>{t.textPreviewTitle} · .{item.ext.toUpperCase()}</span>
                <span>{formatBytes(item.sizeBytes, lang)}</span>
              </div>
              <pre className="doc-text-preview">{textCache[item.path] ?? "..."}</pre>
            </div>
          ) : (
            <div className="package-preview">
              <FileText size={72} color="#22d3ee" />
              <div style={{ fontWeight: 700, fontSize: 20 }}>
                {item.name} ({formatBytes(item.sizeBytes, lang)})
              </div>
              <div style={{ color: "#94a3b8", fontSize: 13 }}>{item.reason}</div>
            </div>
          )
        ) : (
          <div className="package-preview">
            <Package size={72} color="#f472b6" />
            <div style={{ fontWeight: 700, fontSize: 20 }}>
              {item.name} ({formatBytes(item.sizeBytes, lang)})
            </div>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>{item.reason}</div>
          </div>
        )}
      </div>

      <div className="focus-bottom-wrap">
        {quickFolders.length > 0 && (
          <div className="focus-qf-row">
            {quickFolders.map((qf, idx) => (
              <button
                key={qf.id}
                type="button"
                className="qf-btn"
                onClick={() => onMoveToQuickFolder(item, qf)}
                title={qf.path}
              >
                <span className={`qf-num qf-c-${qf.color}`}>{quickFolderKeyLabel(idx)}</span>
                <span className="qf-label">{qf.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="focus-bottom">
          <button
            className="btn btn-danger"
            style={{ padding: "11px 22px", fontSize: 13.5 }}
            onClick={() => onTrashCurrent(item)}
          >
            <Trash2 size={16} />
            {t.toTrashBtn} (← / Del)
          </button>

          <button
            className="btn"
            style={{ padding: "11px 18px", fontSize: 13.5 }}
            onClick={() => onMoveCurrent(item)}
          >
            <FolderInput size={16} />
            {t.moveToBtn} (M)
          </button>

          <button
            className="btn"
            style={{ padding: "11px 18px", fontSize: 13.5 }}
            onClick={() => onWhitelistCurrent(item)}
          >
            <ShieldCheck size={16} color="#34d399" />
            {t.whitelistBtn} (W)
          </button>

          <button
            className="btn btn-cyan"
            style={{ padding: "11px 22px", fontSize: 13.5 }}
            onClick={onKeepCurrent}
          >
            <CheckCircle2 size={16} />
            {t.keepHot}
          </button>
        </div>
      </div>
    </div>
  );
}
