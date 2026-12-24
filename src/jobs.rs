use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, OnceLock};
use std::time::Instant;

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::sync::{broadcast, mpsc, Mutex, Notify, RwLock};
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::gallery::{self, GalleryItem};
use crate::mflux::{
    self, build_cli_args, build_native_command, format_shell_command, CapabilitiesPayload,
    GenerateRequest,
};

const MAX_LOG_LINES: usize = 400;
const MAX_JOB_HISTORY: usize = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobRecord {
    pub id: String,
    pub status: JobStatus,
    pub request: GenerateRequest,
    pub cli_command: String,
    pub output_filename: String,
    pub image_url: Option<String>,
    pub created_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub duration_secs: Option<f64>,
    pub step: Option<u32>,
    pub total_steps: Option<u32>,
    pub progress_pct: Option<f32>,
    pub stage: String,
    pub error: Option<String>,
    pub logs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerEvent {
    JobUpdated {
        job: JobRecord,
    },
    JobLog {
        job_id: String,
        line: String,
    },
    JobProgress {
        job_id: String,
        step: u32,
        total_steps: u32,
        pct: f32,
        stage: String,
    },
    GalleryUpdated {
        item: GalleryItem,
    },
}

struct QueuedTask {
    job_id: String,
    command_bin: PathBuf,
    args: Vec<String>,
    output_path: PathBuf,
}

#[derive(Clone)]
pub struct JobManager {
    pub config: AppConfig,
    capabilities: Arc<RwLock<CapabilitiesPayload>>,
    jobs: Arc<RwLock<HashMap<String, JobRecord>>>,
    job_order: Arc<RwLock<VecDeque<String>>>,
    cancel_signals: Arc<Mutex<HashMap<String, Arc<Notify>>>>,
    queue_tx: mpsc::UnboundedSender<QueuedTask>,
    events_tx: broadcast::Sender<ServerEvent>,
}

impl JobManager {
    pub fn new(config: AppConfig, capabilities: CapabilitiesPayload) -> Self {
        let (queue_tx, queue_rx) = mpsc::unbounded_channel();
        let (events_tx, _) = broadcast::channel(512);

        let manager = Self {
            config,
            capabilities: Arc::new(RwLock::new(capabilities)),
            jobs: Arc::new(RwLock::new(HashMap::new())),
            job_order: Arc::new(RwLock::new(VecDeque::new())),
            cancel_signals: Arc::new(Mutex::new(HashMap::new())),
            queue_tx,
            events_tx,
        };

        let worker = manager.clone();
        tokio::spawn(async move {
            worker.run_worker(queue_rx).await;
        });

        manager
    }

    pub fn subscribe(&self) -> broadcast::Receiver<ServerEvent> {
        self.events_tx.subscribe()
    }

    pub async fn get_capabilities(&self) -> CapabilitiesPayload {
        self.capabilities.read().await.clone()
    }

    pub async fn refresh_capabilities(&self) -> Result<CapabilitiesPayload> {
        let fresh = mflux::discover_capabilities(&self.config).await?;
        *self.capabilities.write().await = fresh.clone();
        Ok(fresh)
    }

    pub async fn list_jobs(&self) -> Vec<JobRecord> {
        let order = self.job_order.read().await;
        let jobs = self.jobs.read().await;
        order
            .iter()
            .rev()
            .filter_map(|id| jobs.get(id).cloned())
            .collect()
    }

    pub async fn get_job(&self, id: &str) -> Option<JobRecord> {
        self.jobs.read().await.get(id).cloned()
    }

    pub async fn active_counts(&self) -> (usize, usize) {
        let jobs = self.jobs.read().await;
        let running = jobs.values().filter(|j| j.status == JobStatus::Running).count();
        let queued = jobs.values().filter(|j| j.status == JobStatus::Queued).count();
        (running, queued)
    }

    pub async fn submit(&self, mut req: GenerateRequest) -> Result<JobRecord> {
        let caps = self.capabilities.read().await;
        let cmd_spec = caps
            .commands
            .iter()
            .find(|c| c.command == req.command)
            .cloned()
            .with_context(|| format!("unknown mflux command '{}'", req.command))?;
        drop(caps);

        let command_bin = self.config.command_bin(&cmd_spec.command);
        if !command_bin.exists() {
            bail!(
                "mflux executable not found at {}",
                command_bin.display()
            );
        }

        // Fill in a concrete random seed if none provided so users can always reproduce/remix!
        if req.seed.is_none() && mflux::option_is_usable(&cmd_spec, "--seed") {
            let random_seed = (Uuid::new_v4().as_u128() % 2_147_483_647) as i64;
            req.seed = Some(random_seed);
        }

        // Fill in default model if omitted for cleaner metadata display
        if req.model.as_deref().map(str::trim).unwrap_or("").is_empty() {
            if let Some(def) = &cmd_spec.default_model {
                req.model = Some(def.clone());
            }
        }

        gallery::ensure_output_dir(&self.config.output_dir)?;

        let id = Uuid::new_v4().to_string();
        let short_id = &id[..8];
        let now = Utc::now();
        let output_filename = format!("{}_{}.png", now.format("%Y%m%d_%H%M%S"), short_id);
        let output_path = self.config.output_dir.join(&output_filename);

        let args = build_cli_args(&cmd_spec, &req, &output_path)?;
        let cli_command = format_shell_command(&cmd_spec.command, &args);

        let record = JobRecord {
            id: id.clone(),
            status: JobStatus::Queued,
            request: req,
            cli_command,
            output_filename,
            image_url: None,
            created_at: now,
            started_at: None,
            finished_at: None,
            duration_secs: None,
            step: None,
            total_steps: None,
            progress_pct: None,
            stage: "Queued".to_string(),
            error: None,
            logs: Vec::new(),
        };

        {
            let mut jobs = self.jobs.write().await;
            let mut order = self.job_order.write().await;
            jobs.insert(id.clone(), record.clone());
            order.push_back(id.clone());
            while order.len() > MAX_JOB_HISTORY {
                if let Some(oldest) = order.pop_front() {
                    if let Some(j) = jobs.get(&oldest) {
                        if !matches!(j.status, JobStatus::Queued | JobStatus::Running) {
                            jobs.remove(&oldest);
                        } else {
                            order.push_front(oldest);
                            break;
                        }
                    }
                }
            }
        }

        let _ = self.events_tx.send(ServerEvent::JobUpdated {
            job: record.clone(),
        });

        self.queue_tx
            .send(QueuedTask {
                job_id: id,
                command_bin,
                args,
                output_path,
            })
            .map_err(|_| anyhow::anyhow!("job worker channel closed"))?;

        Ok(record)
    }

    pub async fn cancel(&self, id: &str) -> Result<Option<JobRecord>> {
        let mut notify_to_trigger = None;
        let updated = {
            let mut jobs = self.jobs.write().await;
            let Some(job) = jobs.get_mut(id) else {
                return Ok(None);
            };
            match job.status {
                JobStatus::Queued => {
                    job.status = JobStatus::Cancelled;
                    job.stage = "Cancelled".to_string();
                    job.finished_at = Some(Utc::now());
                    Some(job.clone())
                }
                JobStatus::Running => {
                    job.stage = "Cancelling...".to_string();
                    let signals = self.cancel_signals.lock().await;
                    notify_to_trigger = signals.get(id).cloned();
                    Some(job.clone())
                }
                _ => Some(job.clone()),
            }
        };

        if let Some(notify) = notify_to_trigger {
            notify.notify_one();
        }
        if let Some(ref job) = updated {
            let _ = self
                .events_tx
                .send(ServerEvent::JobUpdated { job: job.clone() });
        }
        Ok(updated)
    }

    async fn run_worker(self, mut rx: mpsc::UnboundedReceiver<QueuedTask>) {
        while let Some(task) = rx.recv().await {
            // Skip if cancelled while waiting in queue
            {
                let jobs = self.jobs.read().await;
                if let Some(job) = jobs.get(&task.job_id) {
                    if job.status == JobStatus::Cancelled {
                        continue;
                    }
                } else {
                    continue;
                }
            }

            self.execute_task(task).await;
        }
    }

    async fn execute_task(&self, task: QueuedTask) {
        let job_id = task.job_id.clone();
        let cancel_notify = Arc::new(Notify::new());
        {
            self.cancel_signals
                .lock()
                .await
                .insert(job_id.clone(), cancel_notify.clone());
        }

        let started_instant = Instant::now();
        {
            let mut jobs = self.jobs.write().await;
            if let Some(job) = jobs.get_mut(&job_id) {
                job.status = JobStatus::Running;
                job.started_at = Some(Utc::now());
                job.stage = "Starting mflux...".to_string();
                let _ = self
                    .events_tx
                    .send(ServerEvent::JobUpdated { job: job.clone() });
            }
        }

        info!(job_id = %job_id, bin = %task.command_bin.display(), "starting mflux generation");

        let mut cmd = build_native_command(&task.command_bin);
        cmd.args(&task.args)
            .current_dir(&self.config.mflux_dir)
            .env("PYTHONUNBUFFERED", "1")
            .env("TQDM_MININTERVAL", "0.1")
            .env("COLUMNS", "120")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(err) => {
                self.finish_failed(&job_id, format!("Failed to spawn mflux: {err}"), started_instant)
                    .await;
                self.cancel_signals.lock().await.remove(&job_id);
                return;
            }
        };

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let (line_tx, mut line_rx) = mpsc::unbounded_channel::<String>();

        let mut reader_handles = Vec::new();
        if let Some(out) = stdout {
            let tx = line_tx.clone();
            reader_handles.push(tokio::spawn(async move {
                stream_lines(out, tx).await;
            }));
        }
        if let Some(err) = stderr {
            let tx = line_tx.clone();
            reader_handles.push(tokio::spawn(async move {
                stream_lines(err, tx).await;
            }));
        }
        drop(line_tx);

        // Process live output lines concurrently with waiting for child exit / cancellation
        let log_manager = self.clone();
        let log_job_id = job_id.clone();
        let log_task = tokio::spawn(async move {
            while let Some(line) = line_rx.recv().await {
                log_manager.handle_output_line(&log_job_id, line).await;
            }
        });

        let mut was_cancelled = false;
        let exit_result = tokio::select! {
            status = child.wait() => Some(status),
            _ = cancel_notify.notified() => {
                was_cancelled = true;
                warn!(job_id = %job_id, "cancelling running mflux process");
                let _ = child.kill().await;
                let _ = child.wait().await;
                None
            }
        };

        for handle in reader_handles {
            let _ = handle.await;
        }
        let _ = log_task.await;
        self.cancel_signals.lock().await.remove(&job_id);

        if was_cancelled {
            let _ = std::fs::remove_file(&task.output_path);
            let mut jobs = self.jobs.write().await;
            if let Some(job) = jobs.get_mut(&job_id) {
                job.status = JobStatus::Cancelled;
                job.stage = "Cancelled".to_string();
                job.finished_at = Some(Utc::now());
                job.duration_secs = Some(started_instant.elapsed().as_secs_f64());
                let _ = self
                    .events_tx
                    .send(ServerEvent::JobUpdated { job: job.clone() });
            }
            return;
        }

        match exit_result {
            Some(Ok(status)) if status.success() => {
                if !task.output_path.exists() {
                    self.finish_failed(
                        &job_id,
                        format!(
                            "mflux exited cleanly but expected output file {} was not created",
                            task.output_path.display()
                        ),
                        started_instant,
                    )
                    .await;
                    return;
                }

                let duration = started_instant.elapsed().as_secs_f64();
                let finished_at = Utc::now();

                let gallery_item = {
                    let mut jobs = self.jobs.write().await;
                    if let Some(job) = jobs.get_mut(&job_id) {
                        job.status = JobStatus::Completed;
                        job.stage = "Completed".to_string();
                        job.finished_at = Some(finished_at);
                        job.duration_secs = Some(duration);
                        job.progress_pct = Some(100.0);
                        let url = format!("/api/images/{}", job.output_filename);
                        job.image_url = Some(url.clone());

                        let item = GalleryItem {
                            id: job.id.clone(),
                            filename: job.output_filename.clone(),
                            image_url: url,
                            created_at: finished_at,
                            duration_secs: Some(duration),
                            command: job.request.command.clone(),
                            model: job.request.model.clone(),
                            prompt: job.request.prompt.clone(),
                            negative_prompt: job.request.negative_prompt.clone(),
                            width: job.request.width,
                            height: job.request.height,
                            steps: job.request.steps,
                            guidance: job.request.guidance,
                            seed: job.request.seed,
                            quantize: job.request.quantize.clone(),
                            cli_command: job.cli_command.clone(),
                            request: Some(job.request.clone()),
                        };

                        let _ = self
                            .events_tx
                            .send(ServerEvent::JobUpdated { job: job.clone() });
                        Some(item)
                    } else {
                        None
                    }
                };

                if let Some(item) = gallery_item {
                    if let Err(err) = gallery::write_sidecar(&self.config.output_dir, &item) {
                        error!(job_id = %job_id, error = %err, "failed to save gallery sidecar");
                    }
                    let _ = self.events_tx.send(ServerEvent::GalleryUpdated { item });
                }

                info!(job_id = %job_id, duration_secs = duration, "generation completed");
            }
            Some(Ok(status)) => {
                let code = status
                    .code()
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "signal".to_string());
                self.finish_failed(
                    &job_id,
                    format!("mflux exited with status {code}. Check logs for details."),
                    started_instant,
                )
                .await;
            }
            Some(Err(err)) => {
                self.finish_failed(
                    &job_id,
                    format!("Failed waiting for mflux process: {err}"),
                    started_instant,
                )
                .await;
            }
            None => {}
        }
    }

    async fn finish_failed(&self, job_id: &str, message: String, started_instant: Instant) {
        error!(job_id = %job_id, error = %message, "generation failed");
        let mut jobs = self.jobs.write().await;
        if let Some(job) = jobs.get_mut(job_id) {
            job.status = JobStatus::Failed;
            job.stage = "Failed".to_string();
            job.error = Some(message);
            job.finished_at = Some(Utc::now());
            job.duration_secs = Some(started_instant.elapsed().as_secs_f64());
            let _ = self
                .events_tx
                .send(ServerEvent::JobUpdated { job: job.clone() });
        }
    }

    async fn handle_output_line(&self, job_id: &str, raw_line: String) {
        let cleaned = strip_ansi(&raw_line).trim().to_string();
        if cleaned.is_empty() {
            return;
        }

        let parsed_progress = parse_progress(&cleaned);
        let inferred_stage = infer_stage(&cleaned);

        {
            let mut jobs = self.jobs.write().await;
            if let Some(job) = jobs.get_mut(job_id) {
                // Avoid spamming identical consecutive tqdm lines in log history
                let is_duplicate = job.logs.last().map(|l| l == &cleaned).unwrap_or(false);
                if !is_duplicate {
                    if job.logs.len() >= MAX_LOG_LINES {
                        job.logs.remove(0);
                    }
                    job.logs.push(cleaned.clone());
                }

                if let Some((step, total, pct)) = parsed_progress {
                    job.step = Some(step);
                    job.total_steps = Some(total);
                    job.progress_pct = Some(pct);
                    job.stage = inferred_stage
                        .clone()
                        .unwrap_or_else(|| format!("Denoising {step}/{total}"));
                } else if let Some(stage) = &inferred_stage {
                    job.stage = stage.clone();
                }
            }
        }

        let _ = self.events_tx.send(ServerEvent::JobLog {
            job_id: job_id.to_string(),
            line: cleaned,
        });

        if let Some((step, total, pct)) = parsed_progress {
            let stage = inferred_stage.unwrap_or_else(|| format!("Denoising {step}/{total}"));
            let _ = self.events_tx.send(ServerEvent::JobProgress {
                job_id: job_id.to_string(),
                step,
                total_steps: total,
                pct,
                stage,
            });
        }
    }
}

