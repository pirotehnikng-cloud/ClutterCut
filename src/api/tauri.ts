import { getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Lang } from "../i18n";
import type {
  AppSettings,
  BatchRenameResult,
  DetailedMoveResult,
  FolderOption,
  ImageEditResult,
  MediaItem,
  MoveEntry,
  OcrMatch,
  QuickFolder,
  RenameEntry,
  ScanProgress,
  ScanResult,
  ThumbCacheStats,
  ThumbResult,
  TrashResult,
  UpdateCheckResult,
  ZipPreviewResult,
} from "../types";

export const REPO_URL = "https://github.com/pirotehnikng-cloud/ClutterCut";
export const RELEASES_URL = `${REPO_URL}/releases`;
const LATEST_RELEASE_API =
  "https://api.github.com/repos/pirotehnikng-cloud/ClutterCut/releases/latest";
const SETTINGS_STORAGE_KEY = "cluttercut_demo_settings_v3";

export function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toMediaUrl(filePath: string): string {
  if (!isTauriEnv()) return filePath;
  return convertFileSrc(filePath);
}

const DEFAULT_SETTINGS: AppSettings = {
  selectedFolders: [],
  customFolders: [],
  excludedFolders: [],
  whitelistedPaths: [],
  quickFolders: [],
  includeSubfolders: true,
  includePackages: true,
  includeDocs: true,
  enableOcr: true,
  minimizeToTray: true,
  autostart: false,
  watchdogGb: 2,
  scanProfiles: [],
  activeProfileId: null,
  sortKey: "newest",
  language: "ru",
  theme: "dark",
  cardSize: "m",
  previewWidth: 440,
};

const DEMO_FOLDERS: FolderOption[] = [
  { id: "downloads", label: "Downloads", path: "C:\\Users\\Demo\\Downloads", defaultSelected: true },
  { id: "desktop", label: "Desktop", path: "C:\\Users\\Demo\\Desktop", defaultSelected: true },
  { id: "screenshots", label: "Screenshots", path: "C:\\Users\\Demo\\Pictures\\Screenshots", defaultSelected: true },
];

