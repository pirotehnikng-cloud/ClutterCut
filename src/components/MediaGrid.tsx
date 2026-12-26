import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  CheckSquare,
  ChevronDown,
  CopyCheck,
  FolderTree,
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
} from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import type { CategoryKey, MediaItem, ScanStats, SortKey, ViewMode } from "../types";
import { CATEGORY_META, formatBytes, formatDuration } from "../utils/format";
import { DiskBar } from "./DiskBar";
import { VideoThumbnail } from "./VideoThumbnail";

export type SmartRuleKey = "old_screenshots_30" | "old_installers_14" | "old_all_60";

interface MediaGridProps {
  items: MediaItem[];
  stats: ScanStats | null;
  thumbMap: Record<string, string>;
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
  onToggleCheck: (id: string) => void;
  onSelectAllVisible: () => void;
  onClearChecks: () => void;
  onSelectRedundantDuplicates: () => void;
  onApplySmartRule: (rule: SmartRuleKey) => void;
  onOpenBatchRename: () => void;
  onOpenAutoOrganize: () => void;
  onUndo: () => void;
  undoCount: number;
  onTrashChecked: () => void;
  onOpenFocusMode: () => void;
}

export function MediaGrid({
  items,
  stats,
  thumbMap,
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
  onApplySmartRule,
  onOpenBatchRename,
  onOpenAutoOrganize,
  onUndo,
  undoCount,
  onTrashChecked,
  onOpenFocusMode,
}: MediaGridProps) {
  const catMeta = CATEGORY_META[activeCategory];
  const visibleBytes = items.reduce((acc, i) => acc + i.sizeBytes, 0);
  const checkedVisibleCount = items.filter((i) => checkedIds.has(i.id)).length;
  const hasDuplicatesInView = items.some((i) => i.isDuplicate || i.isSimilar);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(680);
  const [rulesMenuOpen, setRulesMenuOpen] = useState(false);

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

  const { colCount, rowCount, rowHeight } = useMemo(() => {
    if (viewMode === "list") {
      return { colCount: 1, rowCount: items.length, rowHeight: 58 };
    }
    const innerWidth = Math.max(200, containerWidth - 32);
    const cols = Math.max(1, Math.floor((innerWidth + 12) / 180));
    const cardWidth = (innerWidth - (cols - 1) * 12) / cols;
    const thumbHeight = cardWidth * 0.75;
    const estimated = Math.round(thumbHeight + 54 + 12);
    return {
      colCount: cols,
      rowCount: Math.ceil(items.length / cols),
      rowHeight: estimated,
    };
  }, [viewMode, containerWidth, items.length]);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 4,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowVirtualizer]);

  const handleDragStart = (e: DragEvent, item: MediaItem) => {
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
              placeholder="Поиск по имени, папке или OCR..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          <select
            className="select-input"
            value={sortKey}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
          >
            <option value="newest">Сначала новые</option>
            <option value="largest">Сначала тяжёлые</option>
            <option value="oldest">Сначала старые</option>
            <option value="name">По алфавиту</option>
          </select>
        </div>

        <div className="toolbar-actions">
          {undoCount > 0 && (
            <button
              className="btn"
              onClick={onUndo}
              title="Отменить последнее перемещение или переименование (Ctrl+Z)"
            >
              <Undo2 size={14} />
              Отменить
            </button>
          )}

          <button
            className="btn btn-cyan"
            onClick={onOpenFocusMode}
            disabled={items.length === 0}
            title="Быстрый пошаговый разбор с горячими клавишами"
          >
            <Sparkles size={14} />
            Быстрый разбор
          </button>

          <button
            className="btn"
            onClick={() =>
              onViewModeChange(viewMode === "grid" ? "list" : "grid")
            }
            title={
              viewMode === "grid" ? "Переключить в список" : "Переключить в сетку"
            }
          >
            {viewMode === "grid" ? <List size={15} /> : <LayoutGrid size={15} />}
          </button>
        </div>
      </div>

      <DiskBar
        stats={stats}
        activeCategory={activeCategory}
        onSelectCategory={onSelectCategory}
      />

      <div className="subbar">
        <div>
          <strong style={{ color: "#f1f5f9" }}>{catMeta.label}</strong>{" "}
          <span>
            · {items.length} файл. ({formatBytes(visibleBytes)})
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <button
              className="btn"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={() => setRulesMenuOpen((v) => !v)}
              disabled={items.length === 0}
              title="Умные правила выделения (документы защищены)"
            >
              <Wand2 size={13} color="#a78bfa" />
              Авто-выбор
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
                  Скриншоты старше 30 дн.
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRulesMenuOpen(false);
                    onApplySmartRule("old_installers_14");
                  }}
                >
                  Установщики и архивы старше 14 дн.
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRulesMenuOpen(false);
                    onApplySmartRule("old_all_60");
                  }}
                >
                  Всё (кроме документов) старше 60 дн.
                </button>
              </div>
            )}
          </div>

          {hasDuplicatesInView && (
            <button
              className="btn btn-cyan"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={onSelectRedundantDuplicates}
              title="Автоматически отметить лишние копии, оставив по одному лучшему файлу"
            >
              <CopyCheck size={13} />
              Оставить 1, выбрать копии
            </button>
          )}

          {checkedIds.size > 0 && (
            <button
              className="btn"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={onOpenBatchRename}
              title="Пакетное переименование выбранных файлов"
            >
              <Type size={13} />
              Переименовать ({checkedIds.size})
            </button>
          )}

          <button
            className="btn"
            style={{ padding: "4px 9px", fontSize: 11.5 }}
            onClick={onOpenAutoOrganize}
            disabled={items.length === 0}
            title="Разложить выбранные (или все в списке) по папкам по месяцам или категориям"
          >
            <FolderTree size={13} />
            Рассортировать...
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
                <Square size={13} /> Снять всё
              </>
            ) : (
              <>
                <CheckSquare size={13} /> Выбрать все
              </>
            )}
          </button>

          {checkedIds.size > 0 && (
            <button
              className="btn btn-danger"
              style={{ padding: "4px 10px", fontSize: 11.5 }}
              onClick={onTrashChecked}
            >
              <Trash2 size={13} />В корзину ({checkedIds.size})
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={34} color="#38bdf8" />
          <div style={{ fontSize: 15, fontWeight: 600, color: "#e2e8f0" }}>
            В этой категории чисто
          </div>
          <div style={{ maxWidth: 340, lineHeight: 1.5 }}>
            Нажмите «Сканировать папки» слева или выберите другую категорию, чтобы
            увидеть файлы и просмотреть их справа.
          </div>
        </div>
      ) : (
        <div ref={scrollRef} className="grid-scroll">
          <div
            style={{
              height: rowVirtualizer.getTotalSize(),
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              if (viewMode === "grid") {
                const startIdx = virtualRow.index * colCount;
                const rowItems = items.slice(startIdx, startIdx + colCount);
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
                          onClick={() => onSelectItem(item)}
                        >
                          <div className="thumb-wrap">
                            <button
                              type="button"
                              className={`card-check ${isChecked ? "checked" : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleCheck(item.id);
                              }}
                              title="Отметить для удаления/переноса (X)"
                            >
                              {isChecked && <Check size={13} strokeWidth={3} />}
                            </button>

                            {item.isDuplicate ? (
                              <span className="badge-dup">Копия</span>
                            ) : item.isSimilar ? (
                              <span className="badge-sim">Похоже</span>
                            ) : null}

                            {item.isDocumentLikely && (
                              <span
                                className="badge-doc"
                                title={item.ocrHint ?? "Похоже на документ"}
                              >
                                <ShieldAlert size={11} />
                                Док?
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
                              <VideoThumbnail path={item.path} ext={item.ext} />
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
                                : formatBytes(item.sizeBytes)}
                            </span>
                          </div>

                          <div className="card-info">
                            <div className="card-title" title={item.name}>
                              {item.name}
                            </div>
                            <div className="card-sub">
                              <span>{item.folderName}</span>
                              <span>{formatBytes(item.sizeBytes)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              const item = items[virtualRow.index];
              if (!item) return null;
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
                    onClick={() => onSelectItem(item)}
                  >
                    <button
                      type="button"
                      className={`card-check ${isChecked ? "checked" : ""}`}
                      style={{ position: "static" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCheck(item.id);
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
                        <VideoThumbnail path={item.path} ext={item.ext} compact />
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
                            · Документ?
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>
                        {item.reason} · {item.folderName}
                        {item.isDuplicate
                          ? " · Точная копия"
                          : item.isSimilar
                          ? " · Визуально похоже"
                          : ""}
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 11.5,
                        color: "#94a3b8",
                        textAlign: "right",
                      }}
                    >
                      {item.width && item.height
                        ? `${item.width}×${item.height}`
                        : item.durationSecs !== null
                        ? formatDuration(item.durationSecs)
                        : item.ext.toUpperCase()}
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        textAlign: "right",
                      }}
                    >
                      {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
