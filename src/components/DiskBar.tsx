import type { Lang } from "../i18n";
import type { CategoryKey, ScanStats } from "../types";
import { formatBytes, getCategoryMeta } from "../utils/format";

interface DiskBarProps {
  lang: Lang;
  stats: ScanStats | null;
  activeCategory: CategoryKey;
  onSelectCategory: (cat: CategoryKey) => void;
}

export function DiskBar({
  lang,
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
      label: getCategoryMeta("installers", lang).label,
      bytes: stats.installersBytes,
      color: "#ec4899",
    },
    {
      key: "docs_files",
      label: getCategoryMeta("docs_files", lang).label,
      bytes: stats.docsFilesBytes,
      color: "#06b6d4",
    },
    {
      key: "short_videos",
      label: getCategoryMeta("short_videos", lang).label,
      bytes: stats.shortVideosBytes,
      color: "#a78bfa",
    },
    {
      key: "screenshots",
      label: getCategoryMeta("screenshots", lang).label,
      bytes: stats.screenshotsBytes,
      color: "#38bdf8",
    },
    {
      key: "memes_web",
      label: getCategoryMeta("memes_web", lang).label,
      bytes: stats.memesWebBytes,
      color: "#fbbf24",
    },
    {
      key: "broken_temp",
      label: getCategoryMeta("broken_temp", lang).label,
      bytes: stats.brokenTempBytes,
      color: "#f87171",
    },
    {
      key: "other_media",
      label: getCategoryMeta("other_media", lang).label,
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
              title={`${seg.label}: ${formatBytes(seg.bytes, lang)} (${Math.round((seg.bytes / stats.totalBytes) * 100)}%)`}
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
            <strong>{formatBytes(seg.bytes, lang)}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
