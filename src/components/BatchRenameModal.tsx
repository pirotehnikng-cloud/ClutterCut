import { useEffect, useMemo, useState } from "react";
import { Sparkles, Type, X } from "lucide-react";
import type { MediaItem } from "../types";

interface BatchRenameModalProps {
  items: MediaItem[];
  onApply: (entries: Array<{ oldPath: string; newName: string }>) => void;
  onClose: () => void;
}

function splitName(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return { stem: fileName, ext: "" };
  return {
    stem: fileName.slice(0, dot),
    ext: fileName.slice(dot),
  };
}

function formatIsoDate(ms: number): string {
  const d = new Date(ms || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function cleanStem(stem: string): string {
  return stem
    .replace(/\s*\(\d+\)$/g, "")
    .replace(/\s*-\s*(copy|копия)(\s*\d*)?$/gi, "")
    .replace(/[_\s]{2,}/g, "_")
    .trim();
}

export function BatchRenameModal({
  items,
  onApply,
  onClose,
}: BatchRenameModalProps) {
  const [template, setTemplate] = useState("{date}_{orig}");
  const [startNum, setStartNum] = useState(1);
  const [cleanNoise, setCleanNoise] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const previewRows = useMemo(() => {
    const used = new Set<string>();
    return items.map((item, idx) => {
      const { stem, ext } = splitName(item.name);
      const baseStem = cleanNoise ? cleanStem(stem) || stem : stem;
      const dateStr = formatIsoDate(item.modifiedMs);
      const counter = String(startNum + idx).padStart(3, "0");

      let rendered = template
        .replace(/\{orig\}/g, baseStem)
        .replace(/\{date\}/g, dateStr)
        .replace(/\{n\}/g, counter)
        .replace(/[\\/:*?"<>|]/g, "_")
        .trim();

      if (!rendered) rendered = baseStem;

      let candidate = `${rendered}${ext}`;
      let suffix = 1;
      while (used.has(candidate.toLowerCase())) {
        candidate = `${rendered}_${suffix}${ext}`;
        suffix += 1;
      }
      used.add(candidate.toLowerCase());

      return {
        oldPath: item.path,
        oldName: item.name,
        newName: candidate,
      };
    });
  }, [items, template, startNum, cleanNoise]);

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
          title="Закрыть (Esc)"
        >
          <X size={18} />
        </button>

        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            Переименование файлов ({items.length} шт.)
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
            Токены: <code>{"{orig}"}</code> — имя, <code>{"{date}"}</code> —
            дата файла, <code>{"{n}"}</code> — счётчик (001, 002...).
          </p>
        </div>

        <div className="update-box">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="search-input"
              style={{ paddingLeft: 10, flex: 1 }}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              placeholder="Шаблон имени..."
            />
            <input
              type="number"
              min={1}
              className="select-input"
              style={{ width: 76 }}
              value={startNum}
              onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))}
              title="Начальный номер {n}"
            />
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { label: "Дата + имя", val: "{date}_{orig}" },
              { label: "Чек_001", val: "Чек_{n}" },
              { label: "Скрин_Дата_001", val: "Скрин_{date}_{n}" },
              { label: "Только чистка имён", val: "{orig}" },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                className="btn"
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={() => setTemplate(p.val)}
              >
                <Sparkles size={12} />
                {p.label}
              </button>
            ))}
          </div>

          <label className="settings-toggle" style={{ marginTop: 2 }}>
            <span style={{ fontSize: 12, color: "#cbd5e1" }}>
              Убирать хвосты вроде «(1)», «- copy», «копия»
            </span>
            <input
              type="checkbox"
              checked={cleanNoise}
              onChange={(e) => setCleanNoise(e.target.checked)}
            />
          </label>
        </div>

        <div className="rename-preview-list">
          {previewRows.slice(0, 60).map((row) => (
            <div key={row.oldPath} className="rename-preview-row">
              <span className="settings-path" title={row.oldName}>
                {row.oldName}
              </span>
              <span style={{ color: "#64748b" }}>→</span>
              <span
                className="settings-path"
                style={{ color: "#38bdf8", fontWeight: 600 }}
                title={row.newName}
              >
                {row.newName}
              </span>
            </div>
          ))}
          {previewRows.length > 60 && (
            <div style={{ fontSize: 11.5, color: "#64748b", padding: 4 }}>
              ...и ещё {previewRows.length - 60} файл.
            </div>
          )}
        </div>

        <div className="about-footer">
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onApply(
                previewRows.map((r) => ({
                  oldPath: r.oldPath,
                  newName: r.newName,
                }))
              )
            }
          >
            <Type size={14} />
            Переименовать ({previewRows.length})
          </button>
        </div>
      </div>
    </div>
  );
}
