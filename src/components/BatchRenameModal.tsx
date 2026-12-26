import { useEffect, useMemo, useState } from "react";
import { Sparkles, Type, X } from "lucide-react";
import { UI_TEXT, type Lang } from "../i18n";
import type { MediaItem } from "../types";

interface BatchRenameModalProps {
  lang: Lang;
  items: MediaItem[];
  onApply: (entries: Array<{ oldPath: string; newName: string }>) => void;
  onClose: () => void;
}

function splitName(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return { stem: fileName, ext: "" };
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot) };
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
  lang,
  items,
  onApply,
  onClose,
}: BatchRenameModalProps) {
  const t = UI_TEXT[lang];
  const isEn = lang === "en";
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

      return { oldPath: item.path, oldName: item.name, newName: candidate };
    });
  }, [items, template, startNum, cleanNoise]);

  const presets = isEn
    ? [
        { label: "Date + name", val: "{date}_{orig}" },
        { label: "Receipt_001", val: "Receipt_{n}" },
        { label: "Screen_Date_001", val: "Screen_{date}_{n}" },
        { label: "Clean name only", val: "{orig}" },
      ]
    : [
        { label: "Дата + имя", val: "{date}_{orig}" },
        { label: "Чек_001", val: "Чек_{n}" },
        { label: "Скрин_Дата_001", val: "Скрин_{date}_{n}" },
        { label: "Только чистка имён", val: "{orig}" },
      ];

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
            {isEn ? `Batch rename (${items.length})` : `Переименование файлов (${items.length} шт.)`}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
            {isEn ? "Tokens:" : "Токены:"} <code>{"{orig}"}</code>, <code>{"{date}"}</code>,{" "}
            <code>{"{n}"}</code>
          </p>
        </div>

        <div className="update-box">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="search-input"
              style={{ paddingLeft: 10, flex: 1 }}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
            <input
              type="number"
              min={1}
              className="select-input"
              style={{ width: 76 }}
              value={startNum}
              onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {presets.map((p) => (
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
            <span style={{ fontSize: 12 }}>
              {isEn
                ? "Strip trailing «(1)», «- copy», duplicates noise"
                : "Убирать хвосты вроде «(1)», «- copy», «копия»"}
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
              <span style={{ color: "var(--text-dim)" }}>→</span>
              <span
                className="settings-path"
                style={{ color: "var(--cyan)", fontWeight: 600 }}
                title={row.newName}
              >
                {row.newName}
              </span>
            </div>
          ))}
        </div>

        <div className="about-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onApply(previewRows.map((r) => ({ oldPath: r.oldPath, newName: r.newName })))
            }
          >
            <Type size={14} />
            {t.renameBtn} ({previewRows.length})
          </button>
        </div>
      </div>
    </div>
  );
}
