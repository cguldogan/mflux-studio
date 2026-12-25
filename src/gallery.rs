use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::mflux::GenerateRequest;

pub const DEFAULT_PROJECT_ID: &str = "default";
const PROJECTS_SUBDIR: &str = "projects";
const PROJECT_META_FILE: &str = "project.json";
const THUMB_MAX_DIM: u32 = 400;
const THUMB_JPEG_QUALITY: u8 = 82;
const THUMBS_SUBDIR: &str = ".thumbs";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectInfo {
    pub id: String,
    pub name: String,
    pub image_count: usize,
    pub created_at: DateTime<Utc>,
    pub is_default: bool,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GalleryItem {
    pub id: String,
    #[serde(default = "default_project_id_string")]
    pub project_id: String,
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

fn default_project_id_string() -> String {
    DEFAULT_PROJECT_ID.to_string()
}

struct ProjectBucket {
    meta: ProjectMeta,
    dir: PathBuf,
    items: Vec<GalleryItem>,
}

/// Multi-project in-memory gallery store backed by `output_dir`:
/// - `"default"` lives directly in `output_dir/` (preserving existing images seamlessly)
/// - named projects live in `output_dir/projects/<slug>/`
#[derive(Clone)]
pub struct GalleryStore {
    root_dir: PathBuf,
    buckets: Arc<RwLock<HashMap<String, ProjectBucket>>>,
}

impl GalleryStore {
    pub fn load(root_dir: PathBuf) -> Result<Self> {
        ensure_project_dirs(&root_dir)?;
        let projects_root = root_dir.join(PROJECTS_SUBDIR);
        std::fs::create_dir_all(&projects_root)?;

        let mut map = HashMap::new();

        // 1. Load default workspace at root_dir
        let default_items = scan_project_disk(DEFAULT_PROJECT_ID, &root_dir)?;
        let default_created = std::fs::metadata(&root_dir)
            .and_then(|m| m.created().or_else(|_| m.modified()))
            .map(DateTime::<Utc>::from)
            .unwrap_or_else(|_| Utc::now());
        map.insert(
            DEFAULT_PROJECT_ID.to_string(),
            ProjectBucket {
                meta: ProjectMeta {
                    id: DEFAULT_PROJECT_ID.to_string(),
                    name: "Default".to_string(),
                    created_at: default_created,
                },
                dir: root_dir.clone(),
                items: default_items,
            },
        );

        // 2. Load named projects under root_dir/projects/<slug>
        if let Ok(entries) = std::fs::read_dir(&projects_root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let Some(slug) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if slug.starts_with('.') || validate_project_id(slug).is_err() || slug == DEFAULT_PROJECT_ID {
                    continue;
                }
                let meta_path = path.join(PROJECT_META_FILE);
                let meta = std::fs::read_to_string(&meta_path)
                    .ok()
                    .and_then(|raw| serde_json::from_str::<ProjectMeta>(&raw).ok())
                    .unwrap_or_else(|| ProjectMeta {
                        id: slug.to_string(),
                        name: slug.replace('-', " "),
                        created_at: Utc::now(),
                    });
                let items = scan_project_disk(slug, &path).unwrap_or_default();
                map.insert(
                    slug.to_string(),
                    ProjectBucket {
                        meta: ProjectMeta {
                            id: slug.to_string(),
                            name: meta.name,
                            created_at: meta.created_at,
                        },
                        dir: path,
                        items,
                    },
                );
            }
        }

        Ok(Self {
            root_dir,
            buckets: Arc::new(RwLock::new(map)),
        })
    }

    pub async fn project_dir(&self, project_id: &str) -> Result<PathBuf> {
        let id = normalize_project_id(project_id)?;
        let buckets = self.buckets.read().await;
        buckets
            .get(&id)
            .map(|b| b.dir.clone())
            .with_context(|| format!("project '{id}' not found"))
    }

    pub async fn list_projects(&self) -> Vec<ProjectInfo> {
        let buckets = self.buckets.read().await;
        let mut list: Vec<ProjectInfo> = buckets
            .values()
            .map(|b| ProjectInfo {
                id: b.meta.id.clone(),
                name: b.meta.name.clone(),
                image_count: b.items.len(),
                created_at: b.meta.created_at,
                is_default: b.meta.id == DEFAULT_PROJECT_ID,
                path: b.dir.to_string_lossy().to_string(),
            })
            .collect();

        // Keep Default first, then newest projects first
        list.sort_by(|a, b| match (a.is_default, b.is_default) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => b.created_at.cmp(&a.created_at),
        });
        list
    }

    pub async fn create_project(&self, raw_name: &str) -> Result<ProjectInfo> {
        let name = raw_name.trim();
        if name.is_empty() {
            bail!("project name cannot be empty");
        }
        if name.len() > 64 {
            bail!("project name must be 64 characters or fewer");
        }

        let base_slug = slugify_name(name);
        if base_slug.is_empty() {
            bail!("project name must contain letters or numbers");
        }

        let mut buckets = self.buckets.write().await;
        let mut slug = if base_slug == DEFAULT_PROJECT_ID {
            format!("{base_slug}-2")
        } else {
            base_slug.clone()
        };
        let mut suffix = 2u32;
        while buckets.contains_key(&slug) {
            slug = format!("{base_slug}-{suffix}");
            suffix += 1;
        }

        let dir = self.root_dir.join(PROJECTS_SUBDIR).join(&slug);
        let meta = ProjectMeta {
            id: slug.clone(),
            name: name.to_string(),
            created_at: Utc::now(),
        };

        let dir_clone = dir.clone();
        let meta_clone = meta.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            ensure_project_dirs(&dir_clone)?;
            let raw = serde_json::to_string_pretty(&meta_clone)?;
            std::fs::write(dir_clone.join(PROJECT_META_FILE), raw)?;
            Ok(())
        })
        .await??;

        let info = ProjectInfo {
            id: meta.id.clone(),
            name: meta.name.clone(),
            image_count: 0,
            created_at: meta.created_at,
            is_default: false,
            path: dir.to_string_lossy().to_string(),
        };

        buckets.insert(
            slug,
            ProjectBucket {
                meta,
                dir,
                items: Vec::new(),
            },
        );
        Ok(info)
    }

    pub async fn rename_project(&self, project_id: &str, raw_name: &str) -> Result<ProjectInfo> {
        let id = normalize_project_id(project_id)?;
        if id == DEFAULT_PROJECT_ID {
            bail!("cannot rename the Default project");
        }
        let name = raw_name.trim();
        if name.is_empty() || name.len() > 64 {
            bail!("project name must be between 1 and 64 characters");
        }

        let mut buckets = self.buckets.write().await;
        let bucket = buckets
            .get_mut(&id)
            .with_context(|| format!("project '{id}' not found"))?;
        bucket.meta.name = name.to_string();

        let meta_clone = bucket.meta.clone();
        let dir_clone = bucket.dir.clone();
        let info = ProjectInfo {
            id: bucket.meta.id.clone(),
            name: bucket.meta.name.clone(),
            image_count: bucket.items.len(),
            created_at: bucket.meta.created_at,
            is_default: false,
            path: bucket.dir.to_string_lossy().to_string(),
        };
        drop(buckets);

        tokio::task::spawn_blocking(move || -> Result<()> {
            let raw = serde_json::to_string_pretty(&meta_clone)?;
            std::fs::write(dir_clone.join(PROJECT_META_FILE), raw)?;
            Ok(())
        })
        .await??;

        Ok(info)
    }

    pub async fn clear_project(&self, project_id: &str) -> Result<usize> {
        let id = normalize_project_id(project_id)?;
        let (dir, filenames) = {
            let mut buckets = self.buckets.write().await;
            let bucket = buckets
                .get_mut(&id)
                .with_context(|| format!("project '{id}' not found"))?;
            let names: Vec<String> = bucket.items.iter().map(|i| i.filename.clone()).collect();
            bucket.items.clear();
            (bucket.dir.clone(), names)
        };

        let count = filenames.len();
        tokio::task::spawn_blocking(move || {
            for filename in filenames {
                if let Ok(safe) = sanitize_filename(&filename) {
                    remove_item_files(&dir, safe);
                }
            }
        })
        .await?;

        Ok(count)
    }

    pub async fn delete_project(&self, project_id: &str) -> Result<bool> {
        let id = normalize_project_id(project_id)?;
        if id == DEFAULT_PROJECT_ID {
            bail!("cannot delete the Default project; use Clear Project instead");
        }

        let removed = {
            let mut buckets = self.buckets.write().await;
            buckets.remove(&id)
        };

        let Some(bucket) = removed else {
            return Ok(false);
        };

        let dir = bucket.dir;
        tokio::task::spawn_blocking(move || -> Result<()> {
            if dir.exists() {
                std::fs::remove_dir_all(&dir)?;
            }
            Ok(())
        })
        .await??;

        Ok(true)
    }

    pub async fn list(
        &self,
        project_id: Option<&str>,
        offset: Option<usize>,
        limit: Option<usize>,
    ) -> Result<Vec<GalleryItem>> {
        let id = normalize_project_id(project_id.unwrap_or(DEFAULT_PROJECT_ID))?;
        let buckets = self.buckets.read().await;
        let bucket = buckets
            .get(&id)
            .with_context(|| format!("project '{id}' not found"))?;
        let start = offset.unwrap_or(0).min(bucket.items.len());
        let slice = &bucket.items[start..];
        Ok(match limit {
            Some(n) => slice[..n.min(slice.len())].to_vec(),
            None => slice.to_vec(),
        })
    }

    pub async fn insert(&self, project_id: &str, mut item: GalleryItem) -> Result<GalleryItem> {
        let id = normalize_project_id(project_id)?;
        let dir = self.project_dir(&id).await?;

        item.project_id = id.clone();
        item.image_url = image_url_for(&id, &item.filename);
        item.thumb_url = thumb_url_for(&id, &item.filename);

        let dir_for_disk = dir.clone();
        let item_for_disk = item.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            write_sidecar(&dir_for_disk, &item_for_disk)?;
            let _ = ensure_thumbnail_sync(&dir_for_disk, &item_for_disk.filename);
            Ok(())
        })
        .await??;

        let mut buckets = self.buckets.write().await;
        if let Some(bucket) = buckets.get_mut(&id) {
            bucket.items.retain(|existing| existing.id != item.id);
            bucket.items.insert(0, item.clone());
        }
        Ok(item)
    }

    pub async fn delete_item(&self, project_hint: Option<&str>, item_id: &str) -> Result<Option<String>> {
        let mut buckets = self.buckets.write().await;

        let target_project = if let Some(hint) = project_hint {
            let id = normalize_project_id(hint)?;
            if buckets
                .get(&id)
                .map(|b| b.items.iter().any(|i| i.id == item_id))
                .unwrap_or(false)
            {
                Some(id)
            } else {
                None
            }
        } else {
            buckets
                .iter()
                .find(|(_, b)| b.items.iter().any(|i| i.id == item_id))
                .map(|(k, _)| k.clone())
        };

        let Some(proj_id) = target_project else {
            return Ok(None);
        };

        let (dir, filename) = {
            let bucket = buckets.get_mut(&proj_id).unwrap();
            let pos = bucket.items.iter().position(|i| i.id == item_id).unwrap();
            let removed = bucket.items.remove(pos);
            (bucket.dir.clone(), removed.filename)
        };
        drop(buckets);

        tokio::task::spawn_blocking(move || -> Result<()> {
            let safe = sanitize_filename(&filename)?;
            remove_item_files(&dir, safe);
            Ok(())
        })
        .await??;

        Ok(Some(proj_id))
    }

    pub async fn move_item(
        &self,
        item_id: &str,
        from_project_hint: Option<&str>,
        target_project_raw: &str,
    ) -> Result<GalleryItem> {
        let target_id = normalize_project_id(target_project_raw)?;

        let (src_id, src_dir, dst_dir, mut item) = {
            let buckets = self.buckets.read().await;
            let dst_bucket = buckets
                .get(&target_id)
                .with_context(|| format!("target project '{target_id}' not found"))?;

            let src_id = if let Some(hint) = from_project_hint {
                normalize_project_id(hint)?
            } else {
                buckets
                    .iter()
                    .find(|(_, b)| b.items.iter().any(|i| i.id == item_id))
                    .map(|(k, _)| k.clone())
                    .with_context(|| format!("gallery item '{item_id}' not found"))?
            };

            if src_id == target_id {
                let existing = buckets
                    .get(&src_id)
                    .and_then(|b| b.items.iter().find(|i| i.id == item_id))
                    .cloned()
                    .with_context(|| format!("gallery item '{item_id}' not found"))?;
                return Ok(existing);
            }

            let src_bucket = buckets
                .get(&src_id)
                .with_context(|| format!("source project '{src_id}' not found"))?;
            let item = src_bucket
                .items
                .iter()
                .find(|i| i.id == item_id)
                .cloned()
                .with_context(|| format!("gallery item '{item_id}' not found"))?;

            (src_id, src_bucket.dir.clone(), dst_bucket.dir.clone(), item)
        };

        let safe_name = sanitize_filename(&item.filename)?.to_string();
        item.project_id = target_id.clone();
        item.image_url = image_url_for(&target_id, &safe_name);
        item.thumb_url = thumb_url_for(&target_id, &safe_name);
        if let Some(ref mut req) = item.request {
            req.project_id = Some(target_id.clone());
        }

        let item_for_disk = item.clone();
        let safe_clone = safe_name.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            ensure_project_dirs(&dst_dir)?;
            let src_img = src_dir.join(&safe_clone);
            let dst_img = dst_dir.join(&safe_clone);
            move_file_safe(&src_img, &dst_img)?;

            let src_thumb = thumb_path_for(&src_dir, &safe_clone);
            let dst_thumb = thumb_path_for(&dst_dir, &safe_clone);
            if src_thumb.exists() {
                let _ = move_file_safe(&src_thumb, &dst_thumb);
            } else {
                let _ = ensure_thumbnail_sync(&dst_dir, &safe_clone);
            }

            let src_sidecar = sidecar_path_for(&src_img);
            if src_sidecar.exists() {
                let _ = std::fs::remove_file(&src_sidecar);
            }
            write_sidecar(&dst_dir, &item_for_disk)?;
            Ok(())
        })
        .await??;

        let mut buckets = self.buckets.write().await;
        if let Some(src_bucket) = buckets.get_mut(&src_id) {
            src_bucket.items.retain(|i| i.id != item_id);
        }
        if let Some(dst_bucket) = buckets.get_mut(&target_id) {
            dst_bucket.items.retain(|i| i.id != item_id);
            dst_bucket.items.push(item.clone());
            dst_bucket.items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        }

        Ok(item)
    }

    pub async fn read_image(&self, project_id: &str, filename: &str) -> Result<(PathBuf, Vec<u8>)> {
        let safe_name = sanitize_filename(filename)?;
        let dir = self.project_dir(project_id).await?;
        let path = dir.join(safe_name);
        let bytes = tokio::fs::read(&path).await?;
        Ok((path, bytes))
    }

    pub async fn get_or_create_thumbnail(&self, project_id: &str, filename: &str) -> Result<Vec<u8>> {
        let safe_name = sanitize_filename(filename)?.to_string();
        let dir = self.project_dir(project_id).await?;
        let thumb_path = thumb_path_for(&dir, &safe_name);

        if let Ok(bytes) = tokio::fs::read(&thumb_path).await {
            return Ok(bytes);
        }

        let generated_path = tokio::task::spawn_blocking(move || {
            ensure_thumbnail_sync(&dir, &safe_name)
        })
        .await??;

        let bytes = tokio::fs::read(&generated_path).await?;
        Ok(bytes)
    }
}

