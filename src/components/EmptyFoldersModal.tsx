import { useEffect } from "react";
import { FolderX, RefreshCw, Sparkles, Trash2, X } from "lucide-react";

interface EmptyFoldersModalProps {
  folders: string[];
  isScanning: boolean;
  onRescan: () => void;
  onTrashAll: () => void;
  onClose: () => void;
}

export function EmptyFoldersModal({
  folders,
  isScanning,
  onRescan,
  onTrashAll,
  onClose,
}: EmptyFoldersModalProps) {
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
          title="Закрыть (Esc)"
        >
          <X size={18} />
        </button>

        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            Пустые папки ({folders.length})
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
            Пустые подпапки внутри выбранных директорий (удаляются безопасно в
            Корзину Windows).
          </p>
        </div>

        <div className="update-box">
          {isScanning ? (
            <div className="update-msg muted">
              <RefreshCw size={15} className="spin" />
              Ищу пустые папки...
            </div>
          ) : folders.length === 0 ? (
            <div className="update-msg ok">
              <Sparkles size={16} />
              Пустых папок не найдено!
            </div>
          ) : (
            <div className="settings-list" style={{ maxHeight: 230 }}>
              {folders.map((p) => (
                <div key={p} className="settings-list-row">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                    <FolderX size={13} color="#fbbf24" style={{ flexShrink: 0 }} />
                    <span className="settings-path" title={p}>
                      {p}
                    </span>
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
            onClick={onRescan}
            disabled={isScanning}
          >
            <RefreshCw size={14} className={isScanning ? "spin" : ""} />
            Пересканировать
          </button>

          {folders.length > 0 && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={onTrashAll}
              disabled={isScanning}
            >
              <Trash2 size={14} />
              Удалить пустые ({folders.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
