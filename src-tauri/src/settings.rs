use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub selected_folders: Vec<String>,
    pub custom_folders: Vec<String>,
    pub excluded_folders: Vec<String>,
    pub whitelisted_paths: Vec<String>,
    pub include_subfolders: bool,
    pub include_packages: bool,
    pub enable_ocr: bool,
    pub sort_key: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            selected_folders: Vec::new(),
            custom_folders: Vec::new(),
            excluded_folders: Vec::new(),
            whitelisted_paths: Vec::new(),
            include_subfolders: true,
            include_packages: true,
            enable_ocr: true,
            sort_key: "newest".to_string(),
        }
    }
}

fn settings_path() -> Option<PathBuf> {
    dirs::config_dir().map(|dir| dir.join("ClutterCut").join("settings.json"))
}

pub fn load_settings() -> AppSettings {
    let Some(path) = settings_path() else {
        return AppSettings::default();
    };
    let Ok(raw) = fs::read_to_string(&path) else {
        return AppSettings::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let Some(path) = settings_path() else {
        return Err("Не удалось определить папку конфигурации".to_string());
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Ошибка создания папки настроек: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Ошибка сериализации настроек: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Ошибка записи настроек: {e}"))
}
