import type { Lang } from "./i18n";

export type CategoryKey =
  | "all"
  | "screenshots"
  | "short_videos"
  | "memes_web"
  | "installers"
  | "docs_files"
  | "broken_temp"
  | "duplicates"
  | "documents"
  | "old"
  | "large"
  | "other_media";

export type SortKey = "newest" | "largest" | "oldest" | "name";
export type ViewMode = "grid" | "list";
export type CardSize = "s" | "m" | "l";
export type ThemeMode = "dark" | "light";

export interface FolderOption {
  id: string;
  label: string;
  path: string;
  defaultSelected: boolean;
}

export interface ScanProgress {
  phase: string;
  processed: number;
  total: number;
}

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  folderName: string;
  ext: string;
  mediaKind: "image" | "video" | "package" | "doc" | "broken";
  category:
    | "screenshots"
    | "short_videos"
    | "memes_web"
    | "installers"
    | "docs_files"
    | "broken_temp"
    | "other_media";
  reason: string;
  sizeBytes: number;
  createdMs: number;
  modifiedMs: number;
  width: number | null;
  height: number | null;
  durationSecs: number | null;
  isDuplicate: boolean;
  isSimilar: boolean;
  duplicateGroup: string | null;
  isOld: boolean;
  isLarge: boolean;
  isOldVersion: boolean;
  versionGroup: string | null;
  isRunningApp: boolean;
  isDocumentLikely?: boolean;
  ocrHint?: string;
}

export interface FolderSummary {
  path: string;
  name: string;
  fileCount: number;
  totalBytes: number;
}

export interface ZipEntryInfo {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
  isDir: boolean;
}

export interface ZipPreviewResult {
  entries: ZipEntryInfo[];
  totalEntries: number;
  totalUncompressed: number;
}

export interface ScanProfile {
  id: string;
  name: string;
  folders: string[];
  includeSubfolders: boolean;
  includePackages: boolean;
  includeDocs: boolean;
}

export interface ScanStats {
  totalFiles: number;
  totalBytes: number;
  screenshotsCount: number;
  screenshotsBytes: number;
  shortVideosCount: number;
  shortVideosBytes: number;
  memesWebCount: number;
  memesWebBytes: number;
  installersCount: number;
  installersBytes: number;
  docsFilesCount: number;
  docsFilesBytes: number;
  brokenTempCount: number;
  brokenTempBytes: number;
  otherMediaCount: number;
  otherMediaBytes: number;
  duplicatesCount: number;
  duplicatesBytes: number;
  scanDurationMs: number;
}

export interface ScanResult {
  items: MediaItem[];
  stats: ScanStats;
  scannedFolders: string[];
  heavyFolders: FolderSummary[];
}

export interface OcrMatch {
  path: string;
  isDocumentLikely: boolean;
  hint: string;
}

export interface ThumbResult {
  path: string;
  thumbPath: string;
}

export interface ThumbCacheStats {
  fileCount: number;
  totalBytes: number;
}

export interface ImageEditResult {
  path: string;
  width: number;
  height: number;
  sizeBytes: number;
  modifiedMs: number;
}

export type QuickColor = "amber" | "teal" | "sky" | "rose" | "violet" | "emerald";

export interface QuickFolder {
  id: string;
  label: string;
  path: string;
  color: QuickColor;
}

export interface AppSettings {
  selectedFolders: string[];
  customFolders: string[];
  excludedFolders: string[];
  whitelistedPaths: string[];
  quickFolders: QuickFolder[];
  includeSubfolders: boolean;
  includePackages: boolean;
  includeDocs: boolean;
  enableOcr: boolean;
  minimizeToTray: boolean;
  autostart: boolean;
  watchdogGb: number;
  scanProfiles: ScanProfile[];
  activeProfileId: string | null;
  sortKey: SortKey;
  language: Lang;
  theme: ThemeMode;
  cardSize: CardSize;
  previewWidth: number;
}

export interface MoveEntry {
  from: string;
  to: string;
}

export interface DetailedMoveResult {
  moved: MoveEntry[];
  failed: FailedAction[];
}

export interface RenameEntry {
  oldPath: string;
  newPath: string;
  newName: string;
  newFolderName: string;
}

export interface BatchRenameResult {
  renamed: RenameEntry[];
  failed: FailedAction[];
}

export type UndoAction =
  | {
      kind: "move";
      label: string;
      entries: MoveEntry[];
      snapshotItems: MediaItem[];
    }
  | {
      kind: "rename";
      label: string;
      entries: RenameEntry[];
    };

export interface SessionLogEntry {
  id: string;
  timestampMs: number;
  kind: "trash" | "move" | "rename" | "edit" | "whitelist" | "empty_folders" | "folder_trash";
  summary: string;
}

export interface FailedAction {
  path: string;
  error: string;
}

export interface TrashResult {
  trashedPaths: string[];
  freedBytes: number;
  failed: FailedAction[];
}

export interface MoveResult {
  processedPaths: string[];
  failed: FailedAction[];
}

export interface ReleaseAsset {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseUrl: string;
  publishedAt: string | null;
  notes: string;
  assets: ReleaseAsset[];
}
