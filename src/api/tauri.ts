import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  FolderOption,
  MediaItem,
  MoveResult,
  ScanResult,
  TrashResult,
} from "../types";

export function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toMediaUrl(filePath: string): string {
  if (!isTauriEnv()) return filePath;
  return convertFileSrc(filePath);
}

const DEMO_FOLDERS: FolderOption[] = [
  {
    id: "downloads",
    label: "Загрузки (Downloads)",
    path: "C:\\Users\\Demo\\Downloads",
    defaultSelected: true,
  },
  {
    id: "desktop",
    label: "Рабочий стол",
    path: "C:\\Users\\Demo\\Desktop",
    defaultSelected: true,
  },
  {
    id: "screenshots",
    label: "Снимки экрана (Screenshots)",
    path: "C:\\Users\\Demo\\Pictures\\Screenshots",
    defaultSelected: true,
  },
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
    path: makeSvgDataUrl("Скриншот экрана 1920×1080", "#0ea5e9", "#312e81"),
    folderName: "Screenshots",
    ext: "png",
    mediaKind: "image",
    category: "screenshots",
    reason: "Экранное разрешение 1920×1080",
    sizeBytes: 1_840_000,
    modifiedMs: Date.now() - 2 * 86400_000,
    width: 1920,
    height: 1080,
    durationSecs: null,
    isDuplicate: false,
    duplicateGroup: null,
    isOld: false,
    isLarge: false,
  },
  {
    id: "demo-2",
    name: "photo_2026-11-02_meme.webp",
    path: makeSvgDataUrl("Мем из Telegram (.webp)", "#f59e0b", "#be123c"),
    folderName: "Telegram Desktop",
    ext: "webp",
    mediaKind: "image",
    category: "memes_web",
    reason: "Веб-формат .webp",
    sizeBytes: 245_000,
    modifiedMs: Date.now() - 18 * 86400_000,
    width: 800,
    height: 800,
    durationSecs: null,
    isDuplicate: true,
    duplicateGroup: "a1b2c3d4",
    isOld: false,
    isLarge: false,
  },
  {
    id: "demo-3",
    name: "photo_2026-11-02_meme (1).webp",
    path: makeSvgDataUrl("Копия мема (.webp)", "#f59e0b", "#be123c"),
    folderName: "Downloads",
    ext: "webp",
    mediaKind: "image",
    category: "memes_web",
    reason: "Веб-формат .webp",
    sizeBytes: 245_000,
    modifiedMs: Date.now() - 10 * 86400_000,
    width: 800,
    height: 800,
    durationSecs: null,
    isDuplicate: true,
    duplicateGroup: "a1b2c3d4",
    isOld: false,
    isLarge: false,
  },
];

export async function getDefaultFolders(): Promise<FolderOption[]> {
  if (!isTauriEnv()) return DEMO_FOLDERS;
  return invoke<FolderOption[]>("get_default_folders");
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const result = await open({
    directory: true,
    multiple: false,
    title: "Выберите папку для сканирования",
  });
  return typeof result === "string" ? result : null;
}

export async function pickTargetFolder(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const result = await open({
    directory: true,
    multiple: false,
    title: "Куда перенести выбранные файлы",
  });
  return typeof result === "string" ? result : null;
}

export async function scanMediaFolders(
  paths: string[],
  includeSubfolders: boolean
): Promise<ScanResult> {
  if (!isTauriEnv()) {
    return {
      items: DEMO_ITEMS,
      scannedFolders: paths,
      stats: {
        totalFiles: DEMO_ITEMS.length,
        totalBytes: DEMO_ITEMS.reduce((a, b) => a + b.sizeBytes, 0),
        screenshotsCount: 1,
        screenshotsBytes: 1_840_000,
        shortVideosCount: 0,
        shortVideosBytes: 0,
        memesWebCount: 2,
        memesWebBytes: 490_000,
        otherMediaCount: 0,
        otherMediaBytes: 0,
        duplicatesCount: 2,
        duplicatesBytes: 490_000,
        scanDurationMs: 12,
      },
    };
  }
  return invoke<ScanResult>("scan_media_folders", {
    paths,
    includeSubfolders,
  });
}

export async function sendToTrash(paths: string[]): Promise<TrashResult> {
  if (!isTauriEnv()) {
    return { trashedPaths: paths, freedBytes: 0, failed: [] };
  }
  return invoke<TrashResult>("send_to_trash", { paths });
}

export async function openInExplorer(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_in_explorer", { path });
}

export async function organizeFiles(
  paths: string[],
  targetDir: string,
  moveMode: boolean
): Promise<MoveResult> {
  if (!isTauriEnv()) {
    return { processedPaths: paths, failed: [] };
  }
  return invoke<MoveResult>("organize_files", {
    paths,
    targetDir,
    moveMode,
  });
}
