use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::ImageFormat;
use rayon::prelude::*;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbResult {
    pub path: String,
    pub thumb_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbCacheStats {
    pub file_count: usize,
    pub total_bytes: u64,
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

#[cfg(target_os = "windows")]
fn extract_windows_shell_thumb(src: &Path, out_path: &Path) -> bool {
    use std::ffi::c_void;
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HDC, HGDIOBJ,
    };
    use windows::Win32::System::Com::{CoInitializeEx, IBindCtx, COINIT_MULTITHREADED};
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_THUMBNAILONLY,
    };

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let path_str = src.to_string_lossy();
    let factory: IShellItemImageFactory = match unsafe {
        SHCreateItemFromParsingName(&HSTRING::from(path_str.as_ref()), None::<&IBindCtx>)
    } {
        Ok(f) => f,
        Err(_) => return false,
    };

    let hbm = match unsafe {
        factory.GetImage(
            SIZE { cx: 340, cy: 260 },
            SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK,
        )
    } {
        Ok(h) => h,
        Err(_) => return false,
    };

    let mut bmp = BITMAP::default();
    let got_obj = unsafe {
        GetObjectW(
            HGDIOBJ(hbm.0),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut c_void),
        )
    };
    if got_obj == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 {
        unsafe {
            let _ = DeleteObject(HGDIOBJ(hbm.0));
        }
        return false;
    }

    let w = bmp.bmWidth as u32;
    let h = bmp.bmHeight as u32;
    let mut bmi = BITMAPINFO::default();
    bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
    bmi.bmiHeader.biWidth = bmp.bmWidth;
    bmi.bmiHeader.biHeight = -bmp.bmHeight; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB.0;

    let mut bgra = vec![0u8; (w * h * 4) as usize];
    let hdc = unsafe { CreateCompatibleDC(HDC::default()) };
    let scan_lines = unsafe {
        GetDIBits(
            hdc,
            hbm,
            0,
            h,
            Some(bgra.as_mut_ptr() as *mut c_void),
            &mut bmi,
            DIB_RGB_COLORS,
        )
    };
    unsafe {
        let _ = DeleteDC(hdc);
        let _ = DeleteObject(HGDIOBJ(hbm.0));
    }

    if scan_lines == 0 {
        return false;
    }

    // Convert BGRA -> RGB
    let mut rgb = Vec::with_capacity((w * h * 3) as usize);
    for px in bgra.chunks_exact(4) {
        rgb.push(px[2]);
        rgb.push(px[1]);
        rgb.push(px[0]);
    }

    let Some(img_buf) = image::RgbImage::from_raw(w, h, rgb) else {
        return false;
    };
    let Ok(mut file) = File::create(out_path) else {
        return false;
    };
    let mut encoder = JpegEncoder::new_with_quality(&mut file, 78);
    encoder.encode_image(&img_buf).is_ok()
}

#[cfg(not(target_os = "windows"))]
fn extract_windows_shell_thumb(_src: &Path, _out_path: &Path) -> bool {
    false
}

fn is_video_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            matches!(
                e.to_lowercase().as_str(),
                "mp4" | "webm" | "mov" | "m4v" | "mkv" | "avi"
            )
        })
        .unwrap_or(false)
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
            let is_vid = is_video_extension(src);
            if !is_vid && (meta.len() < 180 * 1024 || meta.len() > 45 * 1024 * 1024) {
                return None;
            }
            if meta.len() == 0 {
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
                if is_vid {
                    if !extract_windows_shell_thumb(src, &out_path) {
                        return None;
                    }
                } else {
                    let img = image::open(src).ok()?;
                    let resized = img.resize(340, 260, FilterType::Triangle);
                    let rgb = resized.to_rgb8();
                    let mut file = File::create(&out_path).ok()?;
                    let mut encoder = JpegEncoder::new_with_quality(&mut file, 78);
                    encoder.encode_image(&rgb).ok()?;
                }
            }
            Some(ThumbResult {
                path: raw.clone(),
                thumb_path: out_path.to_string_lossy().to_string(),
            })
        })
        .collect()
}

pub fn get_thumb_cache_stats() -> ThumbCacheStats {
    let Some(cache_dir) = thumbs_cache_dir() else {
        return ThumbCacheStats {
            file_count: 0,
            total_bytes: 0,
        };
    };
    let Ok(rd) = fs::read_dir(&cache_dir) else {
        return ThumbCacheStats {
            file_count: 0,
            total_bytes: 0,
        };
    };
    let mut file_count = 0usize;
    let mut total_bytes = 0u64;
    for entry in rd.flatten() {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                file_count += 1;
                total_bytes += meta.len();
            }
        }
    }
    ThumbCacheStats {
        file_count,
        total_bytes,
    }
}

