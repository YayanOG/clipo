use crate::binaries::BinaryManager;
use crate::db::Database;
use crate::extractor::{
    build_ytdlp_args_with_settings, build_ytdlp_youtube_403_fallback_args,
    extract_progress_filename, is_auxiliary_download_filename, is_youtube_url,
    parse_after_move_line, parse_progress_line, request_targets_youtube_premium, tokenize_args,
};
use crate::models::{
    DownloadMode, EnqueueRequest, HistoryItem, QueueItem, QueueProgressEvent, QueueStatus,
};
use crate::process_util::{configure_tokio_command_no_window, kill_process_tree};
use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use regex::Regex;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::sync::{broadcast, mpsc, Notify};
use uuid::Uuid;

const MAX_LOG_TAIL_LINES: usize = 160;
const DB_PROGRESS_THROTTLE: Duration = Duration::from_millis(350);

/// Reads lines from a subprocess pipe splitting on `\n`, `\r`, or `\r\n`.
/// Prevents deadlocks on progress lines emitted with carriage returns (ffmpeg/aria2c).
pub async fn read_stream_lines<R: AsyncRead + Unpin>(mut reader: R, tx: mpsc::Sender<String>) {
    let mut chunk = [0u8; 4096];
    let mut buf: Vec<u8> = Vec::with_capacity(512);
    let mut prev_cr = false;

    loop {
        match reader.read(&mut chunk).await {
            Ok(0) => break,
            Ok(n) => {
                for &byte in &chunk[..n] {
                    if byte == b'\r' {
                        let line = String::from_utf8_lossy(&buf).into_owned();
                        buf.clear();
                        prev_cr = true;
                        if !line.is_empty() && tx.send(line).await.is_err() {
                            return;
                        }
                    } else if byte == b'\n' {
                        if prev_cr && buf.is_empty() {
                            prev_cr = false;
                            continue;
                        }
                        prev_cr = false;
                        let line = String::from_utf8_lossy(&buf).into_owned();
                        buf.clear();
                        if !line.is_empty() && tx.send(line).await.is_err() {
                            return;
                        }
                    } else {
                        prev_cr = false;
                        buf.push(byte);
                    }
                }
            }
            Err(_) => break,
        }
    }

    if !buf.is_empty() {
        let line = String::from_utf8_lossy(&buf).into_owned();
        if !line.is_empty() {
            let _ = tx.send(line).await;
        }
    }
}

pub struct QueueEngine {
    db: Database,
    binaries: Arc<BinaryManager>,
    progress_tx: broadcast::Sender<QueueProgressEvent>,
    max_concurrent: AtomicUsize,
    active_count: AtomicUsize,
    dispatcher_started: AtomicBool,
    notify: Arc<Notify>,
    active_pids: Mutex<HashMap<String, u32>>,
    cancel_flags: Mutex<HashMap<String, QueueStatus>>,
    resume_set: Mutex<HashSet<String>>,
}

struct ActiveGuard {
    engine: Arc<QueueEngine>,
    id: String,
}

impl Drop for ActiveGuard {
    fn drop(&mut self) {
        if let Ok(mut pids) = self.engine.active_pids.lock() {
            pids.remove(&self.id);
        }
        self.engine.active_count.fetch_sub(1, Ordering::SeqCst);
        self.engine.notify.notify_one();
    }
}

impl QueueEngine {
    pub fn new(
        db: Database,
        binaries: Arc<BinaryManager>,
        progress_tx: broadcast::Sender<QueueProgressEvent>,
    ) -> Arc<Self> {
        let _ = db.mark_running_as_paused();
        let max_concurrent = db
            .get_settings()
            .map(|s| s.max_concurrent.max(1))
            .unwrap_or(3);

        Arc::new(Self {
            db,
            binaries,
            progress_tx,
            max_concurrent: AtomicUsize::new(max_concurrent),
            active_count: AtomicUsize::new(0),
            dispatcher_started: AtomicBool::new(false),
            notify: Arc::new(Notify::new()),
            active_pids: Mutex::new(HashMap::new()),
            cancel_flags: Mutex::new(HashMap::new()),
            resume_set: Mutex::new(HashSet::new()),
        })
    }

    pub async fn run_dispatcher(self: Arc<Self>) {
        if self.dispatcher_started.swap(true, Ordering::SeqCst) {
            return;
        }
        dispatch_loop(self).await;
    }

    fn emit(&self, item: &QueueItem, line: Option<String>) {
        let _ = self.progress_tx.send(QueueProgressEvent {
            id: item.id.clone(),
            status: item.status,
            phase: item.phase.clone(),
            phase_started_at: item.phase_started_at.clone(),
            percent: item.percent,
            speed: item.speed.clone(),
            eta: item.eta.clone(),
            downloaded_bytes: item.downloaded_bytes,
            total_bytes: item.total_bytes,
            output_path: item.output_path.clone(),
            line,
            error_message: item.error_message.clone(),
        });
    }

    pub async fn enqueue(self: &Arc<Self>, req: EnqueueRequest) -> Result<QueueItem> {
        let settings = self.db.get_settings().unwrap_or_default();
        let output_dir = req
            .output_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(settings.download_dir.as_str())
            .to_string();

        let title = req
            .title
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(req.url.as_str())
            .to_string();

        let now = Utc::now().to_rfc3339();
        let request_json =
            serde_json::to_string(&req).context("Failed to serialize EnqueueRequest")?;

        let item = QueueItem {
            id: Uuid::new_v4().to_string(),
            url: req.url,
            title,
            author: req.author,
            thumbnail: req.thumbnail,
            duration: req.duration,
            mode: req.mode,
            status: QueueStatus::Queued,
            phase: None,
            phase_started_at: None,
            percent: 0.0,
            speed: None,
            eta: None,
            downloaded_bytes: 0,
            total_bytes: None,
            output_dir,
            output_path: None,
            error_message: None,
            request_json,
            log_tail: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        };

        self.db.upsert_queue_item(&item)?;
        self.emit(&item, None);
        self.notify.notify_one();
        Ok(item)
    }

