import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  CheckSquare,
  ChevronDown,
  CopyCheck,
  FileText,
  FileWarning,
  FolderTree,
  Layers,
  LayoutGrid,
  List,
  Package,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type {
  CardSize,
  CategoryKey,
  MediaItem,
  ScanStats,
  SortKey,
  ViewMode,
} from "../types";
import { formatBytes, formatDate, formatDuration, formatShortDate, getCategoryMeta } from "../utils/format";
import { DiskBar } from "./DiskBar";
import { VideoThumbnail } from "./VideoThumbnail";

export type SmartRuleKey =
  | "old_screenshots_30"
  | "old_installers_14"
  | "old_all_60";

interface MediaGridProps {
  lang: Lang;
  items: MediaItem[];
  stats: ScanStats | null;
  thumbMap: Record<string, string>;
  cardSize: CardSize;
  onCardSizeChange: (size: CardSize) => void;
  activeCategory: CategoryKey;
  onSelectCategory: (cat: CategoryKey) => void;
  activeId: string | null;
  checkedIds: Set<string>;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  sortKey: SortKey;
  onSortChange: (val: SortKey) => void;
  viewMode: ViewMode;
  onViewModeChange: (val: ViewMode) => void;
  onSelectItem: (item: MediaItem) => void;
  onToggleCheck: (id: string, shiftKey?: boolean) => void;
  onSelectAllVisible: () => void;
  onClearChecks: () => void;
  onSelectRedundantDuplicates: () => void;
  onSelectOldVersions: () => void;
  extFilter: string | null;
  onExtFilterChange: (ext: string | null) => void;
  availableExts: Array<{ ext: string; count: number; bytes: number }>;
  folderFilter: string | null;
  onClearFolderFilter: () => void;
  onApplySmartRule: (rule: SmartRuleKey) => void;
  onOpenBatchRename: () => void;
  onOpenAutoOrganize: () => void;
  onUndo: () => void;
  undoCount: number;
  onTrashChecked: () => void;
  onOpenFocusMode: () => void;
}

