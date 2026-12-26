use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickFolder {
    pub id: String,
    pub label: String,
    pub path: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub selected_folders: Vec<String>,
    pub custom_folders: Vec<String>,
    pub excluded_folders: Vec<String>,
    pub whitelisted_paths: Vec<String>,
    pub quick_folders: Vec<QuickFolder>,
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
            quick_folders: Vec::new(),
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

pub fn get_suggested_quick_folders() -> Vec<QuickFolder> {
    let pics = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let docs = dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));

    vec![
        QuickFolder {
            id: "preset-memes".to_string(),
            label: "Мемы".to_string(),
            path: pics.join("ClutterCut").join("Мемы").to_string_lossy().to_string(),
            color: "amber".to_string(),
        },
        QuickFolder {
            id: "preset-docs".to_string(),
            label: "Чеки и документы".to_string(),
            path: docs
                .join("ClutterCut")
                .join("Чеки и документы")
                .to_string_lossy()
                .to_string(),
            color: "teal".to_string(),
        },
        QuickFolder {
            id: "preset-work".to_string(),
            label: "Работа".to_string(),
            path: docs.join("ClutterCut").join("Работа").to_string_lossy().to_string(),
            color: "sky".to_string(),
        },
        QuickFolder {
            id: "preset-personal".to_string(),
            label: "Личные фото".to_string(),
            path: pics
                .join("ClutterCut")
                .join("Личные фото")
                .to_string_lossy()
                .to_string(),
            color: "rose".to_string(),
        },
    ]
}

pub fn create_folder_at(parent_dir: &str, folder_name: &str) -> Result<String, String> {
    let trimmed_name = folder_name.trim();
    if trimmed_name.is_empty() {
        return Err("Имя папки не может быть пустым".to_string());
    }
    if trimmed_name.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|']) {
        return Err("Имя папки содержит недопустимые символы".to_string());
    }
    let full = if parent_dir.trim().is_empty() {
        PathBuf::from(trimmed_name)
    } else {
        PathBuf::from(parent_dir.trim()).join(trimmed_name)
    };
    fs::create_dir_all(&full).map_err(|e| format!("Не удалось создать папку: {e}"))?;
    Ok(full.to_string_lossy().to_string())
}
