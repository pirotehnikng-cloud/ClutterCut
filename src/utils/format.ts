import type { CategoryKey } from "../types";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 Б";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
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

export function formatDate(ms: number): string {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat("ru-RU", {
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

export const CATEGORY_META: Record<
  CategoryKey,
  { label: string; hint: string; accentClass: string }
> = {
  all: {
    label: "Все медиафайлы",
    hint: "Все найденные фото, скрины и видео",
    accentClass: "text-slate-200",
  },
  screenshots: {
    label: "Скриншоты",
    hint: "Снимки экрана, PNG без метаданных камеры",
    accentClass: "text-sky-400",
  },
  short_videos: {
    label: "Короткие видео",
    hint: "Клипы до 65 сек, кружочки и GIF-анимации",
    accentClass: "text-violet-400",
  },
  memes_web: {
    label: "Мемы и веб-хлам",
    hint: "WebP, реакции, картинки из мессенджеров",
    accentClass: "text-amber-400",
  },
  duplicates: {
    label: "Дубликаты",
    hint: "Идентичные копии (совпадение SHA-256)",
    accentClass: "text-rose-400",
  },
  old: {
    label: "Забытые (> 90 дн.)",
    hint: "Давно не изменявшиеся файлы",
    accentClass: "text-orange-400",
  },
  large: {
    label: "Крупные (≥ 25 МБ)",
    hint: "Больше всего занимают место на диске",
    accentClass: "text-emerald-400",
  },
  other_media: {
    label: "Прочие фото и видео",
    hint: "Обычные фотографии и длинные видео",
    accentClass: "text-slate-300",
  },
};