    pub async fn pause(self: &Arc<Self>, id: &str) -> Result<()> {
        let pid = {
            if let Ok(mut flags) = self.cancel_flags.lock() {
                flags.insert(id.to_string(), QueueStatus::Paused);
            }
            self.active_pids
                .lock()
                .ok()
                .and_then(|pids| pids.get(id).copied())
        };

        if let Some(pid) = pid {
            kill_process_tree(pid).await;
        }

        self.db.update_queue_status(id, QueueStatus::Paused, None)?;
        if let Some(item) = self.db.get_queue_item(id)? {
            self.emit(&item, None);
        }
        self.notify.notify_one();
        Ok(())
    }

    pub async fn resume(self: &Arc<Self>, id: &str) -> Result<()> {
        let mut item = self
            .db
            .get_queue_item(id)?
            .ok_or_else(|| anyhow!("Queue item '{id}' not found"))?;

        item.status = QueueStatus::Queued;
        item.error_message = None;
        item.updated_at = Utc::now().to_rfc3339();
        self.db.upsert_queue_item(&item)?;

        if let Ok(mut flags) = self.cancel_flags.lock() {
            flags.remove(id);
        }
        if let Ok(mut resumes) = self.resume_set.lock() {
            resumes.insert(id.to_string());
        }

        self.emit(&item, None);
        self.notify.notify_one();
        Ok(())
    }

    pub async fn cancel(self: &Arc<Self>, id: &str) -> Result<()> {
        let pid = {
            if let Ok(mut flags) = self.cancel_flags.lock() {
                flags.insert(id.to_string(), QueueStatus::Cancelled);
            }
            self.active_pids
                .lock()
                .ok()
                .and_then(|pids| pids.get(id).copied())
        };

        if let Some(pid) = pid {
            kill_process_tree(pid).await;
        }

        let prev_item = self.db.get_queue_item(id)?;
        if pid.is_none() {
            if let Some(ref existing) = prev_item {
                let paths = collect_tracked_paths_from_log_tail(&existing.log_tail, &[]);
                cleanup_attempt_temp_files(&paths, existing.output_path.as_deref());
            }
        }

        self.db
            .update_queue_status(id, QueueStatus::Cancelled, None)?;
        if let Some(item) = self.db.get_queue_item(id)? {
            self.emit(&item, None);
        }
        self.notify.notify_one();
        Ok(())
    }

    pub async fn retry(self: &Arc<Self>, id: &str) -> Result<QueueItem> {
        let mut item = self
            .db
            .get_queue_item(id)?
            .ok_or_else(|| anyhow!("Queue item '{id}' not found"))?;

        item.status = QueueStatus::Queued;
        set_phase(&mut item, None);
        item.percent = 0.0;
        item.downloaded_bytes = 0;
        item.total_bytes = None;
        item.speed = None;
        item.eta = None;
        item.output_path = None;
        item.error_message = None;
        item.log_tail.clear();
        item.updated_at = Utc::now().to_rfc3339();

        self.db.upsert_queue_item(&item)?;

        if let Ok(mut flags) = self.cancel_flags.lock() {
            flags.remove(id);
        }
        if let Ok(mut resumes) = self.resume_set.lock() {
            resumes.remove(id);
        }

        self.emit(&item, None);
        self.notify.notify_one();
        Ok(item)
    }

    pub async fn remove(self: &Arc<Self>, id: &str) -> Result<()> {
        let pid = {
            if let Ok(mut flags) = self.cancel_flags.lock() {
                flags.insert(id.to_string(), QueueStatus::Cancelled);
            }
            self.active_pids
                .lock()
                .ok()
                .and_then(|pids| pids.get(id).copied())
        };

        if let Some(pid) = pid {
            kill_process_tree(pid).await;
        }

        self.db.delete_queue_item(id)?;
        if let Ok(mut resumes) = self.resume_set.lock() {
            resumes.remove(id);
        }
        self.notify.notify_one();
        Ok(())
    }

    pub async fn clear_finished(self: &Arc<Self>) -> Result<usize> {
        self.db.clear_finished_queue()
    }

    pub async fn set_max_concurrent(self: &Arc<Self>, limit: usize) {
        self.max_concurrent.store(limit.max(1), Ordering::SeqCst);
        self.notify.notify_one();
    }

    /// Returns `(active_count, average_running_percent)` for tray tooltip display.
    pub fn active_downloads_summary(&self) -> (usize, Option<f64>) {
        let items = match self.db.list_queue() {
            Ok(list) => list,
            Err(_) => return (self.active_count.load(Ordering::SeqCst), None),
        };
        let active_total = items
            .iter()
            .filter(|i| matches!(i.status, QueueStatus::Running | QueueStatus::Queued))
            .count();
        let running: Vec<f64> = items
            .iter()
            .filter(|i| i.status == QueueStatus::Running)
            .map(|i| i.percent.clamp(0.0, 100.0))
            .collect();
        let avg_percent = if running.is_empty() {
            None
        } else {
            Some(running.iter().sum::<f64>() / running.len() as f64)
        };
        (active_total, avg_percent)
    }

    /// Returns `true` if at least one download is active or queued.
    pub fn has_active_downloads(&self) -> bool {
        if self.active_count.load(Ordering::SeqCst) > 0 {
            return true;
        }
        self.db
            .list_queue()
            .map(|items| {
                items
                    .iter()
                    .any(|i| matches!(i.status, QueueStatus::Running | QueueStatus::Queued))
            })
            .unwrap_or(false)
    }

    /// Gracefully terminates all active download process trees and marks running items as paused.
    pub async fn shutdown_all_processes(&self) {
        let entries: Vec<(String, u32)> = self
            .active_pids
            .lock()
            .map(|pids| pids.iter().map(|(id, pid)| (id.clone(), *pid)).collect())
            .unwrap_or_default();

        if let Ok(mut flags) = self.cancel_flags.lock() {
            for (id, _) in &entries {
                flags.insert(id.clone(), QueueStatus::Paused);
            }
        }

        for (_, pid) in entries {
            kill_process_tree(pid).await;
        }

        let _ = self.db.mark_running_as_paused();
    }
}

