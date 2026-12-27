import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type WheelEvent,
} from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Crop,
  ExternalLink,
  FileArchive,
  FileText,
  FileWarning,
  Film,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Grid,
  Minimize2,
  Package,
  Pencil,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  inspectZipArchive,
  isTauriEnv,
  previewTextFile,
  toMediaUrl,
} from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { MediaItem, QuickFolder, ZipPreviewResult } from "../types";
import { formatBytes, formatDate, formatDuration, quickFolderKeyLabel } from "../utils/format";

const TEXT_PREVIEW_EXTS = new Set(["txt", "log", "json", "csv", "md"]);

interface PreviewPaneProps {
  lang: Lang;
  item: MediaItem | null;
  duplicatePartners: MediaItem[];
  checkedCount: number;
  quickFolders: QuickFolder[];
  isRenaming: boolean;
  onStartRename: () => void;
  onCancelRename: () => void;
  onRenameItem: (item: MediaItem, newName: string) => void;
  onRotateImage: (item: MediaItem, clockwise: boolean) => void;
  onCropImage: (
    item: MediaItem,
    x: number,
    y: number,
    width: number,
    height: number
  ) => void;
  onStripExif: (item: MediaItem, compressWeb: boolean) => void;
  onCopyImage: (item: MediaItem) => void;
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

interface CropBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function PreviewPane({
  lang,
  item,
  duplicatePartners,
  checkedCount,
  quickFolders,
  isRenaming,
  onStartRename,
  onCancelRename,
  onRenameItem,
  onRotateImage,
  onCropImage,
  onStripExif,
  onCopyImage,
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
  const t = UI_TEXT[lang];
  const [checkerboard, setCheckerboard] = useState(false);
  const [compareState, setCompareState] = useState<{ forId: string; on: boolean }>({
    forId: "",
    on: false,
  });
  const [partnerState, setPartnerState] = useState<{ forId: string; idx: number }>({
    forId: "",
    idx: 0,
  });
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);
  const [videoErrorForId, setVideoErrorForId] = useState<string | null>(null);
  const [zipCache, setZipCache] = useState<Record<string, ZipPreviewResult | string>>({});
  const [textCache, setTextCache] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    if (item.mediaKind === "package" && item.ext === "zip" && !zipCache[item.path]) {
      inspectZipArchive(item.path)
        .then((res) => {
          if (!cancelled) {
            setZipCache((prev) => ({ ...prev, [item.path]: res }));
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setZipCache((prev) => ({ ...prev, [item.path]: String(err) }));
          }
        });
    } else if (
      item.mediaKind === "doc" &&
      TEXT_PREVIEW_EXTS.has(item.ext) &&
      textCache[item.path] === undefined
    ) {
      previewTextFile(item.path)
        .then((txt) => {
          if (!cancelled) {
            setTextCache((prev) => ({ ...prev, [item.path]: txt }));
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setTextCache((prev) => ({ ...prev, [item.path]: String(err) }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [item, zipCache, textCache]);

  const [zoomState, setZoomState] = useState<{
    forId: string;
    scale: number;
    panX: number;
    panY: number;
  }>({ forId: "", scale: 1, panX: 0, panY: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });

  const [cropForId, setCropForId] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState<CropBox | null>(null);
  const isCroppingDragRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [draftName, setDraftName] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isRenaming || !item || !inputRef.current) return;
    const el = inputRef.current;
    el.value = item.name;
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

  const suggestedDocFolder = useMemo(() => {
    if (!item?.isDocumentLikely || quickFolders.length === 0) return null;
    const found = quickFolders.find((qf) => {
      const l = qf.label.toLowerCase();
      return (
        l.includes("чек") ||
        l.includes("док") ||
        l.includes("doc") ||
        l.includes("receipt")
      );
    });
    return found ?? quickFolders[0];
  }, [item?.isDocumentLikely, quickFolders]);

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
      // ignore
    }
  };

  if (!item) {
    return (
      <aside className="panel">
        <div className="preview-header">
          <span style={{ fontWeight: 600 }}>{t.previewHeaderEmpty}</span>
        </div>
        <div className="empty-state">
          <Sparkles size={32} color="#64748b" />
          <div style={{ fontWeight: 600 }}>{t.previewEmptyTitle}</div>
          <div style={{ maxWidth: 280, lineHeight: 1.5 }}>{t.previewEmptyHint}</div>
        </div>
      </aside>
    );
  }

  const isEditableImage =
    item.mediaKind === "image" &&
    ["png", "jpg", "jpeg", "webp", "bmp"].includes(item.ext);
  const mediaUrl = `${toMediaUrl(item.path)}${
    item.path.startsWith("data:") ? "" : `?v=${item.modifiedMs}`
  }`;

  const compareMode =
    compareState.forId === item.id &&
    compareState.on &&
    duplicatePartners.length > 0;
  const effectivePartnerIdx =
    partnerState.forId === item.id ? partnerState.idx : 0;
  const partner = compareMode
    ? duplicatePartners[effectivePartnerIdx % duplicatePartners.length]
    : null;

  const zoom =
    zoomState.forId === item.id
      ? zoomState
      : { forId: item.id, scale: 1, panX: 0, panY: 0 };
  const isCropping = cropForId === item.id;
  const videoFailed = videoErrorForId === item.id;

  const updateZoom = (nextScale: number, panX = zoom.panX, panY = zoom.panY) => {
    const clamped = Math.min(6, Math.max(1, Number(nextScale.toFixed(2))));
    setZoomState({
      forId: item.id,
      scale: clamped,
      panX: clamped === 1 ? 0 : panX,
      panY: clamped === 1 ? 0 : panY,
    });
  };

  const handleWheel = (e: WheelEvent) => {
    if (item.mediaKind !== "image" || isCropping || compareMode) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    updateZoom(zoom.scale + delta);
  };

  const handleStageMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (isCropping && imgRef.current) {
      const rect = imgRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      isCroppingDragRef.current = true;
      setCropBox({ startX: x, startY: y, endX: x, endY: y });
      return;
    }
    if (zoom.scale > 1) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: zoom.panX,
        origY: zoom.panY,
      };
    }
  };

