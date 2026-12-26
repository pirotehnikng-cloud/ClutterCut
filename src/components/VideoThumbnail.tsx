import { useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";
import { toMediaUrl } from "../api/tauri";

const thumbCache = new Map<string, string>();
const failedCache = new Set<string>();

type QueueJob = {
  path: string;
  onDone: (dataUrl: string | null) => void;
};

const jobQueue: QueueJob[] = [];
let activeWorkers = 0;
const MAX_WORKERS = 2;

function runNextJob() {
  if (activeWorkers >= MAX_WORKERS || jobQueue.length === 0) return;
  const job = jobQueue.shift();
  if (!job) return;

  if (thumbCache.has(job.path)) {
    job.onDone(thumbCache.get(job.path) ?? null);
    runNextJob();
    return;
  }
  if (failedCache.has(job.path)) {
    job.onDone(null);
    runNextJob();
    return;
  }

  activeWorkers += 1;
  extractVideoFrame(job.path)
    .then((dataUrl) => {
      if (dataUrl) thumbCache.set(job.path, dataUrl);
      else failedCache.add(job.path);
      job.onDone(dataUrl);
    })
    .catch(() => {
      failedCache.add(job.path);
      job.onDone(null);
    })
    .finally(() => {
      activeWorkers -= 1;
      runNextJob();
    });
}

function extractVideoFrame(filePath: string): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.crossOrigin = "anonymous";

    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), 4000);

    video.onerror = () => finish(null);

    video.onloadedmetadata = () => {
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0.3
          ? Math.min(1.2, video.duration * 0.25)
          : 0.1;
      try {
        video.currentTime = targetTime;
      } catch {
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        const vw = video.videoWidth || 320;
        const vh = video.videoHeight || 240;
        const scale = Math.min(280 / vw, 210 / vh, 1);
        const w = Math.max(1, Math.round(vw * scale));
        const h = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        finish(canvas.toDataURL("image/jpeg", 0.72));
      } catch {
        finish(null);
      }
    };

    video.src = toMediaUrl(filePath);
  });
}

interface VideoThumbnailProps {
  path: string;
  ext: string;
  diskThumbPath?: string;
  compact?: boolean;
}

export function VideoThumbnail({
  path,
  ext,
  diskThumbPath,
  compact = false,
}: VideoThumbnailProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(
    () => thumbCache.get(path) ?? null
  );

  useEffect(() => {
    if (diskThumbPath) return;
    const cached = thumbCache.get(path);
    if (cached || failedCache.has(path)) return;

    const el = hostRef.current;
    if (!el) return;

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        jobQueue.push({
          path,
          onDone: (url) => {
            if (!cancelled && url) setThumbUrl(url);
          },
        });
        runNextJob();
      },
      { rootMargin: "160px" }
    );

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [path, diskThumbPath]);

  const effectiveSrc = diskThumbPath ? toMediaUrl(diskThumbPath) : thumbUrl;

  return (
    <div ref={hostRef} className="video-thumb-placeholder">
      {effectiveSrc ? (
        <img src={effectiveSrc} alt="" draggable={false} className="thumb-img" />
      ) : (
        <>
          <Film size={compact ? 18 : 28} />
          {!compact && (
            <span style={{ fontSize: 11, color: "#cbd5e1" }}>
              {ext.toUpperCase()}
            </span>
          )}
        </>
      )}
    </div>
  );
}
