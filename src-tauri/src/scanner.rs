use image::imageops::FilterType;
use rayon::prelude::*;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Emitter;
use walkdir::{DirEntry, WalkDir};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderOption {
    pub id: String,
    pub label: String,
    pub path: String,
    pub default_selected: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub phase: String,
    pub processed: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub folder_name: String,
    pub ext: String,
    pub media_kind: String, // "image" | "video" | "package" | "doc" | "broken"
    pub category: String,   // "screenshots" | "short_videos" | "memes_web" | "installers" | "docs_files" | "broken_temp" | "other_media"
    pub reason: String,
    pub size_bytes: u64,
    pub created_ms: u64,
    pub modified_ms: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_secs: Option<f64>,
    pub is_duplicate: bool,
    pub is_similar: bool,
    pub duplicate_group: Option<String>,
    pub is_old: bool,
    pub is_large: bool,
    pub is_old_version: bool,
    pub version_group: Option<String>,
    pub is_running_app: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSummary {
    pub path: String,
    pub name: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipEntryInfo {
    pub name: String,
    pub compressed_bytes: u64,
    pub uncompressed_bytes: u64,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipPreviewResult {
    pub entries: Vec<ZipEntryInfo>,
    pub total_entries: usize,
    pub total_uncompressed: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanStats {
    pub total_files: usize,
    pub total_bytes: u64,
    pub screenshots_count: usize,
    pub screenshots_bytes: u64,
    pub short_videos_count: usize,
    pub short_videos_bytes: u64,
    pub memes_web_count: usize,
    pub memes_web_bytes: u64,
    pub installers_count: usize,
    pub installers_bytes: u64,
    pub docs_files_count: usize,
    pub docs_files_bytes: u64,
    pub broken_temp_count: usize,
    pub broken_temp_bytes: u64,
    pub other_media_count: usize,
    pub other_media_bytes: u64,
    pub duplicates_count: usize,
    pub duplicates_bytes: u64,
    pub scan_duration_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub items: Vec<MediaItem>,
    pub stats: ScanStats,
    pub scanned_folders: Vec<String>,
    pub heavy_folders: Vec<FolderSummary>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FailedAction {
    pub path: String,
    pub error: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashResult {
    pub trashed_paths: Vec<String>,
    pub freed_bytes: u64,
    pub failed: Vec<FailedAction>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveResult {
    pub processed_paths: Vec<String>,
    pub failed: Vec<FailedAction>,
}

pub fn get_default_folders() -> Vec<FolderOption> {
    let mut folders = Vec::new();
    let mut seen = HashSet::new();

    let mut push_if_exists = |id: &str, label: &str, path_opt: Option<PathBuf>, selected: bool| {
        if let Some(p) = path_opt {
            if p.exists() && p.is_dir() {
                let s = p.to_string_lossy().to_string();
                let key = s.to_lowercase();
                if seen.insert(key) {
                    folders.push(FolderOption {
                        id: id.to_string(),
                        label: label.to_string(),
                        path: s,
                        default_selected: selected,
                    });
                }
            }
        }
    };

    let downloads = dirs::download_dir();
    push_if_exists("downloads", "Downloads", downloads.clone(), true);

    if let Some(dl) = &downloads {
        push_if_exists(
            "telegram",
            "Telegram Desktop",
            Some(dl.join("Telegram Desktop")),
            false,
        );
    }

    push_if_exists("desktop", "Desktop", dirs::desktop_dir(), true);

    if let Some(pics) = dirs::picture_dir() {
        push_if_exists(
            "screenshots_en",
            "Screenshots",
            Some(pics.join("Screenshots")),
            true,
        );
        push_if_exists(
            "screenshots_ru",
            "Снимки экрана",
            Some(pics.join("Снимки экрана")),
            true,
        );
        push_if_exists("whatsapp_pics", "WhatsApp", Some(pics.join("WhatsApp")), false);
        push_if_exists("pictures", "Pictures", Some(pics), false);
    }

    if let Some(docs) = dirs::document_dir() {
        push_if_exists(
            "sharex",
            "ShareX Screenshots",
            Some(docs.join("ShareX").join("Screenshots")),
            false,
        );
    }

    let videos = dirs::video_dir();
    if let Some(v) = &videos {
        push_if_exists("captures", "Captures (Game Bar)", Some(v.join("Captures")), false);
    }
    push_if_exists("videos", "Videos", videos, false);

    let steam_userdata = PathBuf::from(r"C:\Program Files (x86)\Steam\userdata");
    if steam_userdata.exists() {
        push_if_exists("steam_userdata", "Steam Screenshots", Some(steam_userdata), false);
    }

    folders
}

fn is_ignored_dir(entry: &DirEntry, excluded_lower: &[String]) -> bool {
    if !entry.file_type().is_dir() {
        return false;
    }
    let path_lower = entry.path().to_string_lossy().to_lowercase();
    if excluded_lower
        .iter()
        .any(|ex| path_lower == *ex || path_lower.starts_with(&format!("{ex}\\")) || path_lower.starts_with(&format!("{ex}/")))
    {
        return true;
    }

    let name = entry.file_name().to_string_lossy().to_lowercase();
    matches!(
        name.as_str(),
        ".git"
            | "node_modules"
            | "target"
            | "$recycle.bin"
            | "system volume information"
            | "appdata"
            | ".venv"
            | "__pycache__"
    ) || name.starts_with('.')
}

fn is_image_ext(ext: &str) -> bool {
    matches!(
        ext,
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "avif"
    )
}

fn is_video_ext(ext: &str) -> bool {
    matches!(ext, "mp4" | "webm" | "mov" | "m4v" | "mkv" | "avi")
}

fn is_package_ext(ext: &str) -> bool {
    matches!(
        ext,
        "exe" | "msi" | "msix" | "zip" | "rar" | "7z" | "tar" | "gz" | "iso" | "cab"
    )
}

fn is_doc_ext(ext: &str) -> bool {
    matches!(
        ext,
        "pdf" | "torrent" | "txt" | "log" | "json" | "csv" | "md" | "doc" | "docx" | "xls" | "xlsx"
    )
}

fn is_temp_or_partial_ext(ext: &str) -> bool {
    matches!(
        ext,
        "crdownload" | "part" | "partial" | "tmp" | "temp" | "download" | "bak"
    )
}

fn is_screen_resolution(w: u32, h: u32) -> bool {
    let common = [
        (1920, 1080),
        (2560, 1440),
        (3840, 2160),
        (1366, 768),
        (1280, 720),
        (1440, 900),
        (1600, 900),
        (1680, 1050),
        (2560, 1080),
        (3440, 1440),
        (2880, 1800),
        (3024, 1964),
    ];
    if common
        .iter()
        .any(|&(cw, ch)| (cw == w && ch == h) || (cw == h && ch == w))
    {
        return true;
    }
    if h >= 1000 && w >= 450 && h as f64 / (w as f64) >= 1.72 {
        return true;
    }
    false
}

fn looks_like_hash_or_messenger_name(stem_lower: &str) -> bool {
    let messenger_prefixes = [
        "photo_",
        "img_",
        "image_",
        "sticker",
        "meme",
        "whatsapp",
        "telegram",
        "discord",
        "unknown",
        "unnamed",
        "download",
        "clip",
        "video_",
    ];
    if messenger_prefixes.iter().any(|p| stem_lower.starts_with(p)) {
        return true;
    }
    let hex_count = stem_lower.chars().filter(|c| c.is_ascii_hexdigit()).count();
    stem_lower.len() >= 20 && hex_count >= stem_lower.len().saturating_sub(4)
}

fn read_mp4_duration_secs(path: &Path) -> Option<f64> {
    let file = File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    let mut reader = BufReader::new(file);
    find_mvhd_duration(&mut reader, 0, file_len)
}

fn find_mvhd_duration<R: Read + Seek>(
    reader: &mut R,
    start: u64,
    end: u64,
) -> Option<f64> {
    let mut pos = start;
    while pos + 8 <= end {
        reader.seek(SeekFrom::Start(pos)).ok()?;
        let mut header = [0u8; 8];
        if reader.read_exact(&mut header).is_err() {
            return None;
        }
        let size32 = u32::from_be_bytes([header[0], header[1], header[2], header[3]]) as u64;
        let kind = &header[4..8];

        let (box_size, header_len) = if size32 == 1 {
            if pos + 16 > end {
                return None;
            }
            let mut ext = [0u8; 8];
            reader.read_exact(&mut ext).ok()?;
            (u64::from_be_bytes(ext), 16u64)
        } else if size32 == 0 {
            (end.saturating_sub(pos), 8u64)
        } else {
            (size32, 8u64)
        };

        if box_size < header_len || pos + box_size > end {
            return None;
        }

        let payload_start = pos + header_len;
        let payload_end = pos + box_size;

        if kind == b"moov" {
            if let Some(dur) = find_mvhd_duration(reader, payload_start, payload_end) {
                return Some(dur);
            }
        } else if kind == b"mvhd" {
            let mut buf = [0u8; 32];
            let to_read = (payload_end - payload_start).min(32) as usize;
            if to_read < 20 {
                return None;
            }
            reader.seek(SeekFrom::Start(payload_start)).ok()?;
            reader.read_exact(&mut buf[..to_read]).ok()?;
            let version = buf[0];
            if version == 0 && to_read >= 20 {
                let timescale = u32::from_be_bytes([buf[12], buf[13], buf[14], buf[15]]) as f64;
                let duration = u32::from_be_bytes([buf[16], buf[17], buf[18], buf[19]]) as f64;
                if timescale > 0.0 {
                    return Some(duration / timescale);
                }
            } else if version == 1 && to_read >= 32 {
                let timescale = u32::from_be_bytes([buf[20], buf[21], buf[22], buf[23]]) as f64;
                let duration = u64::from_be_bytes([
                    buf[24], buf[25], buf[26], buf[27], buf[28], buf[29], buf[30], buf[31],
                ]) as f64;
                if timescale > 0.0 {
                    return Some(duration / timescale);
                }
            }
            return None;
        }

        pos = payload_end;
    }
    None
}

fn sha256_file(path: &Path) -> Option<String> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = reader.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(16);
    for b in digest.iter().take(8) {
        hex.push_str(&format!("{b:02x}"));
    }
    Some(hex)
}

fn compute_dhash(path: &Path) -> Option<u64> {
    let img = image::open(path).ok()?;
    compute_dhash_from_image(&img)
}

fn compute_dhash_from_image(img: &image::DynamicImage) -> Option<u64> {
    let small = img.resize_exact(9, 8, FilterType::Triangle).to_luma8();
    let mut hash: u64 = 0;
    for y in 0..8 {
        for x in 0..8 {
            let left = small.get_pixel(x, y)[0];
            let right = small.get_pixel(x + 1, y)[0];
            if left > right {
                hash |= 1u64 << (y * 8 + x);
            }
        }
    }
    Some(hash)
}

fn classify_item(
    path_lower: &str,
    name_lower: &str,
    stem_lower: &str,
    ext: &str,
    media_kind: &str,
    size_bytes: u64,
    dims: Option<(u32, u32)>,
    duration_secs: Option<f64>,
) -> (&'static str, String) {
    if media_kind == "broken" {
        if size_bytes == 0 {
            return ("broken_temp", "Пустой файл (0 Б)".to_string());
        }
        return (
            "broken_temp",
            format!("Незавершённый / временный файл (.{ext})"),
        );
    }

    if media_kind == "package" {
        if matches!(ext, "exe" | "msi" | "msix") {
            return ("installers", format!("Установщик (.{ext})"));
        }
        return ("installers", format!("Архив / образ (.{ext})"));
    }

    if media_kind == "doc" {
        if ext == "pdf" {
            return ("docs_files", "PDF-документ".to_string());
        }
        if ext == "torrent" {
            return ("docs_files", "Торрент-файл (.torrent)".to_string());
        }
        if matches!(ext, "doc" | "docx" | "xls" | "xlsx") {
            return ("docs_files", format!("Офисный документ (.{ext})"));
        }
        return ("docs_files", format!("Текст / данные (.{ext})"));
    }

    if media_kind == "video" {
        if let Some(dur) = duration_secs {
            if dur <= 65.0 {
                return (
                    "short_videos",
                    format!("Короткий ролик ({:.0} сек)", dur.round()),
                );
            }
            return ("other_media", format!("Видео ({:.1} мин)", dur / 60.0));
        }
        if size_bytes <= 35 * 1024 * 1024 {
            return (
                "short_videos",
                "Небольшой видеофайл (< 35 МБ)".to_string(),
            );
        }
        return ("other_media", "Крупное видео".to_string());
    }

    let screenshot_keywords = [
        "screenshot",
        "screen shot",
        "скриншот",
        "снимок экрана",
        "снимок",
        "capture",
        "lightshot",
        "sharex",
        "greenshot",
        "bandicam",
        "flameshot",
        "clipboard",
    ];
    if screenshot_keywords.iter().any(|k| {
        name_lower.contains(k)
            || path_lower.contains("\\screenshots\\")
            || path_lower.contains("\\снимки экрана\\")
    }) {
        return ("screenshots", "По имени/папке скриншота".to_string());
    }

    if ext == "png"
        && (stem_lower == "image"
            || stem_lower.starts_with("image (")
            || stem_lower.starts_with("pasted"))
    {
        return ("screenshots", "PNG из буфера / браузера".to_string());
    }

    if let Some((w, h)) = dims {
        if (ext == "png" || ext == "bmp") && is_screen_resolution(w, h) {
            return ("screenshots", format!("Экранное разрешение {w}×{h}"));
        }
    }

    if ext == "gif" {
        if size_bytes > 700 * 1024 {
            return ("short_videos", "Анимация GIF".to_string());
        }
        return ("memes_web", "GIF-картинка / реакция".to_string());
    }

    if ext == "webp" || ext == "avif" {
        return ("memes_web", format!("Веб-формат .{ext}"));
    }

    if path_lower.contains("telegram")
        || path_lower.contains("whatsapp")
        || path_lower.contains("discord")
        || looks_like_hash_or_messenger_name(stem_lower)
    {
        return ("memes_web", "Картинка из мессенджера / сети".to_string());
    }

    if let Some((w, h)) = dims {
        if w <= 1280 && h <= 1280 && size_bytes < 900 * 1024 {
            return ("memes_web", format!("Сжатая картинка {w}×{h}"));
        }
    }

    ("other_media", "Обычное фото / изображение".to_string())
}

struct Dsu {
    parent: Vec<usize>,
}

impl Dsu {
    fn new(n: usize) -> Self {
        Self {
            parent: (0..n).collect(),
        }
    }
    fn find(&mut self, mut x: usize) -> usize {
        while self.parent[x] != x {
            self.parent[x] = self.parent[self.parent[x]];
            x = self.parent[x];
        }
        x
    }
    fn union(&mut self, a: usize, b: usize) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent[rb] = ra;
        }
    }
}

struct CandidateEntry {
    path_str: String,
    path_key: String,
    ext: String,
    media_kind: String,
    size_bytes: u64,
    created_ms: u64,
    modified_ms: u64,
}

fn emit_progress(app: Option<&tauri::AppHandle>, phase: &str, processed: usize, total: usize) {
    if let Some(handle) = app {
        let _ = handle.emit(
            "scan-progress",
            ScanProgress {
                phase: phase.to_string(),
                processed,
                total,
            },
        );
    }
}

pub fn scan_folders(
    app: Option<&tauri::AppHandle>,
    paths: Vec<String>,
    include_subfolders: bool,
    include_packages: bool,
    include_docs: bool,
    excluded_folders: Vec<String>,
    whitelisted_paths: Vec<String>,
) -> ScanResult {
    let started = SystemTime::now();
    let now_ms = started
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let ninety_days_ms: u64 = 90 * 24 * 60 * 60 * 1000;

    let current_exe_lower = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_lowercase());

    let excluded_lower: Vec<String> = excluded_folders
        .into_iter()
        .map(|s| s.trim().trim_end_matches(['\\', '/']).to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let whitelist_set: HashSet<String> = whitelisted_paths
        .into_iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let mut seen_paths = HashSet::new();
    let mut scanned_folders = Vec::new();
    let mut candidates = Vec::new();

    emit_progress(app, "walk", 0, 0);

    for raw_folder in paths {
        let trimmed = raw_folder.trim();
        if trimmed.is_empty() {
            continue;
        }
        let folder_path = PathBuf::from(trimmed);
        if !folder_path.exists() || !folder_path.is_dir() {
            continue;
        }
        let folder_lower = trimmed.trim_end_matches(['\\', '/']).to_lowercase();
        if excluded_lower.iter().any(|ex| folder_lower == *ex) {
            continue;
        }
        scanned_folders.push(trimmed.to_string());

        let mut walker = WalkDir::new(&folder_path).follow_links(false);
        if !include_subfolders {
            walker = walker.max_depth(1);
        }

        let iter = walker
            .into_iter()
            .filter_entry(|e| !is_ignored_dir(e, &excluded_lower));

        for entry in iter.flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let path_str = path.to_string_lossy().to_string();
            let path_key = path_str.to_lowercase();
            if whitelist_set.contains(&path_key) || !seen_paths.insert(path_key.clone()) {
                continue;
            }

            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();

            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let size_bytes = meta.len();

            let media_kind = if is_temp_or_partial_ext(&ext) {
                "broken"
            } else if size_bytes == 0
                && (is_image_ext(&ext)
                    || is_video_ext(&ext)
                    || (include_packages && is_package_ext(&ext))
                    || (include_docs && is_doc_ext(&ext)))
            {
                "broken"
            } else if is_image_ext(&ext) {
                "image"
            } else if is_video_ext(&ext) {
                "video"
            } else if include_packages && is_package_ext(&ext) {
                "package"
            } else if include_docs && is_doc_ext(&ext) {
                "doc"
            } else {
                continue;
            };

            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            let created_ms = meta
                .created()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(modified_ms);

            candidates.push(CandidateEntry {
                path_str,
                path_key,
                ext,
                media_kind: media_kind.to_string(),
                size_bytes,
                created_ms,
                modified_ms,
            });
            if candidates.len() % 250 == 0 {
                emit_progress(app, "walk", candidates.len(), 0);
            }
        }
    }

    let total_candidates = candidates.len();
    emit_progress(app, "metadata", 0, total_candidates);
    let processed_counter = AtomicUsize::new(0);

    // Parallel metadata extraction (dimensions, MP4 duration, classification)
    let mut items: Vec<MediaItem> = candidates
        .into_par_iter()
        .map(|cand| {
            let path = Path::new(&cand.path_str);
            let dims = if cand.media_kind == "image" && cand.size_bytes > 0 {
                image::image_dimensions(path).ok()
            } else {
                None
            };

            let duration_secs = if cand.media_kind == "video"
                && cand.size_bytes > 0
                && matches!(cand.ext.as_str(), "mp4" | "mov" | "m4v")
            {
                read_mp4_duration_secs(path)
            } else {
                None
            };

            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("file")
                .to_string();
            let stem_lower = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let name_lower = name.to_lowercase();

            let folder_name = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("Folder")
                .to_string();

            let (category, reason) = classify_item(
                &cand.path_key,
                &name_lower,
                &stem_lower,
                &cand.ext,
                &cand.media_kind,
                cand.size_bytes,
                dims,
                duration_secs,
            );

            let is_old =
                cand.modified_ms > 0 && now_ms.saturating_sub(cand.modified_ms) > ninety_days_ms;
            let is_large = cand.size_bytes >= 25 * 1024 * 1024;
            let is_running_app = current_exe_lower
                .as_ref()
                .map(|cur| cur == &cand.path_key)
                .unwrap_or(false);

            let done = processed_counter.fetch_add(1, Ordering::Relaxed) + 1;
            if done % 100 == 0 || done == total_candidates {
                emit_progress(app, "metadata", done, total_candidates);
            }

            MediaItem {
                id: cand.path_str.clone(),
                name,
                path: cand.path_str,
                folder_name,
                ext: cand.ext,
                media_kind: cand.media_kind,
                category: category.to_string(),
                reason,
                size_bytes: cand.size_bytes,
                created_ms: cand.created_ms,
                modified_ms: cand.modified_ms,
                width: dims.map(|d| d.0),
                height: dims.map(|d| d.1),
                duration_secs,
                is_duplicate: false,
                is_similar: false,
                duplicate_group: None,
                is_old,
                is_large,
                is_old_version: false,
                version_group: None,
                is_running_app,
            }
        })
        .collect();

    // 1. Exact duplicate detection (SHA-256 for matching byte-size buckets > 0)
    emit_progress(app, "duplicates", 0, items.len());
    let mut size_buckets: HashMap<u64, Vec<usize>> = HashMap::new();
    for (idx, item) in items.iter().enumerate() {
        if item.size_bytes > 0 {
            size_buckets.entry(item.size_bytes).or_default().push(idx);
        }
    }

    let exact_candidates: Vec<usize> = size_buckets
        .values()
        .filter(|indices| indices.len() >= 2)
        .flatten()
        .copied()
        .collect();

    let hashed_pairs: Vec<(usize, Option<String>)> = exact_candidates
        .par_iter()
        .map(|&idx| (idx, sha256_file(Path::new(&items[idx].path))))
        .collect();

    let mut hash_groups: HashMap<String, Vec<usize>> = HashMap::new();
    for (idx, hash_opt) in hashed_pairs {
        if let Some(hash) = hash_opt {
            hash_groups.entry(hash).or_default().push(idx);
        }
    }

    for (hash, indices) in hash_groups {
        if indices.len() >= 2 {
            let group_key = format!("exact:{hash}");
            for idx in indices {
                items[idx].is_duplicate = true;
                items[idx].duplicate_group = Some(group_key.clone());
            }
        }
    }

    // 2. Scalable perceptual visual similarity detection (multi-index 16-bit band dHash)
    let dhash_targets: Vec<usize> = items
        .iter()
        .enumerate()
        .filter(|(_, item)| {
            item.media_kind == "image"
                && item.size_bytes > 0
                && item.size_bytes <= 15 * 1024 * 1024
                && matches!(item.ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "bmp")
        })
        .map(|(idx, _)| idx)
        .collect();

    let dhashes: Vec<(usize, u64)> = dhash_targets
        .par_iter()
        .filter_map(|&idx| compute_dhash(Path::new(&items[idx].path)).map(|h| (idx, h)))
        .collect();

    if dhashes.len() >= 2 {
        // Multi-index buckets across 4 x 16-bit slices (eliminates O(N^2) blowup on 10k+ photos)
        let mut bands: [HashMap<u16, Vec<usize>>; 4] = [
            HashMap::new(),
            HashMap::new(),
            HashMap::new(),
            HashMap::new(),
        ];
        for (pos, &(_, h)) in dhashes.iter().enumerate() {
            for (b, map) in bands.iter_mut().enumerate() {
                let slice = ((h >> (b * 16)) & 0xFFFF) as u16;
                map.entry(slice).or_default().push(pos);
            }
        }

        let mut dsu = Dsu::new(dhashes.len());
        let mut seen_candidates = HashSet::new();
        for (i, &(_, hi)) in dhashes.iter().enumerate() {
            seen_candidates.clear();
            for (b, map) in bands.iter().enumerate() {
                let slice = ((hi >> (b * 16)) & 0xFFFF) as u16;
                if let Some(bucket) = map.get(&slice) {
                    // Guard against huge uniform-color buckets (e.g. solid black frames)
                    for &j in bucket.iter().take(64) {
                        if j > i && seen_candidates.insert(j) {
                            let hj = dhashes[j].1;
                            if (hi ^ hj).count_ones() <= 5 {
                                dsu.union(i, j);
                            }
                        }
                    }
                }
            }
        }

        let mut sim_clusters: HashMap<usize, Vec<usize>> = HashMap::new();
        for i in 0..dhashes.len() {
            let root = dsu.find(i);
            sim_clusters.entry(root).or_default().push(dhashes[i].0);
        }

        for (root, item_indices) in sim_clusters {
            if item_indices.len() >= 2 {
                let all_same_exact = {
                    let first = &items[item_indices[0]].duplicate_group;
                    first.is_some()
                        && item_indices
                            .iter()
                            .all(|&idx| &items[idx].duplicate_group == first)
                };
                if all_same_exact {
                    continue;
                }
                let sim_key = format!("sim:{:016x}", dhashes[root].1);
                for idx in item_indices {
                    if !items[idx].is_duplicate {
                        items[idx].is_similar = true;
                        if items[idx].duplicate_group.is_none() {
                            items[idx].duplicate_group = Some(sim_key.clone());
                        }
                    }
                }
            }
        }
    }

    // 3. Detect older versions of the same installer/archive (e.g. App-v2.4.1.zip vs App-v2.5.0.zip)
    let mut version_clusters: HashMap<String, Vec<(usize, Vec<u64>)>> = HashMap::new();
    for (idx, item) in items.iter().enumerate() {
        if item.category != "installers" {
            continue;
        }
        let stem = Path::new(&item.name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&item.name);
        if let Some((group_key, ver_tuple)) = extract_version_group(stem, &item.ext) {
            version_clusters
                .entry(group_key)
                .or_default()
                .push((idx, ver_tuple));
        }
    }

    for (group_key, mut entries) in version_clusters {
        if entries.len() < 2 {
            continue;
        }
        entries.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then_with(|| items[b.0].modified_ms.cmp(&items[a.0].modified_ms))
        });
        for &(idx, _) in entries.iter().skip(1) {
            items[idx].is_old_version = true;
            items[idx].version_group = Some(group_key.clone());
        }
        items[entries[0].0].version_group = Some(group_key);
    }

    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));

    let mut stats = ScanStats {
        total_files: items.len(),
        total_bytes: 0,
        screenshots_count: 0,
        screenshots_bytes: 0,
        short_videos_count: 0,
        short_videos_bytes: 0,
        memes_web_count: 0,
        memes_web_bytes: 0,
        installers_count: 0,
        installers_bytes: 0,
        docs_files_count: 0,
        docs_files_bytes: 0,
        broken_temp_count: 0,
        broken_temp_bytes: 0,
        other_media_count: 0,
        other_media_bytes: 0,
        duplicates_count: 0,
        duplicates_bytes: 0,
        scan_duration_ms: started.elapsed().map(|d| d.as_millis() as u64).unwrap_or(0),
    };

    let mut folder_agg: HashMap<String, (String, String, usize, u64)> = HashMap::new();

    for item in &items {
        stats.total_bytes += item.size_bytes;
        match item.category.as_str() {
            "screenshots" => {
                stats.screenshots_count += 1;
                stats.screenshots_bytes += item.size_bytes;
            }
            "short_videos" => {
                stats.short_videos_count += 1;
                stats.short_videos_bytes += item.size_bytes;
            }
            "memes_web" => {
                stats.memes_web_count += 1;
                stats.memes_web_bytes += item.size_bytes;
            }
            "installers" => {
                stats.installers_count += 1;
                stats.installers_bytes += item.size_bytes;
            }
            "docs_files" => {
                stats.docs_files_count += 1;
                stats.docs_files_bytes += item.size_bytes;
            }
            "broken_temp" => {
                stats.broken_temp_count += 1;
                stats.broken_temp_bytes += item.size_bytes;
            }
            _ => {
                stats.other_media_count += 1;
                stats.other_media_bytes += item.size_bytes;
            }
        }
        if item.is_duplicate || item.is_similar {
            stats.duplicates_count += 1;
            stats.duplicates_bytes += item.size_bytes;
        }
        if let Some(parent) = Path::new(&item.path).parent() {
            let parent_str = parent.to_string_lossy().to_string();
            let parent_key = parent_str.to_lowercase();
            let entry = folder_agg.entry(parent_key).or_insert_with(|| {
                let name = parent
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or(&parent_str)
                    .to_string();
                (parent_str, name, 0, 0)
            });
            entry.2 += 1;
            entry.3 += item.size_bytes;
        }
    }

    let mut heavy_folders: Vec<FolderSummary> = folder_agg
        .into_values()
        .map(|(path, name, file_count, total_bytes)| FolderSummary {
            path,
            name,
            file_count,
            total_bytes,
        })
        .collect();
    heavy_folders.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes));
    heavy_folders.truncate(60);

    emit_progress(app, "done", items.len(), items.len());

    ScanResult {
        items,
        stats,
        scanned_folders,
        heavy_folders,
    }
}

