use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::mflux::GenerateRequest;

const THUMB_MAX_DIM: u32 = 400;
const THUMB_JPEG_QUALITY: u8 = 82;
const THUMBS_SUBDIR: &str = ".thumbs";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GalleryItem {
    pub id: String,
    pub filename: String,
    pub image_url: String,
    #[serde(default)]
    pub thumb_url: String,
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

/// In-memory cached gallery index backed by `output_dir`, avoiding synchronous directory
/// scans on every `GET /api/gallery` request.
#[derive(Clone)]
pub struct GalleryStore {
    output_dir: PathBuf,
    items: Arc<RwLock<Vec<GalleryItem>>>,
}

impl GalleryStore {
    pub fn load(output_dir: PathBuf) -> Result<Self> {
        ensure_output_dir(&output_dir)?;
        let items = scan_gallery_disk(&output_dir)?;
        Ok(Self {
            output_dir,
            items: Arc::new(RwLock::new(items)),
        })
    }

    pub fn output_dir(&self) -> &Path {
        &self.output_dir
    }

    pub async fn list(&self, offset: Option<usize>, limit: Option<usize>) -> Vec<GalleryItem> {
        let items = self.items.read().await;
        let start = offset.unwrap_or(0).min(items.len());
        let slice = &items[start..];
        match limit {
            Some(n) => slice[..n.min(slice.len())].to_vec(),
            None => slice.to_vec(),
        }
    }

    pub async fn insert(&self, mut item: GalleryItem) -> Result<GalleryItem> {
        item.image_url = format!("/api/images/{}", item.filename);
        item.thumb_url = format!("/api/thumbs/{}", item.filename);

        let output_dir = self.output_dir.clone();
        let item_for_disk = item.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            write_sidecar(&output_dir, &item_for_disk)?;
            // Pre-generate lightweight JPEG thumbnail so gallery loads ~40x faster
            let _ = ensure_thumbnail_sync(&output_dir, &item_for_disk.filename);
            Ok(())
        })
        .await??;

        let mut items = self.items.write().await;
        items.retain(|existing| existing.id != item.id);
        items.insert(0, item.clone());
        Ok(item)
    }

    pub async fn delete(&self, id: &str) -> Result<bool> {
        let removed_item = {
            let mut items = self.items.write().await;
            if let Some(pos) = items.iter().position(|i| i.id == id) {
                Some(items.remove(pos))
            } else {
                None
            }
        };

        let Some(item) = removed_item else {
            return Ok(false);
        };

        let output_dir = self.output_dir.clone();
        let filename = item.filename;
        tokio::task::spawn_blocking(move || -> Result<()> {
            let safe_name = sanitize_filename(&filename)?;
            let image_path = output_dir.join(safe_name);
            let sidecar = sidecar_path_for(&image_path);
            let thumb = thumb_path_for(&output_dir, safe_name);

            if image_path.exists() {
                let _ = std::fs::remove_file(&image_path);
            }
            if sidecar.exists() {
                let _ = std::fs::remove_file(&sidecar);
            }
            if thumb.exists() {
                let _ = std::fs::remove_file(&thumb);
            }
            Ok(())
        })
        .await??;

        Ok(true)
    }

    /// Returns JPEG thumbnail bytes for `filename`, generating and caching it on first access.
    pub async fn get_or_create_thumbnail(&self, filename: &str) -> Result<Vec<u8>> {
        let safe_name = sanitize_filename(filename)?.to_string();
        let thumb_path = thumb_path_for(&self.output_dir, &safe_name);

        if let Ok(bytes) = tokio::fs::read(&thumb_path).await {
            return Ok(bytes);
        }

        let output_dir = self.output_dir.clone();
        let generated_path = tokio::task::spawn_blocking(move || {
            ensure_thumbnail_sync(&output_dir, &safe_name)
        })
        .await??;

        let bytes = tokio::fs::read(&generated_path).await?;
        Ok(bytes)
    }
}

pub fn ensure_output_dir(output_dir: &Path) -> Result<()> {
    std::fs::create_dir_all(output_dir)
        .with_context(|| format!("failed to create output directory {}", output_dir.display()))?;
    std::fs::create_dir_all(output_dir.join(THUMBS_SUBDIR))
        .with_context(|| format!("failed to create thumbs directory under {}", output_dir.display()))
}

pub fn sidecar_path_for(image_path: &Path) -> PathBuf {
    let mut name = image_path
        .file_stem()
        .unwrap_or_default()
        .to_os_string();
    name.push(".studio.json");
    image_path.with_file_name(name)
}

pub fn thumb_path_for(output_dir: &Path, filename: &str) -> PathBuf {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    output_dir.join(THUMBS_SUBDIR).join(format!("{stem}.jpg"))
}

pub fn ensure_thumbnail_sync(output_dir: &Path, filename: &str) -> Result<PathBuf> {
    let safe_name = sanitize_filename(filename)?;
    let thumb_path = thumb_path_for(output_dir, safe_name);
    if thumb_path.exists() {
        return Ok(thumb_path);
    }

    let source_path = output_dir.join(safe_name);
    if !source_path.exists() {
        bail!("source image not found");
    }

    if let Some(parent) = thumb_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let img = image::open(&source_path)
        .with_context(|| format!("failed to decode image {}", source_path.display()))?;
    let resized = img
        .resize(THUMB_MAX_DIM, THUMB_MAX_DIM, FilterType::Triangle)
        .to_rgb8();

    let tmp_path = thumb_path.with_extension("jpg.tmp");
    {
        let mut out = std::fs::File::create(&tmp_path)?;
        let mut encoder = JpegEncoder::new_with_quality(&mut out, THUMB_JPEG_QUALITY);
        encoder.encode_image(&resized)?;
    }
    std::fs::rename(&tmp_path, &thumb_path)?;
    Ok(thumb_path)
}

pub fn write_sidecar(output_dir: &Path, item: &GalleryItem) -> Result<()> {
    let image_path = output_dir.join(&item.filename);
    let sidecar = sidecar_path_for(&image_path);
    let data = serde_json::to_string_pretty(item)?;
    std::fs::write(&sidecar, data)
        .with_context(|| format!("failed to write metadata sidecar {}", sidecar.display()))
}

fn scan_gallery_disk(output_dir: &Path) -> Result<Vec<GalleryItem>> {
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
                    item.thumb_url = format!("/api/thumbs/{filename}");
                    items.push(item);
                    continue;
                }
            }
        }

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
            thumb_url: format!("/api/thumbs/{filename}"),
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
