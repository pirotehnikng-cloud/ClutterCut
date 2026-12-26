import type { CategoryKey, ScanStats } from "../types";
import { formatBytes } from "../utils/format";

interface DiskBarProps {
  stats: ScanStats | null;
  activeCategory: CategoryKey;
  onSelectCategory: (cat: CategoryKey) => void;
}

export function DiskBar({
  stats,
  activeCategory,
  onSelectCategory,
}: DiskBarProps) {
  if (!stats || stats.totalBytes <= 0) return null;

  const rawSegments: Array<{
    key: CategoryKey;
    label: string;
    bytes: number;
    color: string;
  }> = [
    {
      key: "installers",
      label: "Установщики/архивы",
      bytes: stats.installersBytes,
      color: "#ec4899",
    },
    {
      key: "short_videos",
      label: "Короткие видео",
      bytes: stats.shortVideosBytes,
      color: "#a78bfa",
    },
    {
      key: "screenshots",
      label: "Скриншоты",
      bytes: stats.screenshotsBytes,
      color: "#38bdf8",
    },
    {
      key: "memes_web",
      label: "Мемы/веб",
      bytes: stats.memesWebBytes,
      color: "#fbbf24",
    },
    {
      key: "other_media",
      label: "Прочие медиа",
      bytes: stats.otherMediaBytes,
      color: "#64748b",
    },
  ];
  const segments = rawSegments.filter((s) => s.bytes > 0);

  if (segments.length === 0) return null;

  return (
    <div className="disk-bar-wrap">
      <div className="disk-bar-track">
        {segments.map((seg) => {
          const pct = Math.max(2, (seg.bytes / stats.totalBytes) * 100);
          return (
            <button
              key={seg.key}
              type="button"
              className={`disk-bar-seg ${activeCategory === seg.key ? "active" : ""}`}
              style={{ width: `${pct}%`, background: seg.color }}
              title={`${seg.label}: ${formatBytes(seg.bytes)} (${Math.round((seg.bytes / stats.totalBytes) * 100)}%)`}
              onClick={() => onSelectCategory(seg.key)}
            />
          );
        })}
      </div>
      <div className="disk-bar-legend">
        {segments.map((seg) => (
          <button
            key={seg.key}
            type="button"
            className={`disk-legend-item ${activeCategory === seg.key ? "active" : ""}`}
            onClick={() => onSelectCategory(seg.key)}
          >
            <span className="disk-dot" style={{ background: seg.color }} />
            <span>{seg.label}</span>
            <strong style={{ color: "#e2e8f0" }}>{formatBytes(seg.bytes)}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