async fn dispatch_loop(engine: Arc<QueueEngine>) {
    loop {
        let notified = engine.notify.notified();
        tokio::pin!(notified);
        notified.as_mut().enable();

        let max = engine.max_concurrent.load(Ordering::SeqCst).max(1);
        if engine.active_count.load(Ordering::SeqCst) < max {
            if let Ok(mut items) = engine.db.list_queue() {
                // FIFO dispatch order by created_at ascending
                items.sort_by(|a, b| a.created_at.cmp(&b.created_at));

                for mut item in items {
                    if item.status != QueueStatus::Queued {
                        continue;
                    }
                    if engine.active_count.load(Ordering::SeqCst) >= max {
                        break;
                    }

                    let already_active = engine
                        .active_pids
                        .lock()
                        .map(|pids| pids.contains_key(&item.id))
                        .unwrap_or(false);
                    if already_active {
                        continue;
                    }

                    let is_resume = engine
                        .resume_set
                        .lock()
                        .map(|mut s| s.remove(&item.id))
                        .unwrap_or(false);
                    if let Ok(mut flags) = engine.cancel_flags.lock() {
                        flags.remove(&item.id);
                    }

                    item.status = QueueStatus::Running;
                    item.error_message = None;
                    item.updated_at = Utc::now().to_rfc3339();
                    if engine.db.upsert_queue_item(&item).is_err() {
                        continue;
                    }

                    engine.active_count.fetch_add(1, Ordering::SeqCst);
                    engine.emit(&item, None);

                    let worker_engine = Arc::clone(&engine);
                    tokio::spawn(async move {
                        run_download_task(worker_engine, item, is_resume).await;
                    });
                }
            }
        }

        notified.await;
    }
}

fn is_postprocess_phase(phase: Option<&str>) -> bool {
    matches!(
        phase,
        Some("muxing" | "converting_audio" | "embedding")
    )
}

fn set_phase(item: &mut QueueItem, next_phase: Option<&str>) {
    match next_phase {
        Some(next) => {
            if item.phase.as_deref() != Some(next) {
                item.phase = Some(next.to_string());
                item.phase_started_at = Some(Utc::now().to_rfc3339());
            }
        }
        None => {
            item.phase = None;
            item.phase_started_at = None;
        }
    }
}

fn push_log_tail(log_tail: &mut Vec<String>, line: &str) {
    if log_tail.len() >= MAX_LOG_TAIL_LINES {
        let excess = log_tail.len() + 1 - MAX_LOG_TAIL_LINES;
        log_tail.drain(0..excess);
    }
    log_tail.push(line.to_string());
}

/// Redacts cookie header values and common YouTube/auth cookie tokens before logging or emitting.
pub fn redact_sensitive_log_line(line: &str) -> String {
    static HEADER_RE: OnceLock<Option<Regex>> = OnceLock::new();
    static TOKEN_RE: OnceLock<Option<Regex>> = OnceLock::new();

    let mut out = if let Some(re) = HEADER_RE
        .get_or_init(|| Regex::new(r"(?i)((?:set-)?cookie\s*:\s*)([^\r\n]+)").ok())
        .as_ref()
    {
        re.replace_all(line, "${1}[REDACTED]").into_owned()
    } else {
        line.to_string()
    };

    if let Some(re) = TOKEN_RE
        .get_or_init(|| {
            Regex::new(
                r"(?i)\b(SID|HSID|SSID|APISID|SAPISID|__Secure-1PSID|__Secure-3PSID|__Secure-1PAPISID|__Secure-3PAPISID|LOGIN_INFO)=([^;\s&,]+)",
            )
            .ok()
        })
        .as_ref()
    {
        out = re.replace_all(&out, "${1}=[REDACTED]").into_owned();
    }

    out
}

fn normalize_stream_key(path: &str) -> String {
    let mut normalized = path.trim().replace('\\', "/").to_ascii_lowercase();
    loop {
        if let Some(stripped) = normalized.strip_suffix(".part") {
            normalized = stripped.to_string();
        } else if let Some(stripped) = normalized.strip_suffix(".ytdl") {
            normalized = stripped.to_string();
        } else if let Some(stripped) = normalized.strip_suffix(".aria2") {
            normalized = stripped.to_string();
        } else {
            break;
        }
    }
    normalized
}

fn estimate_expected_media_streams(req: &EnqueueRequest) -> usize {
    fn non_empty_str(opt: Option<&str>) -> Option<&str> {
        opt.map(str::trim).filter(|s| !s.is_empty())
    }
    let audio_count = req
        .audio_format_ids
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .count();

    match req.mode {
        DownloadMode::Audio => 1,
        DownloadMode::Video => {
            if non_empty_str(req.video_format_id.as_deref()).is_some() {
                if audio_count > 0 {
                    1 + audio_count
                } else if let Some(sel) = non_empty_str(req.format_selector.as_deref()) {
                    let first_branch = sel.split('/').next().unwrap_or(sel);
                    first_branch.matches('+').count() + 1
                } else {
                    2
                }
            } else if audio_count > 0 {
                1 + audio_count
            } else {
                let sel = non_empty_str(req.format_selector.as_deref())
                    .unwrap_or("bestvideo+bestaudio/best");
                let first_branch = sel.split('/').next().unwrap_or(sel);
                first_branch.matches('+').count() + 1
            }
        }
        DownloadMode::Command => {
            if let Some(raw) = non_empty_str(req.custom_args.as_deref()) {
                let tokens = tokenize_args(raw);
                for (i, tok) in tokens.iter().enumerate() {
                    if tok == "-f" || tok == "--format" {
                        if let Some(sel) = tokens.get(i + 1) {
                            let first_branch = sel.split('/').next().unwrap_or(sel);
                            return first_branch.matches('+').count() + 1;
                        }
                    } else if let Some(sel) = tok.strip_prefix("--format=") {
                        let first_branch = sel.split('/').next().unwrap_or(sel);
                        return first_branch.matches('+').count() + 1;
                    }
                }
            }
            1
        }
    }
}

struct DownloadAttemptTracker {
    expected_media_streams: usize,
    current_stream_key: Option<String>,
    completed_streams_count: usize,
    completed_streams_bytes: u64,
    current_stream_bytes: u64,
    current_stream_total: Option<u64>,
    ever_received_media_bytes: bool,
    tracked_temp_files: Vec<PathBuf>,
}

