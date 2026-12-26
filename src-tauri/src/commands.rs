use std::path::Path;

use clipo_core::{
    AppSettings, BinaryInfo, CommandTemplate, CommandTemplateInput, EnqueueRequest, HistoryItem,
    MediaMetadata, QueueItem, UpdateDownloadProgressEvent, UpdateDownloadResult, UpdateInfo,
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;

use crate::AppState;

#[tauri::command]
pub async fn check_binaries(state: State<'_, AppState>) -> Result<Vec<BinaryInfo>, String> {
    Ok(state.binaries.check_all().await)
}

#[tauri::command]
pub async fn install_or_update_binaries(
    app: AppHandle,
    state: State<'_, AppState>,
    targets: Option<Vec<String>>,
) -> Result<Vec<BinaryInfo>, String> {
    state
        .binaries
        .install_or_update(targets, move |event| {
            let _ = app.emit("binaries://progress", &event);
        })
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn extract_metadata(
    state: State<'_, AppState>,
    url: String,
    cookies_file: Option<String>,
    cookies_from_browser: Option<String>,
) -> Result<MediaMetadata, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    state
        .extractor
        .extract_metadata_with_settings(
            &url,
            cookies_file.as_deref(),
            cookies_from_browser.as_deref(),
            &settings,
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_videos(
    state: State<'_, AppState>,
    query: String,
    provider: Option<String>,
    limit: Option<u32>,
) -> Result<MediaMetadata, String> {
    let max_results = limit.unwrap_or(15).clamp(1, 50);
    state
        .extractor
        .search(&query, provider.as_deref(), max_results)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn preview_command(
    state: State<'_, AppState>,
    request: EnqueueRequest,
) -> Result<String, String> {
    let settings = state.db.get_settings().map_err(|e| e.to_string())?;
    let default_output_dir = Path::new(&settings.download_dir);
    Ok(clipo_core::extractor::preview_command_with_settings(
        &request,
        &state.binaries,
        default_output_dir,
        &settings,
    ))
}

#[tauri::command]
pub async fn get_queue(state: State<'_, AppState>) -> Result<Vec<QueueItem>, String> {
    state.db.list_queue().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn enqueue_download(
    state: State<'_, AppState>,
    request: EnqueueRequest,
) -> Result<QueueItem, String> {
    state.queue.enqueue(request).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pause_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.queue.pause(&id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn resume_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.queue.resume(&id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.queue.cancel(&id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn retry_download(state: State<'_, AppState>, id: String) -> Result<QueueItem, String> {
    state.queue.retry(&id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn remove_queue_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.queue.remove(&id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn clear_finished_queue(state: State<'_, AppState>) -> Result<usize, String> {
    state
        .queue
        .clear_finished()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_history(
    state: State<'_, AppState>,
    search: Option<String>,
    mode_filter: Option<String>,
) -> Result<Vec<HistoryItem>, String> {
    state
        .db
        .list_history(search.as_deref(), mode_filter.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_history_item(
    state: State<'_, AppState>,
    id: String,
    delete_file: bool,
) -> Result<(), String> {
    if delete_file {
        if let Some(item) = state.db.get_history_item(&id).map_err(|e| e.to_string())? {
            let path = Path::new(&item.file_path);
            if path.is_file() {
                std::fs::remove_file(path)
                    .map_err(|e| format!("Failed to delete file '{}': {}", item.file_path, e))?;
            }
        }
    }
    state.db.delete_history_item(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_history().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_templates(state: State<'_, AppState>) -> Result<Vec<CommandTemplate>, String> {
    state.db.list_templates().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn upsert_template(
    state: State<'_, AppState>,
    input: CommandTemplateInput,
) -> Result<CommandTemplate, String> {
    state.db.upsert_template(&input).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_template(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.delete_template(id).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state.db.save_settings(&settings).map_err(|e| e.to_string())?;
    let _ = std::fs::create_dir_all(&settings.download_dir);
    state
        .queue
        .set_max_concurrent(settings.max_concurrent.clamp(1, 10))
        .await;
    if let Ok(mut lang_guard) = state.tray.language.lock() {
        *lang_guard = settings.language;
    }
    let (open_label, quit_label) = crate::tray_labels(settings.language);
    let _ = state.tray.open_item.set_text(open_label);
    let _ = state.tray.quit_item.set_text(quit_label);
    Ok(settings)
}

#[tauri::command]
pub async fn open_path_in_explorer(path: String, reveal_in_folder: bool) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err(format!("Path does not exist: {}", path));
    }

    #[cfg(target_os = "windows")]
    {
        let normalized = path.replace('/', "\\");
        let mut cmd = std::process::Command::new("explorer.exe");
        clipo_core::process_util::configure_command_no_window(&mut cmd);
        if reveal_in_folder {
            cmd.arg(format!("/select,{}", normalized));
        } else {
            cmd.arg(normalized);
        }
        cmd.spawn()
            .map_err(|e| format!("Failed to open Explorer: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("open");
        if reveal_in_folder {
            cmd.arg("-R");
        }
        cmd.arg(target);
        cmd.spawn()
            .map_err(|e| format!("Failed to open Finder: {}", e))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let open_target = if reveal_in_folder {
            target.parent().unwrap_or(target)
        } else {
            target
        };
        let mut cmd = std::process::Command::new("xdg-open");
        cmd.arg(open_target);
        cmd.spawn()
            .map_err(|e| format!("Failed to open file manager: {}", e))?;
    }

    Ok(())
}

#[tauri::command]
pub fn get_app_version() -> String {
    clipo_core::updater::CURRENT_VERSION.to_string()
}

#[tauri::command]
pub async fn check_for_updates(state: State<'_, AppState>) -> Result<UpdateInfo, String> {
    state
        .updater
        .check_for_updates()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    info: UpdateInfo,
) -> Result<UpdateDownloadResult, String> {
    let app_for_progress = app.clone();
    let (file_path, sha256, verified) = state
        .updater
        .download_update(&info, move |event| {
            let _ = app_for_progress.emit("updater://progress", &event);
        })
        .await
        .map_err(|e| e.to_string())?;

    let _ = app.emit(
        "updater://progress",
        &UpdateDownloadProgressEvent {
            stage: "launching".to_string(),
            downloaded_bytes: info.asset_size.unwrap_or(0),
            total_bytes: info.asset_size,
            percent: 100.0,
            message: "Launching installer...".to_string(),
        },
    );

    clipo_core::updater::AppUpdater::launch_installer(&file_path).map_err(|e| e.to_string())?;

    let _ = app.emit(
        "updater://progress",
        &UpdateDownloadProgressEvent {
            stage: "completed".to_string(),
            downloaded_bytes: info.asset_size.unwrap_or(0),
            total_bytes: info.asset_size,
            percent: 100.0,
            message: "Installer launched. Closing Clipo...".to_string(),
        },
    );

    state
        .is_quitting
        .store(true, std::sync::atomic::Ordering::SeqCst);
    let app_to_exit = app.clone();
    let queue = state.queue.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        queue.shutdown_all_processes().await;
        app_to_exit.exit(0);
    });

    Ok(UpdateDownloadResult {
        file_path: file_path.to_string_lossy().to_string(),
        sha256,
        verified,
        launched: true,
    })
}

#[tauri::command]
pub async fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err("Only https:// external URLs are permitted.".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| format!("Failed to open URL: {e}"))
}
