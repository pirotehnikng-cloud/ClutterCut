import { useEffect, useState } from "react";
import { Calendar, FolderTree, Layers, X } from "lucide-react";
import { UI_TEXT, type Lang } from "../i18n";

interface AutoOrganizeModalProps {
  lang: Lang;
  count: number;
  onConfirm: (mode: "by_month" | "by_category") => void;
  onClose: () => void;
}

export function AutoOrganizeModal({
  lang,
  count,
  onConfirm,
  onClose,
}: AutoOrganizeModalProps) {
  const t = UI_TEXT[lang];
  const isEn = lang === "en";
  const [mode, setMode] = useState<"by_month" | "by_category">("by_category");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="about-modal" role="dialog" aria-modal="true">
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
            {isEn
              ? `Auto-organize into folders (${count})`
              : `Авто-раскладка по папкам (${count} файл.)`}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
            {isEn
              ? "Pick a scheme, then choose a root folder (reversible via Ctrl+Z)."
              : "После выбора схемы программа спросит целевую папку и разложит файлы по подпапкам (можно отменить через Ctrl+Z)."}
          </p>
        </div>

        <div className="update-box">
          <label
            className={`org-option ${mode === "by_category" ? "active" : ""}`}
            onClick={() => setMode("by_category")}
          >
            <Layers size={18} color="#38bdf8" />
            <div>
              <div style={{ fontWeight: 600 }}>
                {isEn ? "By category" : "По категориям"}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {isEn
                  ? "Screenshots / Short Videos / Memes / Documents / Installers"
                  : "Скриншоты / Короткие видео / Мемы и картинки / Документы / Установщики"}
              </div>
            </div>
          </label>

          <label
            className={`org-option ${mode === "by_month" ? "active" : ""}`}
            onClick={() => setMode("by_month")}
          >
            <Calendar size={18} color="#34d399" />
            <div>
              <div style={{ fontWeight: 600 }}>
                {isEn ? "By month (YYYY-MM)" : "По месяцам (YYYY-MM)"}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {isEn
                  ? "Subfolders like 2026-11, 2026-12 based on each file's modified date"
                  : "Подпапки вида 2026-11, 2026-12 по дате изменения каждого файла"}
              </div>
            </div>
          </label>
        </div>

        <div className="about-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="btn btn-cyan"
            onClick={() => onConfirm(mode)}
          >
            <FolderTree size={15} />
            {isEn ? "Pick folder & organize" : "Выбрать папку и разложить"}
          </button>
        </div>
      </div>
    </div>
  );
}
