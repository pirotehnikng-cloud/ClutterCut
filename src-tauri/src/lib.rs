mod ocr;
mod scanner;
mod settings;
mod thumbs;

use ocr::OcrMatch;
use scanner::{
    auto_organize_files, batch_rename_files, find_empty_folders, install_app_update,
    list_zip_contents, move_files_detailed, move_files_to_folder, open_file_default,
    open_recycle_bin, read_text_preview, rename_single_file, restore_moved_files,
    reveal_in_explorer, scan_folders, trash_files, AutoOrganizeInput, BatchRenameInput,
    BatchRenameResult, DetailedMoveResult, FolderOption, MoveEntry, MoveResult, RenameEntry,
    ScanResult, TrashResult, ZipPreviewResult,
};
use settings::{AppSettings, QuickFolder};
use tauri::{
    menu::{MenuBuilder, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};
use thumbs::{
    clean_image_metadata, clear_thumb_cache, copy_image_to_clipboard, crop_image,
    ensure_thumbnails, get_thumb_cache_stats, rotate_image, ImageEditResult, ThumbCacheStats,
    ThumbResult,
};

#[tauri::command]
fn get_default_folders() -> Vec<FolderOption> {
    scanner::get_default_folders()
}

#[tauri::command]
fn get_suggested_quick_folders(lang: String) -> Vec<QuickFolder> {
    settings::get_suggested_quick_folders(&lang)
}

#[tauri::command]
fn create_folder_at(parent_dir: String, folder_name: String) -> Result<String, String> {
    settings::create_folder_at(&parent_dir, &folder_name)
}

#[tauri::command]
fn load_app_settings() -> AppSettings {
    settings::load_settings()
}

#[tauri::command]
fn save_app_settings(app_settings: AppSettings) -> Result<(), String> {
    settings::save_settings(&app_settings)
}

#[tauri::command]
async fn scan_media_folders(
    app: tauri::AppHandle,
    paths: Vec<String>,
    include_subfolders: bool,
    include_packages: bool,
    include_docs: bool,
    excluded_folders: Vec<String>,
    whitelisted_paths: Vec<String>,
) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        scan_folders(
            Some(&app),
            paths,
            include_subfolders,
            include_packages,
            include_docs,
            excluded_folders,
            whitelisted_paths,
        )
    })
    .await
    .map_err(|e| format!("Scan task failed: {e}"))
}

#[tauri::command]
async fn inspect_zip_archive(path: String) -> Result<ZipPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || list_zip_contents(&path))
        .await
        .map_err(|e| format!("ZIP inspection failed: {e}"))?
}

#[tauri::command]
async fn preview_text_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_text_preview(&path))
        .await
        .map_err(|e| format!("Text preview failed: {e}"))?
}

#[tauri::command]
async fn copy_image_clipboard(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || copy_image_to_clipboard(&path))
        .await
        .map_err(|e| format!("Clipboard task failed: {e}"))?
}

#[tauri::command]
fn get_autostart_enabled() -> bool {
    settings::get_windows_autostart()
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
    settings::set_windows_autostart(enabled)
}

#[tauri::command]
async fn generate_thumbnails(paths: Vec<String>) -> Result<Vec<ThumbResult>, String> {
    tauri::async_runtime::spawn_blocking(move || ensure_thumbnails(paths))
        .await
        .map_err(|e| format!("Thumbnails task failed: {e}"))
}

#[tauri::command]
fn thumb_cache_stats() -> ThumbCacheStats {
    get_thumb_cache_stats()
}

#[tauri::command]
fn prune_thumb_cache(max_age_days: Option<u64>) -> Result<u64, String> {
    clear_thumb_cache(max_age_days)
}

#[tauri::command]
async fn detect_documents_ocr(paths: Vec<String>) -> Result<Vec<OcrMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || ocr::detect_documents(paths))
        .await
        .map_err(|e| format!("OCR task failed: {e}"))
}

#[tauri::command]
async fn send_to_trash(paths: Vec<String>) -> Result<TrashResult, String> {
    tauri::async_runtime::spawn_blocking(move || trash_files(paths))
        .await
        .map_err(|e| format!("Trash task failed: {e}"))
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    reveal_in_explorer(&path)
}

#[tauri::command]
fn open_with_default_app(path: String) -> Result<(), String> {
    open_file_default(&path)
}

#[tauri::command]
fn open_system_recycle_bin() -> Result<(), String> {
    open_recycle_bin()
}