impl DownloadAttemptTracker {
    fn new(expected_media_streams: usize) -> Self {
        Self {
            expected_media_streams: expected_media_streams.max(1),
            current_stream_key: None,
            completed_streams_count: 0,
            completed_streams_bytes: 0,
            current_stream_bytes: 0,
            current_stream_total: None,
            ever_received_media_bytes: false,
            tracked_temp_files: Vec::new(),
        }
    }

    fn track_file(&mut self, raw_path: &str) {
        let trimmed = raw_path.trim().trim_matches('"');
        if trimmed.is_empty() {
            return;
        }
        let path = PathBuf::from(trimmed);
        if !self.tracked_temp_files.iter().any(|p| p == &path) {
            self.tracked_temp_files.push(path);
        }
    }

    fn record_stream_progress(
        &mut self,
        filename: Option<&str>,
        stream_pct: f64,
        downloaded_bytes: Option<u64>,
        total_bytes: Option<u64>,
    ) -> (f64, u64, Option<u64>) {
        if let Some(fname) = filename {
            let key = normalize_stream_key(fname);
            if !key.is_empty() {
                if let Some(ref prev_key) = self.current_stream_key {
                    if prev_key != &key {
                        self.completed_streams_bytes = self
                            .completed_streams_bytes
                            .saturating_add(self.current_stream_bytes);
                        self.completed_streams_count += 1;
                        self.current_stream_bytes = 0;
                        self.current_stream_total = None;
                        self.current_stream_key = Some(key);
                    }
                } else {
                    self.current_stream_key = Some(key);
                }
            }
        }

        if let Some(dl) = downloaded_bytes {
            self.current_stream_bytes = self.current_stream_bytes.max(dl);
            if dl > 0 {
                self.ever_received_media_bytes = true;
            }
        }
        if let Some(total) = total_bytes {
            self.current_stream_total = Some(total);
        }

        let aggregate_downloaded = self
            .completed_streams_bytes
            .saturating_add(self.current_stream_bytes);

        let clamped_stream_pct = stream_pct.clamp(0.0, 100.0);
        let weighted_pct = if self.expected_media_streams >= 2 {
            if self.completed_streams_count == 0 {
                clamped_stream_pct * 0.88
            } else {
                let remaining = (self.expected_media_streams - 1) as f64;
                let slice = 11.0 / remaining;
                let done_audio = (self.completed_streams_count - 1) as f64;
                88.0 + done_audio * slice + (clamped_stream_pct / 100.0) * slice
            }
        } else {
            clamped_stream_pct
        };
        let safe_pct = weighted_pct.clamp(0.0, 99.0);

        let aggregate_total = if self.expected_media_streams >= 2 {
            if self.completed_streams_count + 1 >= self.expected_media_streams {
                self.current_stream_total
                    .map(|t| self.completed_streams_bytes.saturating_add(t))
                    .filter(|&t| t > aggregate_downloaded)
            } else {
                None
            }
        } else {
            self.current_stream_total
        };

        (safe_pct, aggregate_downloaded, aggregate_total)
    }
}

fn extract_tracked_file_path(trimmed: &str) -> Option<&str> {
    if let Some(rest) = trimmed.strip_prefix("[download] Destination:") {
        let p = rest.trim();
        return if p.is_empty() { None } else { Some(p) };
    }
    if let Some(rest) = trimmed.strip_prefix("[info] Writing video thumbnail") {
        if let Some((_, after)) = rest.split_once(" to:") {
            let p = after.trim();
            return if p.is_empty() { None } else { Some(p) };
        }
    }
    if let Some(rest) = trimmed.strip_prefix("[info] Writing video subtitles to:") {
        let p = rest.trim();
        return if p.is_empty() { None } else { Some(p) };
    }
    None
}

fn is_intermediate_ytdlp_stream(filename: &str) -> bool {
    static INTERMEDIATE_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".part") || lower.ends_with(".ytdl") || lower.ends_with(".aria2") {
        return true;
    }
    if is_auxiliary_download_filename(&lower) {
        return true;
    }
    INTERMEDIATE_RE
        .get_or_init(|| Regex::new(r"(?i)(?:\.f[0-9]+(?:-[0-9]+)?|\.temp)\.[a-z0-9]{2,5}$").ok())
        .as_ref()
        .is_some_and(|re| re.is_match(&lower))
}

fn remove_file_with_retry(path: &Path) {
    for attempt in 0..5 {
        if !path.is_file() {
            return;
        }
        if std::fs::remove_file(path).is_ok() {
            return;
        }
        if attempt < 4 {
            std::thread::sleep(Duration::from_millis(80));
        }
    }
}

fn collect_tracked_paths_from_log_tail(log_tail: &[String], extra: &[PathBuf]) -> Vec<PathBuf> {
    let mut out = extra.to_vec();
    for line in log_tail {
        let trimmed = line.trim();
        if let Some(p) = extract_tracked_file_path(trimmed) {
            let candidate = PathBuf::from(p);
            let norm = normalize_stream_key(p);
            if !out
                .iter()
                .any(|existing| normalize_stream_key(&existing.to_string_lossy()) == norm)
            {
                out.push(candidate);
            }
        }
    }
    out
}

fn cleanup_attempt_temp_files(files: &[PathBuf], output_path: Option<&str>) {
    let protected = output_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(normalize_stream_key);

    for path in files {
        let path_str = path.to_string_lossy();
        let is_protected = protected
            .as_deref()
            .is_some_and(|p| p == normalize_stream_key(&path_str));

        let base_os = path.as_os_str();
        for suffix in [".part", ".ytdl", ".aria2"] {
            let mut sibling = base_os.to_os_string();
            sibling.push(suffix);
            let sibling_path = PathBuf::from(sibling);
            if sibling_path.is_file() {
                remove_file_with_retry(&sibling_path);
            }
        }

        if is_protected {
            continue;
        }

        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&path_str);
        if is_intermediate_ytdlp_stream(name) && path.is_file() {
            remove_file_with_retry(path);
        }
    }
}

