use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::mflux::GenerateRequest;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GalleryItem {
    pub id: String,
    pub filename: String,
    pub image_url: String,
    pub created_at: DateTime<Utc>,
    pub duration_secs: Option<f64>,
    pub command: String,
    pub model: Option<String>,
    pub prompt: String,
    #[serde(default)]
    pub negative_prompt: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub steps: Option<u32>,
    pub guidance: Option<f64>,
    pub seed: Option<i64>,
    pub quantize: Option<String>,
    pub cli_command: String,
    #[serde(default)]
    pub request: Option<GenerateRequest>,
}

pub fn ensure_output_dir(output_dir: &Path) -> Result<()> {
    std::fs::create_dir_all(output_dir)
        .with_context(|| format!("failed to create output directory {}", output_dir.display()))
}

pub fn sidecar_path_for(image_path: &Path) -> PathBuf {
    let mut name = image_path
        .file_stem()
        .unwrap_or_default()
        .to_os_string();
    name.push(".studio.json");
    image_path.with_file_name(name)
}

pub fn write_sidecar(output_dir: &Path, item: &GalleryItem) -> Result<()> {
    let image_path = output_dir.join(&item.filename);
    let sidecar = sidecar_path_for(&image_path);
    let data = serde_json::to_string_pretty(item)?;
    std::fs::write(&sidecar, data)
        .with_context(|| format!("failed to write metadata sidecar {}", sidecar.display()))
}

pub fn list_gallery(output_dir: &Path) -> Result<Vec<GalleryItem>> {
    if !output_dir.exists() {
        return Ok(Vec::new());
    }

    let mut items = Vec::new();
    let entries = std::fs::read_dir(output_dir)
        .with_context(|| format!("failed to read output directory {}", output_dir.display()))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
            continue;
        };
        if !matches!(ext.to_ascii_lowercase().as_str(), "png" | "jpg" | "jpeg" | "webp") {
            continue;
        }

        let Some(filename) = path.file_name().and_then(|n| n.to_str()).map(str::to_string) else {
            continue;
        };
        let sidecar = sidecar_path_for(&path);
        if sidecar.exists() {
            if let Ok(raw) = std::fs::read_to_string(&sidecar) {
                if let Ok(mut item) = serde_json::from_str::<GalleryItem>(&raw) {
                    item.filename = filename.clone();
                    item.image_url = format!("/api/images/{filename}");
                    items.push(item);
                    continue;
                }
            }
        }

        // Fallback for standalone images without a sidecar
        let created_at = entry
            .metadata()
            .and_then(|m| m.modified())
            .map(DateTime::<Utc>::from)
            .unwrap_or_else(|_| Utc::now());
        let id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&filename)
            .to_string();

        items.push(GalleryItem {
            id,
            filename: filename.clone(),
            image_url: format!("/api/images/{filename}"),
            created_at,
            duration_secs: None,
            command: "unknown".to_string(),
            model: None,
            prompt: filename,
            negative_prompt: None,
            width: None,
            height: None,
            steps: None,
            guidance: None,
            seed: None,
            quantize: None,
            cli_command: String::new(),
            request: None,
        });
    }

    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

pub fn sanitize_filename(filename: &str) -> Result<&str> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
        || filename.starts_with('.')
    {
        bail!("invalid filename");
    }
    Ok(filename)
}

pub fn delete_gallery_item(output_dir: &Path, id: &str) -> Result<bool> {
    let items = list_gallery(output_dir)?;
    let Some(item) = items.into_iter().find(|i| i.id == id) else {
        return Ok(false);
    };
    let safe_name = sanitize_filename(&item.filename)?;
    let image_path = output_dir.join(safe_name);
    let sidecar = sidecar_path_for(&image_path);

    if image_path.exists() {
        let _ = std::fs::remove_file(&image_path);
    }
    if sidecar.exists() {
        let _ = std::fs::remove_file(&sidecar);
    }
    Ok(true)
}
