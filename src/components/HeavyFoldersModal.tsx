import { useEffect } from "react";
import { Filter, FolderOpen, HardDrive, Trash2, X } from "lucide-react";
import { UI_TEXT, type Lang } from "../i18n";
import type { FolderSummary } from "../types";
import { formatBytes } from "../utils/format";

interface HeavyFoldersModalProps {
  lang: Lang;
  folders: FolderSummary[];
  onFilterFolder: (path: string) => void;
  onRevealFolder: (path: string) => void;
  onTrashFolder: (folder: FolderSummary) => void;
  onClose: () => void;
}

export function HeavyFoldersModal({
  lang,
  folders,
  onFilterFolder,
  onRevealFolder,
  onTrashFolder,
  onClose,
}: HeavyFoldersModalProps) {
  const t = UI_TEXT[lang];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const maxBytes = folders[0]?.totalBytes || 1;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="about-modal settings-modal" style={{ maxWidth: 640 }} role="dialog" aria-modal="true">
        <button
          type="button"
          className="icon-btn-sm about-close"
          onClick={onClose}
          title={t.closeEsc}
        >
          <X size={18} />
        </button>

        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <HardDrive size={18} color="#38bdf8" />
            {t.heavyFoldersTitle} ({folders.length})
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
            {t.heavyFoldersSubtitle}
          </p>
        </div>

        <div className="update-box">
          {folders.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--text-dim)" }}>
              {t.noHeavyFolders}
            </div>
          ) : (
            <div className="settings-list" style={{ maxHeight: 340, gap: 7 }}>
              {folders.map((folder) => {
                const pct = Math.max(4, Math.round((folder.totalBytes / maxBytes) * 100));
                return (
                  <div key={folder.path} className="heavy-folder-row">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5 }}>
                        <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {folder.name}
                        </strong>
                        <span style={{ flexShrink: 0, fontWeight: 600 }}>
                          {folder.fileCount} {t.filesUnit} · {formatBytes(folder.totalBytes, lang)}
                        </span>
                      </div>
                      <div className="settings-path" title={folder.path} style={{ fontSize: 11, marginTop: 2 }}>
                        {folder.path}
                      </div>
                      <div className="heavy-bar-track">
                        <div className="heavy-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-cyan"
                        style={{ padding: "5px 8px", fontSize: 11.5 }}
                        onClick={() => {
                          onFilterFolder(folder.path);
                          onClose();
                        }}
                        title={t.filterThisFolder}
                      >
                        <Filter size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "5px 8px", fontSize: 11.5 }}
                        onClick={() => onRevealFolder(folder.path)}
                        title={t.explorerBtn}
                      >
                        <FolderOpen size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: "5px 8px", fontSize: 11.5 }}
                        onClick={() => onTrashFolder(folder)}
                        title={t.deleteFolderBtn}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="about-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t.closeEsc}
          </button>
        </div>
      </div>
    </div>
  );
}