function makeSvgDataUrl(title: string, bg1: string, bg2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="800" height="500" fill="url(#g)"/>
    <text x="50%" y="50%" fill="#ffffff" font-family="system-ui,sans-serif" font-size="32" font-weight="600" text-anchor="middle" dominant-baseline="middle">${title}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_ITEMS: MediaItem[] = [
  {
    id: "demo-1",
    name: "Screenshot_2026-12-24_1842.png",
    path: makeSvgDataUrl("Screenshot 1920×1080", "#0ea5e9", "#312e81"),
    folderName: "Screenshots",
    ext: "png",
    mediaKind: "image",
    category: "screenshots",
    reason: "1920×1080",
    sizeBytes: 1_840_000,
    createdMs: Date.now() - 2 * 86400_000,
    modifiedMs: Date.now() - 2 * 86400_000,
    width: 1920,
    height: 1080,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: null,
    isRunningApp: false,
    isDocumentLikely: true,
    ocrHint: "Document / Receipt (OCR)",
  },
  {
    id: "demo-2",
    name: "photo_2026-11-02_meme.webp",
    path: makeSvgDataUrl("Telegram Meme (.webp)", "#f59e0b", "#be123c"),
    folderName: "Telegram Desktop",
    ext: "webp",
    mediaKind: "image",
    category: "memes_web",
    reason: ".webp",
    sizeBytes: 245_000,
    createdMs: Date.now() - 18 * 86400_000,
    modifiedMs: Date.now() - 18 * 86400_000,
    width: 800,
    height: 800,
    durationSecs: null,
    isDuplicate: true,
    isSimilar: false,
    duplicateGroup: "exact:a1b2c3d4",
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: null,
    isRunningApp: false,
  },
  {
    id: "demo-3",
    name: "photo_2026-11-02_meme (1).webp",
    path: makeSvgDataUrl("Meme Copy (.webp)", "#f59e0b", "#be123c"),
    folderName: "Downloads",
    ext: "webp",
    mediaKind: "image",
    category: "memes_web",
    reason: ".webp",
    sizeBytes: 245_000,
    createdMs: Date.now() - 10 * 86400_000,
    modifiedMs: Date.now() - 10 * 86400_000,
    width: 800,
    height: 800,
    durationSecs: null,
    isDuplicate: true,
    isSimilar: false,
    duplicateGroup: "exact:a1b2c3d4",
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: null,
    isRunningApp: false,
  },
  {
    id: "demo-4",
    name: "DiscordSetup.exe",
    path: "C:\\Users\\Demo\\Downloads\\DiscordSetup.exe",
    folderName: "Downloads",
    ext: "exe",
    mediaKind: "package",
    category: "installers",
    reason: "Installer (.exe)",
    sizeBytes: 94_500_000,
    createdMs: Date.now() - 110 * 86400_000,
    modifiedMs: Date.now() - 110 * 86400_000,
    width: null,
    height: null,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: true,
    isLarge: true,
    isOldVersion: true,
    versionGroup: "discordsetup-<ver>.exe",
    isRunningApp: false,
  },
  {
    id: "demo-5",
    name: "Unconfirmed 48291.crdownload",
    path: "C:\\Users\\Demo\\Downloads\\Unconfirmed 48291.crdownload",
    folderName: "Downloads",
    ext: "crdownload",
    mediaKind: "broken",
    category: "broken_temp",
    reason: "Incomplete (.crdownload)",
    sizeBytes: 12_400_000,
    createdMs: Date.now() - 5 * 86400_000,
    modifiedMs: Date.now() - 5 * 86400_000,
    width: null,
    height: null,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: null,
    isRunningApp: false,
  },
  {
    id: "demo-6",
    name: "AntiPod-v2.5.0-windows-x64.zip",
    path: "C:\\Users\\Demo\\Downloads\\AntiPod-v2.5.0-windows-x64.zip",
    folderName: "Downloads",
    ext: "zip",
    mediaKind: "package",
    category: "installers",
    reason: "Archive (.zip)",
    sizeBytes: 3_620_000,
    createdMs: Date.now() - 3 * 86400_000,
    modifiedMs: Date.now() - 3 * 86400_000,
    width: null,
    height: null,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: "antipod-v<ver>-windows-x64.zip",
    isRunningApp: false,
  },
  {
    id: "demo-7",
    name: "AntiPod-v2.4.1-windows-x64.zip",
    path: "C:\\Users\\Demo\\Downloads\\AntiPod-v2.4.1-windows-x64.zip",
    folderName: "Downloads",
    ext: "zip",
    mediaKind: "package",
    category: "installers",
    reason: "Archive (.zip)",
    sizeBytes: 3_610_000,
    createdMs: Date.now() - 12 * 86400_000,
    modifiedMs: Date.now() - 12 * 86400_000,
    width: null,
    height: null,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
    isOldVersion: true,
    versionGroup: "antipod-v<ver>-windows-x64.zip",
    isRunningApp: false,
  },
  {
    id: "demo-8",
    name: "Invoice_Dec_2026.pdf",
    path: "C:\\Users\\Demo\\Downloads\\Invoice_Dec_2026.pdf",
    folderName: "Downloads",
    ext: "pdf",
    mediaKind: "doc",
    category: "docs_files",
    reason: "PDF Document",
    sizeBytes: 418_000,
    createdMs: Date.now() - 4 * 86400_000,
    modifiedMs: Date.now() - 4 * 86400_000,
    width: null,
    height: null,
    durationSecs: null,
    isDuplicate: false,
    isSimilar: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
    isOldVersion: false,
    versionGroup: null,
    isRunningApp: false,
    isDocumentLikely: true,
  },
];

export async function listenScanProgress(
  handler: (p: ScanProgress) => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<ScanProgress>("scan-progress", (e) => handler(e.payload));
}

export async function listenTrayQuickScan(
  handler: () => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<void>("tray-quick-scan", () => handler());
}

export async function getDefaultFolders(): Promise<FolderOption[]> {
  if (!isTauriEnv()) return DEMO_FOLDERS;
  return invoke<FolderOption[]>("get_default_folders");
}

export async function getSuggestedQuickFolders(
  lang: Lang
): Promise<QuickFolder[]> {
  if (!isTauriEnv()) {
    return lang === "en"
      ? [
          { id: "preset-memes", label: "Memes", path: "C:\\Users\\Demo\\Pictures\\ClutterCut\\Memes", color: "amber" },
          { id: "preset-docs", label: "Receipts & Docs", path: "C:\\Users\\Demo\\Documents\\ClutterCut\\Receipts & Docs", color: "teal" },
          { id: "preset-work", label: "Work", path: "C:\\Users\\Demo\\Documents\\ClutterCut\\Work", color: "sky" },
          { id: "preset-personal", label: "Personal Photos", path: "C:\\Users\\Demo\\Pictures\\ClutterCut\\Personal Photos", color: "rose" },
        ]
      : [
          { id: "preset-memes", label: "Мемы", path: "C:\\Users\\Demo\\Pictures\\ClutterCut\\Мемы", color: "amber" },
          { id: "preset-docs", label: "Чеки и документы", path: "C:\\Users\\Demo\\Documents\\ClutterCut\\Чеки и документы", color: "teal" },
          { id: "preset-work", label: "Работа", path: "C:\\Users\\Demo\\Documents\\ClutterCut\\Работа", color: "sky" },
          { id: "preset-personal", label: "Личные фото", path: "C:\\Users\\Demo\\Pictures\\ClutterCut\\Личные фото", color: "rose" },
        ];
  }
  return invoke<QuickFolder[]>("get_suggested_quick_folders", { lang });
}

export async function createFolderAt(
  parentDir: string,
  folderName: string
): Promise<string> {
  if (!isTauriEnv()) return `${parentDir}\\${folderName}`;
  return invoke<string>("create_folder_at", { parentDir, folderName });
}

export async function loadAppSettings(): Promise<AppSettings> {
  if (!isTauriEnv()) {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  }
  const loaded = await invoke<AppSettings>("load_app_settings");
  return { ...DEFAULT_SETTINGS, ...loaded };
}

export async function saveAppSettings(appSettings: AppSettings): Promise<void> {
  if (!isTauriEnv()) {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings));
    } catch {
      // ignore
    }
    return;
  }
  return invoke<void>("save_app_settings", { appSettings });
}