pub fn list_zip_contents(path_str: &str) -> Result<ZipPreviewResult, String> {
    let file = File::open(path_str).map_err(|e| format!("Failed to open archive: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(BufReader::new(file)).map_err(|e| format!("Invalid ZIP archive: {e}"))?;
    let total_entries = archive.len();
    let mut entries = Vec::with_capacity(total_entries.min(200));
    let mut total_uncompressed = 0u64;

    for i in 0..total_entries {
        if let Ok(entry) = archive.by_index(i) {
            let size = entry.size();
            total_uncompressed = total_uncompressed.saturating_add(size);
            if entries.len() < 150 {
                entries.push(ZipEntryInfo {
                    name: entry.name().to_string(),
                    compressed_bytes: entry.compressed_size(),
                    uncompressed_bytes: size,
                    is_dir: entry.is_dir(),
                });
            }
        }
    }

    entries.sort_by(|a, b| {
        a.is_dir
            .cmp(&b.is_dir)
            .then_with(|| b.uncompressed_bytes.cmp(&a.uncompressed_bytes))
    });

    Ok(ZipPreviewResult {
        entries,
        total_entries,
        total_uncompressed,
    })
}

pub fn read_text_preview(path_str: &str) -> Result<String, String> {
    const MAX_BYTES: usize = 48 * 1024;
    let file = File::open(path_str).map_err(|e| format!("Failed to read file: {e}"))?;
    let total_len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut buf = Vec::with_capacity(MAX_BYTES.min(total_len as usize));
    file.take(MAX_BYTES as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read file contents: {e}"))?;
    let mut text = String::from_utf8_lossy(&buf).to_string();
    if total_len > MAX_BYTES as u64 {
        text.push_str("\n\n... [Truncated at 48 KB]");
    }
    Ok(text)
}

pub fn trash_files(paths: Vec<String>) -> TrashResult {
    let mut trashed_paths = Vec::new();
    let mut failed = Vec::new();
    let mut freed_bytes = 0u64;

    for raw in paths {
        let p = Path::new(&raw);
        let size = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        match trash::delete(p) {
            Ok(_) => {
                freed_bytes += size;
                trashed_paths.push(raw);
            }
            Err(e) => failed.push(FailedAction {
                path: raw,
                error: e.to_string(),
            }),
        }
    }

    TrashResult {
        trashed_paths,
        freed_bytes,
        failed,
    }
}

pub fn reveal_in_explorer(path: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .args(["/select,", path])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", path])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let parent = Path::new(path)
            .parent()
            .unwrap_or_else(|| Path::new("/"))
            .to_string_lossy()
            .to_string();
        Command::new("xdg-open")
            .arg(parent)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn open_recycle_bin() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg("shell:RecycleBinFolder")
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = dirs::home_dir() {
            Command::new("open")
                .arg(home.join(".Trash"))
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg("trash:///")
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn move_files_to_folder(
    paths: Vec<String>,
    target_dir: &str,
    move_mode: bool,
) -> MoveResult {
    let target = Path::new(target_dir);
    if !target.exists() {
        if let Err(e) = fs::create_dir_all(target) {
            return MoveResult {
                processed_paths: vec![],
                failed: paths
                    .into_iter()
                    .map(|p| FailedAction {
                        path: p,
                        error: format!("Failed to create folder: {e}"),
                    })
                    .collect(),
            };
        }
    }

    let mut processed_paths = Vec::new();
    let mut failed = Vec::new();

    for raw in paths {
        let src = Path::new(&raw);
        let file_name = match src.file_name() {
            Some(n) => n,
            None => {
                failed.push(FailedAction {
                    path: raw,
                    error: "Invalid filename".to_string(),
                });
                continue;
            }
        };

        let mut dest = target.join(file_name);
        if dest.exists() {
            let stem = src
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("file");
            let ext = src
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| format!(".{e}"))
                .unwrap_or_default();
            let mut idx = 1usize;
            while dest.exists() {
                dest = target.join(format!("{stem}_{idx}{ext}"));
                idx += 1;
            }
        }

        let res = if move_mode {
            fs::rename(src, &dest).or_else(|_| {
                fs::copy(src, &dest)?;
                fs::remove_file(src)
            })
        } else {
            fs::copy(src, &dest).map(|_| ())
        };

        match res {
            Ok(_) => processed_paths.push(raw),
            Err(e) => failed.push(FailedAction {
                path: raw,
                error: e.to_string(),
            }),
        }
    }

    MoveResult {
        processed_paths,
        failed,
    }
}

#[derive(Debug, Clone, serde::Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveEntry {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetailedMoveResult {
    pub moved: Vec<MoveEntry>,
    pub failed: Vec<FailedAction>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameInput {
    pub old_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameEntry {
    pub old_path: String,
    pub new_path: String,
    pub new_name: String,
    pub new_folder_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameResult {
    pub renamed: Vec<RenameEntry>,
    pub failed: Vec<FailedAction>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoOrganizeInput {
    pub path: String,
    pub category: String,
    pub modified_ms: u64,
    pub is_document_likely: bool,
}

fn move_file_with_collision(src: &Path, target_dir: &Path) -> Result<PathBuf, String> {
    if !target_dir.exists() {
        fs::create_dir_all(target_dir)
            .map_err(|e| format!("Failed to create {}: {e}", target_dir.display()))?;
    }
    let file_name = src
        .file_name()
        .ok_or_else(|| "Invalid filename".to_string())?;
    let mut dest = target_dir.join(file_name);
    if dest.exists() {
        let stem = src
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("file");
        let ext = src
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| format!(".{e}"))
            .unwrap_or_default();
        let mut idx = 1usize;
        while dest.exists() {
            dest = target_dir.join(format!("{stem}_{idx}{ext}"));
            idx += 1;
        }
    }
    fs::rename(src, &dest)
        .or_else(|_| {
            fs::copy(src, &dest)?;
            fs::remove_file(src)
        })
        .map_err(|e| e.to_string())?;
    Ok(dest)
}

pub fn move_files_detailed(paths: Vec<String>, target_dir: &str) -> DetailedMoveResult {
    let target = Path::new(target_dir);
    let mut moved = Vec::new();
    let mut failed = Vec::new();

    for raw in paths {
        let src = Path::new(&raw);
        match move_file_with_collision(src, target) {
            Ok(dest) => moved.push(MoveEntry {
                from: raw,
                to: dest.to_string_lossy().to_string(),
            }),
            Err(error) => failed.push(FailedAction { path: raw, error }),
        }
    }

    DetailedMoveResult { moved, failed }
}

pub fn restore_moved_files(entries: Vec<MoveEntry>) -> DetailedMoveResult {
    let mut moved = Vec::new();
    let mut failed = Vec::new();

    for entry in entries {
        let src = Path::new(&entry.to);
        let orig = Path::new(&entry.from);
        let Some(parent) = orig.parent() else {
            failed.push(FailedAction {
                path: entry.to,
                error: "Could not resolve original parent folder".to_string(),
            });
            continue;
        };
        if !parent.exists() {
            if let Err(e) = fs::create_dir_all(parent) {
                failed.push(FailedAction {
                    path: entry.to,
                    error: e.to_string(),
                });
                continue;
            }
        }
        let target_dest = if orig.exists() {
            move_file_with_collision(src, parent)
        } else {
            fs::rename(src, orig)
                .or_else(|_| {
                    fs::copy(src, orig)?;
                    fs::remove_file(src)
                })
                .map(|_| orig.to_path_buf())
                .map_err(|e| e.to_string())
        };

        match target_dest {
            Ok(dest) => moved.push(MoveEntry {
                from: entry.to,
                to: dest.to_string_lossy().to_string(),
            }),
            Err(error) => failed.push(FailedAction {
                path: entry.to,
                error,
            }),
        }
    }

    DetailedMoveResult { moved, failed }
}

fn validate_file_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("File name cannot be empty".to_string());
    }
    if trimmed.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|']) {
        return Err("File name contains invalid characters".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn rename_single_file(old_path: &str, new_name: &str) -> Result<RenameEntry, String> {
    let clean_name = validate_file_name(new_name)?;
    let src = Path::new(old_path);
    let parent = src
        .parent()
        .ok_or_else(|| "Could not determine parent folder".to_string())?;
    let dest = parent.join(&clean_name);

    if src == dest {
        return Ok(RenameEntry {
            old_path: old_path.to_string(),
            new_path: old_path.to_string(),
            new_name: clean_name,
            new_folder_name: parent
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Folder")
                .to_string(),
        });
    }

    if dest.exists() {
        return Err(format!("File «{clean_name}» already exists in this folder"));
    }

    fs::rename(src, &dest).map_err(|e| format!("Failed to rename: {e}"))?;
    Ok(RenameEntry {
        old_path: old_path.to_string(),
        new_path: dest.to_string_lossy().to_string(),
        new_name: clean_name,
        new_folder_name: parent
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Folder")
            .to_string(),
    })
}

pub fn batch_rename_files(entries: Vec<BatchRenameInput>) -> BatchRenameResult {
    let mut renamed = Vec::new();
    let mut failed = Vec::new();

    for entry in entries {
        match rename_single_file(&entry.old_path, &entry.new_name) {
            Ok(r) => renamed.push(r),
            Err(error) => failed.push(FailedAction {
                path: entry.old_path,
                error,
            }),
        }
    }

    BatchRenameResult { renamed, failed }
}

fn year_month_from_ms(ms: u64) -> String {
    if ms == 0 {
        return "Undated".to_string();
    }
    let days = (ms / 1000 / 86400) as i64;
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}")
}

pub fn auto_organize_files(
    inputs: Vec<AutoOrganizeInput>,
    target_root: &str,
    mode: &str,
    lang: &str,
) -> DetailedMoveResult {
    let root = Path::new(target_root);
    let mut moved = Vec::new();
    let mut failed = Vec::new();
    let is_en = lang == "en";

    for item in inputs {
        let subfolder = if mode == "by_month" {
            year_month_from_ms(item.modified_ms)
        } else if item.is_document_likely {
            (if is_en { "Documents" } else { "Документы" }).to_string()
        } else {
            match item.category.as_str() {
                "screenshots" => if is_en { "Screenshots" } else { "Скриншоты" },
                "short_videos" => if is_en { "Short Videos" } else { "Короткие видео" },
                "memes_web" => if is_en { "Memes & Web" } else { "Мемы и картинки" },
                "installers" => if is_en { "Installers & Archives" } else { "Установщики и архивы" },
                "broken_temp" => if is_en { "Broken & Temp" } else { "Битые и временные" },
                _ => if is_en { "Other Media" } else { "Прочие медиа" },
            }
            .to_string()
        };

        let target_dir = root.join(subfolder);
        let src = Path::new(&item.path);
        match move_file_with_collision(src, &target_dir) {
            Ok(dest) => moved.push(MoveEntry {
                from: item.path,
                to: dest.to_string_lossy().to_string(),
            }),
            Err(error) => failed.push(FailedAction {
                path: item.path,
                error,
            }),
        }
    }

    DetailedMoveResult { moved, failed }
}

pub fn open_file_default(path: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn find_empty_folders(paths: Vec<String>, excluded_folders: Vec<String>) -> Vec<String> {
    let current_exe_lower = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_lowercase());

    let excluded_lower: Vec<String> = excluded_folders
        .into_iter()
        .map(|s| s.trim().trim_end_matches(['\\', '/']).to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let mut empties = Vec::new();
    let mut seen = HashSet::new();

    for raw_root in paths {
        let root = PathBuf::from(raw_root.trim());
        if !root.exists() || !root.is_dir() {
            continue;
        }
        let walker = WalkDir::new(&root)
            .follow_links(false)
            .contents_first(true)
            .into_iter()
            .filter_entry(|e| !is_ignored_dir(e, &excluded_lower));

        for entry in walker.flatten() {
            if !entry.file_type().is_dir() {
                continue;
            }
            let dir_path = entry.path();
            if dir_path == root {
                continue;
            }
            let key = dir_path.to_string_lossy().to_lowercase();
            if !seen.insert(key) {
                continue;
            }
            if let Ok(mut rd) = fs::read_dir(dir_path) {
                if rd.next().is_none() {
                    empties.push(dir_path.to_string_lossy().to_string());
                }
            }
        }
    }

    empties.sort();
    empties
}

pub fn install_app_update(
    app: &tauri::AppHandle,
    download_url: &str,
    asset_name: &str,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if !download_url.starts_with("https://github.com/")
            && !download_url.starts_with("https://objects.githubusercontent.com/")
        {
            return Err("Untrusted update URL".to_string());
        }

        let current_exe =
            std::env::current_exe().map_err(|e| format!("Current exe error: {e}"))?;
        let lower_name = asset_name.to_lowercase();
        let temp_dir = std::env::temp_dir();

        if lower_name.ends_with("-setup.exe") || lower_name.ends_with(".msi") {
            let installer_path = temp_dir.join(format!("ClutterCut_update_{asset_name}"));
            let status = Command::new("curl.exe")
                .args([
                    "-L",
                    "--fail",
                    "--silent",
                    "--show-error",
                    "-o",
                    &installer_path.to_string_lossy(),
                    download_url,
                ])
                .status()
                .map_err(|e| format!("Failed to start curl.exe: {e}"))?;
            if !status.success() {
                return Err("Failed to download installer from GitHub".to_string());
            }
            Command::new(&installer_path)
                .spawn()
                .map_err(|e| format!("Failed to launch installer: {e}"))?;
            app.exit(0);
            return Ok(());
        }

        let exe_dir = current_exe
            .parent()
            .ok_or_else(|| "Missing executable directory".to_string())?;
        let new_exe = exe_dir.join("ClutterCut.update.exe");
        let status = Command::new("curl.exe")
            .args([
                "-L",
                "--fail",
                "--silent",
                "--show-error",
                "-o",
                &new_exe.to_string_lossy(),
                download_url,
            ])
            .status()
            .map_err(|e| format!("Failed to start curl.exe: {e}"))?;
        if !status.success() {
            let _ = fs::remove_file(&new_exe);
            return Err("Failed to download update from GitHub".to_string());
        }
        let downloaded_size = fs::metadata(&new_exe).map(|m| m.len()).unwrap_or(0);
        if downloaded_size < 1_000_000 {
            let _ = fs::remove_file(&new_exe);
            return Err("Downloaded update file is incomplete".to_string());
        }

        let bat_path = temp_dir.join("cluttercut_self_update.cmd");
        let cur_str = current_exe.to_string_lossy();
        let new_str = new_exe.to_string_lossy();
        let script = format!(
            "@echo off\r\n\
             timeout /t 2 /nobreak >nul\r\n\
             move /Y \"{new_str}\" \"{cur_str}\" >nul\r\n\
             if errorlevel 1 (\r\n\
               timeout /t 2 /nobreak >nul\r\n\
               move /Y \"{new_str}\" \"{cur_str}\" >nul\r\n\
             )\r\n\
             start \"\" \"{cur_str}\"\r\n\
             del \"%~f0\"\r\n"
        );
        fs::write(&bat_path, script)
            .map_err(|e| format!("Failed to write updater script: {e}"))?;

        Command::new("cmd")
            .args(["/C", "start", "", "/MIN", &bat_path.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Failed to launch updater script: {e}"))?;

        app.exit(0);
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, download_url, asset_name);
        Err("Auto-update is currently supported on Windows only".to_string())
    }
}

fn extract_version_group(stem: &str, ext: &str) -> Option<(String, Vec<u64>)> {
    let bytes = stem.as_bytes();
    let n = bytes.len();
    let is_delim = |b: u8| matches!(b, b'-' | b'_' | b' ' | b'(' | b'[' | b')' | b']');

    let mut i = 0usize;
    while i < n {
        let at_boundary = i == 0
            || is_delim(bytes[i - 1])
            || (bytes[i - 1] == b'.' && (bytes[i] == b'v' || bytes[i] == b'V'));
        if !at_boundary {
            i += 1;
            continue;
        }

        let mut j = i;
        if j < n && (bytes[j] == b'v' || bytes[j] == b'V') {
            j += 1;
        }
        if j >= n || !bytes[j].is_ascii_digit() {
            i += 1;
            continue;
        }

        let num_start = j;
        while j < n && (bytes[j].is_ascii_digit() || bytes[j] == b'.') {
            j += 1;
        }
        while j > num_start && bytes[j - 1] == b'.' {
            j -= 1;
        }

        let end_boundary = j == n || is_delim(bytes[j]) || bytes[j] == b'.';
        if end_boundary {
            let ver_str = &stem[num_start..j];
            let parts: Vec<&str> = ver_str.split('.').collect();
            if parts.len() >= 2 && parts.iter().all(|p| !p.is_empty() && p.len() <= 5) {
                if let Ok(nums) = parts.iter().map(|p| p.parse::<u64>()).collect::<Result<Vec<u64>, _>>() {
                    let is_date = nums.len() == 3
                        && (2000..=2099).contains(&nums[0])
                        && (1..=12).contains(&nums[1])
                        && (1..=31).contains(&nums[2]);
                    if is_date {
                        i = j;
                        continue;
                    }
                    let prefix = stem[..i].to_lowercase();
                    let suffix = stem[j..].to_lowercase();
                    let group_key = format!("{prefix}<ver>{suffix}.{}", ext.to_lowercase());
                    return Some((group_key, nums));
                }
            }
        }
        i += 1;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, GenericImageView, Rgba};
    use std::io::Cursor;

    #[test]
    fn test_year_month_from_ms() {
        // 2026-12-26T00:00:00Z -> 1798243200s -> 1798243200000ms
        assert_eq!(year_month_from_ms(1_798_243_200_000), "2026-12");
        assert_eq!(year_month_from_ms(0), "Undated");
    }

    #[test]
    fn test_validate_file_name() {
        assert!(validate_file_name("photo_01.png").is_ok());
        assert!(validate_file_name("   ").is_err());
        assert!(validate_file_name("bad/name.png").is_err());
        assert!(validate_file_name("bad:name.png").is_err());
    }

    #[test]
    fn test_classify_categories() {
        let (cat1, _) = classify_item(
            "c:\\users\\u\\downloads\\screenshot_2026.png",
            "screenshot_2026.png",
            "screenshot_2026",
            "png",
            "image",
            120_000,
            Some((1920, 1080)),
            None,
        );
        assert_eq!(cat1, "screenshots");

        let (cat2, _) = classify_item(
            "c:\\users\\u\\downloads\\clip.mp4",
            "clip.mp4",
            "clip",
            "mp4",
            "video",
            5_000_000,
            None,
            Some(18.0),
        );
        assert_eq!(cat2, "short_videos");

        let (cat3, _) = classify_item(
            "c:\\users\\u\\downloads\\setup.exe",
            "setup.exe",
            "setup",
            "exe",
            "package",
            45_000_000,
            None,
            None,
        );
        assert_eq!(cat3, "installers");

        let (cat4, _) = classify_item(
            "c:\\users\\u\\downloads\\file.crdownload",
            "file.crdownload",
            "file",
            "crdownload",
            "broken",
            1024,
            None,
            None,
        );
        assert_eq!(cat4, "broken_temp");
    }

    #[test]
    fn test_synthetic_mp4_mvhd_duration() {
        // Build minimal moov -> mvhd (version 0: timescale=1000, duration=42500 => 42.5s)
        let mut mvhd_payload = vec![0u8; 20];
        mvhd_payload[0] = 0; // version 0
        mvhd_payload[12..16].copy_from_slice(&1000u32.to_be_bytes());
        mvhd_payload[16..20].copy_from_slice(&42500u32.to_be_bytes());

        let mvhd_size = (8 + mvhd_payload.len()) as u32;
        let moov_size = 8 + mvhd_size;

        let mut buf = Vec::new();
        buf.extend_from_slice(&moov_size.to_be_bytes());
        buf.extend_from_slice(b"moov");
        buf.extend_from_slice(&mvhd_size.to_be_bytes());
        buf.extend_from_slice(b"mvhd");
        buf.extend_from_slice(&mvhd_payload);

        let len = buf.len() as u64;
        let mut cursor = Cursor::new(buf);
        let dur = find_mvhd_duration(&mut cursor, 0, len).expect("duration parsed");
        assert!((dur - 42.5).abs() < 0.001);
    }

    #[test]
    fn test_dhash_similarity() {
        let mut img_a = DynamicImage::new_rgba8(64, 64);
        let mut img_b = DynamicImage::new_rgba8(64, 64);
        for y in 0..64 {
            for x in 0..64 {
                let lum = ((x * 4) % 255) as u8;
                img_a.as_mut_rgba8().unwrap().put_pixel(x, y, Rgba([lum, lum, lum, 255]));
                let lum2 = lum.saturating_add(2);
                img_b.as_mut_rgba8().unwrap().put_pixel(x, y, Rgba([lum2, lum2, lum2, 255]));
            }
        }
        assert_eq!(img_a.dimensions(), (64, 64));
        let ha = compute_dhash_from_image(&img_a).unwrap();
        let hb = compute_dhash_from_image(&img_b).unwrap();
        assert!((ha ^ hb).count_ones() <= 3);
    }

    #[test]
    fn test_extract_version_group() {
        let (k1, v1) = extract_version_group("ClutterCut_0.5.0_x64-portable", "exe").unwrap();
        let (k2, v2) = extract_version_group("ClutterCut_0.4.0_x64-portable", "exe").unwrap();
        assert_eq!(k1, k2);
        assert!(v1 > v2);

        let (a1, av1) = extract_version_group("AntiPod-v2.5.0-windows-x64", "zip").unwrap();
        let (a2, av2) = extract_version_group("AntiPod-v2.4.1-windows-x64", "zip").unwrap();
        assert_eq!(a1, a2);
        assert!(av1 > av2);

        // Date-like tokens should not be treated as software versions
        assert!(extract_version_group("backup_2026.12.26_files", "zip").is_none());
    }

    #[test]
    fn test_docs_and_zip_and_text_preview() {
        let (cat_pdf, _) = classify_item(
            "c:\\dl\\invoice.pdf",
            "invoice.pdf",
            "invoice",
            "pdf",
            "doc",
            102_400,
            None,
            None,
        );
        assert_eq!(cat_pdf, "docs_files");

        let (cat_torrent, _) = classify_item(
            "c:\\dl\\linux.torrent",
            "linux.torrent",
            "linux",
            "torrent",
            "doc",
            24_000,
            None,
            None,
        );
        assert_eq!(cat_torrent, "docs_files");

        let base = std::env::temp_dir().join(format!("cluttercut_v07_test_{}", std::process::id()));
        let sub = base.join("SubHeavy");
        fs::create_dir_all(&sub).unwrap();

        let txt_path = sub.join("notes.txt");
        fs::write(&txt_path, "hello cluttercut v0.7").unwrap();
        let preview = read_text_preview(&txt_path.to_string_lossy()).unwrap();
        assert_eq!(preview, "hello cluttercut v0.7");

        let zip_path = sub.join("archive.zip");
        {
            use std::io::Write;
            let zf = File::create(&zip_path).unwrap();
            let mut zw = zip::ZipWriter::new(zf);
            let opts = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            zw.start_file("readme.md", opts).unwrap();
            zw.write_all(b"# Archive content").unwrap();
            zw.finish().unwrap();
        }

        let zres = list_zip_contents(&zip_path.to_string_lossy()).unwrap();
        assert_eq!(zres.total_entries, 1);
        assert_eq!(zres.entries[0].name, "readme.md");

        let scan = scan_folders(
            None,
            vec![base.to_string_lossy().to_string()],
            true,
            true,
            true,
            vec![],
            vec![],
        );
        assert_eq!(scan.stats.docs_files_count, 1);
        assert_eq!(scan.stats.installers_count, 1);
        assert!(!scan.heavy_folders.is_empty());

        let _ = fs::remove_dir_all(&base);
    }
}