  const handleStageMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isCropping && isCroppingDragRef.current && imgRef.current) {
      const rect = imgRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      setCropBox((prev) => (prev ? { ...prev, endX: x, endY: y } : null));
      return;
    }
    if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      updateZoom(zoom.scale, panStartRef.current.origX + dx, panStartRef.current.origY + dy);
    }
  };

  const handleStageMouseUp = () => {
    setIsPanning(false);
    isCroppingDragRef.current = false;
  };

  const normalizedCrop = cropBox
    ? {
        left: Math.min(cropBox.startX, cropBox.endX),
        top: Math.min(cropBox.startY, cropBox.endY),
        width: Math.abs(cropBox.endX - cropBox.startX),
        height: Math.abs(cropBox.endY - cropBox.startY),
      }
    : null;

  const applyCrop = () => {
    if (!normalizedCrop || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const natW = imgRef.current.naturalWidth;
    const natH = imgRef.current.naturalHeight;
    if (rect.width <= 0 || rect.height <= 0 || !natW || !natH) return;

    const scaleX = natW / rect.width;
    const scaleY = natH / rect.height;
    const pxX = Math.round(normalizedCrop.left * scaleX);
    const pxY = Math.round(normalizedCrop.top * scaleY);
    const pxW = Math.round(normalizedCrop.width * scaleX);
    const pxH = Math.round(normalizedCrop.height * scaleY);

    setCropForId(null);
    setCropBox(null);
    if (pxW >= 8 && pxH >= 8) {
      onCropImage(item, pxX, pxY, pxW, pxH);
    }
  };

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
              title="F2"
            >
              <span className="preview-name-text">{item.name}</span>
              <Pencil size={12} className="preview-edit-icon" />
            </div>
          )}
          <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
            {item.ext.toUpperCase()} · {formatBytes(item.sizeBytes, lang)}
            {zoom.scale > 1 && ` · ${Math.round(zoom.scale * 100)}%`}
          </div>
        </div>

        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {duplicatePartners.length > 0 && (
            <button
              className={`btn ${compareMode ? "btn-cyan" : ""}`}
              style={{ padding: "5px 8px", fontSize: 11.5 }}
              onClick={() =>
                setCompareState({ forId: item.id, on: !compareMode })
              }
              title={t.compareBtn}
            >
              <Columns2 size={14} />
              ({duplicatePartners.length})
            </button>
          )}

          {isEditableImage && !compareMode && (
            <>
              <button
                className="btn"
                style={{ padding: "5px 7px" }}
                onClick={() => onRotateImage(item, true)}
                title="90°"
              >
                <RotateCw size={14} />
              </button>
              <button
                className={`btn ${isCropping ? "btn-cyan" : ""}`}
                style={{ padding: "5px 7px" }}
                onClick={() => {
                  updateZoom(1);
                  setCropBox(null);
                  setCropForId(isCropping ? null : item.id);
                }}
                title={t.crop}
              >
                <Crop size={14} />
              </button>
              <button
                className="btn"
                style={{ padding: "5px 7px" }}
                onClick={() => onStripExif(item, false)}
                title={t.stripExifBtn}
              >
                <ShieldOff size={14} />
              </button>
              <button
                className="btn"
                style={{ padding: "5px 7px" }}
                onClick={() => onStripExif(item, true)}
                title={t.compressWebBtn}
              >
                <Minimize2 size={14} />
              </button>
            </>
          )}

          {item.mediaKind === "image" && !compareMode && (
            <>
              <button
                className="btn"
                style={{ padding: "5px 7px" }}
                onClick={() => onCopyImage(item)}
                title={t.copyImageBtn}
              >
                <Copy size={14} />
              </button>
              <button
                className="btn"
                style={{ padding: "5px 7px" }}
                onClick={() => updateZoom(zoom.scale > 1 ? 1 : 2)}
              >
                {zoom.scale > 1 ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
              </button>
              <button
                className={`btn ${checkerboard ? "btn-cyan" : ""}`}
                style={{ padding: "5px 7px" }}
                onClick={() => setCheckerboard((v) => !v)}
              >
                <Grid size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      {isCropping && (
        <div className="crop-toolbar">
          <span>{t.cropHint}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn"
              style={{ padding: "3px 8px", fontSize: 11.5 }}
              onClick={() => {
                setCropForId(null);
                setCropBox(null);
              }}
            >
              <X size={12} /> {t.cancel}
            </button>
            <button
              type="button"
              className="btn btn-cyan"
              style={{ padding: "3px 9px", fontSize: 11.5 }}
              disabled={!normalizedCrop || normalizedCrop.width < 8 || normalizedCrop.height < 8}
              onClick={applyCrop}
            >
              <Check size={12} /> {t.crop}
            </button>
          </div>
        </div>
      )}

      {partner ? (
        <div className="compare-stage">
          <div className="compare-col">
            <div className="compare-label">
              <span>{t.currentLabel}</span>
              <strong>{formatBytes(item.sizeBytes, lang)}</strong>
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
                <Trash2 size={12} /> {t.deleteThisBtn}
              </button>
            </div>
          </div>

          <div className="compare-col">
            <div className="compare-label">
              <span>{t.copyLabel}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <strong>{formatBytes(partner.sizeBytes, lang)}</strong>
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
                <Trash2 size={12} /> {t.deleteCopyBtn}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`preview-stage ${checkerboard ? "checkerboard" : ""}`}
          style={{
            cursor: isCropping
              ? "crosshair"
              : zoom.scale > 1
              ? "grab"
              : "default",
          }}
          onWheel={handleWheel}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          onMouseLeave={handleStageMouseUp}
          onDoubleClick={() => {
            if (isCropping) return;
            if (zoom.scale > 1) updateZoom(1);
            else onOpenDefault(item.path);
          }}
        >
          {item.mediaKind === "image" ? (
            <div
              style={{
                position: "relative",
                display: "inline-flex",
                maxWidth: "100%",
                maxHeight: "100%",
                transform: `translate(${zoom.panX}px, ${zoom.panY}px) scale(${zoom.scale})`,
                transition: isPanning ? "none" : "transform 0.08s ease-out",
              }}
            >
              <img
                ref={imgRef}
                src={mediaUrl}
                alt={item.name}
                draggable={false}
                className="preview-media"
              />
              {isCropping && normalizedCrop && normalizedCrop.width > 2 && (
                <div
                  className="crop-rect"
                  style={{
                    left: normalizedCrop.left,
                    top: normalizedCrop.top,
                    width: normalizedCrop.width,
                    height: normalizedCrop.height,
                  }}
                />
              )}
            </div>
          ) : item.mediaKind === "video" ? (
            videoFailed ? (
              <div className="package-preview">
                <Film size={56} color="#a78bfa" />
                <div style={{ fontWeight: 600, fontSize: 14, textAlign: "center" }}>
                  {t.videoFallbackTitle}
                </div>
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
                src={mediaUrl}
                controls
                autoPlay
                loop
                muted
                onError={() => setVideoErrorForId(item.id)}
                className="preview-media"
              />
            )
          ) : item.mediaKind === "broken" ? (
            <div className="package-preview">
              <FileWarning size={56} color="#f87171" />
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                .{item.ext.toUpperCase()} · {formatBytes(item.sizeBytes, lang)}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", maxWidth: 260 }}>
                {item.reason}
              </div>
            </div>
          ) : item.mediaKind === "doc" ? (
            item.ext === "pdf" && isTauriEnv() && !item.path.startsWith("data:") ? (
              <iframe
                key={item.path}
                src={mediaUrl}
                title={item.name}
                className="doc-pdf-frame"
              />
            ) : TEXT_PREVIEW_EXTS.has(item.ext) ? (
              <div className="doc-text-wrap">
                <div className="doc-text-header">
                  <span>{t.textPreviewTitle} · .{item.ext.toUpperCase()}</span>
                  <span>{formatBytes(item.sizeBytes, lang)}</span>
                </div>
                <pre className="doc-text-preview">
                  {textCache[item.path] ?? "..."}
                </pre>
              </div>
            ) : (
              <div className="package-preview">
                <FileText size={56} color="#22d3ee" />
                <div style={{ fontWeight: 700, fontSize: 16 }}>
                  .{item.ext.toUpperCase()} · {formatBytes(item.sizeBytes, lang)}
                </div>
                <div
                  style={{
                    maxWidth: 270,
                    fontSize: 12,
                    color: "var(--text-muted)",
                    textAlign: "center",
                    lineHeight: 1.45,
                  }}
                >
                  {item.ext === "torrent" ? t.torrentHint : t.officeDocHint}
                </div>
                <button
                  type="button"
                  className="btn btn-cyan"
                  onClick={() => onOpenDefault(item.path)}
                >
                  <ExternalLink size={14} />
                  {t.openBtn}
                </button>
              </div>
            )
          ) : item.ext === "zip" ? (
            <div className="zip-preview-wrap">
              <div className="zip-preview-header">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <FileArchive size={20} color="#f472b6" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{t.zipContentsTitle}</div>
                    {typeof zipCache[item.path] === "object" && (
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {(zipCache[item.path] as ZipPreviewResult).totalEntries} {t.filesUnit} ·{" "}
                        {formatBytes(
                          (zipCache[item.path] as ZipPreviewResult).totalUncompressed,
                          lang
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
                  {formatBytes(item.sizeBytes, lang)}
                </span>
              </div>

              {typeof zipCache[item.path] === "string" ? (
                <div style={{ padding: 14, fontSize: 12, color: "var(--text-muted)" }}>
                  {zipCache[item.path] as string}
                </div>
              ) : !zipCache[item.path] ? (
                <div style={{ padding: 14, fontSize: 12, color: "var(--text-muted)" }}>...</div>
              ) : (zipCache[item.path] as ZipPreviewResult).entries.length === 0 ? (
                <div style={{ padding: 14, fontSize: 12, color: "var(--text-muted)" }}>
                  {t.zipEmpty}
                </div>
              ) : (
                <div className="zip-entries-list">
                  {(zipCache[item.path] as ZipPreviewResult).entries.map((entry, idx) => (
                    <div key={`${entry.name}-${idx}`} className="zip-entry-row">
                      <span className="settings-path" title={entry.name}>
                        {entry.name}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0 }}>
                        {entry.isDir ? "DIR" : formatBytes(entry.uncompressedBytes, lang)}
                      </span>
                    </div>
                  ))}
                  {(zipCache[item.path] as ZipPreviewResult).totalEntries >
                    (zipCache[item.path] as ZipPreviewResult).entries.length && (
                    <div style={{ padding: "6px 8px", fontSize: 11, color: "var(--text-dim)" }}>
                      {t.zipMoreEntries}{" "}
                      {(zipCache[item.path] as ZipPreviewResult).totalEntries -
                        (zipCache[item.path] as ZipPreviewResult).entries.length}
                      ...
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="package-preview">
              <Package size={56} color="#f472b6" />
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                .{item.ext.toUpperCase()} · {formatBytes(item.sizeBytes, lang)}
              </div>
              <div
                style={{
                  maxWidth: 270,
                  fontSize: 12,
                  color: "var(--text-muted)",
                  textAlign: "center",
                  lineHeight: 1.45,
                }}
              >
                {item.reason}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="qf-dock">
        <div className="qf-dock-header">
          <span>{t.quickDockTitle}</span>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onOpenQuickFoldersConfig}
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
            {t.quickDockSetup}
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
                title={`${qf.path}`}
                onClick={() => onMoveToQuickFolder([], qf)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOverSlotId(qf.id);
                }}
                onDragLeave={() => setDragOverSlotId(null)}
                onDrop={(e) => handleDropOnFolder(e, qf)}
              >
                <span className={`qf-num qf-c-${qf.color}`}>{quickFolderKeyLabel(idx)}</span>
                <span className="qf-label">{qf.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="preview-actions">
        <button
          className="btn btn-danger"
          disabled={checkedCount === 0 && item.isRunningApp}
          onClick={onTrashSingleOrChecked}
        >
          <Trash2 size={15} />
          {checkedCount > 1
            ? `${t.toTrashBtn} (${checkedCount})`
            : t.toTrashHot}
        </button>

        <button className="btn btn-cyan" onClick={onKeepAndNext}>
          <CheckCircle2 size={15} />
          {t.keepHot}
        </button>

        <button className="btn" onClick={onMoveToFolder}>
          <FolderInput size={15} />
          {t.moveToBtn}
        </button>

        <button className="btn" onClick={() => onWhitelist(item)}>
          <ShieldCheck size={15} color="#34d399" />
          {t.whitelistBtn}
        </button>

        <button className="btn" onClick={() => onReveal(item.path)}>
          <FolderOpen size={15} />
          {t.explorerBtn}
        </button>

        <button className="btn" onClick={() => onOpenDefault(item.path)}>
          <ExternalLink size={15} />
          {t.openBtn}
        </button>
      </div>

      <div className="preview-meta">
        {item.isRunningApp && (
          <div className="doc-warning">
            <ShieldCheck size={14} />
            <span>{t.runningBadge}</span>
          </div>
        )}

        {item.isDocumentLikely && (
          <div className="doc-warning-row">
            <div className="doc-warning" style={{ flex: 1 }}>
              <ShieldAlert size={14} />
              <span>{item.ocrHint ?? t.docBadge}</span>
            </div>
            {suggestedDocFolder && (
              <button
                type="button"
                className="btn btn-cyan"
                style={{ padding: "4px 9px", fontSize: 11 }}
                onClick={() =>
                  onMoveToQuickFolder([item.path], suggestedDocFolder)
                }
              >
                → {suggestedDocFolder.label}
              </button>
            )}
          </div>
        )}

        <div className="reason-tag">
          <Sparkles size={12} />
          {item.reason}
          {item.isDuplicate
            ? ` · ${t.exactDup}`
            : item.isSimilar
            ? ` · ${t.visualSim}`
            : item.isOldVersion
            ? ` · ${t.oldVerBadge}`
            : ""}
        </div>

        <div className="meta-row">
          <span className="meta-key">{t.folderLabel}</span>
          <span className="meta-val">{item.folderName}</span>
        </div>

        {item.width && item.height && (
          <div className="meta-row">
            <span className="meta-key">{t.resolutionLabel}</span>
            <span className="meta-val">
              {item.width} × {item.height} px
            </span>
          </div>
        )}

        {item.durationSecs !== null && (
          <div className="meta-row">
            <span className="meta-key">{t.durationLabel}</span>
            <span className="meta-val">
              {formatDuration(item.durationSecs)}
            </span>
          </div>
        )}

        <div className="meta-row">
          <span className="meta-key">{t.createdLabel}</span>
          <span className="meta-val">
            {formatDate(item.createdMs || item.modifiedMs, lang)}
          </span>
        </div>

        <div className="meta-row">
          <span className="meta-key">{t.modifiedLabel}</span>
          <span className="meta-val">{formatDate(item.modifiedMs, lang)}</span>
        </div>

        <div className="meta-row">
          <span className="meta-key">{t.pathLabel}</span>
          <span
            className="meta-val"
            style={{ fontSize: 11, color: "var(--text-muted)", cursor: "pointer" }}
            onClick={() => void navigator.clipboard?.writeText(item.path)}
            title={t.pathCopied}
          >
            {item.path}
          </span>
        </div>
      </div>
    </aside>
  );
}
