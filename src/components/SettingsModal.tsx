import { useEffect, useState } from "react";
import {
  FolderMinus,
  FolderPlus,
  HardDrive,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { getThumbCacheStats, pruneThumbCache } from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { AppSettings, ThemeMode, ThumbCacheStats } from "../types";
import { formatBytes } from "../utils/format";

interface SettingsModalProps {
  settings: AppSettings;
  onChangeLanguage: (lang: Lang) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onAddExcludedFolder: () => void;
  onRemoveExcludedFolder: (path: string) => void;
  onRemoveWhitelistPath: (path: string) => void;
  onClearWhitelist: () => void;
  onToggleIncludePackages: (val: boolean) => void;
  onToggleIncludeDocs: (val: boolean) => void;
  onToggleEnableOcr: (val: boolean) => void;
  onToggleMinimizeToTray: (val: boolean) => void;
  onToggleAutostart: (val: boolean) => void;
  onChangeWatchdogGb: (gb: number) => void;
  onCacheCleared: (freedBytes: number) => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  onChangeLanguage,
  onChangeTheme,
  onAddExcludedFolder,
  onRemoveExcludedFolder,
  onRemoveWhitelistPath,
  onClearWhitelist,
  onToggleIncludePackages,
  onToggleIncludeDocs,
  onToggleEnableOcr,
  onToggleMinimizeToTray,
  onToggleAutostart,
  onChangeWatchdogGb,
  onCacheCleared,
  onClose,
}: SettingsModalProps) {
  const t = UI_TEXT[settings.language];
  const [cacheStats, setCacheStats] = useState<ThumbCacheStats>({
    fileCount: 0,
    totalBytes: 0,
  });

  useEffect(() => {
    getThumbCacheStats()
      .then(setCacheStats)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleClearCache = async () => {
    const freed = await pruneThumbCache();
    setCacheStats({ fileCount: 0, totalBytes: 0 });
    onCacheCleared(freed);
  };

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

        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            {t.settingsTitle}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
            {t.settingsSubtitle}
          </p>
        </div>

        <div className="update-box">
          <div className="settings-toggle">
            <span style={{ fontWeight: 600, fontSize: 12.5 }}>{t.langLabel}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={`btn ${settings.language === "ru" ? "btn-cyan" : ""}`}
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => onChangeLanguage("ru")}
              >
                Русский
              </button>
              <button
                type="button"
                className={`btn ${settings.language === "en" ? "btn-cyan" : ""}`}
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => onChangeLanguage("en")}
              >
                English
              </button>
            </div>
          </div>

          <div className="settings-toggle">
            <span style={{ fontWeight: 600, fontSize: 12.5 }}>{t.themeLabel}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={`btn ${settings.theme === "dark" ? "btn-cyan" : ""}`}
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => onChangeTheme("dark")}
              >
                {t.themeDark}
              </button>
              <button
                type="button"
                className={`btn ${settings.theme === "light" ? "btn-cyan" : ""}`}
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => onChangeTheme("light")}
              >
                {t.themeLight}
              </button>
            </div>
          </div>
        </div>

        <div className="update-box">
          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                {t.includePackagesTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.includePackagesHint}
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
                {t.includeDocsTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.includeDocsHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includeDocs}
              onChange={(e) => onToggleIncludeDocs(e.target.checked)}
            />
          </label>

          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                {t.ocrTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.ocrHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.enableOcr}
              onChange={(e) => onToggleEnableOcr(e.target.checked)}
            />
          </label>

          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                {t.minimizeToTrayTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.minimizeToTrayHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.minimizeToTray}
              onChange={(e) => onToggleMinimizeToTray(e.target.checked)}
            />
          </label>

          <label className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                {t.autostartTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.autostartHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autostart}
              onChange={(e) => onToggleAutostart(e.target.checked)}
            />
          </label>

          <div className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                {t.watchdogTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.watchdogHint}
              </div>
            </div>
            <select
              className="select-input"
              value={String(settings.watchdogGb)}
              onChange={(e) => onChangeWatchdogGb(Number(e.target.value))}
            >
              <option value="0">{t.watchdogOff}</option>
              <option value="1">≥ 1 GB</option>
              <option value="2">≥ 2 GB</option>
              <option value="5">≥ 5 GB</option>
              <option value="10">≥ 10 GB</option>
            </select>
          </div>

          <div className="settings-toggle">
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
                <HardDrive size={14} color="#38bdf8" />
                {t.thumbCacheTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {cacheStats.fileCount} {t.filesUnit} ·{" "}
                {formatBytes(cacheStats.totalBytes, settings.language)}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => void handleClearCache()}
              disabled={cacheStats.fileCount === 0}
            >
              {t.clearCacheBtn}
            </button>
          </div>
        </div>

        <div className="update-box">
          <div className="update-box-header">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
              <FolderMinus size={15} color="#f59e0b" />
              {t.excludedFoldersTitle} ({settings.excludedFolders.length})
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={onAddExcludedFolder}
            >
              <FolderPlus size={13} />
              {t.addBtn}
            </button>
          </div>

          {settings.excludedFolders.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
              {t.noExcludedHint}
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
              {t.whitelistTitle} ({settings.whitelistedPaths.length})
            </span>
            {settings.whitelistedPaths.length > 0 && (
              <button
                type="button"
                className="btn"
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={onClearWhitelist}
              >
                {t.clearAllWhitelist}
              </button>
            )}
          </div>

          {settings.whitelistedPaths.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
              {t.noWhitelistHint}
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
