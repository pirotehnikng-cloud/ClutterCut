import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Grid,
  Package,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import type { MediaItem, QuickFolder } from "../types";
import { formatBytes, formatDate, formatDuration } from "../utils/format";

interface PreviewPaneProps {
  item: MediaItem | null;
  duplicatePartners: MediaItem[];
  checkedCount: number;
  quickFolders: QuickFolder[];
  isRenaming: boolean;
  onStartRename: () => void;
  onCancelRename: () => void;
  onRenameItem: (item: MediaItem, newName: string) => void;
  onMoveToQuickFolder: (paths: string[], folder: QuickFolder) => void;
  onOpenQuickFoldersConfig: () => void;
  onTrashSingleOrChecked: () => void;
  onTrashSpecific: (path: string) => void;
  onKeepAndNext: () => void;
  onMoveToFolder: () => void;
  onWhitelist: (item: MediaItem) => void;
  onReveal: (path: string) => void;
  onOpenDefault: (path: string) => void;
}

export function PreviewPane({
  item,
  duplicatePartners,
  checkedCount,
  quickFolders,
  isRenaming,
  onStartRename,
  onCancelRename,
  onRenameItem,
  onMoveToQuickFolder,
  onOpenQuickFoldersConfig,
  onTrashSingleOrChecked,
  onTrashSpecific,
  onKeepAndNext,
  onMoveToFolder,
  onWhitelist,
  onReveal,
  onOpenDefault,
}: PreviewPaneProps) {
  const [checkerboard, setCheckerboard] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [partnerState, setPartnerState] = useState<{ forId: string; idx: number }>({
    forId: "",
    idx: 0,
  });
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);

  const [draftName, setDraftName] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isRenaming || !item || !inputRef.current) return;
    const el = inputRef.current;
    el.value = item.name;
    setDraftName(item.name);
    el.focus();
    const dot = el.value.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : el.value.length);
  }, [isRenaming, item]);

  const startEditing = () => {
    if (!item) return;
    setDraftName(item.name);
    onStartRename();
  };

  const commitRename = () => {
    if (!item) return;
    const trimmed = draftName.trim();
    onCancelRename();
    if (trimmed && trimmed !== item.name) {
      onRenameItem(item, trimmed);
    }
  };

  const handleDropOnFolder = (e: DragEvent, qf: QuickFolder) => {
    e.preventDefault();
    setDragOverSlotId(null);
    const raw = e.dataTransfer.getData("application/x-cluttercut-paths");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        onMoveToQuickFolder(
          parsed.filter((p): p is string => typeof p === "string"),
          qf
        );
      }
    } catch {
      // ignore invalid drag payload
    }
  };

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
            Здесь сразу откроется картинка, видео или карточка архива. Работают
            стрелки, F2 (переименовать), клавиши 1–6 (быстрые папки) и Del.
          </div>
        </div>
      </aside>
    );
  }

  const mediaUrl = toMediaUrl(item.path);
  const effectivePartnerIdx =
    partnerState.forId === item.id ? partnerState.idx : 0;
  const partner =
    compareMode && duplicatePartners.length > 0
      ? duplicatePartners[effectivePartnerIdx % duplicatePartners.length]
      : null;

  return (
    <aside className="panel">
      <div className="preview-header">
        <div style={{ minWidth: 0, flex: 1 }}>
          {isRenaming ? (
            <input
              ref={inputRef}
              className="rename-inline-input"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onCancelRename();
                }
              }}
            />
          ) : (
            <div
              className="preview-name-row"
              onClick={startEditing}
              title="Нажмите или F2 для переименования"
            >
              <span className="preview-name-text">{item.name}</span>
              <Pencil size={12} className="preview-edit-icon" />
            </div>
          )}
          <div style={{ fontSize: 11, color: "#64748b" }}>
            {item.ext.toUpperCase()} · {formatBytes(item.sizeBytes)}
          </div>
        </div>

        <div style={{ display: "flex", gap: 5 }}>
          {duplicatePartners.length > 0 && (
            <button
              className={`btn ${compareMode ? "btn-cyan" : ""}`}
              style={{ padding: "5px 8px", fontSize: 11.5 }}
              onClick={() => setCompareMode((v) => !v)}
              title="Сравнить дубликаты бок о бок"
            >
              <Columns2 size={14} />
              Сравнить ({duplicatePartners.length})
            </button>
          )}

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
      </div>

      {partner ? (
        <div className="compare-stage">
          <div className="compare-col">
            <div className="compare-label">
              <span>Текущий</span>
              <strong>{formatBytes(item.sizeBytes)}</strong>
            </div>
            <div className={`compare-media-box ${checkerboard ? "checkerboard" : ""}`}>
              {item.mediaKind === "image" ? (
                <img src={mediaUrl} alt={item.name} className="preview-media" />
              ) : (
                <video src={mediaUrl} controls muted className="preview-media" />
              )}
            </div>
            <div className="compare-meta">
              <div className="settings-path" title={item.name}>{item.name}</div>
              <div>
                {item.width && item.height ? `${item.width}×${item.height} · ` : ""}
                {item.folderName}
              </div>
              <button
                className="btn btn-danger"
                style={{ padding: "4px 8px", fontSize: 11.5, marginTop: 4 }}
                onClick={() => onTrashSpecific(item.path)}
              >
                <Trash2 size={12} /> Удалить этот
              </button>
            </div>
          </div>

          <div className="compare-col">
            <div className="compare-label">
              <span>Копия</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <strong>{formatBytes(partner.sizeBytes)}</strong>
                {duplicatePartners.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={() =>
                        setPartnerState({
                          forId: item.id,
                          idx:
                            (effectivePartnerIdx - 1 + duplicatePartners.length) %
                            duplicatePartners.length,
                        })
                      }
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={() =>
                        setPartnerState({
                          forId: item.id,
                          idx: (effectivePartnerIdx + 1) % duplicatePartners.length,
                        })
                      }
                    >
                      <ChevronRight size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className={`compare-media-box ${checkerboard ? "checkerboard" : ""}`}>
              {partner.mediaKind === "image" ? (
                <img
                  src={toMediaUrl(partner.path)}
                  alt={partner.name}
                  className="preview-media"
                />
              ) : (
                <video
                  src={toMediaUrl(partner.path)}
                  controls
                  muted
                  className="preview-media"
                />
              )}
            </div>
            <div className="compare-meta">
              <div className="settings-path" title={partner.name}>{partner.name}</div>
              <div>
                {partner.width && partner.height
                  ? `${partner.width}×${partner.height} · `
                  : ""}
                {partner.folderName}
              </div>
              <button
                className="btn btn-danger"
                style={{ padding: "4px 8px", fontSize: 11.5, marginTop: 4 }}
                onClick={() => onTrashSpecific(partner.path)}
              >
                <Trash2 size={12} /> Удалить копию
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`preview-stage ${checkerboard ? "checkerboard" : ""}`}
          onDoubleClick={() => onOpenDefault(item.path)}
          title="Двойной клик — открыть внешней программой"
        >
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
      )}

      {/* Quick Target Folders Dock */}
      <div className="qf-dock">
        <div className="qf-dock-header">
          <span>Быстрый переброс (1–6 или Drag & Drop)</span>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onOpenQuickFoldersConfig}
            title="Настроить или создать папки"
          >
            <FolderPlus size={14} />
          </button>
        </div>

        {quickFolders.length === 0 ? (
          <button
            type="button"
            className="btn"
            style={{ width: "100%", padding: "6px 10px", fontSize: 12 }}
            onClick={onOpenQuickFoldersConfig}
          >
            <FolderPlus size={14} color="#38bdf8" />
            Выбрать или создать папки (Мемы, Чеки, Работа...)
          </button>
        ) : (
          <div className="qf-grid">
            {quickFolders.map((qf, idx) => (
              <button
                key={qf.id}
                type="button"
                className={`qf-btn ${
                  dragOverSlotId === qf.id ? "drag-over" : ""
                }`}
                title={`${qf.path}\nНажмите клавишу ${idx + 1} или перетащите файлы сюда`}
                onClick={() => onMoveToQuickFolder([], qf)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOverSlotId(qf.id);
                }}
                onDragLeave={() => setDragOverSlotId(null)}
                onDrop={(e) => handleDropOnFolder(e, qf)}
              >
                <span className={`qf-num qf-c-${qf.color}`}>{idx + 1}</span>
                <span className="qf-label">{qf.label}</span>
              </button>
            ))}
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

        <button className="btn" onClick={() => onReveal(item.path)}>
          <FolderOpen size={15} />
          В проводнике
        </button>

        <button className="btn" onClick={() => onOpenDefault(item.path)}>
          <ExternalLink size={15} />
          Открыть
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
