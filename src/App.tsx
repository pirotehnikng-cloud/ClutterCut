import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  checkForUpdates,
  detectDocumentsOcr,
  getAppVersion,
  getDefaultFolders,
  loadAppSettings,
  openInExplorer,
  organizeFiles,
  pickFolder,
  pickTargetFolder,
  saveAppSettings,
  scanMediaFolders,
  sendToTrash,
} from "./api/tauri";
import { AboutModal, type UpdateStatus } from "./components/AboutModal";
import { FocusTriageModal } from "./components/FocusTriageModal";
import { MediaGrid } from "./components/MediaGrid";
import { PreviewPane } from "./components/PreviewPane";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import type {
  AppSettings,
  CategoryKey,
  FolderOption,
  MediaItem,
  ScanStats,
  SortKey,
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
  const [scanDurationMs, setScanDurationMs] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [activeId, setActiveId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [freedSessionBytes, setFreedSessionBytes] = useState(0);

  const [focusOpen, setFocusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [appVersion, setAppVersion] = useState("0.2.0");
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const selectedFoldersSet = useMemo(
    () => new Set(settings.selectedFolders),
    [settings.selectedFolders]
  );

  // Persist settings whenever updated after initial load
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

        // Background OCR scan for potential documents/receipts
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
                if (scanGenRef.current !== myGen) return;
                if (matches.length === 0) return;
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

  const movePaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const target = await pickTargetFolder();
      if (!target) return;
      try {
        const res = await organizeFiles(paths, target, true);
        if (res.processedPaths.length > 0) {
          removeProcessedItems(res.processedPaths);
          showToast(`Перенесено файлов: ${res.processedPaths.length}`);
        }
        if (res.failed.length > 0) {
          showToast(`Ошибок переноса: ${res.failed.length}`);
        }
      } catch (err) {
        showToast(`Ошибка переноса: ${String(err)}`);
      }
    },
    [removeProcessedItems, showToast]
  );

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
      // Keep the highest quality / largest / oldest original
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

  const handleKeepAndNext = useCallback(() => {
    if (filteredItems.length === 0) return;
    const nextIdx =
      activeIndex + 1 < filteredItems.length ? activeIndex + 1 : 0;
    setActiveId(filteredItems[nextIdx].id);
  }, [filteredItems, activeIndex]);

  useEffect(() => {
    if (focusOpen || aboutOpen || settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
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
    filteredItems,
    activeIndex,
    activeItem,
    checkedIds,
    handleKeepAndNext,
    trashPaths,
  ]);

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
        activeCategory={activeCategory}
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
        onTrashChecked={() => void trashPaths(Array.from(checkedIds))}
        onOpenFocusMode={() => {
          if (filteredItems.length > 0) setFocusOpen(true);
        }}
      />

      <PreviewPane
        item={activeItem}
        checkedCount={checkedIds.size}
        onTrashSingleOrChecked={() => {
          if (checkedIds.size > 0) {
            void trashPaths(Array.from(checkedIds));
          } else if (activeItem) {
            void trashPaths([activeItem.id]);
          }
        }}
        onKeepAndNext={handleKeepAndNext}
        onMoveToFolder={() => {
          const targets =
            checkedIds.size > 0
              ? Array.from(checkedIds)
              : activeItem
              ? [activeItem.id]
              : [];
          void movePaths(targets);
        }}
        onWhitelist={handleWhitelistItem}
        onReveal={(p) => void openInExplorer(p)}
      />

      {focusOpen && filteredItems.length > 0 && (
        <FocusTriageModal
          items={filteredItems}
          currentIndex={Math.max(0, activeIndex)}
          onClose={() => setFocusOpen(false)}
          onTrashCurrent={(item) => void trashPaths([item.id])}
          onKeepCurrent={handleKeepAndNext}
          onMoveCurrent={(item) => void movePaths([item.id])}
          onWhitelistCurrent={handleWhitelistItem}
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
