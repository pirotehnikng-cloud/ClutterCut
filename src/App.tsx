import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  autoOrganize,
  batchRenameFiles,
  checkForUpdates,
  cropImageArea,
  detectDocumentsOcr,
  generateThumbnails,
  getAppVersion,
  getDefaultFolders,
  loadAppSettings,
  moveFilesToTarget,
  openInExplorer,
  openWithDefaultApp,
  pickFolder,
  pickTargetFolder,
  renameFile,
  rotateImage90,
  saveAppSettings,
  scanEmptyFolders,
  scanMediaFolders,
  sendToTrash,
  undoMovedFiles,
} from "./api/tauri";
import { AboutModal, type UpdateStatus } from "./components/AboutModal";
import { AutoOrganizeModal } from "./components/AutoOrganizeModal";
import { BatchRenameModal } from "./components/BatchRenameModal";
import { EmptyFoldersModal } from "./components/EmptyFoldersModal";
import { FocusTriageModal } from "./components/FocusTriageModal";
import { MediaGrid, type SmartRuleKey } from "./components/MediaGrid";
import { PreviewPane } from "./components/PreviewPane";
import { QuickFoldersModal } from "./components/QuickFoldersModal";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import type {
  AppSettings,
  CategoryKey,
  FolderOption,
  MediaItem,
  QuickFolder,
  RenameEntry,
  ScanStats,
  SortKey,
  UndoAction,
  UpdateCheckResult,
  ViewMode,
} from "./types";
import { formatBytes } from "./utils/format";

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
  enableOcr: true,
  sortKey: "newest",
};