export async function pickFolder(title = "Select folder"): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const result = await open({ directory: true, multiple: false, title });
  return typeof result === "string" ? result : null;
}

export async function pickMultipleFolders(title = "Select folders"): Promise<string[]> {
  if (!isTauriEnv()) return [];
  const result = await open({ directory: true, multiple: true, title });
  if (Array.isArray(result)) return result;
  if (typeof result === "string") return [result];
  return [];
}

export async function pickTargetFolder(title = "Select destination"): Promise<string | null> {
  return pickFolder(title);
}

export async function scanMediaFolders(
  paths: string[],
  includeSubfolders: boolean,
  includePackages: boolean,
  includeDocs: boolean,
  excludedFolders: string[],
  whitelistedPaths: string[]
): Promise<ScanResult> {
  if (!isTauriEnv()) {
    const wl = new Set(whitelistedPaths.map((s) => s.toLowerCase()));
    const filtered = DEMO_ITEMS.filter(
      (i) =>
        (includePackages || i.mediaKind !== "package") &&
        (includeDocs || i.mediaKind !== "doc") &&
        !wl.has(i.id.toLowerCase())
    );
    return {
      items: filtered,
      scannedFolders: paths,
      heavyFolders: [
        { path: "C:\\Users\\Demo\\Downloads", name: "Downloads", fileCount: 6, totalBytes: 114_793_000 },
        { path: "C:\\Users\\Demo\\Pictures\\Screenshots", name: "Screenshots", fileCount: 1, totalBytes: 1_840_000 },
      ],
      stats: {
        totalFiles: filtered.length,
        totalBytes: filtered.reduce((a, b) => a + b.sizeBytes, 0),
        screenshotsCount: filtered.filter((i) => i.category === "screenshots").length,
        screenshotsBytes: 1_840_000,
        shortVideosCount: 0,
        shortVideosBytes: 0,
        memesWebCount: filtered.filter((i) => i.category === "memes_web").length,
        memesWebBytes: 490_000,
        installersCount: filtered.filter((i) => i.category === "installers").length,
        installersBytes: 101_730_000,
        docsFilesCount: filtered.filter((i) => i.category === "docs_files").length,
        docsFilesBytes: 418_000,
        brokenTempCount: filtered.filter((i) => i.category === "broken_temp").length,
        brokenTempBytes: 12_400_000,
        otherMediaCount: 0,
        otherMediaBytes: 0,
        duplicatesCount: filtered.filter((i) => i.isDuplicate || i.isSimilar).length,
        duplicatesBytes: 490_000,
        scanDurationMs: 12,
      },
    };
  }
  return invoke<ScanResult>("scan_media_folders", {
    paths,
    includeSubfolders,
    includePackages,
    includeDocs,
    excludedFolders,
    whitelistedPaths,
  });
}

