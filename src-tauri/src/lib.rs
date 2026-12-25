pub mod commands;

use std::sync::Arc;

use clipo_core::{
    binaries::BinaryManager, db::Database, extractor::Extractor, queue::QueueEngine,
    QueueProgressEvent,
};
use tauri::{Emitter, Manager};

pub struct AppState {
    pub db: Database,
    pub binaries: Arc<BinaryManager>,
    pub extractor: Extractor,
    pub queue: Arc<QueueEngine>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_data_dir)?;

            let db = Database::open(&app_data_dir.join("clipo.db"))?;
            let settings = db.get_settings().unwrap_or_default();
            let _ = std::fs::create_dir_all(&settings.download_dir);

            let binaries = Arc::new(BinaryManager::new(app_data_dir));
            let extractor = Extractor::new(binaries.clone());

            let (progress_tx, _) = tokio::sync::broadcast::channel::<QueueProgressEvent>(256);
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

            let queue_for_init = queue.clone();
            let initial_max_concurrent = settings.max_concurrent.max(1);
            tauri::async_runtime::spawn(async move {
                queue_for_init
                    .set_max_concurrent(initial_max_concurrent)
                    .await;
            });

            app.manage(AppState {
                db,
                binaries,
                extractor,
                queue,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Clipo Tauri application");
}