pub fn image_url_for(project_id: &str, filename: &str) -> String {
    format!("/api/images/{project_id}/{filename}")
}

pub fn thumb_url_for(project_id: &str, filename: &str) -> String {
    format!("/api/thumbs/{project_id}/{filename}")
}

pub fn validate_project_id(id: &str) -> Result<&str> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        bail!("invalid project id '{id}'");
    }
    Ok(id)
}

pub fn normalize_project_id(raw: &str) -> Result<String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return Ok(DEFAULT_PROJECT_ID.to_string());
    }
    validate_project_id(&trimmed)?;
    Ok(trimmed)
}

fn slugify_name(name: &str) -> String {
    let mut slug = String::new();
    let mut prev_dash = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }
    slug.trim_matches('-').chars().take(48).collect()
}

fn move_file_safe(src: &Path, dst: &Path) -> Result<()> {
    if std::fs::rename(src, dst).is_err() {
        std::fs::copy(src, dst)?;
        std::fs::remove_file(src)?;
    }
    Ok(())
}

fn remove_item_files(dir: &Path, safe_name: &str) {
    let image_path = dir.join(safe_name);
    let sidecar = sidecar_path_for(&image_path);
    let thumb = thumb_path_for(dir, safe_name);

    if image_path.exists() {
        let _ = std::fs::remove_file(&image_path);
    }
    if sidecar.exists() {
        let _ = std::fs::remove_file(&sidecar);
    }
    if thumb.exists() {
        let _ = std::fs::remove_file(&thumb);
    }
}