pub fn clear_thumb_cache(max_age_days: Option<u64>) -> Result<u64, String> {
    let Some(cache_dir) = thumbs_cache_dir() else {
        return Ok(0);
    };
    if !cache_dir.exists() {
        return Ok(0);
    }
    let rd = fs::read_dir(&cache_dir).map_err(|e| e.to_string())?;
    let now = SystemTime::now();
    let max_age_secs = max_age_days.map(|d| d * 86400);
    let mut freed = 0u64;

    for entry in rd.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let should_delete = match max_age_secs {
            None => true,
            Some(limit) => meta
                .modified()
                .ok()
                .and_then(|m| now.duration_since(m).ok())
                .map(|d| d.as_secs() >= limit)
                .unwrap_or(false),
        };
        if should_delete {
            let size = meta.len();
            if fs::remove_file(entry.path()).is_ok() {
                freed += size;
            }
        }
    }

    Ok(freed)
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

fn save_image_preserving_format(
    img: &image::DynamicImage,
    path: &Path,
    jpeg_quality: u8,
) -> Result<(), String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();

    if ext == "jpg" || ext == "jpeg" {
        let rgb = img.to_rgb8();
        let mut file =
            File::create(path).map_err(|e| format!("Failed to open file for writing: {e}"))?;
        let mut encoder = JpegEncoder::new_with_quality(&mut file, jpeg_quality);
        encoder
            .encode_image(&rgb)
            .map_err(|e| format!("Failed to save JPEG: {e}"))?;
        return Ok(());
    }

    let fmt = ImageFormat::from_path(path)
        .map_err(|_| "This image format does not support saving".to_string())?;
    img.save_with_format(path, fmt)
        .map_err(|e| format!("Failed to save image: {e}"))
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
    let img = image::open(path).map_err(|e| format!("Failed to open image: {e}"))?;
    let rotated = if clockwise {
        img.rotate90()
    } else {
        img.rotate270()
    };
    save_image_preserving_format(&rotated, path, 92)?;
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
    let img = image::open(path).map_err(|e| format!("Failed to open image: {e}"))?;
    let img_w = img.width();
    let img_h = img.height();
    let cx = x.min(img_w.saturating_sub(1));
    let cy = y.min(img_h.saturating_sub(1));
    let cw = width.max(1).min(img_w.saturating_sub(cx));
    let ch = height.max(1).min(img_h.saturating_sub(cy));
    if cw < 4 || ch < 4 {
        return Err("Crop area is too small".to_string());
    }
    let cropped = img.crop_imm(cx, cy, cw, ch);
    save_image_preserving_format(&cropped, path, 92)?;
    Ok(collect_edit_result(path, cropped.width(), cropped.height()))
}

pub fn clean_image_metadata(
    path_str: &str,
    compress_web: bool,
) -> Result<ImageEditResult, String> {
    let path = Path::new(path_str);
    let img = image::open(path).map_err(|e| format!("Failed to open image: {e}"))?;
    let processed = if compress_web && (img.width() > 1920 || img.height() > 1920) {
        img.resize(1920, 1920, FilterType::Lanczos3)
    } else {
        img
    };
    let quality = if compress_web { 82 } else { 94 };
    save_image_preserving_format(&processed, path, quality)?;
    Ok(collect_edit_result(
        path,
        processed.width(),
        processed.height(),
    ))
}

pub fn copy_image_to_clipboard(path_str: &str) -> Result<(), String> {
    let path = Path::new(path_str);
    let img = image::open(path).map_err(|e| format!("Failed to open image: {e}"))?;
    let rgba = img.to_rgba8();
    let width = rgba.width() as usize;
    let height = rgba.height() as usize;
    let mut clipboard =
        arboard::Clipboard::new().map_err(|e| format!("Failed to access clipboard: {e}"))?;
    let image_data = arboard::ImageData {
        width,
        height,
        bytes: std::borrow::Cow::Owned(rgba.into_raw()),
    };
    clipboard
        .set_image(image_data)
        .map_err(|e| format!("Failed to copy image to clipboard: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::DynamicImage;

    #[test]
    fn rotate_and_crop_roundtrip() {
        let tmp = std::env::temp_dir().join(format!(
            "cluttercut_test_img_{}.png",
            std::process::id()
        ));
        let img = DynamicImage::new_rgba8(120, 80);
        img.save(&tmp).expect("save png");

        let rot = rotate_image(&tmp.to_string_lossy(), true).expect("rotate");
        assert_eq!(rot.width, 80);
        assert_eq!(rot.height, 120);

        let crp = crop_image(&tmp.to_string_lossy(), 10, 10, 40, 50).expect("crop");
        assert_eq!(crp.width, 40);
        assert_eq!(crp.height, 50);

        let clean = clean_image_metadata(&tmp.to_string_lossy(), true).expect("clean");
        assert_eq!(clean.width, 40);
        assert_eq!(clean.height, 50);

        let _ = fs::remove_file(&tmp);
    }
}
