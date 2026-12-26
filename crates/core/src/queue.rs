use crate::binaries::BinaryManager;
use crate::db::Database;
use crate::extractor::{
    build_ytdlp_args_with_settings, is_youtube_url, parse_after_move_line, parse_progress_line,
};
use crate::models::{EnqueueRequest, HistoryItem, QueueItem, QueueProgressEvent, QueueStatus};
use crate::process_util::{configure_tokio_command_no_window, kill_process_tree};
use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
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

    /// Returns `true` if at least one download process is actively running.
    pub fn has_active_downloads(&self) -> bool {
        if self.active_count.load(Ordering::SeqCst) > 0 {
            return true;
        }
        self.db
            .list_queue()
            .map(|items| items.iter().any(|i| i.status == QueueStatus::Running))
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

fn process_output_line(
    engine: &QueueEngine,
    item: &mut QueueItem,
    raw_line: &str,
    last_persist: &mut Instant,
    last_non_empty_line: &mut Option<String>,
) {
    let trimmed = raw_line.trim();
    if trimmed.is_empty() {
        return;
    }

    if let Some(path) = parse_after_move_line(trimmed) {
        item.output_path = Some(path.clone());
        push_log_tail(&mut item.log_tail, &format!("Saved: {path}"));
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(item);
        *last_persist = Instant::now();
        engine.emit(item, Some(format!("Saved: {path}")));
        return;
    }

    if let Some(progress) = parse_progress_line(trimmed) {
        if is_postprocess_phase(progress.phase.as_deref()) {
            set_phase(item, progress.phase.as_deref());
            item.percent = item.percent.max(progress.percent);
            item.speed = None;
            item.eta = None;
            push_log_tail(&mut item.log_tail, trimmed);
            item.updated_at = Utc::now().to_rfc3339();
            engine.emit(item, Some(trimmed.to_string()));
        } else {
            let next_phase = progress.phase.as_deref().unwrap_or("downloading");
            set_phase(item, Some(next_phase));
            item.percent = progress.percent;
            if let Some(dl) = progress.downloaded_bytes {
                item.downloaded_bytes = dl;
            }
            if let Some(total) = progress.total_bytes {
                item.total_bytes = Some(total);
            }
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

    *last_non_empty_line = Some(trimmed.to_string());
    push_log_tail(&mut item.log_tail, trimmed);
    item.updated_at = Utc::now().to_rfc3339();
    engine.emit(item, Some(trimmed.to_string()));

    if last_persist.elapsed() >= DB_PROGRESS_THROTTLE {
        let _ = engine.db.upsert_queue_item(item);
        *last_persist = Instant::now();
    }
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
        item.error_message = Some(format!(
            "Failed to create output directory '{}': {e}",
            item.output_dir
        ));
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(&item);
        engine.emit(&item, None);
        return;
    }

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

    let mut cmd = tokio::process::Command::new(&ytdlp);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .kill_on_drop(true);
    configure_tokio_command_no_window(&mut cmd);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.error_message = Some(format!("Failed to spawn yt-dlp: {e}"));
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
            return;
        }
    };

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
                            &engine,
                            &mut item,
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
                    engine.emit(&item, None);
                }
            }
        }
    }

    if exit_status.is_some() {
        let _ = tokio::time::timeout(Duration::from_millis(1500), async {
            while let Some(raw_line) = line_rx.recv().await {
                process_output_line(
                    &engine,
                    &mut item,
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

    let status_res = exit_status.expect("exit status must be set after process loop");
    let intended = engine
        .cancel_flags
        .lock()
        .ok()
        .and_then(|mut flags| flags.remove(&item.id));

    if let Some(target_status) = intended {
        item.status = target_status;
        set_phase(&mut item, None);
        item.speed = None;
        item.eta = None;
        item.updated_at = Utc::now().to_rfc3339();
        let _ = engine.db.upsert_queue_item(&item);
        engine.emit(&item, None);
        return;
    }

    match status_res {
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
            let code_desc = exit
                .code()
                .map(|c| format!("yt-dlp exited with code {c}"))
                .unwrap_or_else(|| "yt-dlp terminated unexpectedly".to_string());
            let mut err_msg = match last_non_empty_line {
                Some(line) => format!("{code_desc}: {line}"),
                None => code_desc,
            };

            let mentions_403 = {
                let err_lower = err_msg.to_ascii_lowercase();
                err_lower.contains("403")
                    || err_lower.contains("forbidden")
                    || item.log_tail.iter().rev().take(20).any(|l| {
                        let lower = l.to_ascii_lowercase();
                        lower.contains("403") || lower.contains("forbidden")
                    })
            };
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
            let is_experimental_yt_premium = (settings.youtube_premium_ios_experimental
                && is_youtube_url(&req.url)
                && no_cookies)
                || req.video_format_id.as_deref() == Some("616");

            if mentions_403 && is_experimental_yt_premium {
                err_msg.push_str(
                    " (YouTube returned HTTP 403 for experimental 1080p Premium without YouTube Premium cookies — sign in with YouTube Premium cookies or select standard 1080p)",
                );
            }

            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
            item.error_message = Some(err_msg);
            item.updated_at = Utc::now().to_rfc3339();
            let _ = engine.db.upsert_queue_item(&item);
            engine.emit(&item, None);
        }
        Err(e) => {
            item.status = QueueStatus::Failed;
            set_phase(&mut item, None);
            item.speed = None;
            item.eta = None;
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
}