export async function inspectZipArchive(path: string): Promise<ZipPreviewResult> {
  if (!isTauriEnv()) {
    return {
      totalEntries: 3,
      totalUncompressed: 4_850_000,
      entries: [
        { name: "antipod.exe", compressedBytes: 2_100_000, uncompressedBytes: 4_600_000, isDir: false },
        { name: "resources/config.json", compressedBytes: 1_200, uncompressedBytes: 4_200, isDir: false },
        { name: "README.txt", compressedBytes: 800, uncompressedBytes: 2_100, isDir: false },
      ],
    };
  }
  return invoke<ZipPreviewResult>("inspect_zip_archive", { path });
}

export async function previewTextFile(path: string): Promise<string> {
  if (!isTauriEnv()) {
    return "Demo text preview content...";
  }
  return invoke<string>("preview_text_file", { path });
}

export async function copyImageClipboard(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("copy_image_clipboard", { path });
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>("get_autostart_enabled");
}

export async function setAutostartEnabled(enabled: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("set_autostart_enabled", { enabled });
}

export async function detectDocumentsOcr(paths: string[]): Promise<OcrMatch[]> {
  if (!isTauriEnv() || paths.length === 0) return [];
  return invoke<OcrMatch[]>("detect_documents_ocr", { paths });
}

export async function generateThumbnails(paths: string[]): Promise<ThumbResult[]> {
  if (!isTauriEnv() || paths.length === 0) return [];
  return invoke<ThumbResult[]>("generate_thumbnails", { paths });
}

export async function getThumbCacheStats(): Promise<ThumbCacheStats> {
  if (!isTauriEnv()) return { fileCount: 0, totalBytes: 0 };
  return invoke<ThumbCacheStats>("thumb_cache_stats");
}

export async function pruneThumbCache(maxAgeDays?: number): Promise<number> {
  if (!isTauriEnv()) return 0;
  return invoke<number>("prune_thumb_cache", { maxAgeDays: maxAgeDays ?? null });
}

export async function rotateImage90(
  path: string,
  clockwise: boolean
): Promise<ImageEditResult> {
  if (!isTauriEnv()) {
    return { path, width: 1920, height: 1080, sizeBytes: 1_840_000, modifiedMs: Date.now() };
  }
  return invoke<ImageEditResult>("rotate_image_90", { path, clockwise });
}

export async function cropImageArea(
  path: string,
  x: number,
  y: number,
  width: number,
  height: number
): Promise<ImageEditResult> {
  if (!isTauriEnv()) {
    return { path, width: 1280, height: 720, sizeBytes: 1_200_000, modifiedMs: Date.now() };
  }
  return invoke<ImageEditResult>("crop_image_area", { path, x, y, width, height });
}

export async function stripExifImage(
  path: string,
  compressWeb: boolean
): Promise<ImageEditResult> {
  if (!isTauriEnv()) {
    return { path, width: 1920, height: 1080, sizeBytes: 640_000, modifiedMs: Date.now() };
  }
  return invoke<ImageEditResult>("strip_exif_image", { path, compressWeb });
}

