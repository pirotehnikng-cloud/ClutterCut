import type { Lang } from "../i18n";
import type { CategoryKey } from "../types";

export function quickFolderKeyLabel(index: number): string {
  return index === 9 ? "0" : String(index + 1);
}

export function quickFolderIndexFromKey(key: string): number | null {
  if (key >= "1" && key <= "9") return Number(key) - 1;
  if (key === "0") return 9;
  return null;
}

export function formatBytes(bytes: number, lang: Lang = "ru"): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return lang === "en" ? "0 B" : "0 Б";
  }
  const units =
    lang === "en"
      ? ["B", "KB", "MB", "GB", "TB"]
      : ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const decimals = unitIndex >= 2 ? 1 : 0;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "";
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatDate(ms: number, lang: Lang = "ru"): string {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ru-RU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

export function formatShortDate(ms: number, lang: Lang = "ru"): string {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

export function getCategoryMeta(
  cat: CategoryKey,
  lang: Lang = "ru"
): { label: string; hint: string } {
  if (lang === "en") {
    switch (cat) {
      case "all":
        return { label: "All files", hint: "All found media, archives, and installers" };
      case "screenshots":
        return { label: "Screenshots", hint: "Screen captures and clipboard PNGs" };
      case "short_videos":
        return { label: "Short videos", hint: "Clips under 65s and animated GIFs" };
      case "memes_web":
        return { label: "Memes & Web", hint: "WebP, reactions, messenger images" };
      case "installers":
        return { label: "Installers & Archives", hint: "Downloaded .exe, .msi, .zip, .rar, .7z, .iso" };
      case "docs_files":
        return { label: "Docs & Torrents", hint: "PDFs, .torrent, notes, JSON, CSV, and Office docs" };
      case "broken_temp":
        return { label: "Broken & Temp", hint: "0-byte files and incomplete .crdownload/.part/.tmp" };
      case "duplicates":
        return { label: "Duplicates & Similar", hint: "Exact copies (SHA-256) and visual matches (dHash)" };
      case "documents":
        return { label: "Likely Documents", hint: "Receipts, contracts, and text scans (Windows OCR)" };
      case "old":
        return { label: "Old (> 90 days)", hint: "Untouched for over 3 months" };
      case "large":
        return { label: "Large (>= 25 MB)", hint: "Biggest disk space consumers" };
      case "other_media":
        return { label: "Other media", hint: "Regular photos and longer videos" };
    }
  }

  switch (cat) {
    case "all":
      return { label: "Все файлы", hint: "Все найденные медиа, архивы и установщики" };
    case "screenshots":
      return { label: "Скриншоты", hint: "Снимки экрана, PNG без метаданных камеры" };
    case "short_videos":
      return { label: "Короткие видео", hint: "Клипы до 65 сек, кружочки и GIF-анимации" };
    case "memes_web":
      return { label: "Мемы и веб-хлам", hint: "WebP, реакции, картинки из мессенджеров" };
    case "installers":
      return { label: "Установщики и архивы", hint: "Скачанные .exe, .msi, .zip, .rar, .7z, .iso" };
    case "docs_files":
      return { label: "Документы и торренты", hint: "PDF, .torrent, TXT, JSON, CSV и таблицы Office" };
    case "broken_temp":
      return { label: "Битые и временные", hint: "Файлы 0 Б и недокачанные .crdownload/.part/.tmp" };
    case "duplicates":
      return { label: "Дубликаты и похожие", hint: "Точные копии (SHA-256) и визуально похожие (dHash)" };
    case "documents":
      return { label: "Похоже на документы", hint: "Чеки, договоры и сканы с текстом (Windows OCR)" };
    case "old":
      return { label: "Забытые (> 90 дн.)", hint: "Давно не изменявшиеся файлы" };
    case "large":
      return { label: "Крупные (≥ 25 МБ)", hint: "Больше всего занимают место на диске" };
    case "other_media":
      return { label: "Прочие фото и видео", hint: "Обычные фотографии и длинные видео" };
  }
}
