use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::ImageFormat;
use rayon::prelude::*;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbResult {
    pub path: String,
    pub thumb_path: String,
}

fn thumbs_cache_dir() -> Option<PathBuf> {
    dirs::cache_dir().map(|d| d.join("ClutterCut").join("thumbs"))
}

fn thumb_filename(path: &str, modified_ms: u64) -> String {
    let mut hasher = Sha256::new();
    hasher.update(path.as_bytes());
    hasher.update(b":");
    hasher.update(modified_ms.to_le_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(24);
    for b in digest.iter().take(12) {
        hex.push_str(&format!("{b:02x}"));
    }
    format!("{hex}.jpg")
}

pub fn ensure_thumbnails(paths: Vec<String>) -> Vec<ThumbResult> {
    let Some(cache_dir) = thumbs_cache_dir() else {
        return Vec::new();
    };
    if fs::create_dir_all(&cache_dir).is_err() {
        return Vec::new();
    }

    paths
        .par_iter()
        .filter_map(|raw| {
            let src = Path::new(raw);
            let meta = fs::metadata(src).ok()?;
            // Skip tiny files (< 180 KB) — WebView2 loads them directly just as fast
            if meta.len() < 180 * 1024 || meta.len() > 40 * 1024 * 1024 {
                return None;
            }
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            let out_path = cache_dir.join(thumb_filename(raw, modified_ms));
            if !out_path.exists() {
                let img = image::open(src).ok()?;
                let resized = img.resize(340, 260, FilterType::Triangle);
                let rgb = resized.to_rgb8();
                let mut file = File::create(&out_path).ok()?;
                let mut encoder = JpegEncoder::new_with_quality(&mut file, 78);
                encoder.encode_image(&rgb).ok()?;
            }
            Some(ThumbResult {
                path: raw.clone(),
                thumb_path: out_path.to_string_lossy().to_string(),
            })
        })
        .collect()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageEditResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

fn save_image_preserving_format(img: &image::DynamicImage, path: &Path) -> Result<(), String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();

    if ext == "jpg" || ext == "jpeg" {
        let rgb = img.to_rgb8();
        let mut file =
            File::create(path).map_err(|e| format!("Не удалось открыть файл для записи: {e}"))?;
        let mut encoder = JpegEncoder::new_with_quality(&mut file, 92);
        encoder
            .encode_image(&rgb)
            .map_err(|e| format!("Ошибка сохранения JPEG: {e}"))?;
        return Ok(());
    }

    let fmt = ImageFormat::from_path(path)
        .map_err(|_| "Этот формат изображения не поддерживает сохранение".to_string())?;
    img.save_with_format(path, fmt)
        .map_err(|e| format!("Ошибка сохранения изображения: {e}"))
}

fn collect_edit_result(path: &Path, width: u32, height: u32) -> ImageEditResult {
    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_ms = meta
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    ImageEditResult {
        path: path.to_string_lossy().to_string(),
        width,
        height,
        size_bytes,
        modified_ms,
    }
}

pub fn rotate_image(path_str: &str, clockwise: bool) -> Result<ImageEditResult, String> {
    let path = Path::new(path_str);
    let img = image::open(path).map_err(|e| format!("Не удалось открыть изображение: {e}"))?;
    let rotated = if clockwise {
        img.rotate90()
    } else {
        img.rotate270()
    };
    save_image_preserving_format(&rotated, path)?;
    Ok(collect_edit_result(path, rotated.width(), rotated.height()))
}

pub fn crop_image(
    path_str: &str,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
) -> Result<ImageEditResult, String> {
    let path = Path::new(path_str);
    let img = image::open(path).map_err(|e| format!("Не удалось открыть изображение: {e}"))?;
    let img_w = img.width();
    let img_h = img.height();
    let cx = x.min(img_w.saturating_sub(1));
    let cy = y.min(img_h.saturating_sub(1));
    let cw = width.max(1).min(img_w.saturating_sub(cx));
    let ch = height.max(1).min(img_h.saturating_sub(cy));
    if cw < 4 || ch < 4 {
        return Err("Слишком маленькая область обрезки".to_string());
    }
    let cropped = img.crop_imm(cx, cy, cw, ch);
    save_image_preserving_format(&cropped, path)?;
    Ok(collect_edit_result(path, cropped.width(), cropped.height()))
}
