import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  FolderPlus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  createFolderAt,
  getSuggestedQuickFolders,
  pickFolder,
  pickMultipleFolders,
} from "../api/tauri";
import { UI_TEXT, type Lang } from "../i18n";
import type { QuickColor, QuickFolder } from "../types";
import { quickFolderKeyLabel } from "../utils/format";

const MAX_QUICK_FOLDERS = 10;

const COLORS: Array<{ key: QuickColor; hex: string }> = [
  { key: "amber", hex: "#fbbf24" },
  { key: "teal", hex: "#2dd4bf" },
  { key: "sky", hex: "#38bdf8" },
  { key: "rose", hex: "#fb7185" },
  { key: "violet", hex: "#a78bfa" },
  { key: "emerald", hex: "#34d399" },
];

interface QuickFoldersModalProps {
  lang: Lang;
  quickFolders: QuickFolder[];
  onSave: (folders: QuickFolder[]) => void;
  onClose: () => void;
}

export function QuickFoldersModal({
  lang,
  quickFolders,
  onSave,
  onClose,
}: QuickFoldersModalProps) {
  const t = UI_TEXT[lang];
  const isEn = lang === "en";
  const [list, setList] = useState<QuickFolder[]>(quickFolders);
  const [newLabel, setNewLabel] = useState("");
  const [newColor, setNewColor] = useState<QuickColor>("amber");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handlePickExisting = async () => {
    setErrorMsg(null);
    const chosenList = await pickMultipleFolders(
      isEn
        ? "Select one or more folders"
        : "Выберите одну или несколько папок"
    );
    if (chosenList.length === 0) return;

    const existingPaths = new Set(list.map((m) => m.path.toLowerCase()));
    const next = [...list];
    const startColorIdx = COLORS.findIndex((c) => c.key === newColor);
    let added = 0;

    for (let i = 0; i < chosenList.length; i += 1) {
      if (next.length >= MAX_QUICK_FOLDERS) break;
      const chosen = chosenList[i];
      const key = chosen.toLowerCase();
      if (existingPaths.has(key)) continue;
      existingPaths.add(key);

      const fallbackLabel =
        chosen.split(/[\\/]/).filter(Boolean).pop() ||
        (isEn ? "Folder" : "Папка");
      const label =
        chosenList.length === 1 && newLabel.trim()
          ? newLabel.trim()
          : fallbackLabel;
      const color =
        chosenList.length === 1
          ? newColor
          : COLORS[(Math.max(0, startColorIdx) + added) % COLORS.length].key;

      next.push({
        id: `qf-${Date.now()}-${i}`,
        label,
        path: chosen,
        color,
      });
      added += 1;
    }

    if (added > 0) {
      setList(next);
      onSave(next);
      setNewLabel("");
    }
  };

  const handleCreateNew = async () => {
    setErrorMsg(null);
    const label = newLabel.trim();
    if (!label) {
      setErrorMsg(isEn ? "Enter folder name first (e.g. Memes)" : "Сначала введите название папки (например: Мемы)");
      return;
    }
    const parent = await pickFolder(isEn ? `Where to create «${label}»?` : `Где создать папку «${label}»?`);
    if (!parent) return;
    try {
      const createdPath = await createFolderAt(parent, label);
      const updated: QuickFolder[] = [
        ...list,
        { id: `qf-${Date.now()}`, label, path: createdPath, color: newColor },
      ].slice(0, MAX_QUICK_FOLDERS);
      setList(updated);
      onSave(updated);
      setNewLabel("");
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleAddPresetPack = async () => {
    setErrorMsg(null);
    const suggested = await getSuggestedQuickFolders(lang);
    const baseParent = await pickFolder(
      isEn
        ? "Pick base folder for preset folders (or Cancel for default Pictures/Documents)"
        : "Выберите папку для стартового набора (или Отмена для папок по умолчанию)"
    );
    try {
      const created: QuickFolder[] = [];
      for (const item of suggested) {
        if (baseParent) {
          const full = await createFolderAt(baseParent, item.label);
          created.push({ ...item, id: `qf-${Date.now()}-${item.color}`, path: full });
        } else {
          const parts = item.path.split(/[\\/]/);
          const name = parts.pop() || item.label;
          const parent = parts.join("\\");
          const full = await createFolderAt(parent, name);
          created.push({ ...item, id: `qf-${Date.now()}-${item.color}`, path: full });
        }
      }
      const merged = [...list];
      for (const c of created) {
        if (merged.length >= MAX_QUICK_FOLDERS) break;
        if (!merged.some((m) => m.path.toLowerCase() === c.path.toLowerCase())) {
          merged.push(c);
        }
      }
      setList(merged);
      onSave(merged);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleUpdateItem = (idx: number, patch: Partial<QuickFolder>) => {
    const updated = list.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    setList(updated);
    onSave(updated);
  };

  const handlePickPathForExistingSlot = async (idx: number) => {
    const chosen = await pickFolder(isEn ? "Select folder for slot" : "Выберите новую папку для этого слота");
    if (!chosen) return;
    handleUpdateItem(idx, { path: chosen });
  };

  const handleMoveSlot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setList(copy);
    onSave(copy);
  };

  const handleDeleteSlot = (idx: number) => {
    const updated = list.filter((_, i) => i !== idx);
    setList(updated);
    onSave(updated);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="about-modal settings-modal" role="dialog" aria-modal="true">
        <button
          type="button"
          className="icon-btn-sm about-close"
          onClick={onClose}
          title={t.closeEsc}
        >
          <X size={18} />
        </button>

        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            {isEn ? "Quick Folders (keys 1–9, 0 & Drag-and-Drop)" : "Быстрые папки (клавиши 1–9, 0 и Drag & Drop)"}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
            {isEn
              ? "Pick one or several folders on disk at once, or create new ones — then press 1–9, 0 or drag cards directly onto a button."
              : "Выбирайте сразу одну или несколько папок на диске или создавайте новые — потом просто жмите 1–9, 0 или перетаскивайте файлы на кнопку."}
          </p>
        </div>

        {list.length === 0 && (
          <div className="update-box">
            <div style={{ fontSize: 12.5 }}>
              {isEn
                ? "No pinned quick folders yet. Create the starter pack in 1 click: Memes, Receipts & Docs, Work, Personal Photos."
                : "Пока нет закреплённых папок. Можете сразу создать стартовый набор: Мемы, Чеки и документы, Работа, Личные фото."}
            </div>
            <button
              type="button"
              className="btn btn-cyan"
              onClick={() => void handleAddPresetPack()}
            >
              <Sparkles size={14} />
              {isEn ? "Create starter pack (4 folders)" : "Создать стартовый набор (4 папки)"}
            </button>
          </div>
        )}

        {list.length > 0 && (
          <div className="qf-editor-list">
            {list.map((qf, idx) => (
              <div key={qf.id} className="qf-editor-row">
                <span className={`qf-num qf-c-${qf.color}`}>{quickFolderKeyLabel(idx)}</span>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      className="qf-label-input"
                      value={qf.label}
                      onChange={(e) => handleUpdateItem(idx, { label: e.target.value })}
                    />
                    <div style={{ display: "flex", gap: 3 }}>
                      {COLORS.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          className={`color-dot ${qf.color === c.key ? "active" : ""}`}
                          style={{ background: c.hex }}
                          onClick={() => handleUpdateItem(idx, { color: c.key })}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="settings-path" title={qf.path}>
                    {qf.path}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 2 }}>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => void handlePickPathForExistingSlot(idx)}
                  >
                    <FolderOpen size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => handleMoveSlot(idx, -1)}
                    disabled={idx === 0}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => handleMoveSlot(idx, 1)}
                    disabled={idx === list.length - 1}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => handleDeleteSlot(idx)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {list.length < MAX_QUICK_FOLDERS && (
          <div className="update-box">
            <div style={{ fontWeight: 600, fontSize: 12.5 }}>
              {isEn
                ? `Add slot #${list.length + 1} (max ${MAX_QUICK_FOLDERS}, keys 1–9, 0)`
                : `Добавить слот #${list.length + 1} (макс. ${MAX_QUICK_FOLDERS}, клавиши 1–9, 0)`}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                className="search-input"
                style={{ paddingLeft: 10 }}
                placeholder={isEn ? "Button label (e.g. Memes, Docs, Work)" : "Название кнопки (например: Чеки, Мемы, Работа)"}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <div style={{ display: "flex", gap: 4 }}>
                {COLORS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`color-dot ${newColor === c.key ? "active" : ""}`}
                    style={{ background: c.hex }}
                    onClick={() => setNewColor(c.key)}
                  />
                ))}
              </div>
            </div>

            {errorMsg && (
              <div style={{ fontSize: 12, color: "#fda4af" }}>{errorMsg}</div>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                onClick={() => void handlePickExisting()}
              >
                <FolderOpen size={14} />
                {isEn ? "Pick folder(s)..." : "Выбрать папки (можно несколько)..."}
              </button>
              <button
                type="button"
                className="btn btn-cyan"
                onClick={() => void handleCreateNew()}
              >
                <FolderPlus size={14} />
                {isEn ? "Create new folder..." : "Создать новую папку..."}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
