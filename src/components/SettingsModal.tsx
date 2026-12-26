import { useEffect } from "react";
import { FolderMinus, FolderPlus, ShieldCheck, Trash2, X } from "lucide-react";
import type { AppSettings } from "../types";

interface SettingsModalProps {
  settings: AppSettings;
  onAddExcludedFolder: () => void;
  onRemoveExcludedFolder: (path: string) => void;
  onRemoveWhitelistPath: (path: string) => void;
  onClearWhitelist: () => void;
  onToggleIncludePackages: (val: boolean) => void;
  onToggleEnableOcr: (val: boolean) => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  onAddExcludedFolder,
  onRemoveExcludedFolder,
  onRemoveWhitelistPath,
  onClearWhitelist,
  onToggleIncludePackages,
  onToggleEnableOcr,
  onClose,
}: SettingsModalProps) {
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
            Настройки и белый список
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
            Параметры сохраняются автоматически между запусками ClutterCut.
          </p>
        </div>

        <div className="update-box">
          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                Искать старые установщики и архивы
              </div>
              <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
                Показывать .exe, .msi, .zip, .rar, .7z, .iso в отдельной категории
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includePackages}
              onChange={(e) => onToggleIncludePackages(e.target.checked)}
            />
          </label>

          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                Защита документов (Windows OCR)
              </div>
              <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
                Локально распознаёт текст на скринах и фото, помечая чеки и паспорта
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.enableOcr}
              onChange={(e) => onToggleEnableOcr(e.target.checked)}
            />
          </label>
        </div>

        <div className="update-box">
          <div className="update-box-header">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
              <FolderMinus size={15} color="#f59e0b" />
              Папки-исключения ({settings.excludedFolders.length})
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={onAddExcludedFolder}
            >
              <FolderPlus size={13} />
              Добавить
            </button>
          </div>

          {settings.excludedFolders.length === 0 ? (
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Нет исключённых папок. Добавьте каталоги с проектами или личными архивами, чтобы сканер их не трогал.
            </div>
          ) : (
            <div className="settings-list">
              {settings.excludedFolders.map((p) => (
                <div key={p} className="settings-list-row">
                  <span className="settings-path" title={p}>
                    {p}
                  </span>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => onRemoveExcludedFolder(p)}
                    title="Убрать из исключений"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="update-box">
          <div className="update-box-header">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
              <ShieldCheck size={15} color="#34d399" />
              Белый список файлов ({settings.whitelistedPaths.length})
            </span>
            {settings.whitelistedPaths.length > 0 && (
              <button
                type="button"
                className="btn"
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={onClearWhitelist}
              >
                Очистить всё
              </button>
            )}
          </div>

          {settings.whitelistedPaths.length === 0 ? (
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Отмечайте важные файлы кнопкой «В белый список» — программа больше никогда не предложит их удалить.
            </div>
          ) : (
            <div className="settings-list">
              {settings.whitelistedPaths.map((p) => (
                <div key={p} className="settings-list-row">
                  <span className="settings-path" title={p}>
                    {p}
                  </span>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => onRemoveWhitelistPath(p)}
                    title="Вернуть в сканирование"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
