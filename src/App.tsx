import { useCallback, useEffect, useMemo, useState } from "react";
import {
  checkForUpdates,
  getAppVersion,
  getDefaultFolders,
  organizeFiles,
  openInExplorer,
  pickFolder,
  pickTargetFolder,
  scanMediaFolders,
  sendToTrash,
} from "./api/tauri";
import { AboutModal, type UpdateStatus } from "./components/AboutModal";
import { FocusTriageModal } from "./components/FocusTriageModal";
import { MediaGrid } from "./components/MediaGrid";
import { PreviewPane } from "./components/PreviewPane";
import { Sidebar } from "./components/Sidebar";
import type {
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
    } else {
      stats.otherMediaCount += 1;
      stats.otherMediaBytes += item.sizeBytes;
    }
    if (item.isDuplicate) {
      stats.duplicatesCount += 1;
      stats.duplicatesBytes += item.sizeBytes;
    }
  }
  return stats;
}

export function App() {
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [isScanning, setIsScanning] = useState(false);

  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [scanDurationMs, setScanDurationMs] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [activeId, setActiveId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [freedSessionBytes, setFreedSessionBytes] = useState(0);
  const [focusOpen, setFocusOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const runScan = useCallback(
    async (paths: string[], recursive: boolean) => {
      if (paths.length === 0) return;
      setIsScanning(true);
      try {
        const res = await scanMediaFolders(paths, recursive);
        setAllItems(res.items);
        setScanDurationMs(res.stats.scanDurationMs);
        setCheckedIds(new Set());
        setActiveId(res.items[0]?.id ?? null);
        showToast(`Найдено ${res.items.length} медиафайлов (${formatBytes(res.stats.totalBytes)})`);
      } catch (err) {
        showToast(`Ошибка сканирования: ${String(err)}`);
      } finally {
        setIsScanning(false);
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
    void handleCheckUpdates(true);
    getDefaultFolders().then((list) => {
      if (cancelled) return;
      setFolders(list);
      const defaults = list.filter((f) => f.defaultSelected).map((f) => f.path);
      setSelectedFolders(new Set(defaults));
      if (defaults.length > 0) {
        void runScan(defaults, true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [runScan, handleCheckUpdates]);

  const stats = useMemo(
    () => (allItems.length > 0 || scanDurationMs > 0 ? computeStats(allItems, scanDurationMs) : null),
    [allItems, scanDurationMs]
  );

  const { oldCount, oldBytes, largeCount, largeBytes } = useMemo(() => {
    let oc = 0;
    let ob = 0;
    let lc = 0;
    let lb = 0;
    for (const item of allItems) {
      if (item.isOld) {
        oc += 1;
        ob += item.sizeBytes;
      }
      if (item.isLarge) {
        lc += 1;
        lb += item.sizeBytes;
      }
    }
    return { oldCount: oc, oldBytes: ob, largeCount: lc, largeBytes: lb };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (activeCategory === "screenshots" && item.category !== "screenshots") return false;
      if (activeCategory === "short_videos" && item.category !== "short_videos") return false;
      if (activeCategory === "memes_web" && item.category !== "memes_web") return false;
      if (activeCategory === "other_media" && item.category !== "other_media") return false;
      if (activeCategory === "duplicates" && !item.isDuplicate) return false;
      if (activeCategory === "old" && !item.isOld) return false;
      if (activeCategory === "large" && !item.isLarge) return false;

      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.folderName.toLowerCase().includes(q) ||
          item.reason.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortKey === "newest") return b.modifiedMs - a.modifiedMs;
      if (sortKey === "oldest") return a.modifiedMs - b.modifiedMs;
      if (sortKey === "largest") return b.sizeBytes - a.sizeBytes;
      return a.name.localeCompare(b.name, "ru");
    });
    return sorted;
  }, [allItems, activeCategory, searchQuery, sortKey]);

  const activeItem = useMemo(
    () => filteredItems.find((i) => i.id === activeId) ?? filteredItems[0] ?? null,
    [filteredItems, activeId]
  );

  const activeIndex = useMemo(
    () => (activeItem ? filteredItems.findIndex((i) => i.id === activeItem.id) : -1),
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
    setSelectedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleAddFolder = async () => {
    const chosen = await pickFolder();
    if (!chosen) return;
    setFolders((prev) => {
      if (prev.some((f) => f.path.toLowerCase() === chosen.toLowerCase())) return prev;
      const label = chosen.split(/[\\/]/).filter(Boolean).pop() || chosen;
      return [
        ...prev,
        { id: `custom-${Date.now()}`, label, path: chosen, defaultSelected: true },
      ];
    });
    setSelectedFolders((prev) => new Set(prev).add(chosen));
  };

  const handleRemoveCustomFolder = (path: string) => {
    setFolders((prev) => prev.filter((f) => f.path !== path));
    setSelectedFolders((prev) => {
      const next = new Set(prev);
      next.delete(path);
      return next;
    });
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
      const nextAll = allItems.filter((i) => !removedSet.has(i.id));
      setAllItems(nextAll);
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of paths) next.delete(p);
        return next;
      });
      if (activeItem && removedSet.has(activeItem.id)) {
        const nextCandidate =
          filteredItems[activeIndex + 1] ?? filteredItems[activeIndex - 1] ?? null;
        setActiveId(nextCandidate && !removedSet.has(nextCandidate.id) ? nextCandidate.id : null);
      }
    },
    [allItems, activeItem, filteredItems, activeIndex]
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

  const handleKeepAndNext = useCallback(() => {
    if (filteredItems.length === 0) return;
    const nextIdx = activeIndex + 1 < filteredItems.length ? activeIndex + 1 : 0;
    setActiveId(filteredItems[nextIdx].id);
  }, [filteredItems, activeIndex]);

  // Global keyboard shortcuts when modals are closed
  useEffect(() => {
    if (focusOpen || aboutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        if (filteredItems.length === 0) return;
        e.preventDefault();
        const nextIdx = Math.min(filteredItems.length - 1, Math.max(0, activeIndex + 1));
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
    filteredItems,
    activeIndex,
    activeItem,
    checkedIds,
    handleKeepAndNext,
    trashPaths,
    aboutOpen,
  ]);

  return (
    <div className="app-shell">
      <Sidebar
        folders={folders}
        selectedFolders={selectedFolders}
        onToggleFolder={handleToggleFolder}
        onAddFolder={handleAddFolder}
        onRemoveCustomFolder={handleRemoveCustomFolder}
        includeSubfolders={includeSubfolders}
        onToggleSubfolders={setIncludeSubfolders}
        onScan={() => void runScan(Array.from(selectedFolders), includeSubfolders)}
        isScanning={isScanning}
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
          setActiveId(null);
        }}
        stats={stats}
        oldCount={oldCount}
        oldBytes={oldBytes}
        largeCount={largeCount}
        largeBytes={largeBytes}
        checkedCount={checkedIds.size}
        checkedBytes={checkedBytes}
        freedSessionBytes={freedSessionBytes}
        appVersion={appVersion}
        hasUpdate={updateStatus === "available"}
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
        sortKey={sortKey}
        onSortChange={setSortKey}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onSelectItem={(item) => setActiveId(item.id)}
        onToggleCheck={handleToggleCheck}
        onSelectAllVisible={() =>
          setCheckedIds((prev) => {
            const next = new Set(prev);
            for (const item of filteredItems) next.add(item.id);
            return next;
          })
        }
        onClearChecks={() => setCheckedIds(new Set())}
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