export function App() {
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const scanGenRef = useRef(0);

  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [scanDurationMs, setScanDurationMs] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [activeId, setActiveId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [freedSessionBytes, setFreedSessionBytes] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const [focusOpen, setFocusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickFoldersOpen, setQuickFoldersOpen] = useState(false);
  const [batchRenameOpen, setBatchRenameOpen] = useState(false);
  const [autoOrganizeOpen, setAutoOrganizeOpen] = useState(false);
  const [emptyFoldersOpen, setEmptyFoldersOpen] = useState(false);
  const [emptyFoldersList, setEmptyFoldersList] = useState<string[]>([]);
  const [emptyFoldersLoading, setEmptyFoldersLoading] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [appVersion, setAppVersion] = useState("0.4.0");
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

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
      setIsOcrRunning(false);
      setThumbMap({});
      try {
        const res = await scanMediaFolders(
          cfg.selectedFolders,
          cfg.includeSubfolders,
          cfg.includePackages,
          cfg.excludedFolders,
          cfg.whitelistedPaths
        );
        if (scanGenRef.current !== myGen) return;

        setAllItems(res.items);
        setScanDurationMs(res.stats.scanDurationMs);
        setCheckedIds(new Set());
        setActiveId(res.items[0]?.id ?? null);
        showToast(
          `Найдено ${res.items.length} файл. (${formatBytes(res.stats.totalBytes)})`
        );

        // Background disk thumbnail generation in chunks for heavy images
        const thumbTargets = res.items
          .filter(
            (item) =>
              item.mediaKind === "image" &&
              item.sizeBytes >= 180 * 1024 &&
              ["png", "jpg", "jpeg", "webp", "bmp"].includes(item.ext)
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
                // ignore thumbnail error
              }
            }
          })();
        }

        // Background Windows OCR scan for potential documents/receipts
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
                // ignore non-critical OCR errors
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
          showToast(`Ошибка сканирования: ${String(err)}`);
        }
      } finally {
        if (scanGenRef.current === myGen) {
          setIsScanning(false);
        }
      }
    },
    [showToast]
  );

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

    Promise.all([getDefaultFolders(), loadAppSettings()]).then(
      ([defaultList, saved]) => {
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

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (activeCategory === "screenshots" && item.category !== "screenshots")
        return false;
      if (activeCategory === "short_videos" && item.category !== "short_videos")
        return false;
      if (activeCategory === "memes_web" && item.category !== "memes_web")
        return false;
      if (activeCategory === "installers" && item.category !== "installers")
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
      return a.name.localeCompare(b.name, "ru");
    });
    return sorted;
  }, [allItems, activeCategory, searchQuery, settings.sortKey]);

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
    const chosen = await pickFolder("Добавить папку для сканирования");
    if (!chosen) return;
    setFolders((prev) => {
      if (prev.some((f) => f.path.toLowerCase() === chosen.toLowerCase()))
        return prev;
      const label = chosen.split(/[\\/]/).filter(Boolean).pop() || chosen;
      return [
        ...prev,
        {
          id: `custom-${Date.now()}`,
          label,
          path: chosen,
          defaultSelected: true,
        },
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

  const handleToggleCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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
      if (paths.length === 0) return;
      try {
        const res = await sendToTrash(paths);
        if (res.trashedPaths.length > 0) {
          removeProcessedItems(res.trashedPaths);
          setFreedSessionBytes((prev) => prev + res.freedBytes);
          showToast(
            `Отправлено в корзину: ${res.trashedPaths.length} файл. (${formatBytes(res.freedBytes)})`
          );
        }
        if (res.failed.length > 0) {
          showToast(`Не удалось удалить ${res.failed.length} файл.`);
        }
      } catch (err) {
        showToast(`Ошибка удаления: ${String(err)}`);
      }
    },
    [removeProcessedItems, showToast]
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
          showToast(
            `Перенесено в «${labelForToast}»: ${res.moved.length} файл. (Ctrl+Z — отменить)`
          );
        }
        if (res.failed.length > 0) {
          showToast(`Ошибок переноса: ${res.failed.length}`);
        }
      } catch (err) {
        showToast(`Ошибка переноса: ${String(err)}`);
      }
    },
    [allItems, removeProcessedItems, showToast]
  );

  const movePathsWithPicker = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const target = await pickTargetFolder();
      if (!target) return;
      const label = target.split(/[\\/]/).filter(Boolean).pop() || target;
      await performMoveToDir(paths, target, label);
    },
    [performMoveToDir]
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
            label: "Переименование",
            entries: renamed,
          },
        ]);
      }
    },
    [activeId]
  );

  const handleRenameSingle = useCallback(
    async (item: MediaItem, newName: string) => {
      try {
        const entry = await renameFile(item.path, newName);
        applyRenamedEntries([entry], true);
        showToast(`Переименовано в «${entry.newName}» (Ctrl+Z — отменить)`);
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyRenamedEntries, showToast]
  );

  const handleBatchRename = useCallback(
    async (entries: Array<{ oldPath: string; newName: string }>) => {
      setBatchRenameOpen(false);
      try {
        const res = await batchRenameFiles(entries);
        if (res.renamed.length > 0) {
          applyRenamedEntries(res.renamed, true);
          showToast(
            `Переименовано файлов: ${res.renamed.length} (Ctrl+Z — отменить)`
          );
        }
        if (res.failed.length > 0) {
          showToast(`Не удалось переименовать: ${res.failed.length}`);
        }
      } catch (err) {
        showToast(`Ошибка переименования: ${String(err)}`);
      }
    },
    [applyRenamedEntries, showToast]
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
    },
    [showToast]
  );

  const handleRotateImage = useCallback(
    async (item: MediaItem, clockwise: boolean) => {
      try {
        const res = await rotateImage90(item.path, clockwise);
        applyImageEdit(
          item.path,
          res,
          `Повёрнуто (${res.width}×${res.height})`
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
          `Обрезано (${res.width}×${res.height})`
        );
      } catch (err) {
        showToast(String(err));
      }
    },
    [applyImageEdit, showToast]
  );

  const handleAutoOrganize = useCallback(
    async (mode: "by_month" | "by_category") => {
      setAutoOrganizeOpen(false);
      const targets =
        checkedIds.size > 0
          ? allItems.filter((i) => checkedIds.has(i.id))
          : filteredItems;
      if (targets.length === 0) return;

      const root = await pickFolder("Выберите корневую папку для раскладки");
      if (!root) return;

      try {
        const res = await autoOrganize(targets, root, mode);
        if (res.moved.length > 0) {
          const movedFrom = res.moved.map((m) => m.from);
          removeProcessedItems(movedFrom);
          setUndoStack((prev) => [
            ...prev.slice(-19),
            {
              kind: "move",
              label: "Авто-раскладка",
              entries: res.moved,
              snapshotItems: targets.filter((s) => movedFrom.includes(s.id)),
            },
          ]);
          showToast(
            `Разложено по папкам: ${res.moved.length} файл. (Ctrl+Z — отменить)`
          );
        }
        if (res.failed.length > 0) {
          showToast(`Ошибок раскладки: ${res.failed.length}`);
        }
      } catch (err) {
        showToast(`Ошибка авто-раскладки: ${String(err)}`);
      }
    },
    [checkedIds, allItems, filteredItems, removeProcessedItems, showToast]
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
          showToast(`Отменено (${last.label}): возвращено ${res.moved.length} файл.`);
        }
      } catch (err) {
        showToast(`Не удалось отменить: ${String(err)}`);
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
          showToast(`Отменено переименование: ${res.renamed.length} файл.`);
        }
      } catch (err) {
        showToast(`Не удалось отменить переименование: ${String(err)}`);
      }
    }
  }, [undoStack, applyRenamedEntries, showToast]);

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
      showToast(`Добавлено в белый список: ${item.name}`);
    },
    [removeProcessedItems, showToast]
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
        `Выбрано ${toCheck.size} лишних копий (${formatBytes(redundantBytes)}), оригиналы сохранены`
      );
    } else {
      showToast("Лишних копий в текущем списке не найдено");
    }
  }, [filteredItems, showToast]);

  const handleApplySmartRule = useCallback(
    (rule: SmartRuleKey) => {
      const now = Date.now();
      const dayMs = 86400_000;
      const picked = new Set<string>();
      let bytes = 0;

      for (const item of filteredItems) {
        if (item.isDocumentLikely) continue;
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
      if (picked.size > 0) {
        showToast(
          `Отмечено по правилу: ${picked.size} файл. (${formatBytes(bytes)})`
        );
      } else {
        showToast("Подходящих файлов под это правило не найдено");
      }
    },
    [filteredItems, showToast]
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
      showToast(`Ошибка поиска пустых папок: ${String(err)}`);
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
      showToast(`Удалено пустых папок в корзину: ${res.trashedPaths.length}`);
    } catch (err) {
      showToast(`Ошибка удаления папок: ${String(err)}`);
    }
  }, [emptyFoldersList, showToast]);

  const handleKeepAndNext = useCallback(() => {
    if (filteredItems.length === 0) return;
    const nextIdx =
      activeIndex + 1 < filteredItems.length ? activeIndex + 1 : 0;
    setActiveId(filteredItems[nextIdx].id);
  }, [filteredItems, activeIndex]);

  useEffect(() => {
    if (
      focusOpen ||
      aboutOpen ||
      settingsOpen ||
      quickFoldersOpen ||
      batchRenameOpen ||
      autoOrganizeOpen ||
      emptyFoldersOpen
    ) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void handleUndo();
      } else if (e.key === "F2" && activeItem) {
        e.preventDefault();
        setRenamingId(activeItem.id);
      } else if (e.key >= "1" && e.key <= "6") {
        const idx = Number(e.key) - 1;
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
    filteredItems,
    activeIndex,
    activeItem,
    checkedIds,
    settings.quickFolders,
    handleKeepAndNext,
    handleMoveToQuickFolder,
    handleUndo,
    trashPaths,
  ]);

  const checkedItemsList = useMemo(
    () => allItems.filter((i) => checkedIds.has(i.id)),
    [allItems, checkedIds]
  );

  return (
    <div className="app-shell">
      <Sidebar
        folders={folders}
        selectedFolders={selectedFoldersSet}
        onToggleFolder={handleToggleFolder}
        onAddFolder={handleAddFolder}
        onRemoveCustomFolder={handleRemoveCustomFolder}
        includeSubfolders={settings.includeSubfolders}
        onToggleSubfolders={(val) =>
          setSettings((prev) => ({ ...prev, includeSubfolders: val }))
        }
        onScan={() => void runScanWithSettings(settings)}
        isScanning={isScanning}
        isOcrRunning={isOcrRunning}
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
          setActiveId(null);
        }}
        stats={stats}
        documentsCount={documentsCount}
        documentsBytes={documentsBytes}
        oldCount={oldCount}
        oldBytes={oldBytes}
        largeCount={largeCount}
        largeBytes={largeBytes}
        checkedCount={checkedIds.size}
        checkedBytes={checkedBytes}
        freedSessionBytes={freedSessionBytes}
        appVersion={appVersion}
        hasUpdate={updateStatus === "available"}
        rulesCount={
          settings.excludedFolders.length + settings.whitelistedPaths.length
        }
        onOpenEmptyFolders={() => void runEmptyFoldersScan()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => {
          setAboutOpen(true);
          if (updateStatus === "idle") {
            void handleCheckUpdates(false);
          }
        }}
      />

      <MediaGrid
        items={filteredItems}
        stats={stats}
        thumbMap={thumbMap}
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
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
              if (!item.isDocumentLikely) next.add(item.id);
            }
            return next;
          })
        }
        onClearChecks={() => setCheckedIds(new Set())}
        onSelectRedundantDuplicates={handleSelectRedundantDuplicates}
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

      <PreviewPane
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
          onUndo={() => void handleUndo()}
        />
      )}

      {quickFoldersOpen && (
        <QuickFoldersModal
          quickFolders={settings.quickFolders}
          onSave={(quickFolders) =>
            setSettings((prev) => ({ ...prev, quickFolders }))
          }
          onClose={() => setQuickFoldersOpen(false)}
        />
      )}

      {batchRenameOpen && checkedItemsList.length > 0 && (
        <BatchRenameModal
          items={checkedItemsList}
          onApply={(entries) => void handleBatchRename(entries)}
          onClose={() => setBatchRenameOpen(false)}
        />
      )}

      {autoOrganizeOpen && (
        <AutoOrganizeModal
          count={
            checkedIds.size > 0 ? checkedIds.size : filteredItems.length
          }
          onConfirm={(mode) => void handleAutoOrganize(mode)}
          onClose={() => setAutoOrganizeOpen(false)}
        />
      )}

      {emptyFoldersOpen && (
        <EmptyFoldersModal
          folders={emptyFoldersList}
          isScanning={emptyFoldersLoading}
          onRescan={() => void runEmptyFoldersScan()}
          onTrashAll={() => void handleTrashEmptyFolders()}
          onClose={() => setEmptyFoldersOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onAddExcludedFolder={async () => {
            const chosen = await pickFolder("Исключить папку из сканирования");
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
          onToggleEnableOcr={(val) =>
            setSettings((prev) => ({ ...prev, enableOcr: val }))
          }
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {aboutOpen && (
        <AboutModal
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