export async function scanEmptyFolders(
  paths: string[],
  excludedFolders: string[]
): Promise<string[]> {
  if (!isTauriEnv()) return [];
  return invoke<string[]>("scan_empty_folders", { paths, excludedFolders });
}

export async function triggerAppUpdate(
  downloadUrl: string,
  assetName: string
): Promise<void> {
  if (!isTauriEnv()) {
    window.open(downloadUrl, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke<void>("trigger_app_update", { downloadUrl, assetName });
}

export async function sendToTrash(paths: string[]): Promise<TrashResult> {
  if (!isTauriEnv()) return { trashedPaths: paths, freedBytes: 0, failed: [] };
  return invoke<TrashResult>("send_to_trash", { paths });
}

export async function openInExplorer(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_in_explorer", { path });
}

export async function openWithDefaultApp(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_with_default_app", { path });
}

export async function openSystemRecycleBin(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_system_recycle_bin");
}

export async function moveFilesToTarget(
  paths: string[],
  targetDir: string
): Promise<DetailedMoveResult> {
  if (!isTauriEnv()) {
    return {
      moved: paths.map((p) => ({ from: p, to: `${targetDir}\\${p.split(/[\\/]/).pop()}` })),
      failed: [],
    };
  }
  return invoke<DetailedMoveResult>("move_files_to_target", { paths, targetDir });
}

export async function undoMovedFiles(entries: MoveEntry[]): Promise<DetailedMoveResult> {
  if (!isTauriEnv()) {
    return { moved: entries.map((e) => ({ from: e.to, to: e.from })), failed: [] };
  }
  return invoke<DetailedMoveResult>("undo_moved_files", { entries });
}

export async function renameFile(oldPath: string, newName: string): Promise<RenameEntry> {
  if (!isTauriEnv()) {
    return { oldPath, newPath: oldPath, newName, newFolderName: "Demo" };
  }
  return invoke<RenameEntry>("rename_file", { oldPath, newName });
}

export async function batchRenameFiles(
  entries: Array<{ oldPath: string; newName: string }>
): Promise<BatchRenameResult> {
  if (!isTauriEnv()) {
    return {
      renamed: entries.map((e) => ({
        oldPath: e.oldPath,
        newPath: e.oldPath,
        newName: e.newName,
        newFolderName: "Demo",
      })),
      failed: [],
    };
  }
  return invoke<BatchRenameResult>("batch_rename", { entries });
}

export async function autoOrganize(
  items: MediaItem[],
  targetRoot: string,
  mode: "by_month" | "by_category",
  lang: Lang
): Promise<DetailedMoveResult> {
  if (!isTauriEnv()) {
    return {
      moved: items.map((i) => ({ from: i.path, to: `${targetRoot}\\${i.name}` })),
      failed: [],
    };
  }
  const inputs = items.map((i) => ({
    path: i.path,
    category: i.category,
    modifiedMs: i.modifiedMs,
    isDocumentLikely: Boolean(i.isDocumentLikely),
  }));
  return invoke<DetailedMoveResult>("auto_organize", { inputs, targetRoot, mode, lang });
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriEnv()) return "0.7.1";
  try {
    return await getVersion();
  } catch {
    return "0.7.1";
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriEnv()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await openUrl(url);
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "").split("-")[0] || "0.0.0";
}

function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

interface GitHubReleaseApiResponse {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  body?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = await getAppVersion();
  const response = await fetch(LATEST_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}`);
  }
  const data = (await response.json()) as GitHubReleaseApiResponse;
  const latestVersion = normalizeVersion(data.tag_name ?? currentVersion);
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

  return {
    currentVersion: normalizeVersion(currentVersion),
    latestVersion,
    hasUpdate,
    releaseName: data.name || `ClutterCut v${latestVersion}`,
    releaseUrl: data.html_url || RELEASES_URL,
    publishedAt: data.published_at ?? null,
    notes: data.body?.trim() || "",
    assets: (data.assets ?? [])
      .filter((a) => Boolean(a.name && a.browser_download_url))
      .map((a) => ({
        name: a.name ?? "installer",
        downloadUrl: a.browser_download_url ?? RELEASES_URL,
        sizeBytes: a.size ?? 0,
      })),
  };
}