pub fn ensure_project_dirs(dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dir)
        .with_context(|| format!("failed to create directory {}", dir.display()))?;
    std::fs::create_dir_all(dir.join(THUMBS_SUBDIR))
        .with_context(|| format!("failed to create thumbs directory under {}", dir.display()))
}

pub fn sidecar_path_for(image_path: &Path) -> PathBuf {
    let mut name = image_path
        .file_stem()
        .unwrap_or_default()
        .to_os_string();
    name.push(".studio.json");
    image_path.with_file_name(name)
}

pub fn thumb_path_for(project_dir: &Path, filename: &str) -> PathBuf {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    project_dir.join(THUMBS_SUBDIR).join(format!("{stem}.jpg"))
}

pub fn ensure_thumbnail_sync(project_dir: &Path, filename: &str) -> Result<PathBuf> {
    let safe_name = sanitize_filename(filename)?;
    let thumb_path = thumb_path_for(project_dir, safe_name);
    if thumb_path.exists() {
        return Ok(thumb_path);
    }

    let source_path = project_dir.join(safe_name);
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

pub fn write_sidecar(project_dir: &Path, item: &GalleryItem) -> Result<()> {
    let image_path = project_dir.join(&item.filename);
    let sidecar = sidecar_path_for(&image_path);
    let data = serde_json::to_string_pretty(item)?;
    std::fs::write(&sidecar, data)
        .with_context(|| format!("failed to write metadata sidecar {}", sidecar.display()))
}

fn scan_project_disk(project_id: &str, project_dir: &Path) -> Result<Vec<GalleryItem>> {
    if !project_dir.exists() {
        return Ok(Vec::new());
    }

    let mut items = Vec::new();
    let entries = std::fs::read_dir(project_dir)
        .with_context(|| format!("failed to read directory {}", project_dir.display()))?;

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
                    item.project_id = project_id.to_string();
                    item.filename = filename.clone();
                    item.image_url = image_url_for(project_id, &filename);
                    item.thumb_url = thumb_url_for(project_id, &filename);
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
            project_id: project_id.to_string(),
            filename: filename.clone(),
            image_url: image_url_for(project_id, &filename),
            thumb_url: thumb_url_for(project_id, &filename),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugifies_project_names_safely() {
        assert_eq!(slugify_name("Product Shots 2026!"), "product-shots-2026");
        assert_eq!(slugify_name("  Brand / Hero  "), "brand-hero");
        assert!(validate_project_id("../etc").is_err());
        assert!(validate_project_id("product-shots").is_ok());
    }
}
