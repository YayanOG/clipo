pub mod commands;
mod cookie_browser;
mod crash;

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};

use clipo_core::{
    binaries::BinaryManager, db::Database, extractor::Extractor, queue::QueueEngine,
    updater::AppUpdater, AppLanguage, QueueProgressEvent,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

const TRAY_ICON_ID: &str = "clipo-tray";

pub struct TrayHandles {
    pub open_item: MenuItem<tauri::Wry>,
    pub quit_item: MenuItem<tauri::Wry>,
    pub language: Arc<Mutex<AppLanguage>>,
}

pub struct AppState {
    pub db: Database,
    pub binaries: Arc<BinaryManager>,
    pub extractor: Extractor,
    pub queue: Arc<QueueEngine>,
    pub updater: Arc<AppUpdater>,
    pub is_quitting: Arc<AtomicBool>,
    pub tray: TrayHandles,
}

fn restore_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub(crate) fn tray_labels(language: AppLanguage) -> (&'static str, &'static str) {
    match language {
        AppLanguage::Es => ("Abrir Clipo", "Salir completamente"),
        AppLanguage::En => ("Open Clipo", "Quit completely"),
    }
}

fn format_tray_tooltip(
    active_count: usize,
    avg_percent: Option<f64>,
    language: AppLanguage,
) -> String {
    match (language, active_count) {
        (_, 0) => "Clipo".to_string(),
        (AppLanguage::Es, 1) => match avg_percent {
            Some(p) if p > 0.0 => format!("Clipo — 1 descarga en curso ({:.0}%)", p.round()),
            _ => "Clipo — 1 descarga en curso".to_string(),
        },
        (AppLanguage::Es, n) => match avg_percent {
            Some(p) if p > 0.0 => format!("Clipo — {n} descargas en curso ({:.0}%)", p.round()),
            _ => format!("Clipo — {n} descargas en curso"),
        },
        (AppLanguage::En, 1) => match avg_percent {
            Some(p) if p > 0.0 => format!("Clipo — 1 download in progress ({:.0}%)", p.round()),
            _ => "Clipo — 1 download in progress".to_string(),
        },
        (AppLanguage::En, n) => match avg_percent {
            Some(p) if p > 0.0 => {
                format!("Clipo — {n} downloads in progress ({:.0}%)", p.round())
            }
            _ => format!("Clipo — {n} downloads in progress"),
        },
    }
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
            let is_quitting = Arc::new(AtomicBool::new(false));

            let (open_label, quit_label) = tray_labels(settings.language);
            let open_item = MenuItem::with_id(app, "tray-open", open_label, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "tray-quit", quit_label, true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&open_item, &quit_item])?;
            let tray_language = Arc::new(Mutex::new(settings.language));

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ICON_ID)
                .menu(&tray_menu)
                .tooltip("Clipo")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray-open" => {
                        restore_main_window(app);
                    }
                    "tray-quit" => {
                        let app_handle = app.clone();
                        let state = app.state::<AppState>();
                        state.is_quitting.store(true, Ordering::SeqCst);
                        let queue = state.queue.clone();
                        tauri::async_runtime::spawn(async move {
                            queue.shutdown_all_processes().await;
                            app_handle.exit(0);
                        });
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        restore_main_window(tray.app_handle());
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let tray_icon = tray_builder.build(app)?;

            let app_handle = app.handle().clone();
            let queue_for_tray = queue.clone();
            let tray_language_for_loop = tray_language.clone();
            let mut progress_rx = progress_tx.subscribe();
            tauri::async_runtime::spawn(async move {
                let mut last_tooltip = String::from("Clipo");
                loop {
                    match progress_rx.recv().await {
                        Ok(event) => {
                            let _ = app_handle.emit("queue://progress", &event);
                            let (active_count, avg_percent) =
                                queue_for_tray.active_downloads_summary();
                            let lang = tray_language_for_loop
                                .lock()
                                .map(|g| *g)
                                .unwrap_or(AppLanguage::Es);
                            let tooltip = format_tray_tooltip(active_count, avg_percent, lang);
                            if tooltip != last_tooltip {
                                let _ = tray_icon.set_tooltip(Some(&tooltip));
                                last_tooltip = tooltip;
                            }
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
                is_quitting,
                tray: TrayHandles {
                    open_item,
                    quit_item,
                    language: tray_language,
                },
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.is_quitting.load(Ordering::SeqCst) {
                    return;
                }
                let minimize_enabled = state
                    .db
                    .get_settings()
                    .map(|s| s.minimize_to_tray_on_active_downloads)
                    .unwrap_or(true);
                if minimize_enabled && state.queue.has_active_downloads() {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    state.is_quitting.store(true, Ordering::SeqCst);
                    if let Some(cw) = window
                        .app_handle()
                        .get_webview_window("clipo-cookie-browser")
                    {
                        let _ = cw.close();
                    }
                    if state.queue.has_active_downloads() {
                        api.prevent_close();
                        let app_handle = window.app_handle().clone();
                        let queue = state.queue.clone();
                        tauri::async_runtime::spawn(async move {
                            queue.shutdown_all_processes().await;
                            app_handle.exit(0);
                        });
                    }
                }
            }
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
