import {
  Clock,
  Copy,
  FileText,
  FileWarning,
  Film,
  FolderPlus,
  FolderX,
  HardDrive,
  History,
  Image as ImageIcon,
  Info,
  Layers,
  Monitor,
  Package,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import logoUrl from "../assets/logo.png";
import { UI_TEXT, type Lang } from "../i18n";
import type { CategoryKey, FolderOption, ScanProgress, ScanStats } from "../types";
import { formatBytes, getCategoryMeta } from "../utils/format";

interface SidebarProps {
  lang: Lang;
  onToggleLang: () => void;
  folders: FolderOption[];
  selectedFolders: Set<string>;
  onToggleFolder: (path: string) => void;
  onAddFolder: () => void;
  onRemoveCustomFolder: (path: string) => void;
  includeSubfolders: boolean;
  onToggleSubfolders: (val: boolean) => void;
  onScan: () => void;
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  isOcrRunning: boolean;
  activeCategory: CategoryKey;
  onSelectCategory: (cat: CategoryKey) => void;
  stats: ScanStats | null;
  documentsCount: number;
  documentsBytes: number;
  oldCount: number;
  oldBytes: number;
  largeCount: number;
  largeBytes: number;
  checkedCount: number;
  checkedBytes: number;
  freedSessionBytes: number;
  appVersion: string;
  hasUpdate: boolean;
  rulesCount: number;
  logCount: number;
  onOpenEmptyFolders: () => void;
  onOpenLog: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

const CATEGORY_ORDER: CategoryKey[] = [
  "all",
  "screenshots",
  "short_videos",
  "memes_web",
  "installers",
  "broken_temp",
  "duplicates",
  "documents",
  "old",
  "large",
  "other_media",
];

function CategoryIcon({ cat }: { cat: CategoryKey }) {
  switch (cat) {
    case "all":
      return <Layers size={15} className="text-slate-300" />;
    case "screenshots":
      return <Monitor size={15} className="text-sky-400" />;
    case "short_videos":
      return <Film size={15} className="text-violet-400" />;
    case "memes_web":
      return <Sparkles size={15} className="text-amber-400" />;
    case "installers":
      return <Package size={15} className="text-pink-400" />;
    case "broken_temp":
      return <FileWarning size={15} className="text-red-400" />;
    case "duplicates":
      return <Copy size={15} className="text-rose-400" />;
    case "documents":
      return <FileText size={15} className="text-teal-400" />;
    case "old":
      return <Clock size={15} className="text-orange-400" />;
    case "large":
      return <HardDrive size={15} className="text-emerald-400" />;
    case "other_media":
      return <ImageIcon size={15} className="text-slate-400" />;
  }
}

export function Sidebar({
  lang,
  onToggleLang,
  folders,
  selectedFolders,
  onToggleFolder,
  onAddFolder,
  onRemoveCustomFolder,
  includeSubfolders,
  onToggleSubfolders,
  onScan,
  isScanning,
  scanProgress,
  isOcrRunning,
  activeCategory,
  onSelectCategory,
  stats,
  documentsCount,
  documentsBytes,
  oldCount,
  oldBytes,
  largeCount,
  largeBytes,
  checkedCount,
  checkedBytes,
  freedSessionBytes,
  appVersion,
  hasUpdate,
  rulesCount,
  logCount,
  onOpenEmptyFolders,
  onOpenLog,
  onOpenSettings,
  onOpenAbout,
}: SidebarProps) {
  const t = UI_TEXT[lang];

  const getCatStats = (cat: CategoryKey): [number, number] => {
    if (!stats) return [0, 0];
    switch (cat) {
      case "all":
        return [stats.totalFiles, stats.totalBytes];
      case "screenshots":
        return [stats.screenshotsCount, stats.screenshotsBytes];
      case "short_videos":
        return [stats.shortVideosCount, stats.shortVideosBytes];
      case "memes_web":
        return [stats.memesWebCount, stats.memesWebBytes];
      case "installers":
        return [stats.installersCount, stats.installersBytes];
      case "broken_temp":
        return [stats.brokenTempCount, stats.brokenTempBytes];
      case "duplicates":
        return [stats.duplicatesCount, stats.duplicatesBytes];
      case "documents":
        return [documentsCount, documentsBytes];
      case "old":
        return [oldCount, oldBytes];
      case "large":
        return [largeCount, largeBytes];
      case "other_media":
        return [stats.otherMediaCount, stats.otherMediaBytes];
    }
  };

  const progressText = (() => {
    if (!isScanning) return t.scanBtn;
    if (!scanProgress) return t.scanningBtn;
    if (scanProgress.phase === "walk") {
      return `${t.scanPhaseWalk} ${scanProgress.processed || ""}`.trim();
    }
    if (scanProgress.phase === "metadata" && scanProgress.total > 0) {
      return `${t.scanPhaseMeta} (${scanProgress.processed}/${scanProgress.total})`;
    }
    if (scanProgress.phase === "duplicates") {
      return t.scanPhaseDup;
    }
    return t.scanningBtn;
  })();

  return (
    <aside className="panel">
      <div className="brand-header" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <img src={logoUrl} alt="ClutterCut" className="brand-logo" />
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">ClutterCut</div>
            <div className="brand-subtitle">{t.subtitle}</div>
          </div>
        </div>
        <button
          type="button"
          className="lang-pill"
          onClick={onToggleLang}
          title="RU / EN"
        >
          {lang.toUpperCase()}
        </button>
      </div>

      <div className="sidebar-scroll">
        <div>
          <div className="section-label">
            <span>{t.foldersTitle}</span>
            <button
              className="icon-btn-sm"
              onClick={onAddFolder}
              title={t.addFolderTitle}
            >
              <FolderPlus size={15} />
            </button>
          </div>

          <div className="folder-list">
            {folders.map((folder) => {
              const checked = selectedFolders.has(folder.path);
              const isCustom = folder.id.startsWith("custom-");
              return (
                <label
                  key={folder.path}
                  className={`folder-item ${checked ? "active" : ""}`}
                  title={folder.path}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleFolder(folder.path)}
                  />
                  <span className="folder-name">{folder.label}</span>
                  {isCustom && (
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={(e) => {
                        e.preventDefault();
                        onRemoveCustomFolder(folder.path);
                      }}
                      title={t.removeFromList}
                    >
                      ×
                    </button>
                  )}
                </label>
              );
            })}
          </div>

          <label className="toggle-row">
            <span>{t.includeSubfolders}</span>
            <input
              type="checkbox"
              checked={includeSubfolders}
              onChange={(e) => onToggleSubfolders(e.target.checked)}
            />
          </label>

          <button
            className="btn btn-primary"
            style={{ width: "100%", marginTop: 8 }}
            onClick={onScan}
            disabled={isScanning || selectedFolders.size === 0}
          >
            {isScanning ? (
              <RefreshCw size={15} className="spin" />
            ) : (
              <Scissors size={15} />
            )}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {progressText}
            </span>
          </button>

          <button
            type="button"
            className="btn"
            style={{ width: "100%", marginTop: 6, padding: "6px 10px", fontSize: 12 }}
            onClick={onOpenEmptyFolders}
            disabled={selectedFolders.size === 0}
          >
            <FolderX size={14} color="#fbbf24" />
            {t.emptyFoldersBtn}
          </button>
        </div>

        <div>
          <div className="section-label">
            <span>{t.categoriesTitle}</span>
            {isOcrRunning ? (
              <span style={{ color: "#38bdf8" }}>OCR...</span>
            ) : (
              stats && (
                <span>
                  {stats.scanDurationMs} {t.msUnit}
                </span>
              )
            )}
          </div>

          <div className="category-list">
            {CATEGORY_ORDER.map((cat) => {
              const [count, bytes] = getCatStats(cat);
              const meta = getCategoryMeta(cat, lang);
              return (
                <button
                  key={cat}
                  className={`cat-btn ${activeCategory === cat ? "active" : ""}`}
                  onClick={() => onSelectCategory(cat)}
                  title={meta.hint}
                >
                  <span className="cat-left">
                    <CategoryIcon cat={cat} />
                    <span className="cat-name">{meta.label}</span>
                  </span>
                  <span className="cat-meta">
                    <span className="cat-count">{count}</span>
                    <span className="cat-bytes">{formatBytes(bytes, lang)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="stat-row">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Trash2 size={13} color="#ff6b6b" /> {t.markedLabel}
          </span>
          <strong>
            {checkedCount} {t.pcsUnit} · {formatBytes(checkedBytes, lang)}
          </strong>
        </div>
        <div className="stat-row freed">
          <span>{t.freedLabel}</span>
          <strong>{formatBytes(freedSessionBytes, lang)}</strong>
        </div>

        <div className="footer-buttons-3">
          <button
            type="button"
            className="btn about-trigger"
            onClick={onOpenSettings}
            title={t.settingsBtn}
          >
            <SlidersHorizontal size={13} />
            <span>{t.settingsBtn}</span>
            {rulesCount > 0 && (
              <span className="version-badge" style={{ fontSize: 10 }}>
                {rulesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn about-trigger"
            onClick={onOpenLog}
            title={t.logTitle}
          >
            <History size={13} />
            <span>{t.logBtn}</span>
            {logCount > 0 && (
              <span className="version-badge" style={{ fontSize: 10 }}>
                {logCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn about-trigger"
            onClick={onOpenAbout}
            title={`v${appVersion}`}
          >
            <Info size={13} />
            <span>v{appVersion}</span>
            {hasUpdate && <span className="update-dot" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
