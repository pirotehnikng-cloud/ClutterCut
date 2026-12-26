mod ocr;
mod scanner;
mod settings;

use ocr::OcrMatch;
use scanner::{
    move_files_to_folder, reveal_in_explorer, scan_folders, trash_files, FolderOption,
    MoveResult, ScanResult, TrashResult,
};
use settings::AppSettings;

#[tauri::command]
fn get_default_folders() -> Vec<FolderOption> {
    scanner::get_default_folders()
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
    paths: Vec<String>,
    include_subfolders: bool,
    include_packages: bool,
    excluded_folders: Vec<String>,
    whitelisted_paths: Vec<String>,
) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        scan_folders(
            paths,
            include_subfolders,
            include_packages,
            excluded_folders,
            whitelisted_paths,
        )
    })
    .await
    .map_err(|e| format!("Scan task failed: {e}"))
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
async fn organize_files(
    paths: Vec<String>,
    target_dir: String,
    move_mode: bool,
) -> Result<MoveResult, String> {
    tauri::async_runtime::spawn_blocking(move || move_files_to_folder(paths, &target_dir, move_mode))
        .await
        .map_err(|e| format!("Organize task failed: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_default_folders,
            load_app_settings,
            save_app_settings,
            scan_media_folders,
            detect_documents_ocr,
            send_to_trash,
            open_in_explorer,
            organize_files
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
