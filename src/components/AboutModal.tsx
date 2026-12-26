import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Rocket,
  Sparkles,
  X,
} from "lucide-react";
import logoUrl from "../assets/logo.png";
import {
  isTauriEnv,
  openExternalUrl,
  RELEASES_URL,
  REPO_URL,
  triggerAppUpdate,
} from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { UpdateCheckResult } from "../types";
import { formatBytes } from "../utils/format";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "up_to_date"
  | "available"
  | "error";

interface AboutModalProps {
  lang: Lang;
  currentVersion: string;
  updateStatus: UpdateStatus;
  updateInfo: UpdateCheckResult | null;
  updateError: string | null;
  onCheckUpdates: () => void;
  onClose: () => void;
}

export function AboutModal({
  lang,
  currentVersion,
  updateStatus,
  updateInfo,
  updateError,
  onCheckUpdates,
  onClose,
}: AboutModalProps) {
  const t = UI_TEXT[lang];
  const isEn = lang === "en";
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const portableAsset = updateInfo?.assets.find((a) =>
    a.name.toLowerCase().includes("portable.exe")
  );
  const setupAsset = updateInfo?.assets.find((a) =>
    a.name.toLowerCase().includes("setup.exe")
  );

  const handleAutoInstall = async (url: string, name: string) => {
    setInstalling(true);
    setInstallError(null);
    try {
      await triggerAppUpdate(url, name);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
      setInstalling(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="about-modal" role="dialog" aria-modal="true">
        <button
          type="button"
          className="icon-btn-sm about-close"
          onClick={onClose}
          title={t.closeEsc}
        >
          <X size={18} />
        </button>

        <div className="about-hero">
          <img src={logoUrl} alt="ClutterCut" className="about-logo" />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                ClutterCut
              </h2>
              <span className="version-badge">v{currentVersion}</span>
            </div>
            <p
              style={{
                margin: "5px 0 0",
                color: "var(--text-muted)",
                fontSize: 12.5,
                lineHeight: 1.45,
              }}
            >
              {isEn
                ? "Visual dual-pane media & downloads organizer for screenshots, short clips, memes, duplicates, and old packages."
                : "Двухоконный визуальный сортировщик скриншотов, коротких видео, мемов, дубликатов и загрузок. Безопасно отправляет лишнее в Корзину Windows."}
            </p>
          </div>
        </div>

        <div className="about-tech">
          <span>Tauri 2 · Rust · React · TypeScript</span>
          <span>MIT License</span>
        </div>

        <div className="update-box">
          <div className="update-box-header">
            <span style={{ fontWeight: 600, fontSize: 13 }}>
              {isEn ? "Updates" : "Обновления программы"}
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={onCheckUpdates}
              disabled={updateStatus === "checking" || installing}
            >
              <RefreshCw
                size={13}
                className={updateStatus === "checking" ? "spin" : ""}
              />
              {updateStatus === "checking"
                ? isEn
                  ? "Checking..."
                  : "Проверяю..."
                : isEn
                ? "Check for updates"
                : "Проверить обновления"}
            </button>
          </div>

          {updateStatus === "idle" && (
            <div className="update-msg muted">
              {isEn
                ? "Checks official GitHub Releases."
                : "Проверка идёт через официальный релиз на GitHub."}
            </div>
          )}

          {updateStatus === "checking" && (
            <div className="update-msg muted">
              {isEn
                ? "Fetching latest ClutterCut release from GitHub..."
                : "Запрашиваю последний релиз ClutterCut на GitHub..."}
            </div>
          )}

          {updateStatus === "up_to_date" && (
            <div className="update-msg ok">
              <CheckCircle2 size={16} />
              <span>
                {isEn ? "You are on the latest version" : "У вас установлена последняя версия"} (
                <strong>v{updateInfo?.latestVersion ?? currentVersion}</strong>).
              </span>
            </div>
          )}

          {updateStatus === "available" && updateInfo && (
            <div className="update-available">
              <div className="update-msg new">
                <Sparkles size={16} />
                <span>
                  {isEn ? "New version available:" : "Доступна новая версия"}{" "}
                  <strong>v{updateInfo.latestVersion}</strong>!
                </span>
              </div>

              {updateInfo.notes && (
                <pre className="release-notes">{updateInfo.notes}</pre>
              )}

              {installError && (
                <div className="update-msg err">
                  <AlertCircle size={15} />
                  <span>{installError}</span>
                </div>
              )}

              <div className="update-downloads">
                {isTauriEnv() && portableAsset && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={installing}
                    onClick={() =>
                      void handleAutoInstall(
                        portableAsset.downloadUrl,
                        portableAsset.name
                      )
                    }
                  >
                    {installing ? (
                      <RefreshCw size={14} className="spin" />
                    ) : (
                      <Rocket size={14} />
                    )}
                    {installing
                      ? isEn
                        ? "Updating..."
                        : "Обновляю..."
                      : `${isEn ? "Update Portable" : "Обновить Portable"} (${formatBytes(portableAsset.sizeBytes, lang)})`}
                  </button>
                )}

                {isTauriEnv() && setupAsset && (
                  <button
                    type="button"
                    className="btn btn-cyan"
                    disabled={installing}
                    onClick={() =>
                      void handleAutoInstall(
                        setupAsset.downloadUrl,
                        setupAsset.name
                      )
                    }
                  >
                    <Download size={14} />
                    {isEn ? "Installer" : "Установщик"} ({formatBytes(setupAsset.sizeBytes, lang)})
                  </button>
                )}

                <button
                  type="button"
                  className="btn"
                  onClick={() => void openExternalUrl(updateInfo.releaseUrl)}
                >
                  <ExternalLink size={14} />
                  {isEn ? "Release page" : "Страница релиза"}
                </button>
              </div>
            </div>
          )}

          {updateStatus === "error" && (
            <div className="update-msg err">
              <AlertCircle size={16} />
              <span>
                {isEn ? "Failed to check updates" : "Не удалось проверить обновления"}
                {updateError ? `: ${updateError}` : "."}
              </span>
            </div>
          )}
        </div>

        <div className="about-footer">
          <button
            type="button"
            className="btn"
            onClick={() => void openExternalUrl(REPO_URL)}
          >
            <ExternalLink size={14} />
            GitHub
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => void openExternalUrl(RELEASES_URL)}
          >
            <Download size={14} />
            {isEn ? "All releases" : "Все релизы"}
          </button>
        </div>
      </div>
    </div>
  );
}
