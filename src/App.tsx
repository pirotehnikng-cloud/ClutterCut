import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  autoOrganize,
  batchRenameFiles,
  checkForUpdates,
  copyImageClipboard,
  cropImageArea,
  detectDocumentsOcr,
  generateThumbnails,
  getAppVersion,
  getAutostartEnabled,
  getDefaultFolders,
  listenScanProgress,
  listenTrayQuickScan,
  loadAppSettings,
  moveFilesToTarget,
  openInExplorer,
  openWithDefaultApp,
  pickFolder,
  pickTargetFolder,
  pruneThumbCache,
  renameFile,
  rotateImage90,
  saveAppSettings,
  scanEmptyFolders,
  scanMediaFolders,
  sendToTrash,
  setAutostartEnabled,
  stripExifImage,
  undoMovedFiles,
} from "./api/tauri";
import { AboutModal, type UpdateStatus } from "./components/AboutModal";
import { AutoOrganizeModal } from "./components/AutoOrganizeModal";
import { BatchRenameModal } from "./components/BatchRenameModal";
import { EmptyFoldersModal } from "./components/EmptyFoldersModal";
import { FocusTriageModal } from "./components/FocusTriageModal";
import { HeavyFoldersModal } from "./components/HeavyFoldersModal";
import { MediaGrid, type SmartRuleKey } from "./components/MediaGrid";
import { PreviewPane } from "./components/PreviewPane";
import { QuickFoldersModal } from "./components/QuickFoldersModal";
import { SessionLogModal } from "./components/SessionLogModal";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { UI_TEXT } from "./i18n";
import type {
  AppSettings,
  CategoryKey,
  FolderOption,
  FolderSummary,
  MediaItem,
  QuickFolder,
  RenameEntry,
  ScanProgress,
  ScanStats,
  SessionLogEntry,
  SortKey,
  UndoAction,
  UpdateCheckResult,
  ViewMode,
} from "./types";
import { formatBytes, quickFolderIndexFromKey } from "./utils/format";

function computeStats(items: MediaItem[], durationMs: number): ScanStats {
  const stats: ScanStats = {
    totalFiles: items.length,
    totalBytes: 0,
    screenshotsCount: 0,
    screenshotsBytes: 0,
    shortVideosCount: 0,
    shortVideosBytes: 0,
    memesWebCount: 0,
    memesWebBytes: 0,
    installersCount: 0,
    installersBytes: 0,
    docsFilesCount: 0,
    docsFilesBytes: 0,
    brokenTempCount: 0,
    brokenTempBytes: 0,
    otherMediaCount: 0,
    otherMediaBytes: 0,
    duplicatesCount: 0,
    duplicatesBytes: 0,
    scanDurationMs: durationMs,
  };

  for (const item of items) {
    stats.totalBytes += item.sizeBytes;
    if (item.category === "screenshots") {
      stats.screenshotsCount += 1;
      stats.screenshotsBytes += item.sizeBytes;
    } else if (item.category === "short_videos") {
      stats.shortVideosCount += 1;
      stats.shortVideosBytes += item.sizeBytes;
    } else if (item.category === "memes_web") {
      stats.memesWebCount += 1;
      stats.memesWebBytes += item.sizeBytes;
    } else if (item.category === "installers") {
      stats.installersCount += 1;
      stats.installersBytes += item.sizeBytes;
    } else if (item.category === "docs_files") {
      stats.docsFilesCount += 1;
      stats.docsFilesBytes += item.sizeBytes;
    } else if (item.category === "broken_temp") {
      stats.brokenTempCount += 1;
      stats.brokenTempBytes += item.sizeBytes;
    } else {
      stats.otherMediaCount += 1;
      stats.otherMediaBytes += item.sizeBytes;
    }
    if (item.isDuplicate || item.isSimilar) {
      stats.duplicatesCount += 1;
      stats.duplicatesBytes += item.sizeBytes;
    }
  }
  return stats;
}