#[tauri::command]
async fn organize_files(
    paths: Vec<String>,
    target_dir: String,
    move_mode: bool,
) -> Result<MoveResult, String> {
    tauri::async_runtime::spawn_blocking(move || move_files_to_folder(paths, &target_dir, move_mode))
        .await
        .map_err(|e| format!("Organize task failed: {e}"))
}

#[tauri::command]
async fn move_files_to_target(
    paths: Vec<String>,
    target_dir: String,
) -> Result<DetailedMoveResult, String> {
    tauri::async_runtime::spawn_blocking(move || move_files_detailed(paths, &target_dir))
        .await
        .map_err(|e| format!("Move task failed: {e}"))
}

#[tauri::command]
async fn undo_moved_files(entries: Vec<MoveEntry>) -> Result<DetailedMoveResult, String> {
    tauri::async_runtime::spawn_blocking(move || restore_moved_files(entries))
        .await
        .map_err(|e| format!("Undo move task failed: {e}"))
}

#[tauri::command]
async fn rename_file(old_path: String, new_name: String) -> Result<RenameEntry, String> {
    tauri::async_runtime::spawn_blocking(move || rename_single_file(&old_path, &new_name))
        .await
        .map_err(|e| format!("Rename task failed: {e}"))?
}

#[tauri::command]
async fn batch_rename(entries: Vec<BatchRenameInput>) -> Result<BatchRenameResult, String> {
    tauri::async_runtime::spawn_blocking(move || batch_rename_files(entries))
        .await
        .map_err(|e| format!("Batch rename task failed: {e}"))
}

#[tauri::command]
async fn auto_organize(
    inputs: Vec<AutoOrganizeInput>,
    target_root: String,
    mode: String,
    lang: String,
) -> Result<DetailedMoveResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        auto_organize_files(inputs, &target_root, &mode, &lang)
    })
    .await
    .map_err(|e| format!("Auto-organize task failed: {e}"))
}

#[tauri::command]
async fn rotate_image_90(path: String, clockwise: bool) -> Result<ImageEditResult, String> {
    tauri::async_runtime::spawn_blocking(move || rotate_image(&path, clockwise))
        .await
        .map_err(|e| format!("Rotate task failed: {e}"))?
}

#[tauri::command]
async fn crop_image_area(
    path: String,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
) -> Result<ImageEditResult, String> {
    tauri::async_runtime::spawn_blocking(move || crop_image(&path, x, y, width, height))
        .await
        .map_err(|e| format!("Crop task failed: {e}"))?
}

#[tauri::command]
async fn strip_exif_image(path: String, compress_web: bool) -> Result<ImageEditResult, String> {
    tauri::async_runtime::spawn_blocking(move || clean_image_metadata(&path, compress_web))
        .await
        .map_err(|e| format!("Metadata clean task failed: {e}"))?
}

#[tauri::command]
async fn scan_empty_folders(
    paths: Vec<String>,
    excluded_folders: Vec<String>,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || find_empty_folders(paths, excluded_folders))
        .await
        .map_err(|e| format!("Empty folders scan failed: {e}"))
}

#[tauri::command]
async fn trigger_app_update(
    app: tauri::AppHandle,
    download_url: String,
    asset_name: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        install_app_update(&app, &download_url, &asset_name)
    })
    .await
    .map_err(|e| format!("Update task failed: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let show_i = MenuItem::with_id(app, "show", "Open ClutterCut", true, None::<&str>)?;
            let scan_i = MenuItem::with_id(app, "scan", "Quick Scan", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

            let menu = MenuBuilder::new(app)
                .item(&show_i)
                .item(&scan_i)
                .separator()
                .item(&quit_i)
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("cluttercut-tray")
                .menu(&menu)
                .tooltip("ClutterCut")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "scan" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("tray-quick-scan", ());
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            if std::env::args().any(|a| a == "--minimized") {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if settings::load_settings().minimize_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_default_folders,
            get_suggested_quick_folders,
            create_folder_at,
            load_app_settings,
            save_app_settings,
            scan_media_folders,
            generate_thumbnails,
            thumb_cache_stats,
            prune_thumb_cache,
            detect_documents_ocr,
            send_to_trash,
            open_in_explorer,
            open_with_default_app,
            open_system_recycle_bin,
            organize_files,
            move_files_to_target,
            undo_moved_files,
            rename_file,
            batch_rename,
            auto_organize,
            rotate_image_90,
            crop_image_area,
            strip_exif_image,
            scan_empty_folders,
            trigger_app_update,
            inspect_zip_archive,
            preview_text_file,
            copy_image_clipboard,
            get_autostart_enabled,
            set_autostart_enabled
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