fn apply_failure_postconditions(item: &mut QueueItem, tracker: &DownloadAttemptTracker) {
    if !tracker.ever_received_media_bytes || item.downloaded_bytes == 0 {
        item.percent = 0.0;
        item.downloaded_bytes = 0;
        item.total_bytes = None;
    } else {
        item.percent = item.percent.clamp(0.0, 99.0);
        if item
            .total_bytes
            .is_some_and(|t| item.downloaded_bytes >= t)
        {
            item.total_bytes = None;
        }
    }
}

fn process_output_line(
    engine: &QueueEngine,
    item: &mut QueueItem,
    tracker: &mut DownloadAttemptTracker,
    raw_line: &str,
    last_persist: &mut Instant,
    last_non_empty_line: &mut Option<String>,
) {
    let trimmed = raw_line.trim();
    if trimmed.is_empty() {
        return;
    }

    if let Some(tracked) = extract_tracked_file_path(trimmed) {
        tracker.track_file(tracked);
    }

    if let Some(path) = parse_after_move_line(trimmed) {
        item.output_path = Some(path.clone());
        let safe_msg = redact_sensitive_log_line(&format!("Saved: {path}"));
        push_log_tail(&mut item.log_tail, &safe_msg);
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(item);
        *last_persist = Instant::now();
        engine.emit(item, Some(safe_msg));
        return;
    }

    let progress_filename = extract_progress_filename(trimmed);
    if let Some(ref fname) = progress_filename {
        tracker.track_file(fname);
        if is_auxiliary_download_filename(fname) {
            return;
        }
    }

    if let Some(progress) = parse_progress_line(trimmed) {
        if is_postprocess_phase(progress.phase.as_deref()) {
            let mapped_phase =
                if item.mode == DownloadMode::Audio && progress.phase.as_deref() == Some("muxing") {
                    "converting_audio"
                } else {
                    progress.phase.as_deref().unwrap_or("embedding")
                };
            let safe_line = redact_sensitive_log_line(trimmed);
            set_phase(item, Some(mapped_phase));
            item.percent = item.percent.max(progress.percent).clamp(0.0, 99.0);
            item.speed = None;
            item.eta = None;
            push_log_tail(&mut item.log_tail, &safe_line);
            item.updated_at = Utc::now().to_rfc3339();
            engine.emit(item, Some(safe_line));
        } else {
            let next_phase = progress.phase.as_deref().unwrap_or("downloading");
            set_phase(item, Some(next_phase));
            let (weighted_pct, agg_dl, agg_total) = tracker.record_stream_progress(
                progress_filename.as_deref(),
                progress.percent,
                progress.downloaded_bytes,
                progress.total_bytes,
            );
            item.percent = weighted_pct;
            item.downloaded_bytes = agg_dl;
            item.total_bytes = agg_total;
            if progress.speed.is_some() {
                item.speed = progress.speed;
            }
            if progress.eta.is_some() {
                item.eta = progress.eta;
            }
            item.updated_at = Utc::now().to_rfc3339();
            engine.emit(item, None);
        }

        if last_persist.elapsed() >= DB_PROGRESS_THROTTLE {
            let _ = engine.db.upsert_queue_item(item);
            *last_persist = Instant::now();
        }
        return;
    }

    let safe_line = redact_sensitive_log_line(trimmed);
    *last_non_empty_line = Some(safe_line.clone());
    push_log_tail(&mut item.log_tail, &safe_line);
    item.updated_at = Utc::now().to_rfc3339();
    engine.emit(item, Some(safe_line));

    if last_persist.elapsed() >= DB_PROGRESS_THROTTLE {
        let _ = engine.db.upsert_queue_item(item);
        *last_persist = Instant::now();
    }
}

struct AttemptResult {
    status_res: std::io::Result<std::process::ExitStatus>,
    last_non_empty_line: Option<String>,
    tracker: DownloadAttemptTracker,
}

async fn run_single_ytdlp_attempt(
    engine: &Arc<QueueEngine>,
    ytdlp: &Path,
    args: &[String],
    item: &mut QueueItem,
    expected_media_streams: usize,
) -> std::result::Result<AttemptResult, String> {
    let mut cmd = tokio::process::Command::new(ytdlp);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .kill_on_drop(true);
    configure_tokio_command_no_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn yt-dlp: {e}"))?;

    let child_pid = child.id();
    if let Some(pid) = child_pid {
        if let Ok(mut pids) = engine.active_pids.lock() {
            pids.insert(item.id.clone(), pid);
        }
    }

    let (line_tx, mut line_rx) = mpsc::channel::<String>(512);

    let stdout_handle = child.stdout.take().map(|stdout| {
        let tx = line_tx.clone();
        tokio::spawn(read_stream_lines(stdout, tx))
    });

    let stderr_handle = child.stderr.take().map(|stderr| {
        let tx = line_tx.clone();
        tokio::spawn(read_stream_lines(stderr, tx))
    });

    drop(line_tx);

    let mut last_persist = Instant::now();
    let mut last_non_empty_line: Option<String> = None;
    let mut tracker = DownloadAttemptTracker::new(expected_media_streams);
    let mut exit_status: Option<std::io::Result<std::process::ExitStatus>> = None;

    let mut heartbeat = tokio::time::interval(Duration::from_secs(1));
    heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    heartbeat.tick().await;

    let wait_fut = child.wait();
    tokio::pin!(wait_fut);

    loop {
        tokio::select! {
            maybe_line = line_rx.recv() => {
                match maybe_line {
                    Some(raw_line) => {
                        process_output_line(
                            engine,
                            item,
                            &mut tracker,
                            &raw_line,
                            &mut last_persist,
                            &mut last_non_empty_line,
                        );
                    }
                    None => break,
                }
            }
            res = &mut wait_fut => {
                exit_status = Some(res);
                break;
            }
            _ = heartbeat.tick() => {
                if is_postprocess_phase(item.phase.as_deref()) {
                    engine.emit(item, None);
                }
            }
        }
    }

    if exit_status.is_some() {
        let _ = tokio::time::timeout(Duration::from_millis(1500), async {
            while let Some(raw_line) = line_rx.recv().await {
                process_output_line(
                    engine,
                    item,
                    &mut tracker,
                    &raw_line,
                    &mut last_persist,
                    &mut last_non_empty_line,
                );
            }
        })
        .await;

        let mut lingering_pipes = false;
        if let Some(h) = stdout_handle {
            let abort_handle = h.abort_handle();
            if tokio::time::timeout(Duration::from_millis(500), h)
                .await
                .is_err()
            {
                abort_handle.abort();
                lingering_pipes = true;
            }
        }
        if let Some(h) = stderr_handle {
            let abort_handle = h.abort_handle();
            if tokio::time::timeout(Duration::from_millis(500), h)
                .await
                .is_err()
            {
                abort_handle.abort();
                lingering_pipes = true;
            }
        }
        if lingering_pipes {
            if let Some(pid) = child_pid {
                kill_process_tree(pid).await;
            }
        }
    } else {
        if let Some(h) = stdout_handle {
            let abort_handle = h.abort_handle();
            if tokio::time::timeout(Duration::from_secs(2), h)
                .await
                .is_err()
            {
                abort_handle.abort();
            }
        }
        if let Some(h) = stderr_handle {
            let abort_handle = h.abort_handle();
            if tokio::time::timeout(Duration::from_secs(2), h)
                .await
                .is_err()
            {
                abort_handle.abort();
            }
        }
        exit_status = Some(wait_fut.await);
    }

    if let Ok(mut pids) = engine.active_pids.lock() {
        pids.remove(&item.id);
    }

    let status_res = match exit_status {
        Some(res) => res,
        None => return Err("yt-dlp terminated without returning an exit status".to_string()),
    };

    Ok(AttemptResult {
        status_res,
        last_non_empty_line,
        tracker,
    })
}