/// Reads an async stream and emits lines split on EITHER `\n` or `\r` so tqdm progress bars
/// update in real time without waiting for a newline.
async fn stream_lines<R: AsyncRead + Unpin>(mut reader: R, tx: mpsc::UnboundedSender<String>) {
    let mut buf = [0u8; 2048];
    let mut current = Vec::new();
    loop {
        match reader.read(&mut buf).await {
            Ok(0) => {
                if !current.is_empty() {
                    let s = String::from_utf8_lossy(&current).to_string();
                    let _ = tx.send(s);
                }
                break;
            }
            Ok(n) => {
                for &b in &buf[..n] {
                    if b == b'\n' || b == b'\r' {
                        if !current.is_empty() {
                            let s = String::from_utf8_lossy(&current).to_string();
                            let _ = tx.send(s);
                            current.clear();
                        }
                    } else {
                        current.push(b);
                    }
                }
            }
            Err(_) => break,
        }
    }
}

fn strip_ansi(input: &str) -> String {
    static ANSI_RE: OnceLock<Regex> = OnceLock::new();
    let re = ANSI_RE.get_or_init(|| Regex::new(r"\x1b\[[0-9;?]*[a-zA-Z]").unwrap());
    re.replace_all(input, "").into_owned()
}

fn parse_progress(line: &str) -> Option<(u32, u32, f32)> {
    // Match tqdm bars like: ` 44%|████▍     | 4/9 [00:12<00:15, ...]`
    // Ignore HuggingFace byte downloads like `12.3M/1.2G` by requiring plain integer counts.
    static TQDM_RE: OnceLock<Regex> = OnceLock::new();
    let re = TQDM_RE
        .get_or_init(|| Regex::new(r"(\d{1,3})%\|[^|]*\|\s*(\d+)/(\d+)\s*\[").unwrap());
    let caps = re.captures(line)?;
    let pct: f32 = caps.get(1)?.as_str().parse().ok()?;
    let step: u32 = caps.get(2)?.as_str().parse().ok()?;
    let total: u32 = caps.get(3)?.as_str().parse().ok()?;
    if total == 0 || total > 500 {
        return None;
    }
    Some((step, total, pct.clamp(0.0, 100.0)))
}

fn infer_stage(line: &str) -> Option<String> {
    let lower = line.to_ascii_lowercase();
    if lower.contains("fetching") || lower.contains("downloading") {
        Some("Downloading model files...".to_string())
    } else if lower.contains("loading") && (lower.contains("model") || lower.contains("weight")) {
        Some("Loading model weights...".to_string())
    } else if lower.contains("encoding") && lower.contains("prompt") {
        Some("Encoding prompt...".to_string())
    } else if lower.contains("decoding") || lower.contains("vae") {
        Some("Decoding image (VAE)...".to_string())
    } else if lower.contains("saving") {
        Some("Saving output image...".to_string())
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tqdm_step_progress() {
        let line = " 44%|████▍     | 4/9 [00:12<00:15,  3.12s/it]";
        assert_eq!(parse_progress(line), Some((4, 9, 44.0)));
    }

    #[test]
    fn ignores_download_byte_progress() {
        let line = "model.safetensors:  44%|████▍| 1.2G/2.8G [00:12<00:15, 100MB/s]";
        assert_eq!(parse_progress(line), None);
    }
}