const INITIAL_SETTINGS: AppSettings = {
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

export function App() {
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const scanGenRef = useRef(0);

  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [heavyFolders, setHeavyFolders] = useState<FolderSummary[]>([]);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [scanDurationMs, setScanDurationMs] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>("all");
  const [extFilter, setExtFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [activeId, setActiveId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [freedSessionBytes, setFreedSessionBytes] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [sessionLog, setSessionLog] = useState<SessionLogEntry[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const [focusOpen, setFocusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickFoldersOpen, setQuickFoldersOpen] = useState(false);
  const [batchRenameOpen, setBatchRenameOpen] = useState(false);
  const [autoOrganizeOpen, setAutoOrganizeOpen] = useState(false);
  const [emptyFoldersOpen, setEmptyFoldersOpen] = useState(false);
  const [heavyFoldersOpen, setHeavyFoldersOpen] = useState(false);
  const [emptyFoldersList, setEmptyFoldersList] = useState<string[]>([]);
  const [emptyFoldersLoading, setEmptyFoldersLoading] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [appVersion, setAppVersion] = useState("0.7.1");
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const lang = settings.language;
  const isEn = lang === "en";
  const t = UI_TEXT[lang];
  const latestSettingsRef = useRef(settings);
  useEffect(() => {
    latestSettingsRef.current = settings;
  }, [settings]);

  const appendLog = useCallback(
    (kind: SessionLogEntry["kind"], summary: string) => {
      setSessionLog((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestampMs: Date.now(),
          kind,
          summary,
        },
        ...prev.slice(0, 199),
      ]);
    },
    []
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
  }, [settings.theme]);

  const selectedFoldersSet = useMemo(
    () => new Set(settings.selectedFolders),
    [settings.selectedFolders]
  );

  useEffect(() => {
    if (!settingsLoaded) return;
    void saveAppSettings(settings);
  }, [settings, settingsLoaded]);

  const runScanWithSettings = useCallback(
    async (cfg: AppSettings) => {
      if (cfg.selectedFolders.length === 0) return;
      const myGen = ++scanGenRef.current;
      setIsScanning(true);
      setScanProgress(null);
      setIsOcrRunning(false);
      setThumbMap({});
      try {
        const res = await scanMediaFolders(
          cfg.selectedFolders,
          cfg.includeSubfolders,
          cfg.includePackages,
          cfg.includeDocs,
          cfg.excludedFolders,
          cfg.whitelistedPaths
        );
        if (scanGenRef.current !== myGen) return;

        setAllItems(res.items);
        setHeavyFolders(res.heavyFolders ?? []);
        setFolderFilter(null);
        setScanDurationMs(res.stats.scanDurationMs);
        setCheckedIds(new Set());
        setActiveId(res.items[0]?.id ?? null);

        const thresholdBytes = cfg.watchdogGb > 0 ? cfg.watchdogGb * 1024 * 1024 * 1024 : 0;
        if (thresholdBytes > 0 && res.stats.totalBytes >= thresholdBytes) {
          const warnMsg = `${UI_TEXT[cfg.language].watchdogAlertMsg}: ${formatBytes(res.stats.totalBytes, cfg.language)} (≥ ${cfg.watchdogGb} GB)`;
          showToast(warnMsg);
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("ClutterCut", { body: warnMsg });
          }
        } else {
          showToast(
            cfg.language === "en"
              ? `Found ${res.items.length} files (${formatBytes(res.stats.totalBytes, "en")})`
              : `Найдено ${res.items.length} файл. (${formatBytes(res.stats.totalBytes, "ru")})`
          );
        }

        const thumbTargets = res.items
          .filter(
            (item) =>
              (item.mediaKind === "image" &&
                item.sizeBytes >= 180 * 1024 &&
                ["png", "jpg", "jpeg", "webp", "bmp"].includes(item.ext)) ||
              item.mediaKind === "video"
          )
          .map((i) => i.path);

        if (thumbTargets.length > 0) {
          void (async () => {
            const CHUNK = 40;
            for (let i = 0; i < thumbTargets.length; i += CHUNK) {
              if (scanGenRef.current !== myGen) return;
              const slice = thumbTargets.slice(i, i + CHUNK);
              try {
                const thumbs = await generateThumbnails(slice);
                if (scanGenRef.current !== myGen || thumbs.length === 0) continue;
                setThumbMap((prev) => {
                  const next = { ...prev };
                  for (const t of thumbs) next[t.path] = t.thumbPath;
                  return next;
                });
              } catch {
                // ignore
              }
            }
          })();
        }

        if (cfg.enableOcr) {
          const ocrCandidates = res.items
            .filter(
              (item) =>
                item.mediaKind === "image" &&
                ["png", "jpg", "jpeg", "webp", "bmp"].includes(item.ext) &&
                item.sizeBytes >= 20 * 1024 &&
                item.sizeBytes <= 12 * 1024 * 1024 &&
                (item.width === null || item.width >= 300) &&
                (item.height === null || item.height >= 300)
            )
            .map((i) => i.path);

          if (ocrCandidates.length > 0) {
            setIsOcrRunning(true);
            detectDocumentsOcr(ocrCandidates)
              .then((matches) => {
                if (scanGenRef.current !== myGen || matches.length === 0) return;
                const byPath = new Map(matches.map((m) => [m.path, m]));
                setAllItems((prev) =>
                  prev.map((item) => {
                    const hit = byPath.get(item.path);
                    return hit
                      ? {
                          ...item,
                          isDocumentLikely: hit.isDocumentLikely,
                          ocrHint: hit.hint,
                        }
                      : item;
                  })
                );
              })
              .catch(() => {
                // ignore
              })
              .finally(() => {
                if (scanGenRef.current === myGen) {
                  setIsOcrRunning(false);
                }
              });
          }
        }
      } catch (err) {
        if (scanGenRef.current === myGen) {
          showToast(`${cfg.language === "en" ? "Scan error" : "Ошибка сканирования"}: ${String(err)}`);
        }
      } finally {
        if (scanGenRef.current === myGen) {
          setIsScanning(false);
          setScanProgress(null);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    let unlistenScan: (() => void) | null = null;
    let unlistenTray: (() => void) | null = null;
    listenScanProgress((p) => setScanProgress(p)).then((fn) => {
      unlistenScan = fn;
    });
    listenTrayQuickScan(() => {
      void runScanWithSettings(latestSettingsRef.current);
    }).then((fn) => {
      unlistenTray = fn;
    });
    return () => {
      if (unlistenScan) unlistenScan();
      if (unlistenTray) unlistenTray();
    };
  }, [runScanWithSettings]);

  const handleCheckUpdates = useCallback(async (silent = false) => {
    if (!silent) {
      setUpdateStatus("checking");
      setUpdateError(null);
    }
    try {
      const result = await checkForUpdates();
      setAppVersion(result.currentVersion);
      setUpdateInfo(result);
      setUpdateStatus(result.hasUpdate ? "available" : "up_to_date");
    } catch (err) {
      if (!silent) {
        setUpdateStatus("error");
        setUpdateError(err instanceof Error ? err.message : String(err));
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void pruneThumbCache(30).catch(() => {});

    getAppVersion().then((v) => {
      if (!cancelled) setAppVersion(v);
    });

    checkForUpdates()
      .then((res) => {
        if (cancelled) return;
        setAppVersion(res.currentVersion);
        setUpdateInfo(res);
        setUpdateStatus(res.hasUpdate ? "available" : "up_to_date");
      })
      .catch(() => {
        // silent background check
      });

    Promise.all([getDefaultFolders(), loadAppSettings(), getAutostartEnabled()]).then(
      ([defaultList, saved, autostartActive]) => {
        if (cancelled) return;

        const customFolders: FolderOption[] = saved.customFolders
          .filter(
            (p) =>
              !defaultList.some((d) => d.path.toLowerCase() === p.toLowerCase())
          )
          .map((p, idx) => ({
            id: `custom-saved-${idx}`,
            label: p.split(/[\\/]/).filter(Boolean).pop() || p,
            path: p,
            defaultSelected: true,
          }));

        const mergedFolders = [...defaultList, ...customFolders];
        setFolders(mergedFolders);

        const initialSelected =
          saved.selectedFolders.length > 0
            ? saved.selectedFolders.filter((p) =>
                mergedFolders.some((f) => f.path.toLowerCase() === p.toLowerCase())
              )
            : defaultList.filter((f) => f.defaultSelected).map((f) => f.path);

        const mergedSettings: AppSettings = {
          ...saved,
          autostart: autostartActive || saved.autostart,
          selectedFolders: initialSelected,
        };
        setSettings(mergedSettings);
        setSettingsLoaded(true);

        if (mergedSettings.selectedFolders.length > 0) {
          void runScanWithSettings(mergedSettings);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [runScanWithSettings]);

  const stats = useMemo(
    () =>
      allItems.length > 0 || scanDurationMs > 0
        ? computeStats(allItems, scanDurationMs)
        : null,
    [allItems, scanDurationMs]
  );

  const {
    documentsCount,
    documentsBytes,
    oldCount,
    oldBytes,
    largeCount,
    largeBytes,
  } = useMemo(() => {
    let dc = 0;
    let db = 0;
    let oc = 0;
    let ob = 0;
    let lc = 0;
    let lb = 0;
    for (const item of allItems) {
      if (item.isDocumentLikely) {
        dc += 1;
        db += item.sizeBytes;
      }
      if (item.isOld) {
        oc += 1;
        ob += item.sizeBytes;
      }
      if (item.isLarge) {
        lc += 1;
        lb += item.sizeBytes;
      }
    }
    return {
      documentsCount: dc,
      documentsBytes: db,
      oldCount: oc,
      oldBytes: ob,
      largeCount: lc,
      largeBytes: lb,
    };
  }, [allItems]);

  const categoryItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fLower = folderFilter?.toLowerCase() ?? null;
    const list = allItems.filter((item) => {
      if (fLower) {
        const idxSlash = Math.max(
          item.path.lastIndexOf("\\"),
          item.path.lastIndexOf("/")
        );
        const parent = idxSlash > 0 ? item.path.slice(0, idxSlash).toLowerCase() : "";
        if (parent !== fLower && !item.path.toLowerCase().startsWith(`${fLower}\\`)) {
          return false;
        }
      }
      if (activeCategory === "screenshots" && item.category !== "screenshots")
        return false;
      if (activeCategory === "short_videos" && item.category !== "short_videos")
        return false;
      if (activeCategory === "memes_web" && item.category !== "memes_web")
        return false;
      if (activeCategory === "installers" && item.category !== "installers")
        return false;
      if (activeCategory === "docs_files" && item.category !== "docs_files")
        return false;
      if (activeCategory === "broken_temp" && item.category !== "broken_temp")
        return false;
      if (activeCategory === "other_media" && item.category !== "other_media")
        return false;
      if (
        activeCategory === "duplicates" &&
        !item.isDuplicate &&
        !item.isSimilar
      )
        return false;
      if (activeCategory === "documents" && !item.isDocumentLikely)
        return false;
      if (activeCategory === "old" && !item.isOld) return false;
      if (activeCategory === "large" && !item.isLarge) return false;

      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.folderName.toLowerCase().includes(q) ||
          item.reason.toLowerCase().includes(q) ||
          (item.ocrHint?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (activeCategory === "duplicates" && a.duplicateGroup !== b.duplicateGroup) {
        return (a.duplicateGroup ?? "").localeCompare(b.duplicateGroup ?? "");
      }
      if (settings.sortKey === "newest") return b.modifiedMs - a.modifiedMs;
      if (settings.sortKey === "oldest") return a.modifiedMs - b.modifiedMs;
      if (settings.sortKey === "largest") return b.sizeBytes - a.sizeBytes;
      return a.name.localeCompare(b.name, lang);
    });
    return sorted;
  }, [allItems, activeCategory, folderFilter, searchQuery, settings.sortKey, lang]);

  const availableExts = useMemo(() => {
    const map = new Map<string, { ext: string; count: number; bytes: number }>();
    for (const item of categoryItems) {
      const ext = item.ext || "file";
      const cur = map.get(ext) ?? { ext, count: 0, bytes: 0 };
      cur.count += 1;
      cur.bytes += item.sizeBytes;
      map.set(ext, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 8);
  }, [categoryItems]);

  const filteredItems = useMemo(() => {
    if (!extFilter) return categoryItems;
    return categoryItems.filter((item) => item.ext === extFilter);
  }, [categoryItems, extFilter]);

  const activeItem = useMemo(
    () =>
      filteredItems.find((i) => i.id === activeId) ?? filteredItems[0] ?? null,
    [filteredItems, activeId]
  );

  const duplicatePartners = useMemo(() => {
    if (!activeItem?.duplicateGroup) return [];
    return allItems.filter(
      (i) =>
        i.id !== activeItem.id &&
        i.duplicateGroup === activeItem.duplicateGroup
    );
  }, [allItems, activeItem]);

  const activeIndex = useMemo(
    () =>
      activeItem ? filteredItems.findIndex((i) => i.id === activeItem.id) : -1,
    [filteredItems, activeItem]
  );

  const checkedBytes = useMemo(() => {
    let sum = 0;
    for (const item of allItems) {
      if (checkedIds.has(item.id)) sum += item.sizeBytes;
    }
    return sum;
  }, [allItems, checkedIds]);

  const handleToggleFolder = (path: string) => {
    setSettings((prev) => {
      const exists = prev.selectedFolders.includes(path);
      return {
        ...prev,
        selectedFolders: exists
          ? prev.selectedFolders.filter((p) => p !== path)
          : [...prev.selectedFolders, path],
      };
    });
  };

  const handleAddFolder = async () => {
    const chosen = await pickFolder(
      isEn ? "Add folder to scan" : "Добавить папку для сканирования"
    );
    if (!chosen) return;
    setFolders((prev) => {
      if (prev.some((f) => f.path.toLowerCase() === chosen.toLowerCase()))
        return prev;
      const label = chosen.split(/[\\/]/).filter(Boolean).pop() || chosen;
      return [
        ...prev,
        { id: `custom-${Date.now()}`, label, path: chosen, defaultSelected: true },
      ];
    });
    setSettings((prev) => ({
      ...prev,
      customFolders: prev.customFolders.some(
        (p) => p.toLowerCase() === chosen.toLowerCase()
      )
        ? prev.customFolders
        : [...prev.customFolders, chosen],
      selectedFolders: prev.selectedFolders.some(
        (p) => p.toLowerCase() === chosen.toLowerCase()
      )
        ? prev.selectedFolders
        : [...prev.selectedFolders, chosen],
    }));
  };

  const handleRemoveCustomFolder = (path: string) => {
    setFolders((prev) => prev.filter((f) => f.path !== path));
    setSettings((prev) => ({
      ...prev,
      customFolders: prev.customFolders.filter((p) => p !== path),
      selectedFolders: prev.selectedFolders.filter((p) => p !== path),
    }));
  };

  const handleToggleCheck = useCallback(
    (id: string, shiftKey = false) => {
      const targetItem = allItems.find((i) => i.id === id);
      if (targetItem?.isRunningApp) {
        showToast(
          isEn
            ? "Cannot select currently running ClutterCut executable"
            : "Нельзя выбрать текущий запущенный ClutterCut.exe"
        );
        return;
      }

      if (shiftKey && anchorId) {
        const idxA = filteredItems.findIndex((i) => i.id === anchorId);
        const idxB = filteredItems.findIndex((i) => i.id === id);
        if (idxA !== -1 && idxB !== -1) {
          const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
          setCheckedIds((prev) => {
            const next = new Set(prev);
            for (let i = start; i <= end; i += 1) {
              const row = filteredItems[i];
              if (!row.isRunningApp) next.add(row.id);
            }
            return next;
          });
          setAnchorId(id);
          return;
        }
      }

      setCheckedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setAnchorId(id);
    },
    [allItems, anchorId, filteredItems, isEn, showToast]
  );

  const removeProcessedItems = useCallback(
    (paths: string[]) => {
      const removedSet = new Set(paths);
      setAllItems((prev) => prev.filter((i) => !removedSet.has(i.id)));
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of paths) next.delete(p);
        return next;
      });
      if (activeItem && removedSet.has(activeItem.id)) {
        const nextCandidate =
          filteredItems[activeIndex + 1] ??
          filteredItems[activeIndex - 1] ??
          null;
        setActiveId(
          nextCandidate && !removedSet.has(nextCandidate.id)
            ? nextCandidate.id
            : null
        );
      }
    },
    [activeItem, filteredItems, activeIndex]
  );

  const trashPaths = useCallback(
    async (paths: string[]) => {
      const runningSet = new Set(
        allItems.filter((i) => i.isRunningApp).map((i) => i.id)
      );
      const safePaths = paths.filter((p) => !runningSet.has(p));
      if (safePaths.length < paths.length) {
        showToast(
          isEn
            ? "Skipped currently running ClutterCut executable"
            : "Текущий запущенный ClutterCut.exe защищён от удаления"
        );
      }
      if (safePaths.length === 0) return;
      try {
        const res = await sendToTrash(safePaths);
        if (res.trashedPaths.length > 0) {
          removeProcessedItems(res.trashedPaths);
          setFreedSessionBytes((prev) => prev + res.freedBytes);
          const msg = isEn
            ? `Sent to Trash: ${res.trashedPaths.length} files (${formatBytes(res.freedBytes, "en")})`
            : `Отправлено в корзину: ${res.trashedPaths.length} файл. (${formatBytes(res.freedBytes, "ru")})`;
          showToast(msg);
          appendLog("trash", msg);
        }
        if (res.failed.length > 0) {
          showToast(
            isEn
              ? `Failed to delete ${res.failed.length} files`
              : `Не удалось удалить ${res.failed.length} файл.`
          );
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [allItems, removeProcessedItems, showToast, appendLog, isEn]
  );

  const performMoveToDir = useCallback(
    async (paths: string[], targetDir: string, labelForToast: string) => {
      if (paths.length === 0) return;
      const snapshot = allItems.filter((i) => paths.includes(i.id));
      try {
        const res = await moveFilesToTarget(paths, targetDir);
        if (res.moved.length > 0) {
          const movedFrom = res.moved.map((m) => m.from);
          removeProcessedItems(movedFrom);
          setUndoStack((prev) => [
            ...prev.slice(-19),
            {
              kind: "move",
              label: labelForToast,
              entries: res.moved,
              snapshotItems: snapshot.filter((s) => movedFrom.includes(s.id)),
            },
          ]);
          const msg = isEn
            ? `Moved to «${labelForToast}»: ${res.moved.length} files (Ctrl+Z to undo)`
            : `Перенесено в «${labelForToast}»: ${res.moved.length} файл. (Ctrl+Z — отменить)`;
          showToast(msg);
          appendLog("move", `${labelForToast}: ${res.moved.length}`);
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [allItems, removeProcessedItems, showToast, appendLog, isEn]
  );

  const movePathsWithPicker = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const target = await pickTargetFolder(
        isEn ? "Move selected files to" : "Куда перенести выбранные файлы"
      );
      if (!target) return;
      const label = target.split(/[\\/]/).filter(Boolean).pop() || target;
      await performMoveToDir(paths, target, label);
    },
    [performMoveToDir, isEn]
  );

  const handleMoveToQuickFolder = useCallback(
    (explicitPaths: string[], folder: QuickFolder) => {
      const targets =
        explicitPaths.length > 0
          ? explicitPaths
          : checkedIds.size > 0
          ? Array.from(checkedIds)
          : activeItem
          ? [activeItem.id]
          : [];
      if (targets.length === 0) return;
      void performMoveToDir(targets, folder.path, folder.label);
    },
    [checkedIds, activeItem, performMoveToDir]
  );

  const applyRenamedEntries = useCallback(
    (renamed: RenameEntry[], recordUndo: boolean) => {
      if (renamed.length === 0) return;
      const byOld = new Map(renamed.map((r) => [r.oldPath, r]));
      setAllItems((prev) =>
        prev.map((item) => {
          const hit = byOld.get(item.id);
          if (!hit) return item;
          return {
            ...item,
            id: hit.newPath,
            path: hit.newPath,
            name: hit.newName,
            folderName: hit.newFolderName,
          };
        })
      );
      setCheckedIds((prev) => {
        const next = new Set<string>();
        for (const id of prev) {
          const hit = byOld.get(id);
          next.add(hit ? hit.newPath : id);
        }
        return next;
      });
      if (activeId && byOld.has(activeId)) {
        setActiveId(byOld.get(activeId)!.newPath);
      }
      if (recordUndo) {
        setUndoStack((prev) => [
          ...prev.slice(-19),
          {
            kind: "rename",
            label: isEn ? "Rename" : "Переименование",
            entries: renamed,
          },
        ]);
      }
    },
    [activeId, isEn]
  );

  const handleRenameSingle = useCallback(
    async (item: MediaItem, newName: string) => {
      try {
        const entry = await renameFile(item.path, newName);
        applyRenamedEntries([entry], true);
        showToast(
          isEn
            ? `Renamed to «${entry.newName}»`
            : `Переименовано в «${entry.newName}»`
        );
        appendLog("rename", `${item.name} → ${entry.newName}`);
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyRenamedEntries, showToast, appendLog, isEn]
  );

  const handleBatchRename = useCallback(
    async (entries: Array<{ oldPath: string; newName: string }>) => {
      setBatchRenameOpen(false);
      try {
        const res = await batchRenameFiles(entries);
        if (res.renamed.length > 0) {
          applyRenamedEntries(res.renamed, true);
          const msg = isEn
            ? `Renamed ${res.renamed.length} files`
            : `Переименовано файлов: ${res.renamed.length}`;
          showToast(msg);
          appendLog("rename", msg);
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyRenamedEntries, showToast, appendLog, isEn]
  );

  const applyImageEdit = useCallback(
    (
      itemPath: string,
      edited: { width: number; height: number; sizeBytes: number; modifiedMs: number },
      msg: string
    ) => {
      setAllItems((prev) =>
        prev.map((it) =>
          it.path === itemPath
            ? {
                ...it,
                width: edited.width,
                height: edited.height,
                sizeBytes: edited.sizeBytes,
                modifiedMs: edited.modifiedMs,
              }
            : it
        )
      );
      setThumbMap((prev) => {
        const next = { ...prev };
        delete next[itemPath];
        return next;
      });
      void generateThumbnails([itemPath]).then((thumbs) => {
        if (thumbs.length === 0) return;
        setThumbMap((prev) => ({
          ...prev,
          [thumbs[0].path]: thumbs[0].thumbPath,
        }));
      });
      showToast(msg);
      appendLog("edit", msg);
    },
    [showToast, appendLog]
  );

  const handleRotateImage = useCallback(
    async (item: MediaItem, clockwise: boolean) => {
      try {
        const res = await rotateImage90(item.path, clockwise);
        applyImageEdit(
          item.path,
          res,
          `${item.name}: 90° (${res.width}×${res.height})`
        );
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyImageEdit, showToast]
  );

  const handleCropImage = useCallback(
    async (
      item: MediaItem,
      x: number,
      y: number,
      width: number,
      height: number
    ) => {
      try {
        const res = await cropImageArea(item.path, x, y, width, height);
        applyImageEdit(
          item.path,
          res,
          `${item.name}: ${res.width}×${res.height}`
        );
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyImageEdit, showToast]
  );

  const handleStripExif = useCallback(
    async (item: MediaItem, compressWeb: boolean) => {
      try {
        const res = await stripExifImage(item.path, compressWeb);
        applyImageEdit(
          item.path,
          res,
          compressWeb
            ? `${item.name}: ${formatBytes(res.sizeBytes, lang)} (${res.width}×${res.height})`
            : `EXIF stripped: ${item.name}`
        );
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyImageEdit, showToast, lang]
  );

  const handleAutoOrganize = useCallback(
    async (mode: "by_month" | "by_category") => {
      setAutoOrganizeOpen(false);
      const targets =
        checkedIds.size > 0
          ? allItems.filter((i) => checkedIds.has(i.id))
          : filteredItems;
      if (targets.length === 0) return;

      const root = await pickFolder(
        isEn ? "Pick root folder to organize into" : "Выберите корневую папку для раскладки"
      );
      if (!root) return;

      try {
        const res = await autoOrganize(targets, root, mode, lang);
        if (res.moved.length > 0) {
          const movedFrom = res.moved.map((m) => m.from);
          removeProcessedItems(movedFrom);
          setUndoStack((prev) => [
            ...prev.slice(-19),
            {
              kind: "move",
              label: isEn ? "Auto-organize" : "Авто-раскладка",
              entries: res.moved,
              snapshotItems: targets.filter((s) => movedFrom.includes(s.id)),
            },
          ]);
          const msg = isEn
            ? `Organized ${res.moved.length} files`
            : `Разложено по папкам: ${res.moved.length} файл.`;
          showToast(msg);
          appendLog("move", msg);
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [checkedIds, allItems, filteredItems, removeProcessedItems, showToast, appendLog, lang, isEn]
  );

  const handleUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));

    if (last.kind === "move") {
      try {
        const res = await undoMovedFiles(last.entries);
        if (res.moved.length > 0) {
          const restoredTo = new Set(res.moved.map((m) => m.to));
          const toRestore = last.snapshotItems.filter((item) =>
            restoredTo.has(item.path)
          );
          if (toRestore.length > 0) {
            setAllItems((prev) => {
              const existing = new Set(prev.map((p) => p.id));
              return [
                ...toRestore.filter((item) => !existing.has(item.id)),
                ...prev,
              ];
            });
            setActiveId(toRestore[0].id);
          }
          showToast(
            isEn
              ? `Undone (${last.label}): ${res.moved.length} files restored`
              : `Отменено (${last.label}): возвращено ${res.moved.length} файл.`
          );
        }
      } catch (err) {
        showToast(String(err));
      }
    } else if (last.kind === "rename") {
      const revertPairs = last.entries.map((e) => {
        const oldName = e.oldPath.split(/[\\/]/).pop() || e.newName;
        return { oldPath: e.newPath, newName: oldName };
      });
      try {
        const res = await batchRenameFiles(revertPairs);
        if (res.renamed.length > 0) {
          applyRenamedEntries(res.renamed, false);
          showToast(
            isEn
              ? `Reverted rename: ${res.renamed.length} files`
              : `Отменено переименование: ${res.renamed.length} файл.`
          );
        }
      } catch (err) {
        showToast(String(err));
      }
    }
  }, [undoStack, applyRenamedEntries, showToast, isEn]);

  const handleWhitelistItem = useCallback(
    (item: MediaItem) => {
      setSettings((prev) => {
        if (
          prev.whitelistedPaths.some(
            (p) => p.toLowerCase() === item.path.toLowerCase()
          )
        ) {
          return prev;
        }
        return {
          ...prev,
          whitelistedPaths: [...prev.whitelistedPaths, item.path],
        };
      });
      removeProcessedItems([item.id]);
      showToast(
        isEn
          ? `Whitelisted: ${item.name}`
          : `Добавлено в белый список: ${item.name}`
      );
      appendLog("whitelist", item.name);
    },
    [allItems, removeProcessedItems, showToast, appendLog, isEn]
  );

  const handleSelectRedundantDuplicates = useCallback(() => {
    const groups = new Map<string, MediaItem[]>();
    for (const item of filteredItems) {
      if (!item.duplicateGroup) continue;
      const list = groups.get(item.duplicateGroup) ?? [];
      list.push(item);
      groups.set(item.duplicateGroup, list);
    }

    const toCheck = new Set<string>();
    let redundantBytes = 0;

    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => {
        const areaA = (a.width ?? 0) * (a.height ?? 0);
        const areaB = (b.width ?? 0) * (b.height ?? 0);
        if (areaB !== areaA) return areaB - areaA;
        if (b.sizeBytes !== a.sizeBytes) return b.sizeBytes - a.sizeBytes;
        return a.modifiedMs - b.modifiedMs;
      });
      for (let i = 1; i < sorted.length; i += 1) {
        toCheck.add(sorted[i].id);
        redundantBytes += sorted[i].sizeBytes;
      }
    }

    setCheckedIds(toCheck);
    if (toCheck.size > 0) {
      showToast(
        isEn
          ? `Selected ${toCheck.size} copies (${formatBytes(redundantBytes, "en")})`
          : `Выбрано ${toCheck.size} лишних копий (${formatBytes(redundantBytes, "ru")})`
      );
    }
  }, [filteredItems, showToast, isEn]);

  const handleSelectOldVersions = useCallback(() => {
    const picked = new Set<string>();
    let bytes = 0;
    for (const item of filteredItems) {
      if (item.isOldVersion && !item.isRunningApp) {
        picked.add(item.id);
        bytes += item.sizeBytes;
      }
    }
    setCheckedIds(picked);
    if (picked.size > 0) {
      showToast(
        isEn
          ? `Selected ${picked.size} old versions (${formatBytes(bytes, "en")}), latest kept`
          : `Выбрано старых версий: ${picked.size} (${formatBytes(bytes, "ru")}), свежие сохранены`
      );
    }
  }, [filteredItems, showToast, isEn]);

  const handleApplySmartRule = useCallback(
    (rule: SmartRuleKey) => {
      const now = Date.now();
      const dayMs = 86400_000;
      const picked = new Set<string>();
      let bytes = 0;

      for (const item of filteredItems) {
        if (item.isDocumentLikely || item.isRunningApp) continue;
        const ageDays = item.modifiedMs > 0 ? (now - item.modifiedMs) / dayMs : 0;
        const match =
          (rule === "old_screenshots_30" &&
            item.category === "screenshots" &&
            ageDays >= 30) ||
          (rule === "old_installers_14" &&
            item.category === "installers" &&
            ageDays >= 14) ||
          (rule === "old_all_60" && ageDays >= 60);

        if (match) {
          picked.add(item.id);
          bytes += item.sizeBytes;
        }
      }

      setCheckedIds(picked);
      showToast(
        picked.size > 0
          ? isEn
            ? `Selected ${picked.size} files (${formatBytes(bytes, "en")})`
            : `Отмечено: ${picked.size} файл. (${formatBytes(bytes, "ru")})`
          : isEn
          ? "No files match this rule"
          : "Подходящих файлов не найдено"
      );
    },
    [filteredItems, showToast, isEn]
  );

  const runEmptyFoldersScan = useCallback(async () => {
    setEmptyFoldersOpen(true);
    setEmptyFoldersLoading(true);
    try {
      const list = await scanEmptyFolders(
        settings.selectedFolders,
        settings.excludedFolders
      );
      setEmptyFoldersList(list);
    } catch (err) {
      showToast(String(err));
    } finally {
      setEmptyFoldersLoading(false);
    }
  }, [settings.selectedFolders, settings.excludedFolders, showToast]);

  const handleTrashEmptyFolders = useCallback(async () => {
    if (emptyFoldersList.length === 0) return;
    try {
      const res = await sendToTrash(emptyFoldersList);
      setEmptyFoldersList((prev) =>
        prev.filter((p) => !res.trashedPaths.includes(p))
      );
      const msg = isEn
        ? `Deleted ${res.trashedPaths.length} empty folders`
        : `Удалено пустых папок: ${res.trashedPaths.length}`;
      showToast(msg);
      appendLog("empty_folders", msg);
    } catch (err) {
      showToast(String(err));
    }
  }, [emptyFoldersList, showToast, appendLog, isEn]);

  const handleCopyImage = useCallback(
    async (item: MediaItem) => {
      try {
        await copyImageClipboard(item.path);
        showToast(t.imageCopied);
      } catch (err) {
        showToast(String(err));
      }
    },
    [showToast, t.imageCopied]
  );

  const handleApplyProfile = useCallback(
    (profileId: string) => {
      if (profileId === "custom") {
        setSettings((prev) => ({ ...prev, activeProfileId: null }));
        return;
      }

      let nextSettings: AppSettings | null = null;
      if (profileId === "preset-downloads") {
        const dl = folders.filter((f) => f.id === "downloads" || f.id === "telegram").map((f) => f.path);
        const sel = dl.length > 0 ? dl : folders.slice(0, 1).map((f) => f.path);
        nextSettings = {
          ...settings,
          activeProfileId: profileId,
          selectedFolders: sel,
          includePackages: true,
          includeDocs: true,
        };
      } else if (profileId === "preset-media") {
        const mediaPaths = folders
          .filter((f) => !["downloads", "telegram"].includes(f.id))
          .map((f) => f.path);
        const sel = mediaPaths.length > 0 ? mediaPaths : folders.map((f) => f.path);
        nextSettings = {
          ...settings,
          activeProfileId: profileId,
          selectedFolders: sel,
          includePackages: false,
          includeDocs: false,
        };
      } else if (profileId === "preset-full") {
        nextSettings = {
          ...settings,
          activeProfileId: profileId,
          selectedFolders: folders.map((f) => f.path),
          includeSubfolders: true,
          includePackages: true,
          includeDocs: true,
        };
      } else {
        const prof = settings.scanProfiles.find((p) => p.id === profileId);
        if (prof) {
          nextSettings = {
            ...settings,
            activeProfileId: prof.id,
            selectedFolders: prof.folders,
            includeSubfolders: prof.includeSubfolders,
            includePackages: prof.includePackages,
            includeDocs: prof.includeDocs,
          };
        }
      }

      if (nextSettings) {
        setSettings(nextSettings);
        void runScanWithSettings(nextSettings);
      }
    },
    [folders, settings, runScanWithSettings]
  );

  const handleSaveProfile = useCallback(
    (name: string) => {
      const id = `prof-${Date.now()}`;
      setSettings((prev) => ({
        ...prev,
        activeProfileId: id,
        scanProfiles: [
          ...prev.scanProfiles,
          {
            id,
            name,
            folders: prev.selectedFolders,
            includeSubfolders: prev.includeSubfolders,
            includePackages: prev.includePackages,
            includeDocs: prev.includeDocs,
          },
        ],
      }));
      showToast(isEn ? `Profile saved: ${name}` : `Профиль сохранён: ${name}`);
    },
    [isEn, showToast]
  );

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      setSettings((prev) => ({
        ...prev,
        activeProfileId:
          prev.activeProfileId === profileId ? null : prev.activeProfileId,
        scanProfiles: prev.scanProfiles.filter((p) => p.id !== profileId),
      }));
    },
    []
  );

  const handleTrashHeavyFolder = useCallback(
    async (folder: FolderSummary) => {
      const folderLower = folder.path.toLowerCase();
      if (
        allItems.some(
          (i) => i.isRunningApp && i.path.toLowerCase().startsWith(folderLower)
        )
      ) {
        showToast(t.cannotDeleteRunning);
        return;
      }
      try {
        const res = await sendToTrash([folder.path]);
        if (res.trashedPaths.length > 0) {
          setHeavyFolders((prev) => prev.filter((f) => f.path !== folder.path));
          setAllItems((prev) =>
            prev.filter((i) => !i.path.toLowerCase().startsWith(`${folderLower}\\`))
          );
          if (folderFilter?.toLowerCase() === folderLower) {
            setFolderFilter(null);
          }
          setFreedSessionBytes((prev) => prev + folder.totalBytes);
          const msg = isEn
            ? `Folder trashed: ${folder.name} (${formatBytes(folder.totalBytes, "en")})`
            : `Папка в корзине: ${folder.name} (${formatBytes(folder.totalBytes, "ru")})`;
          showToast(msg);
          appendLog("folder_trash", msg);
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [allItems, folderFilter, showToast, appendLog, isEn, t.cannotDeleteRunning]
  );

  const handleKeepAndNext = useCallback(() => {
    if (filteredItems.length === 0) return;
    const nextIdx =
      activeIndex + 1 < filteredItems.length ? activeIndex + 1 : 0;
    setActiveId(filteredItems[nextIdx].id);
  }, [filteredItems, activeIndex]);

  // Resizable right preview pane drag handler
  const startSplitResize = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = settings.previewWidth || 440;

    const onMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX;
      const next = Math.min(720, Math.max(320, startWidth + delta));
      setSettings((prev) => ({ ...prev, previewWidth: next }));
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    if (
      focusOpen ||
      aboutOpen ||
      settingsOpen ||
      quickFoldersOpen ||
      batchRenameOpen ||
      autoOrganizeOpen ||
      emptyFoldersOpen ||
      heavyFoldersOpen ||
      logOpen
    ) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "c" &&
        activeItem?.mediaKind === "image" &&
        !(window.getSelection()?.toString() ?? "")
      ) {
        e.preventDefault();
        void handleCopyImage(activeItem);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setCheckedIds((prev) => {
          const next = new Set(prev);
          for (const item of filteredItems) {
            if (!item.isDocumentLikely && !item.isRunningApp) next.add(item.id);
          }
          return next;
        });
      } else if (e.key === "F2" && activeItem) {
        e.preventDefault();
        setRenamingId(activeItem.id);
      } else if (quickFolderIndexFromKey(e.key) !== null) {
        const idx = quickFolderIndexFromKey(e.key)!;
        const qf = settings.quickFolders[idx];
        if (qf) {
          e.preventDefault();
          handleMoveToQuickFolder([], qf);
        }
      } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        if (filteredItems.length === 0) return;
        e.preventDefault();
        const nextIdx = Math.min(
          filteredItems.length - 1,
          Math.max(0, activeIndex + 1)
        );
        setActiveId(filteredItems[nextIdx].id);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        if (filteredItems.length === 0) return;
        e.preventDefault();
        const prevIdx = Math.max(0, activeIndex - 1);
        setActiveId(filteredItems[prevIdx].id);
      } else if (e.key === " ") {
        e.preventDefault();
        handleKeepAndNext();
      } else if (e.key === "Delete") {
        e.preventDefault();
        if (checkedIds.size > 0) {
          void trashPaths(Array.from(checkedIds));
        } else if (activeItem) {
          void trashPaths([activeItem.id]);
        }
      } else if (e.key.toLowerCase() === "x" && activeItem) {
        e.preventDefault();
        handleToggleCheck(activeItem.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    focusOpen,
    aboutOpen,
    settingsOpen,
    quickFoldersOpen,
    batchRenameOpen,
    autoOrganizeOpen,
    emptyFoldersOpen,
    heavyFoldersOpen,
    logOpen,
    filteredItems,
    activeIndex,
    activeItem,
    checkedIds,
    settings.quickFolders,
    handleCopyImage,
    handleKeepAndNext,
    handleMoveToQuickFolder,
    handleToggleCheck,
    handleUndo,
    trashPaths,
  ]);

  const checkedItemsList = useMemo(
    () => allItems.filter((i) => checkedIds.has(i.id)),
    [allItems, checkedIds]
  );

  return (
    <div
      className="app-shell"
      data-theme={settings.theme}
      style={{
        gridTemplateColumns: `264px 1fr 4px ${settings.previewWidth || 440}px`,
      }}
    >
      <Sidebar
        lang={lang}
        onToggleLang={() =>
          setSettings((prev) => ({
            ...prev,
            language: prev.language === "ru" ? "en" : "ru",
          }))
        }
        folders={folders}
        selectedFolders={selectedFoldersSet}
        onToggleFolder={handleToggleFolder}
        onAddFolder={handleAddFolder}
        onRemoveCustomFolder={handleRemoveCustomFolder}
        includeSubfolders={settings.includeSubfolders}
        onToggleSubfolders={(val) =>
          setSettings((prev) => ({ ...prev, includeSubfolders: val }))
        }
        scanProfiles={settings.scanProfiles}
        activeProfileId={settings.activeProfileId}
        onApplyProfile={handleApplyProfile}
        onSaveProfile={handleSaveProfile}
        onDeleteProfile={handleDeleteProfile}
        onScan={() => void runScanWithSettings(settings)}
        isScanning={isScanning}
        scanProgress={scanProgress}
        isOcrRunning={isOcrRunning}
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
          setExtFilter(null);
          setActiveId(null);
        }}
        stats={stats}
        documentsCount={documentsCount}
        documentsBytes={documentsBytes}
        oldCount={oldCount}
        oldBytes={oldBytes}
        largeCount={largeCount}
        largeBytes={largeBytes}
        heavyFoldersCount={heavyFolders.length}
        checkedCount={checkedIds.size}
        checkedBytes={checkedBytes}
        freedSessionBytes={freedSessionBytes}
        appVersion={appVersion}
        hasUpdate={updateStatus === "available"}
        rulesCount={
          settings.excludedFolders.length + settings.whitelistedPaths.length
        }
        logCount={sessionLog.length}
        onOpenEmptyFolders={() => void runEmptyFoldersScan()}
        onOpenHeavyFolders={() => setHeavyFoldersOpen(true)}
        onOpenLog={() => setLogOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => {
          setAboutOpen(true);
          if (updateStatus === "idle") {
            void handleCheckUpdates(false);
          }
        }}
      />

      <MediaGrid
        lang={lang}
        items={filteredItems}
        stats={stats}
        thumbMap={thumbMap}
        cardSize={settings.cardSize}
        onCardSizeChange={(cardSize) =>
          setSettings((prev) => ({ ...prev, cardSize }))
        }
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
          setExtFilter(null);
          setActiveId(null);
        }}
        activeId={activeItem?.id ?? null}
        checkedIds={checkedIds}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        sortKey={settings.sortKey}
        onSortChange={(sortKey: SortKey) =>
          setSettings((prev) => ({ ...prev, sortKey }))
        }
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onSelectItem={(item) => setActiveId(item.id)}
        onToggleCheck={handleToggleCheck}
        onSelectAllVisible={() =>
          setCheckedIds((prev) => {
            const next = new Set(prev);
            for (const item of filteredItems) {
              if (!item.isDocumentLikely && !item.isRunningApp) next.add(item.id);
            }
            return next;
          })
        }
        onClearChecks={() => setCheckedIds(new Set())}
        onSelectRedundantDuplicates={handleSelectRedundantDuplicates}
        onSelectOldVersions={handleSelectOldVersions}
        extFilter={extFilter}
        onExtFilterChange={setExtFilter}
        availableExts={availableExts}
        folderFilter={folderFilter}
        onClearFolderFilter={() => setFolderFilter(null)}
        onApplySmartRule={handleApplySmartRule}
        onOpenBatchRename={() => {
          if (checkedItemsList.length > 0) setBatchRenameOpen(true);
        }}
        onOpenAutoOrganize={() => {
          if (filteredItems.length > 0) setAutoOrganizeOpen(true);
        }}
        onUndo={() => void handleUndo()}
        undoCount={undoStack.length}
        onTrashChecked={() => void trashPaths(Array.from(checkedIds))}
        onOpenFocusMode={() => {
          if (filteredItems.length > 0) setFocusOpen(true);
        }}
      />

      <div
        className="split-resizer"
        onMouseDown={startSplitResize}
        title={isEn ? "Drag to resize preview pane" : "Потяните, чтобы изменить ширину окна"}
      />

      <PreviewPane
        lang={lang}
        item={activeItem}
        duplicatePartners={duplicatePartners}
        checkedCount={checkedIds.size}
        quickFolders={settings.quickFolders}
        isRenaming={Boolean(activeItem && renamingId === activeItem.id)}
        onStartRename={() => {
          if (activeItem) setRenamingId(activeItem.id);
        }}
        onCancelRename={() => setRenamingId(null)}
        onRenameItem={(it, newName) => void handleRenameSingle(it, newName)}
        onRotateImage={(it, cw) => void handleRotateImage(it, cw)}
        onCropImage={(it, x, y, w, h) => void handleCropImage(it, x, y, w, h)}
        onStripExif={(it, comp) => void handleStripExif(it, comp)}
        onCopyImage={(it) => void handleCopyImage(it)}
        onMoveToQuickFolder={handleMoveToQuickFolder}
        onOpenQuickFoldersConfig={() => setQuickFoldersOpen(true)}
        onTrashSingleOrChecked={() => {
          if (checkedIds.size > 0) {
            void trashPaths(Array.from(checkedIds));
          } else if (activeItem) {
            void trashPaths([activeItem.id]);
          }
        }}
        onTrashSpecific={(p) => void trashPaths([p])}
        onKeepAndNext={handleKeepAndNext}
        onMoveToFolder={() => {
          const targets =
            checkedIds.size > 0
              ? Array.from(checkedIds)
              : activeItem
              ? [activeItem.id]
              : [];
          void movePathsWithPicker(targets);
        }}
        onWhitelist={handleWhitelistItem}
        onReveal={(p) => void openInExplorer(p)}
        onOpenDefault={(p) => void openWithDefaultApp(p)}
      />

      {focusOpen && filteredItems.length > 0 && (
        <FocusTriageModal
          lang={lang}
          items={filteredItems}
          currentIndex={Math.max(0, activeIndex)}
          quickFolders={settings.quickFolders}
          undoCount={undoStack.length}
          onClose={() => setFocusOpen(false)}
          onTrashCurrent={(item) => void trashPaths([item.id])}
          onKeepCurrent={handleKeepAndNext}
          onMoveCurrent={(item) => void movePathsWithPicker([item.id])}
          onMoveToQuickFolder={(item, qf) =>
            handleMoveToQuickFolder([item.id], qf)
          }
          onWhitelistCurrent={handleWhitelistItem}
          onRenameCurrent={(item, newName) =>
            void handleRenameSingle(item, newName)
          }
          onCopyImage={(item) => void handleCopyImage(item)}
          onOpenDefault={(p) => void openWithDefaultApp(p)}
          onUndo={() => void handleUndo()}
        />
      )}

      {quickFoldersOpen && (
        <QuickFoldersModal
          lang={lang}
          quickFolders={settings.quickFolders}
          onSave={(quickFolders) =>
            setSettings((prev) => ({ ...prev, quickFolders }))
          }
          onClose={() => setQuickFoldersOpen(false)}
        />
      )}

      {batchRenameOpen && checkedItemsList.length > 0 && (
        <BatchRenameModal
          lang={lang}
          items={checkedItemsList}
          onApply={(entries) => void handleBatchRename(entries)}
          onClose={() => setBatchRenameOpen(false)}
        />
      )}

      {autoOrganizeOpen && (
        <AutoOrganizeModal
          lang={lang}
          count={checkedIds.size > 0 ? checkedIds.size : filteredItems.length}
          onConfirm={(mode) => void handleAutoOrganize(mode)}
          onClose={() => setAutoOrganizeOpen(false)}
        />
      )}

      {emptyFoldersOpen && (
        <EmptyFoldersModal
          lang={lang}
          folders={emptyFoldersList}
          isScanning={emptyFoldersLoading}
          onRescan={() => void runEmptyFoldersScan()}
          onTrashAll={() => void handleTrashEmptyFolders()}
          onClose={() => setEmptyFoldersOpen(false)}
        />
      )}

      {heavyFoldersOpen && (
        <HeavyFoldersModal
          lang={lang}
          folders={heavyFolders}
          onFilterFolder={(path) => {
            setActiveCategory("all");
            setExtFilter(null);
            setFolderFilter(path);
          }}
          onRevealFolder={(path) => void openInExplorer(path)}
          onTrashFolder={(folder) => void handleTrashHeavyFolder(folder)}
          onClose={() => setHeavyFoldersOpen(false)}
        />
      )}

      {logOpen && (
        <SessionLogModal
          lang={lang}
          entries={sessionLog}
          onClose={() => setLogOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChangeLanguage={(language) =>
            setSettings((prev) => ({ ...prev, language }))
          }
          onChangeTheme={(theme) => setSettings((prev) => ({ ...prev, theme }))}
          onAddExcludedFolder={async () => {
            const chosen = await pickFolder(
              isEn ? "Exclude folder from scan" : "Исключить папку из сканирования"
            );
            if (!chosen) return;
            setSettings((prev) => ({
              ...prev,
              excludedFolders: prev.excludedFolders.some(
                (p) => p.toLowerCase() === chosen.toLowerCase()
              )
                ? prev.excludedFolders
                : [...prev.excludedFolders, chosen],
            }));
          }}
          onRemoveExcludedFolder={(p) =>
            setSettings((prev) => ({
              ...prev,
              excludedFolders: prev.excludedFolders.filter((x) => x !== p),
            }))
          }
          onRemoveWhitelistPath={(p) =>
            setSettings((prev) => ({
              ...prev,
              whitelistedPaths: prev.whitelistedPaths.filter((x) => x !== p),
            }))
          }
          onClearWhitelist={() =>
            setSettings((prev) => ({ ...prev, whitelistedPaths: [] }))
          }
          onToggleIncludePackages={(val) =>
            setSettings((prev) => ({ ...prev, includePackages: val }))
          }
          onToggleIncludeDocs={(val) =>
            setSettings((prev) => ({ ...prev, includeDocs: val }))
          }
          onToggleEnableOcr={(val) =>
            setSettings((prev) => ({ ...prev, enableOcr: val }))
          }
          onToggleMinimizeToTray={(val) =>
            setSettings((prev) => ({ ...prev, minimizeToTray: val }))
          }
          onToggleAutostart={async (val) => {
            try {
              await setAutostartEnabled(val);
              setSettings((prev) => ({ ...prev, autostart: val }));
            } catch (err) {
              showToast(String(err));
            }
          }}
          onChangeWatchdogGb={(gb) => {
            if (
              gb > 0 &&
              typeof Notification !== "undefined" &&
              Notification.permission === "default"
            ) {
              void Notification.requestPermission();
            }
            setSettings((prev) => ({ ...prev, watchdogGb: gb }));
          }}
          onCacheCleared={(freed) => {
            setThumbMap({});
            showToast(
              isEn
                ? `Thumbnail cache cleared (${formatBytes(freed, "en")})`
                : `Кэш миниатюр очищен (${formatBytes(freed, "ru")})`
            );
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {aboutOpen && (
        <AboutModal
          lang={lang}
          currentVersion={appVersion}
          updateStatus={updateStatus}
          updateInfo={updateInfo}
          updateError={updateError}
          onCheckUpdates={() => void handleCheckUpdates(false)}
          onClose={() => setAboutOpen(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export default App;
