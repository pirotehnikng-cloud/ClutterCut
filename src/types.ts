export type CategoryKey =
  | "all"
  | "screenshots"
  | "short_videos"
  | "memes_web"
  | "installers"
  | "duplicates"
  | "documents"
  | "old"
  | "large"
  | "other_media";

export type SortKey = "newest" | "largest" | "oldest" | "name";
export type ViewMode = "grid" | "list";

export interface FolderOption {
  id: string;
  label: string;
  path: string;
  defaultSelected: boolean;
}

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  folderName: string;
  ext: string;
  mediaKind: "image" | "video" | "package";
  category:
    | "screenshots"
    | "short_videos"
    | "memes_web"
    | "installers"
    | "other_media";
  reason: string;
  sizeBytes: number;
  modifiedMs: number;
  width: number | null;
  height: number | null;
  durationSecs: number | null;
  isDuplicate: boolean;
  isSimilar: boolean;
  duplicateGroup: string | null;
  isOld: boolean;
  isLarge: boolean;
  isDocumentLikely?: boolean;
  ocrHint?: string;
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
}

export interface OcrMatch {
  path: string;
  isDocumentLikely: boolean;
  hint: string;
}

export interface AppSettings {
  selectedFolders: string[];
  customFolders: string[];
  excludedFolders: string[];
  whitelistedPaths: string[];
  includeSubfolders: boolean;
  includePackages: boolean;
  enableOcr: boolean;
  sortKey: SortKey;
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