export function MediaGrid({
  lang,
  items,
  stats,
  thumbMap,
  cardSize,
  onCardSizeChange,
  activeCategory,
  onSelectCategory,
  activeId,
  checkedIds,
  searchQuery,
  onSearchChange,
  sortKey,
  onSortChange,
  viewMode,
  onViewModeChange,
  onSelectItem,
  onToggleCheck,
  onSelectAllVisible,
  onClearChecks,
  onSelectRedundantDuplicates,
  onSelectOldVersions,
  extFilter,
  onExtFilterChange,
  availableExts,
  folderFilter,
  onClearFolderFilter,
  onApplySmartRule,
  onOpenBatchRename,
  onOpenAutoOrganize,
  onUndo,
  undoCount,
  onTrashChecked,
  onOpenFocusMode,
}: MediaGridProps) {
  const t = UI_TEXT[lang];
  const catMeta = getCategoryMeta(activeCategory, lang);
  const visibleBytes = items.reduce((acc, i) => acc + i.sizeBytes, 0);
  const checkedVisibleCount = items.filter((i) => checkedIds.has(i.id)).length;
  const hasDuplicatesInView = items.some((i) => i.isDuplicate || i.isSimilar);
  const hasOldVersionsInView = items.some((i) => i.isOldVersion);
  const hasAnyGroupsInView = useMemo(
    () =>
      items.some(
        (i) => Boolean(i.duplicateGroup) || Boolean(i.versionGroup)
      ),
    [items]
  );

  const [groupToggleMap, setGroupToggleMap] = useState<Record<string, boolean>>({});
  const defaultGroupOn =
    activeCategory === "duplicates" ||
    (activeCategory === "installers" && hasOldVersionsInView);
  const isGrouped =
    hasAnyGroupsInView && (groupToggleMap[activeCategory] ?? defaultGroupOn);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(680);
  const [rulesMenuOpen, setRulesMenuOpen] = useState(false);
  const [hoveredTip, setHoveredTip] = useState<{
    item: MediaItem;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length, viewMode]);

  const { colCount, rowHeight } = useMemo(() => {
    if (viewMode === "list") {
      return { colCount: 1, rowHeight: 58 };
    }
    const targetCardMin = cardSize === "s" ? 136 : cardSize === "l" ? 228 : 176;
    const innerWidth = Math.max(200, containerWidth - 32);
    const cols = Math.max(1, Math.floor((innerWidth + 12) / (targetCardMin + 12)));
    const cardWidth = (innerWidth - (cols - 1) * 12) / cols;
    const thumbHeight = cardWidth * 0.75;
    const estimated = Math.round(thumbHeight + 54 + 12);
    return {
      colCount: cols,
      rowHeight: estimated,
    };
  }, [viewMode, containerWidth, cardSize]);

  type RenderRow =
    | {
        kind: "header";
        key: string;
        title: string;
        count: number;
        bytes: number;
        accent: "dup" | "sim" | "ver" | "other";
      }
    | { kind: "grid"; key: string; rowItems: MediaItem[] }
    | { kind: "list"; key: string; item: MediaItem };

  const renderRows: RenderRow[] = useMemo(() => {
    const pushItemsAsRows = (rows: RenderRow[], list: MediaItem[], prefix: string) => {
      if (viewMode === "list") {
        for (const it of list) {
          rows.push({ kind: "list", key: `${prefix}-l-${it.id}`, item: it });
        }
      } else {
        for (let i = 0; i < list.length; i += colCount) {
          const slice = list.slice(i, i + colCount);
          rows.push({
            kind: "grid",
            key: `${prefix}-g-${slice[0]?.id ?? i}`,
            rowItems: slice,
          });
        }
      }
    };

    if (!isGrouped) {
      const rows: RenderRow[] = [];
      pushItemsAsRows(rows, items, "flat");
      return rows;
    }

    const useDup = activeCategory === "duplicates" || (hasDuplicatesInView && activeCategory !== "installers");
    const bucketMap = new Map<string, { title: string; accent: "dup" | "sim" | "ver" | "other"; items: MediaItem[] }>();
    const ungrouped: MediaItem[] = [];

    for (const item of items) {
      const gKey = useDup ? item.duplicateGroup : item.versionGroup;
      if (!gKey) {
        ungrouped.push(item);
        continue;
      }
      let bucket = bucketMap.get(gKey);
      if (!bucket) {
        if (useDup) {
          const isSim = item.isSimilar && !item.isDuplicate;
          bucket = {
            title: `${isSim ? t.groupSimilar : t.groupExactCopies} · ${item.name}`,
            accent: isSim ? "sim" : "dup",
            items: [],
          };
        } else {
          const readable = gKey.replace("<ver>", " * ");
          bucket = {
            title: `${t.groupVersionSeries}: ${readable}`,
            accent: "ver",
            items: [],
          };
        }
        bucketMap.set(gKey, bucket);
      }
      bucket.items.push(item);
    }

    const rows: RenderRow[] = [];
    for (const [gKey, bucket] of bucketMap.entries()) {
      if (bucket.items.length < 2 && !useDup) {
        ungrouped.push(...bucket.items);
        continue;
      }
      const bytes = bucket.items.reduce((acc, x) => acc + x.sizeBytes, 0);
      rows.push({
        kind: "header",
        key: `hdr-${gKey}`,
        title: bucket.title,
        count: bucket.items.length,
        bytes,
        accent: bucket.accent,
      });
      pushItemsAsRows(rows, bucket.items, `grp-${gKey}`);
    }

    if (ungrouped.length > 0) {
      if (bucketMap.size > 0 && rows.length > 0) {
        const bytes = ungrouped.reduce((acc, x) => acc + x.sizeBytes, 0);
        rows.push({
          kind: "header",
          key: "hdr-ungrouped",
          title: lang === "en" ? "Other files" : "Прочие файлы",
          count: ungrouped.length,
          bytes,
          accent: "other",
        });
      }
      pushItemsAsRows(rows, ungrouped, "ungrp");
    }

    return rows;
  }, [items, isGrouped, activeCategory, hasDuplicatesInView, viewMode, colCount, t, lang]);

  const rowVirtualizer = useVirtualizer({
    count: renderRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (idx) => (renderRows[idx]?.kind === "header" ? 36 : rowHeight),
    overscan: 4,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, renderRows, rowVirtualizer]);

  const handleDragStart = (e: DragEvent, item: MediaItem) => {
    setHoveredTip(null);
    const draggedPaths =
      checkedIds.has(item.id) && checkedIds.size > 0
        ? Array.from(checkedIds)
        : [item.id];
    e.dataTransfer.setData(
      "application/x-cluttercut-paths",
      JSON.stringify(draggedPaths)
    );
    e.dataTransfer.effectAllowed = "move";
  };

  const getThumbSrc = (item: MediaItem) => {
    const cached = thumbMap[item.path];
    if (cached) return toMediaUrl(cached);
    return `${toMediaUrl(item.path)}${item.path.startsWith("data:") ? "" : `?v=${item.modifiedMs}`}`;
  };

  return (
    <section className="panel center-pane">
      <div className="toolbar">
        <div className="toolbar-left">
          <div className="search-box">
            <Search size={14} />
            <input
              className="search-input"
              placeholder={t.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          <select
            className="select-input"
            value={sortKey}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
          >
            <option value="newest">{t.sortNewest}</option>
            <option value="largest">{t.sortLargest}</option>
            <option value="oldest">{t.sortOldest}</option>
            <option value="name">{t.sortName}</option>
          </select>
        </div>

        <div className="toolbar-actions">
          {undoCount > 0 && (
            <button className="btn" onClick={onUndo}>
              <Undo2 size={14} />
              {t.undoBtn}
            </button>
          )}

          {viewMode === "grid" && (
            <div className="size-pills">
              {(["s", "m", "l"] as CardSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`size-pill ${cardSize === sz ? "active" : ""}`}
                  onClick={() => onCardSizeChange(sz)}
                >
                  {sz.toUpperCase()}
                </button>
              ))}
            </div>
          )}

          <button
            className="btn btn-cyan"
            onClick={onOpenFocusMode}
            disabled={items.length === 0}
          >
            <Sparkles size={14} />
            {t.focusBtn}
          </button>

          <button
            className="btn"
            onClick={() =>
              onViewModeChange(viewMode === "grid" ? "list" : "grid")
            }
          >
            {viewMode === "grid" ? <List size={15} /> : <LayoutGrid size={15} />}
          </button>
        </div>
      </div>

      <DiskBar
        lang={lang}
        stats={stats}
        activeCategory={activeCategory}
        onSelectCategory={onSelectCategory}
      />

      {(availableExts.length >= 2 || folderFilter) && (
        <div className="ext-chips-bar">
          {folderFilter && (
            <button
              type="button"
              className="ext-chip active"
              onClick={onClearFolderFilter}
              title={folderFilter}
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
            >
              <span>📁 {folderFilter.split(/[\\/]/).filter(Boolean).pop() || folderFilter}</span>
              <X size={11} />
            </button>
          )}
          {availableExts.length >= 2 && (
            <>
              <button
                type="button"
                className={`ext-chip ${extFilter === null ? "active" : ""}`}
                onClick={() => onExtFilterChange(null)}
              >
                {t.allExtsChip}
              </button>
              {availableExts.map((e) => (
                <button
                  key={e.ext}
                  type="button"
                  className={`ext-chip ${extFilter === e.ext ? "active" : ""}`}
                  onClick={() =>
                    onExtFilterChange(extFilter === e.ext ? null : e.ext)
                  }
                  title={formatBytes(e.bytes, lang)}
                >
                  .{e.ext.toUpperCase()} <span>({e.count})</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}

      <div className="subbar">
        <div>
          <strong>{catMeta.label}</strong>{" "}
          <span>
            · {items.length} {t.filesUnit} ({formatBytes(visibleBytes, lang)})
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <button
              className="btn"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={() => setRulesMenuOpen((v) => !v)}
              disabled={items.length === 0}
            >
              <Wand2 size={13} color="#a78bfa" />
              {t.autoSelectBtn}
              <ChevronDown size={12} />
            </button>

            {rulesMenuOpen && (
              <div
                className="rules-dropdown"
                onMouseLeave={() => setRulesMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => {
                    setRulesMenuOpen(false);
                    onApplySmartRule("old_screenshots_30");
                  }}
                >
                  {t.ruleOldScreens}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRulesMenuOpen(false);
                    onApplySmartRule("old_installers_14");
                  }}
                >
                  {t.ruleOldInstallers}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRulesMenuOpen(false);
                    onApplySmartRule("old_all_60");
                  }}
                >
                  {t.ruleOldAll}
                </button>
              </div>
            )}
          </div>

          {hasAnyGroupsInView && (
            <button
              className={`btn ${isGrouped ? "btn-cyan" : ""}`}
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={() =>
                setGroupToggleMap((prev) => ({
                  ...prev,
                  [activeCategory]: !isGrouped,
                }))
              }
            >
              <Layers size={13} />
              {t.toggleGroupView}
            </button>
          )}

          {hasOldVersionsInView && (
            <button
              className="btn btn-cyan"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={onSelectOldVersions}
            >
              <Sparkles size={13} />
              {t.keepLatestVersions}
            </button>
          )}

          {hasDuplicatesInView && (
            <button
              className="btn btn-cyan"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={onSelectRedundantDuplicates}
            >
              <CopyCheck size={13} />
              {t.keep1SelectCopies}
            </button>
          )}

          {checkedIds.size > 0 && (
            <button
              className="btn"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={onOpenBatchRename}
            >
              <Type size={13} />
              {t.renameBtn} ({checkedIds.size})
            </button>
          )}

          <button
            className="btn"
            style={{ padding: "4px 9px", fontSize: 11.5 }}
            onClick={onOpenAutoOrganize}
            disabled={items.length === 0}
          >
            <FolderTree size={13} />
            {t.organizeBtn}
          </button>

          <button
            className="btn"
            style={{ padding: "4px 9px", fontSize: 11.5 }}
            onClick={
              checkedVisibleCount === items.length && items.length > 0
                ? onClearChecks
                : onSelectAllVisible
            }
            disabled={items.length === 0}
          >
            {checkedVisibleCount === items.length && items.length > 0 ? (
              <>
                <Square size={13} /> {t.clearAllBtn}
              </>
            ) : (
              <>
                <CheckSquare size={13} /> {t.selectAllBtn}
              </>
            )}
          </button>

          {checkedIds.size > 0 && (
            <button
              className="btn btn-danger"
              style={{ padding: "4px 10px", fontSize: 11.5 }}
              onClick={onTrashChecked}
            >
              <Trash2 size={13} />
              {t.toTrashBtn} ({checkedIds.size})
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={34} color="#38bdf8" />
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            {t.emptyCategoryTitle}
          </div>
          <div style={{ maxWidth: 340, lineHeight: 1.5 }}>
            {t.emptyCategoryHint}
          </div>
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="grid-scroll"
          onMouseLeave={() => setHoveredTip(null)}
        >
          <div
            style={{
              height: rowVirtualizer.getTotalSize(),
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const row = renderRows[virtualRow.index];
              if (!row) return null;

              if (row.kind === "header") {
                return (
                  <div
                    key={virtualRow.key}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                      paddingBottom: 6,
                    }}
                  >
                    <div className={`group-header-bar group-${row.accent}`}>
                      <span className="group-header-title" title={row.title}>
                        {row.title}
                      </span>
                      <span className="group-header-meta">
                        {row.count} {t.filesUnit} · {formatBytes(row.bytes, lang)}
                      </span>
                    </div>
                  </div>
                );
              }

              if (row.kind === "grid") {
                const rowItems = row.rowItems;
                return (
                  <div
                    key={virtualRow.key}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                      display: "grid",
                      gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                      gap: 12,
                      paddingBottom: 12,
                    }}
                  >
                    {rowItems.map((item) => {
                      const isActive = item.id === activeId;
                      const isChecked = checkedIds.has(item.id);
                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, item)}
                          className={`media-card ${isActive ? "active" : ""} ${
                            isChecked ? "checked" : ""
                          }`}
                          onClick={(e) => {
                            if (e.shiftKey) {
                              onToggleCheck(item.id, true);
                            } else {
                              onSelectItem(item);
                            }
                          }}
                          onMouseEnter={(e) =>
                            setHoveredTip({ item, x: e.clientX, y: e.clientY })
                          }
                          onMouseMove={(e) =>
                            setHoveredTip({ item, x: e.clientX, y: e.clientY })
                          }
                          onMouseLeave={() => setHoveredTip(null)}
                        >
                          <div className="thumb-wrap">
                            <button
                              type="button"
                              className={`card-check ${isChecked ? "checked" : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleCheck(item.id, e.shiftKey);
                              }}
                            >
                              {isChecked && <Check size={13} strokeWidth={3} />}
                            </button>

                            {item.isRunningApp ? (
                              <span className="badge-running">{t.runningBadge}</span>
                            ) : item.isDuplicate ? (
                              <span className="badge-dup">{t.dupBadge}</span>
                            ) : item.isSimilar ? (
                              <span className="badge-sim">{t.simBadge}</span>
                            ) : item.isOldVersion ? (
                              <span className="badge-oldver">{t.oldVerBadge}</span>
                            ) : null}

                            {item.isDocumentLikely && (
                              <span
                                className="badge-doc"
                                title={item.ocrHint ?? t.docBadge}
                              >
                                <ShieldAlert size={11} />
                                {t.docBadge}
                              </span>
                            )}

                            {item.mediaKind === "image" ? (
                              <img
                                src={getThumbSrc(item)}
                                alt={item.name}
                                loading="lazy"
                                draggable={false}
                                className="thumb-img"
                              />
                            ) : item.mediaKind === "video" ? (
                              <VideoThumbnail
                                path={item.path}
                                ext={item.ext}
                                diskThumbPath={thumbMap[item.path]}
                              />
                            ) : item.mediaKind === "broken" ? (
                              <div className="broken-thumb-placeholder">
                                <FileWarning size={28} />
                                <span style={{ fontSize: 11, color: "#fca5a5" }}>
                                  .{item.ext.toUpperCase()}
                                </span>
                              </div>
                            ) : item.mediaKind === "doc" ? (
                              <div className="doc-thumb-placeholder">
                                <FileText size={28} />
                                <span style={{ fontSize: 11, color: "#67e8f9" }}>
                                  .{item.ext.toUpperCase()}
                                </span>
                              </div>
                            ) : (
                              <div className="package-thumb-placeholder">
                                <Package size={28} />
                                <span style={{ fontSize: 11, color: "#f9a8d4" }}>
                                  .{item.ext.toUpperCase()}
                                </span>
                              </div>
                            )}

                            <span className="badge-pill">
                              {item.mediaKind === "video" &&
                              item.durationSecs !== null
                                ? formatDuration(item.durationSecs)
                                : formatBytes(item.sizeBytes, lang)}
                            </span>
                          </div>

                          <div className="card-info">
                            <div className="card-title">{item.name}</div>
                            <div className="card-sub">
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {formatShortDate(item.createdMs || item.modifiedMs, lang)} · {item.folderName}
                              </span>
                              <span style={{ flexShrink: 0 }}>{formatBytes(item.sizeBytes, lang)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              const item = row.item;
              const isActive = item.id === activeId;
              const isChecked = checkedIds.has(item.id);
              return (
                <div
                  key={virtualRow.key}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualRow.start}px)`,
                    paddingBottom: 6,
                  }}
                >
                  <div
                    draggable
                    onDragStart={(e) => handleDragStart(e, item)}
                    className={`list-row ${isActive ? "active" : ""} ${
                      isChecked ? "checked" : ""
                    }`}
                    onClick={(e) => {
                      if (e.shiftKey) {
                        onToggleCheck(item.id, true);
                      } else {
                        onSelectItem(item);
                      }
                    }}
                    onMouseEnter={(e) =>
                      setHoveredTip({ item, x: e.clientX, y: e.clientY })
                    }
                    onMouseMove={(e) =>
                      setHoveredTip({ item, x: e.clientX, y: e.clientY })
                    }
                    onMouseLeave={() => setHoveredTip(null)}
                  >
                    <button
                      type="button"
                      className={`card-check ${isChecked ? "checked" : ""}`}
                      style={{ position: "static" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCheck(item.id, e.shiftKey);
                      }}
                    >
                      {isChecked && <Check size={13} strokeWidth={3} />}
                    </button>

                    <div className="list-thumb">
                      {item.mediaKind === "image" ? (
                        <img
                          src={getThumbSrc(item)}
                          alt={item.name}
                          loading="lazy"
                          draggable={false}
                        />
                      ) : item.mediaKind === "video" ? (
                        <VideoThumbnail
                          path={item.path}
                          ext={item.ext}
                          diskThumbPath={thumbMap[item.path]}
                          compact
                        />
                      ) : item.mediaKind === "broken" ? (
                        <FileWarning size={18} color="#f87171" />
                      ) : item.mediaKind === "doc" ? (
                        <FileText size={18} color="#22d3ee" />
                      ) : (
                        <Package size={18} color="#f472b6" />
                      )}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="card-title">
                        {item.name}
                        {item.isDocumentLikely && (
                          <span
                            style={{
                              color: "#2dd4bf",
                              marginLeft: 6,
                              fontSize: 11,
                            }}
                          >
                            · {t.docBadge}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                        {item.reason} · {item.folderName}
                        {item.isDuplicate
                          ? ` · ${t.exactDup}`
                          : item.isSimilar
                          ? ` · ${t.visualSim}`
                          : ""}
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 11.5,
                        color: "var(--text-muted)",
                        textAlign: "right",
                      }}
                    >
                      {formatShortDate(item.createdMs || item.modifiedMs, lang)}
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        textAlign: "right",
                      }}
                    >
                      {formatBytes(item.sizeBytes, lang)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hoveredTip && (
        <div
          className="hover-path-tooltip"
          style={{
            left: Math.min(
              Math.max(12, hoveredTip.x + 14),
              typeof window !== "undefined" ? window.innerWidth - 360 : hoveredTip.x + 14
            ),
            top: Math.min(
              Math.max(12, hoveredTip.y + 16),
              typeof window !== "undefined" ? window.innerHeight - 130 : hoveredTip.y + 16
            ),
          }}
        >
          <div className="hover-tip-name">{hoveredTip.item.name}</div>
          <div className="hover-tip-path">
            {hoveredTip.item.path.startsWith("data:")
              ? hoveredTip.item.folderName
              : hoveredTip.item.path}
          </div>
          <div className="hover-tip-meta">
            <span>
              {t.createdLabel}: {formatDate(hoveredTip.item.createdMs || hoveredTip.item.modifiedMs, lang)}
            </span>
            <span>{formatBytes(hoveredTip.item.sizeBytes, lang)}</span>
          </div>
        </div>
      )}
    </section>
  );
}