fn error_mentions_403(last_non_empty_line: Option<&str>, log_tail: &[String]) -> bool {
    let line_has_403 = last_non_empty_line.is_some_and(|l| {
        let lower = l.to_ascii_lowercase();
        lower.contains("403") || lower.contains("forbidden")
    });
    if line_has_403 {
        return true;
    }
    log_tail.iter().rev().take(20).any(|l| {
        let lower = l.to_ascii_lowercase();
        lower.contains("403") || lower.contains("forbidden")
    })
}

async fn run_download_task(engine: Arc<QueueEngine>, mut item: QueueItem, is_resume: bool) {
    let _guard = ActiveGuard {
        engine: Arc::clone(&engine),
        id: item.id.clone(),
    };

    let ytdlp = match engine.binaries.resolve_binary("yt-dlp") {
        Some(p) => p,
        None => {
            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.percent = 0.0;
            item.downloaded_bytes = 0;
            item.total_bytes = None;
            item.error_message = Some("yt-dlp binary is not installed".to_string());
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
            return;
        }
    };

    let req: EnqueueRequest = match serde_json::from_str(&item.request_json) {
        Ok(r) => r,
        Err(e) => {
            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.percent = 0.0;
            item.downloaded_bytes = 0;
            item.total_bytes = None;
            item.error_message = Some(format!("Invalid queued request JSON: {e}"));
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
            return;
        }
    };

    let settings = engine.db.get_settings().unwrap_or_default();
    let default_output_dir = settings.download_dir.clone();

    if let Err(e) = tokio::fs::create_dir_all(&item.output_dir).await {
        item.status = QueueStatus::Failed;
        set_phase(&mut item, None);
        item.percent = 0.0;
        item.downloaded_bytes = 0;
        item.total_bytes = None;
        item.error_message = Some(format!(
            "Failed to create output directory '{}': {e}",
            item.output_dir
        ));
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(&item);
        engine.emit(&item, None);
        return;
    }

    let expected_media_streams = estimate_expected_media_streams(&req);
    let args = build_ytdlp_args_with_settings(
        &req,
        &engine.binaries,
        Path::new(&default_output_dir),
        is_resume,
        &settings,
    );

    let js_info = engine
        .binaries
        .detect_js_runtime()
        .map(|(name, _)| format!(" (JS runtime: {name})"))
        .unwrap_or_default();
    let start_line = format!("[clipo] Starting yt-dlp{js_info}...");
    set_phase(&mut item, Some("preparing"));
    push_log_tail(&mut item.log_tail, &start_line);
    item.updated_at = Utc::now().to_rfc3339();
    let _ = engine.db.upsert_queue_item(&item);
    engine.emit(&item, Some(start_line));

    let mut attempt = match run_single_ytdlp_attempt(
        &engine,
        &ytdlp,
        &args,
        &mut item,
        expected_media_streams,
    )
    .await
    {
        Ok(res) => res,
        Err(spawn_err) => {
            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
            item.percent = 0.0;
            item.downloaded_bytes = 0;
            item.total_bytes = None;
            item.error_message = Some(spawn_err);
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
            return;
        }
    };

    let intended_after_first = engine
        .cancel_flags
        .lock()
        .ok()
        .and_then(|mut flags| flags.remove(&item.id));

    if let Some(target_status) = intended_after_first {
        if target_status == QueueStatus::Cancelled {
            let paths = collect_tracked_paths_from_log_tail(
                &item.log_tail,
                &attempt.tracker.tracked_temp_files,
            );
            cleanup_attempt_temp_files(&paths, None);
        }
        item.status = target_status;
        set_phase(&mut item, None);
        item.speed = None;
        item.eta = None;
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(&item);
        engine.emit(&item, None);
        return;
    }

    let first_failed_with_403 = matches!(&attempt.status_res, Ok(exit) if !exit.success())
        && is_youtube_url(&req.url)
        && error_mentions_403(attempt.last_non_empty_line.as_deref(), &item.log_tail);

    if first_failed_with_403 {
        cleanup_attempt_temp_files(&attempt.tracker.tracked_temp_files, None);
        item.percent = 0.0;
        item.downloaded_bytes = 0;
        item.total_bytes = None;
        item.speed = None;
        item.eta = None;
        item.output_path = None;
        set_phase(&mut item, Some("preparing"));
        let retry_msg =
            "[clipo] YouTube HTTP 403 detected — clearing cache and retrying with fallback stream strategy..."
                .to_string();
        push_log_tail(&mut item.log_tail, &retry_msg);
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(&item);
        engine.emit(&item, Some(retry_msg));

        let fallback_args = build_ytdlp_youtube_403_fallback_args(
            &req,
            &engine.binaries,
            Path::new(&default_output_dir),
            &settings,
        );

        attempt = match run_single_ytdlp_attempt(
            &engine,
            &ytdlp,
            &fallback_args,
            &mut item,
            expected_media_streams,
        )
        .await
        {
            Ok(res) => res,
            Err(spawn_err) => {
                item.status = QueueStatus::Failed;
                set_phase(&mut item, None);
                item.speed = None;
                item.eta = None;
                item.percent = 0.0;
                item.downloaded_bytes = 0;
                item.total_bytes = None;
                item.error_message = Some(spawn_err);
                item.updated_at = Utc::now().to_rfc3339();
                let _ = engine.db.upsert_queue_item(&item);
                engine.emit(&item, None);
                return;
            }
        };

        let intended_after_retry = engine
            .cancel_flags
            .lock()
            .ok()
            .and_then(|mut flags| flags.remove(&item.id));

        if let Some(target_status) = intended_after_retry {
            if target_status == QueueStatus::Cancelled {
                let paths = collect_tracked_paths_from_log_tail(
                    &item.log_tail,
                    &attempt.tracker.tracked_temp_files,
                );
                cleanup_attempt_temp_files(&paths, None);
            }
            item.status = target_status;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
            return;
        }
    }

    match attempt.status_res {
        Ok(exit) if exit.success() => {
            let file_path = item
                .output_path
                .clone()
                .unwrap_or_else(|| item.output_dir.clone());
            let file_size = std::fs::metadata(&file_path).ok().map(|m| m.len());
            let file_exists = Path::new(&file_path).exists();

            item.status = QueueStatus::Completed;
            set_phase(&mut item, None);
            item.percent = 100.0;
            item.speed = None;
            item.eta = None;
            item.error_message = None;
            item.updated_at = Utc::now().to_rfc3339();
            if let Some(size) = file_size {
                item.downloaded_bytes = size;
                if item.total_bytes.is_none() {
                    item.total_bytes = Some(size);
                }
            }
            let _ = engine.db.upsert_queue_item(&item);

            let container = req.container.clone().or_else(|| {
                Path::new(&file_path)
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase())
            });

            let history = HistoryItem {
                id: item.id.clone(),
                url: item.url.clone(),
                title: item.title.clone(),
                author: item.author.clone(),
                thumbnail: item.thumbnail.clone(),
                duration: item.duration,
                mode: item.mode,
                format_note: req.format_selector.clone().or(req.audio_bitrate.clone()),
                container,
                file_path,
                file_size,
                file_exists,
                completed_at: Utc::now().to_rfc3339(),
            };
            let _ = engine.db.insert_history_item(&history);

            engine.emit(&item, None);
        }
        Ok(exit) => {
            let paths = collect_tracked_paths_from_log_tail(
                &item.log_tail,
                &attempt.tracker.tracked_temp_files,
            );
            cleanup_attempt_temp_files(&paths, None);

            let code_desc = exit
                .code()
                .map(|c| format!("yt-dlp exited with code {c}"))
                .unwrap_or_else(|| "yt-dlp terminated unexpectedly".to_string());
            let mut err_msg = match attempt.last_non_empty_line.as_deref() {
                Some(line) => format!("{code_desc}: {line}"),
                None => code_desc,
            };

            let mentions_403 =
                error_mentions_403(Some(&err_msg), &item.log_tail);
            let no_cookies = req
                .cookies_file
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .is_none()
                && req
                    .cookies_from_browser
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .is_none();

            if mentions_403 && request_targets_youtube_premium(&req) && no_cookies {
                err_msg.push_str(
                    " (YouTube returned HTTP 403 for experimental 1080p Premium without YouTube Premium cookies — sign in with YouTube Premium cookies or select standard 1080p)",
                );
            }

            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
            apply_failure_postconditions(&mut item, &attempt.tracker);
            item.error_message = Some(redact_sensitive_log_line(&err_msg));
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
        }
        Err(e) => {
            cleanup_attempt_temp_files(&attempt.tracker.tracked_temp_files, None);

            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
            apply_failure_postconditions(&mut item, &attempt.tracker);
            item.error_message = Some(format!("Failed waiting for yt-dlp: {e}"));
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DownloadMode;

    #[test]
    fn phase_helpers_transition_and_preserve_started_at() {
        assert!(!is_postprocess_phase(None));
        assert!(!is_postprocess_phase(Some("preparing")));
        assert!(!is_postprocess_phase(Some("downloading")));
        assert!(is_postprocess_phase(Some("muxing")));
        assert!(is_postprocess_phase(Some("converting_audio")));
        assert!(is_postprocess_phase(Some("embedding")));

        let now = Utc::now().to_rfc3339();
        let mut item = QueueItem {
            id: "q-phase".to_string(),
            url: "https://example.com/v".to_string(),
            title: "Test".to_string(),
            author: None,
            thumbnail: None,
            duration: None,
            mode: DownloadMode::Video,
            status: QueueStatus::Running,
            phase: None,
            phase_started_at: None,
            percent: 0.0,
            speed: None,
            eta: None,
            downloaded_bytes: 0,
            total_bytes: None,
            output_dir: ".".to_string(),
            output_path: None,
            error_message: None,
            request_json: "{}".to_string(),
            log_tail: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        };

        set_phase(&mut item, Some("converting_audio"));
        assert_eq!(item.phase.as_deref(), Some("converting_audio"));
        let started_first = item.phase_started_at.clone();
        assert!(started_first.is_some());

        // Repeating the same phase preserves phase_started_at
        set_phase(&mut item, Some("converting_audio"));
        assert_eq!(item.phase_started_at, started_first);

        // Changing to None clears both phase and phase_started_at
        set_phase(&mut item, None);
        assert_eq!(item.phase, None);
        assert_eq!(item.phase_started_at, None);
    }

    #[test]
    fn queue_engine_new_does_not_require_tokio_runtime() {
        let db = Database::open_in_memory().unwrap();
        let binaries = Arc::new(BinaryManager::new(
            std::env::temp_dir().join("clipo-test-queue-bin"),
        ));
        let (tx, _) = broadcast::channel(16);
        let _engine = QueueEngine::new(db, binaries, tx);
    }

    #[tokio::test]
    async fn read_stream_lines_handles_cr_lf_and_utf8() {
        let data = b"line1\r\nprogress 50%\rprogress 100%\nfinal line".to_vec();
        let cursor = std::io::Cursor::new(data);
        let (tx, mut rx) = mpsc::channel::<String>(16);
        read_stream_lines(cursor, tx).await;

        let mut lines = Vec::new();
        while let Some(line) = rx.recv().await {
            lines.push(line);
        }
        assert_eq!(
            lines,
            vec!["line1", "progress 50%", "progress 100%", "final line"]
        );
    }

    #[test]
    fn failed_download_never_reports_100_percent_and_redacts_cookies() {
        let now = Utc::now().to_rfc3339();
        let mut item = QueueItem {
            id: "q-fail".to_string(),
            url: "https://www.youtube.com/watch?v=abc".to_string(),
            title: "Test".to_string(),
            author: None,
            thumbnail: None,
            duration: None,
            mode: DownloadMode::Video,
            status: QueueStatus::Running,
            phase: Some("downloading".to_string()),
            phase_started_at: Some(now.clone()),
            percent: 100.0,
            speed: None,
            eta: None,
            downloaded_bytes: 519_232_073,
            total_bytes: Some(519_232_073),
            output_dir: ".".to_string(),
            output_path: None,
            error_message: None,
            request_json: "{}".to_string(),
            log_tail: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        };

        let mut tracker = DownloadAttemptTracker::new(2);
        tracker.ever_received_media_bytes = true;
        apply_failure_postconditions(&mut item, &tracker);
        assert!(item.percent < 100.0);
        assert_eq!(item.percent, 99.0);
        assert_eq!(item.total_bytes, None);

        let mut no_bytes_tracker = DownloadAttemptTracker::new(2);
        no_bytes_tracker.ever_received_media_bytes = false;
        item.percent = 100.0;
        apply_failure_postconditions(&mut item, &no_bytes_tracker);
        assert_eq!(item.percent, 0.0);
        assert_eq!(item.downloaded_bytes, 0);
        assert_eq!(item.total_bytes, None);

        let redacted = redact_sensitive_log_line(
            "Cookie: SID=secret123; __Secure-1PSID=abcXYZ; LOGIN_INFO=tok999",
        );
        assert!(!redacted.contains("secret123"));
        assert!(!redacted.contains("abcXYZ"));
        assert!(!redacted.contains("tok999"));
        assert!(redacted.contains("[REDACTED]"));

        let redacted_token = redact_sensitive_log_line(
            "debug SAPISID=foo_bar; HSID=baz_qux&other=ok",
        );
        assert!(!redacted_token.contains("foo_bar"));
        assert!(!redacted_token.contains("baz_qux"));
        assert!(redacted_token.contains("SAPISID=[REDACTED]"));
        assert!(redacted_token.contains("HSID=[REDACTED]"));
        assert!(redacted_token.contains("other=ok"));
    }

    #[test]
    fn tracker_weights_multistream_and_caps_below_100() {
        let mut tracker = DownloadAttemptTracker::new(2);

        // Stream 1 completes at 100% -> weighted to 88%, total_bytes withheld until last stream
        let (pct1, dl1, tot1) = tracker.record_stream_progress(
            Some("video.f399.mp4.part"),
            100.0,
            Some(500_000_000),
            Some(500_000_000),
        );
        assert!((pct1 - 88.0).abs() < 0.01);
        assert_eq!(dl1, 500_000_000);
        assert_eq!(tot1, None);

        // Stream 2 reaches 50% -> weighted to 93.5%, bytes accumulate
        let (pct2, dl2, tot2) = tracker.record_stream_progress(
            Some("video.f251-1.webm.part"),
            50.0,
            Some(5_000_000),
            Some(10_000_000),
        );
        assert!((pct2 - 93.5).abs() < 0.01);
        assert_eq!(dl2, 505_000_000);
        assert_eq!(tot2, Some(510_000_000));

        // Stream 2 reaches 100% -> still capped at 99% until yt-dlp exits with RC == 0
        let (pct3, dl3, tot3) = tracker.record_stream_progress(
            Some("video.f251-1.webm"),
            100.0,
            Some(10_000_000),
            Some(10_000_000),
        );
        assert_eq!(pct3, 99.0);
        assert_eq!(dl3, 510_000_000);
        assert_eq!(tot3, None);
    }

    #[test]
    fn cleanup_attempt_temp_files_removes_orphans_keeps_final() {
        let dir = std::env::temp_dir().join(format!("clipo-cleanup-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();

        let final_video = dir.join("clip.mp4");
        let intermediate_v = dir.join("clip.f399.mp4");
        let intermediate_a_part = dir.join("clip.f251-3.webm.part");
        let thumb = dir.join("clip.webp");
        let sub = dir.join("clip.en.vtt");
        let final_part = dir.join("clip.mp4.part");

        for p in [
            &final_video,
            &intermediate_v,
            &intermediate_a_part,
            &thumb,
            &sub,
            &final_part,
        ] {
            std::fs::write(p, b"data").unwrap();
        }

        let tracked = vec![
            final_video.clone(),
            intermediate_v.clone(),
            intermediate_a_part.clone(),
            thumb.clone(),
            sub.clone(),
        ];

        cleanup_attempt_temp_files(&tracked, Some(&final_video.to_string_lossy()));

        assert!(final_video.exists(), "final output file must be preserved");
        assert!(!final_part.exists(), ".part sibling must be removed");
        assert!(!intermediate_v.exists(), "orphan .f399.mp4 must be removed");
        assert!(
            !intermediate_a_part.exists(),
            "orphan .f251-3.webm.part must be removed"
        );
        assert!(!thumb.exists(), "orphan thumbnail must be removed");
        assert!(!sub.exists(), "orphan subtitle must be removed");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
