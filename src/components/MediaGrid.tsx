import type { DragEvent } from "react";
import {
  Check,
  CheckSquare,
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
} from "lucide-react";
import { toMediaUrl } from "../api/tauri";
import type { CategoryKey, MediaItem, SortKey, ViewMode } from "../types";
import { CATEGORY_META, formatBytes, formatDuration } from "../utils/format";
import { VideoThumbnail } from "./VideoThumbnail";

interface MediaGridProps {
  items: MediaItem[];
  activeCategory: CategoryKey;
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
  onOpenBatchRename: () => void;
  onOpenAutoOrganize: () => void;
  onUndo: () => void;
  undoCount: number;
  onTrashChecked: () => void;
  onOpenFocusMode: () => void;
}

export function MediaGrid({
  items,
  activeCategory,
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

      <div className="subbar">
        <div>
          <strong style={{ color: "#f1f5f9" }}>{catMeta.label}</strong>{" "}
          <span>
            · {items.length} файл. ({formatBytes(visibleBytes)})
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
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
      ) : viewMode === "grid" ? (
        <div className="grid-scroll">
          <div className="media-grid">
            {items.map((item) => {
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
                        src={toMediaUrl(item.path)}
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
                      {item.mediaKind === "video" && item.durationSecs !== null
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
        </div>
      ) : (
        <div className="grid-scroll">
          <div className="media-list">
            {items.map((item) => {
              const isActive = item.id === activeId;
              const isChecked = checkedIds.has(item.id);
              return (
                <div
                  key={item.id}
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
                        src={toMediaUrl(item.path)}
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
                        <span style={{ color: "#2dd4bf", marginLeft: 6, fontSize: 11 }}>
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
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
