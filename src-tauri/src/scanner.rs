use image::imageops::FilterType;
use rayon::prelude::*;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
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
pub struct MediaItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub folder_name: String,
    pub ext: String,
    pub media_kind: String, // "image" | "video" | "package"
    pub category: String,   // "screenshots" | "short_videos" | "memes_web" | "installers" | "other_media"
    pub reason: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_secs: Option<f64>,
    pub is_duplicate: bool,
    pub is_similar: bool,
    pub duplicate_group: Option<String>,
    pub is_old: bool,
    pub is_large: bool,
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
    push_if_exists("downloads", "Загрузки (Downloads)", downloads.clone(), true);

    if let Some(dl) = &downloads {
        push_if_exists(
            "telegram",
            "Telegram Desktop",
            Some(dl.join("Telegram Desktop")),
            false,
        );
    }

    push_if_exists("desktop", "Рабочий стол", dirs::desktop_dir(), true);

    if let Some(pics) = dirs::picture_dir() {
        push_if_exists(
            "screenshots_en",
            "Снимки экрана (Screenshots)",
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
        push_if_exists("pictures", "Изображения", Some(pics), false);
    }

    if let Some(docs) = dirs::document_dir() {
        push_if_exists(
            "sharex",
            "ShareX Скриншоты",
            Some(docs.join("ShareX").join("Screenshots")),
            false,
        );
    }

    let videos = dirs::video_dir();
    if let Some(v) = &videos {
        push_if_exists("captures", "Клипы (Game Bar Captures)", Some(v.join("Captures")), false);
    }
    push_if_exists("videos", "Видео", videos, false);

    // Optional Steam screenshots discovery
    let steam_userdata = PathBuf::from(r"C:\Program Files (x86)\Steam\userdata");
    if steam_userdata.exists() {
        push_if_exists("steam_userdata", "Steam Скриншоты", Some(steam_userdata), false);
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
    if common.iter().any(|&(cw, ch)| (cw == w && ch == h) || (cw == h && ch == w)) {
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
    if media_kind == "package" {
        if matches!(ext, "exe" | "msi" | "msix") {
            return ("installers", format!("Установщик программы (.{ext})"));
        }
        return ("installers", format!("Архив или образ (.{ext})"));
    }

    if media_kind == "video" {
        if let Some(dur) = duration_secs {
            if dur <= 65.0 {
                return (
                    "short_videos",
                    format!("Короткий ролик ({:.0} сек)", dur.round()),
                );
            }
            return (
                "other_media",
                format!("Видео ({:.1} мин)", dur / 60.0),
            );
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
    if screenshot_keywords
        .iter()
        .any(|k| name_lower.contains(k) || path_lower.contains("\\screenshots\\") || path_lower.contains("\\снимки экрана\\"))
    {
        return ("screenshots", "По имени/папке скриншота".to_string());
    }

    if ext == "png" && (stem_lower == "image" || stem_lower.starts_with("image (") || stem_lower.starts_with("pasted")) {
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

pub fn scan_folders(
    paths: Vec<String>,
    include_subfolders: bool,
    include_packages: bool,
    excluded_folders: Vec<String>,
    whitelisted_paths: Vec<String>,
) -> ScanResult {
    let started = SystemTime::now();
    let now_ms = started
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let ninety_days_ms: u64 = 90 * 24 * 60 * 60 * 1000;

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
    let mut items = Vec::new();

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

            let media_kind = if is_image_ext(&ext) {
                "image"
            } else if is_video_ext(&ext) {
                "video"
            } else if include_packages && is_package_ext(&ext) {
                "package"
            } else {
                continue;
            };

            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let size_bytes = meta.len();
            if size_bytes == 0 {
                continue;
            }

            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            let dims = if media_kind == "image" {
                image::image_dimensions(path).ok()
            } else {
                None
            };

            let duration_secs =
                if media_kind == "video" && matches!(ext.as_str(), "mp4" | "mov" | "m4v") {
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
                .unwrap_or("Папка")
                .to_string();

            let (category, reason) = classify_item(
                &path_key,
                &name_lower,
                &stem_lower,
                &ext,
                media_kind,
                size_bytes,
                dims,
                duration_secs,
            );

            let is_old = modified_ms > 0 && now_ms.saturating_sub(modified_ms) > ninety_days_ms;
            let is_large = size_bytes >= 25 * 1024 * 1024;

            items.push(MediaItem {
                id: path_str.clone(),
                name,
                path: path_str,
                folder_name,
                ext,
                media_kind: media_kind.to_string(),
                category: category.to_string(),
                reason,
                size_bytes,
                modified_ms,
                width: dims.map(|d| d.0),
                height: dims.map(|d| d.1),
                duration_secs,
                is_duplicate: false,
                is_similar: false,
                duplicate_group: None,
                is_old,
                is_large,
            });
        }
    }

    // 1. Exact duplicate detection (SHA-256 for matching byte-size buckets)
    let mut size_buckets: HashMap<u64, Vec<usize>> = HashMap::new();
    for (idx, item) in items.iter().enumerate() {
        size_buckets.entry(item.size_bytes).or_default().push(idx);
    }

    let candidate_indices: Vec<usize> = size_buckets
        .values()
        .filter(|indices| indices.len() >= 2)
        .flatten()
        .copied()
        .collect();

    let hashed_pairs: Vec<(usize, Option<String>)> = candidate_indices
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

    // 2. Perceptual visual similarity detection (dHash) for images <= 15 MB
    let dhash_targets: Vec<usize> = items
        .iter()
        .enumerate()
        .filter(|(_, item)| {
            item.media_kind == "image"
                && item.size_bytes <= 15 * 1024 * 1024
                && matches!(item.ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "bmp")
        })
        .take(1800)
        .map(|(idx, _)| idx)
        .collect();

    let dhashes: Vec<(usize, u64)> = dhash_targets
        .par_iter()
        .filter_map(|&idx| compute_dhash(Path::new(&items[idx].path)).map(|h| (idx, h)))
        .collect();

    if dhashes.len() >= 2 {
        let mut dsu = Dsu::new(dhashes.len());
        for i in 0..dhashes.len() {
            let hi = dhashes[i].1;
            for j in (i + 1)..dhashes.len() {
                if (hi ^ dhashes[j].1).count_ones() <= 5 {
                    dsu.union(i, j);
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

    // Sort newest first by default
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
        other_media_count: 0,
        other_media_bytes: 0,
        duplicates_count: 0,
        duplicates_bytes: 0,
        scan_duration_ms: started.elapsed().map(|d| d.as_millis() as u64).unwrap_or(0),
    };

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
            _ => {
                stats.other_media_count += 1;
                stats.other_media_bytes += item.size_bytes;
            }
        }
        if item.is_duplicate || item.is_similar {
            stats.duplicates_count += 1;
            stats.duplicates_bytes += item.size_bytes;
        }
    }

    ScanResult {
        items,
        stats,
        scanned_folders,
    }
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
                        error: format!("Не удалось создать папку: {e}"),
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
                    error: "Некорректное имя файла".to_string(),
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
            .map_err(|e| format!("Не удалось создать папку {}: {e}", target_dir.display()))?;
    }
    let file_name = src
        .file_name()
        .ok_or_else(|| "Некорректное имя файла".to_string())?;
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
                error: "Не удалось определить исходную папку".to_string(),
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
            match move_file_with_collision(src, parent) {
                Ok(d) => Ok(d),
                Err(e) => Err(e),
            }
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
        return Err("Имя файла не может быть пустым".to_string());
    }
    if trimmed.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|']) {
        return Err("Имя содержит недопустимые символы".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn rename_single_file(old_path: &str, new_name: &str) -> Result<RenameEntry, String> {
    let clean_name = validate_file_name(new_name)?;
    let src = Path::new(old_path);
    let parent = src
        .parent()
        .ok_or_else(|| "Не удалось определить папку файла".to_string())?;
    let dest = parent.join(&clean_name);

    if src == dest {
        return Ok(RenameEntry {
            old_path: old_path.to_string(),
            new_path: old_path.to_string(),
            new_name: clean_name,
            new_folder_name: parent
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Папка")
                .to_string(),
        });
    }

    if dest.exists() {
        return Err(format!("Файл «{clean_name}» уже существует в этой папке"));
    }

    fs::rename(src, &dest).map_err(|e| format!("Не удалось переименовать: {e}"))?;
    Ok(RenameEntry {
        old_path: old_path.to_string(),
        new_path: dest.to_string_lossy().to_string(),
        new_name: clean_name,
        new_folder_name: parent
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Папка")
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
        return "Без даты".to_string();
    }
    let days = (ms / 1000 / 86400) as i64;
    // Civil-from-days algorithm (Howard Hinnant)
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
) -> DetailedMoveResult {
    let root = Path::new(target_root);
    let mut moved = Vec::new();
    let mut failed = Vec::new();

    for item in inputs {
        let subfolder = if mode == "by_month" {
            year_month_from_ms(item.modified_ms)
        } else if item.is_document_likely {
            "Документы".to_string()
        } else {
            match item.category.as_str() {
                "screenshots" => "Скриншоты".to_string(),
                "short_videos" => "Короткие видео".to_string(),
                "memes_web" => "Мемы и картинки".to_string(),
                "installers" => "Установщики и архивы".to_string(),
                _ => "Прочие медиа".to_string(),
            }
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
            return Err("Недоверенный URL обновления".to_string());
        }

        let current_exe =
            std::env::current_exe().map_err(|e| format!("Не найден путь к приложению: {e}"))?;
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
                .map_err(|e| format!("Ошибка запуска curl.exe: {e}"))?;
            if !status.success() {
                return Err("Не удалось скачать установщик с GitHub".to_string());
            }
            Command::new(&installer_path)
                .spawn()
                .map_err(|e| format!("Не удалось запустить установщик: {e}"))?;
            app.exit(0);
            return Ok(());
        }

        // Portable self-replace flow
        let exe_dir = current_exe
            .parent()
            .ok_or_else(|| "Не найдена папка приложения".to_string())?;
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
            .map_err(|e| format!("Ошибка запуска curl.exe: {e}"))?;
        if !status.success() {
            let _ = fs::remove_file(&new_exe);
            return Err("Не удалось скачать обновление с GitHub".to_string());
        }
        let downloaded_size = fs::metadata(&new_exe).map(|m| m.len()).unwrap_or(0);
        if downloaded_size < 1_000_000 {
            let _ = fs::remove_file(&new_exe);
            return Err("Скачанный файл обновления повреждён".to_string());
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
            .map_err(|e| format!("Не удалось создать скрипт обновления: {e}"))?;

        Command::new("cmd")
            .args(["/C", "start", "", "/MIN", &bat_path.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Не удалось запустить скрипт обновления: {e}"))?;

        app.exit(0);
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, download_url, asset_name);
        Err("Авто-обновление пока поддерживается только на Windows".to_string())
    }
}
