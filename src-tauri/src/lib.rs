pub mod commands;
mod cookie_browser;
mod crash;

use std::sync::Arc;

use clipo_core::{
    binaries::BinaryManager, db::Database, extractor::Extractor, queue::QueueEngine,
    updater::AppUpdater, QueueProgressEvent,
};
use tauri::{Emitter, Manager};

pub struct AppState {
    pub db: Database,
    pub binaries: Arc<BinaryManager>,
    pub extractor: Extractor,
    pub queue: Arc<QueueEngine>,
    pub updater: Arc<AppUpdater>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    crash::install_panic_hook();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| std::io::Error::other(format!("Failed to resolve app data directory: {e}")))?;
            std::fs::create_dir_all(&app_data_dir).map_err(|e| {
                std::io::Error::other(format!(
                    "Failed to create app data directory '{}': {e}",
                    app_data_dir.display()
                ))
            })?;

            let db_path = app_data_dir.join("clipo.db");
            let db = Database::open(&db_path).map_err(|e| {
                std::io::Error::other(format!(
                    "Failed to open SQLite database '{}': {e}",
                    db_path.display()
                ))
            })?;
            let settings = db.get_settings().unwrap_or_default();
            let _ = std::fs::create_dir_all(&settings.download_dir);

            let binaries = Arc::new(BinaryManager::new(app_data_dir));
            let extractor = Extractor::new(binaries.clone());
            let updater = Arc::new(AppUpdater::new());

            let (progress_tx, _) = tokio::sync::broadcast::channel::<QueueProgressEvent>(512);
            let queue = QueueEngine::new(db.clone(), binaries.clone(), progress_tx.clone());

            let app_handle = app.handle().clone();
            let mut progress_rx = progress_tx.subscribe();
            tauri::async_runtime::spawn(async move {
                loop {
                    match progress_rx.recv().await {
                        Ok(event) => {
                            let _ = app_handle.emit("queue://progress", &event);
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                    }
                }
            });

            let queue_for_dispatch = queue.clone();
            let initial_max_concurrent = settings.max_concurrent.max(1);
            tauri::async_runtime::spawn(async move {
                queue_for_dispatch
                    .set_max_concurrent(initial_max_concurrent)
                    .await;
                queue_for_dispatch.run_dispatcher().await;
            });

            app.manage(AppState {
                db,
                binaries,
                extractor,
                queue,
                updater,
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::check_binaries,
            commands::install_or_update_binaries,
            commands::extract_metadata,
            commands::search_videos,
            commands::preview_command,
            commands::get_queue,
            commands::enqueue_download,
            commands::pause_download,
            commands::resume_download,
            commands::cancel_download,
            commands::retry_download,
            commands::remove_queue_item,
            commands::clear_finished_queue,
            commands::get_history,
            commands::delete_history_item,
            commands::clear_history,
            commands::get_templates,
            commands::upsert_template,
            commands::delete_template,
            commands::get_settings,
            commands::update_settings,
            commands::open_path_in_explorer,
            commands::get_app_version,
            commands::check_for_updates,
            commands::download_and_install_update,
            commands::open_external_url,
            cookie_browser::open_cookie_browser,
            cookie_browser::get_cookie_browser_status,
            cookie_browser::close_cookie_browser,
            cookie_browser::extract_cookie_browser_session,
            cookie_browser::list_cookie_profiles,
            cookie_browser::import_cookie_profile,
            cookie_browser::delete_cookie_profile,
            cookie_browser::activate_cookie_profile,
            cookie_browser::test_cookie_profile,
            cookie_browser::clear_cookie_browser_session,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        let bt = std::backtrace::Backtrace::force_capture().to_string();
        crash::record_fatal_error("Startup Error", &err.to_string(), &bt);
        std::process::exit(1);
    }
}
