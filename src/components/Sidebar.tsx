import {
  Clock,
  Copy,
  FileText,
  Film,
  FolderPlus,
  FolderX,
  HardDrive,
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
import type { CategoryKey, FolderOption, ScanStats } from "../types";
import { CATEGORY_META, formatBytes } from "../utils/format";

interface SidebarProps {
  folders: FolderOption[];
  selectedFolders: Set<string>;
  onToggleFolder: (path: string) => void;
  onAddFolder: () => void;
  onRemoveCustomFolder: (path: string) => void;
  includeSubfolders: boolean;
  onToggleSubfolders: (val: boolean) => void;
  onScan: () => void;
  isScanning: boolean;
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
  onOpenEmptyFolders: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

const CATEGORY_ORDER: CategoryKey[] = [
  "all",
  "screenshots",
  "short_videos",
  "memes_web",
  "installers",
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
  folders,
  selectedFolders,
  onToggleFolder,
  onAddFolder,
  onRemoveCustomFolder,
  includeSubfolders,
  onToggleSubfolders,
  onScan,
  isScanning,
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
  onOpenEmptyFolders,
  onOpenSettings,
  onOpenAbout,
}: SidebarProps) {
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

  return (
    <aside className="panel">
      <div className="brand-header">
        <img src={logoUrl} alt="ClutterCut" className="brand-logo" />
        <div>
          <div className="brand-title">
            <span>ClutterCut</span>
          </div>
          <div className="brand-subtitle">Умная чистка медиа и загрузок</div>
        </div>
      </div>

      <div className="sidebar-scroll">
        <div>
          <div className="section-label">
            <span>Папки для проверки</span>
            <button
              className="icon-btn-sm"
              onClick={onAddFolder}
              title="Добавить свою папку"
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
                      title="Убрать из списка"
                    >
                      ×
                    </button>
                  )}
                </label>
              );
            })}
          </div>

          <label className="toggle-row">
            <span>Сканировать подпапки</span>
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
              <>
                <RefreshCw size={15} className="spin" />
                Сканирую...
              </>
            ) : (
              <>
                <Scissors size={15} />
                Сканировать папки
              </>
            )}
          </button>

          <button
            type="button"
            className="btn"
            style={{ width: "100%", marginTop: 6, padding: "6px 10px", fontSize: 12 }}
            onClick={onOpenEmptyFolders}
            disabled={selectedFolders.size === 0}
            title="Найти и удалить пустые подпапки в выбранных каталогах"
          >
            <FolderX size={14} color="#fbbf24" />
            Найти пустые папки
          </button>
        </div>

        <div>
          <div className="section-label">
            <span>Категории</span>
            {isOcrRunning ? (
              <span style={{ color: "#38bdf8" }}>OCR...</span>
            ) : (
              stats && <span>{stats.scanDurationMs} мс</span>
            )}
          </div>

          <div className="category-list">
            {CATEGORY_ORDER.map((cat) => {
              const [count, bytes] = getCatStats(cat);
              const meta = CATEGORY_META[cat];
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
                    <span className="cat-bytes">{formatBytes(bytes)}</span>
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
            <Trash2 size={13} color="#ff6b6b" /> Отмечено:
          </span>
          <strong>
            {checkedCount} шт. · {formatBytes(checkedBytes)}
          </strong>
        </div>
        <div className="stat-row freed">
          <span>Освобождено за сессию:</span>
          <strong>{formatBytes(freedSessionBytes)}</strong>
        </div>

        <div className="footer-buttons">
          <button
            type="button"
            className="btn about-trigger"
            onClick={onOpenSettings}
            title="Исключения и белый список"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <SlidersHorizontal size={14} />
              Настройки
            </span>
            {rulesCount > 0 && (
              <span className="version-badge" style={{ fontSize: 10.5 }}>
                {rulesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn about-trigger"
            onClick={onOpenAbout}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Info size={14} />
              О программе
            </span>
            <span className="about-trigger-right">
              {hasUpdate && <span className="update-dot" title="Доступно обновление" />}
              <span style={{ color: "#94a3b8", fontSize: 11 }}>v{appVersion}</span>
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
