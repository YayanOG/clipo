use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use clipo_core::cookie_store::{
    clear_cookie_webview_data, cookies_webview_dir, delete_cookie_profile as delete_profile_file,
    import_cookie_file, list_cookie_profiles as list_profiles_on_disk, resolve_profile_path,
    save_cookie_profile, CookieEntryInput,
};
use clipo_core::extractor::append_js_runtime_args;
use clipo_core::process_util::configure_tokio_command_no_window;
use clipo_core::{AppSettings, CookieBrowserStatus, CookieProfileInfo, CookieTestResult};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};

use crate::AppState;

const COOKIE_WINDOW_LABEL: &str = "clipo-cookie-browser";
const DEFAULT_TEST_URL: &str = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

fn parse_http_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("URL must start with http:// or https://".to_string());
    }
    Url::parse(trimmed).map_err(|e| format!("Invalid URL: {e}"))
}

fn paths_equal(a: &str, b: &str) -> bool {
    #[cfg(windows)]
    {
        a.trim()
            .replace('/', "\\")
            .eq_ignore_ascii_case(&b.trim().replace('/', "\\"))
    }
    #[cfg(not(windows))]
    {
        a.trim() == b.trim()
    }
}

#[tauri::command]
pub async fn open_cookie_browser(
    app: AppHandle,
    url: String,
) -> Result<CookieBrowserStatus, String> {
    let parsed_url = parse_http_url(&url)?;
    let profile_dir = cookies_webview_dir();
    std::fs::create_dir_all(&profile_dir)
        .map_err(|e| format!("Failed to create cookie browser profile directory: {e}"))?;

    if let Some(existing) = app.get_webview_window(COOKIE_WINDOW_LABEL) {
        let _ = existing.navigate(parsed_url.clone());
        let _ = existing.show();
        let _ = existing.set_focus();
        let current_url = existing.url().ok().map(|u| u.to_string()).or_else(|| Some(parsed_url.to_string()));
        return Ok(CookieBrowserStatus {
            open: true,
            current_url,
            profile_dir: profile_dir.to_string_lossy().to_string(),
        });
    }

    let window = WebviewWindowBuilder::new(
        &app,
        COOKIE_WINDOW_LABEL,
        WebviewUrl::External(parsed_url.clone()),
    )
    .title("Clipo — Sign in to extract cookies")
    .inner_size(1060.0, 760.0)
    .min_inner_size(640.0, 480.0)
    .center()
    .resizable(true)
    .data_directory(profile_dir.clone())
    .build()
    .map_err(|e| format!("Failed to open cookie browser window: {e}"))?;

    let _ = window.set_focus();

    Ok(CookieBrowserStatus {
        open: true,
        current_url: Some(parsed_url.to_string()),
        profile_dir: profile_dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub async fn get_cookie_browser_status(app: AppHandle) -> Result<CookieBrowserStatus, String> {
    let profile_dir = cookies_webview_dir().to_string_lossy().to_string();
    if let Some(win) = app.get_webview_window(COOKIE_WINDOW_LABEL) {
        let current_url = win.url().ok().map(|u| u.to_string());
        Ok(CookieBrowserStatus {
            open: true,
            current_url,
            profile_dir,
        })
    } else {
        Ok(CookieBrowserStatus {
            open: false,
            current_url: None,
            profile_dir,
        })
    }
}

#[tauri::command]
pub async fn close_cookie_browser(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(COOKIE_WINDOW_LABEL) {
        win.close()
            .map_err(|e| format!("Failed to close cookie browser window: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn extract_cookie_browser_session(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_name: String,
    close_after: bool,
    activate: bool,
) -> Result<CookieProfileInfo, String> {
    let win = app
        .get_webview_window(COOKIE_WINDOW_LABEL)
        .ok_or_else(|| "Cookie browser window is not open. Launch it and sign in first.".to_string())?;

    let win_for_cookies = win.clone();
    // On Windows WebView2, `WebviewWindow::cookies()` must run off the sync handler thread
    // to avoid deadlocking the WebView2 message pump (see wry#583).
    let raw_cookies = tokio::task::spawn_blocking(move || win_for_cookies.cookies())
        .await
        .map_err(|e| format!("Cookie extraction task failed: {e}"))?
        .map_err(|e| format!("Failed to read cookies from WebView2: {e}"))?;

    let now_unix = chrono::Utc::now().timestamp();
    let entries: Vec<CookieEntryInput> = raw_cookies
        .into_iter()
        .filter_map(|c| {
            let domain = c.domain()?.to_string();
            let path = c.path().unwrap_or("/").to_string();
            let secure = c.secure().unwrap_or(false);
            let http_only = c.http_only().unwrap_or(false);
            let expiry = match c.expires_datetime() {
                Some(dt) => {
                    let ts = dt.unix_timestamp();
                    if ts > 0 && ts <= now_unix {
                        return None;
                    }
                    ts.max(0) as u64
                }
                None => 0,
            };
            let include_subdomains = domain.starts_with('.');
            Some(CookieEntryInput {
                domain,
                include_subdomains,
                path,
                secure,
                http_only,
                expiry,
                name: c.name().to_string(),
                value: c.value().to_string(),
            })
        })
        .collect();

    if entries.is_empty() {
        return Err(
            "No cookies were found in the browser session yet. Please sign in and try again."
                .to_string(),
        );
    }

    let mut settings = state.db.get_settings().map_err(|e| e.to_string())?;
    let mut info = save_cookie_profile(&profile_name, &entries, settings.cookies_file.as_deref())
        .map_err(|e| e.to_string())?;

    if activate {
        settings.cookies_file = Some(info.file_path.clone());
        settings.use_cookies = true;
        state.db.save_settings(&settings).map_err(|e| e.to_string())?;
        info.active = true;
    }

    if close_after {
        let _ = win.close();
    }

    Ok(info)
}

#[tauri::command]
pub async fn list_cookie_profiles(
    state: State<'_, AppState>,
) -> Result<Vec<CookieProfileInfo>, String> {
    let settings = state.db.get_settings().map_err(|e| e.to_string())?;
    list_profiles_on_disk(settings.cookies_file.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn import_cookie_profile(
    state: State<'_, AppState>,
    source_path: String,
    profile_name: Option<String>,
    activate: bool,
) -> Result<CookieProfileInfo, String> {
    let mut settings = state.db.get_settings().map_err(|e| e.to_string())?;
    let mut info = import_cookie_file(
        Path::new(&source_path),
        profile_name.as_deref(),
        settings.cookies_file.as_deref(),
    )
    .map_err(|e| e.to_string())?;

    if activate {
        settings.cookies_file = Some(info.file_path.clone());
        settings.use_cookies = true;
        state.db.save_settings(&settings).map_err(|e| e.to_string())?;
        info.active = true;
    }

    Ok(info)
}

#[tauri::command]
pub async fn delete_cookie_profile(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<(), String> {
    let target_path = resolve_profile_path(&profile_name);
    let target_str = target_path.to_string_lossy().to_string();

    delete_profile_file(&profile_name).map_err(|e| e.to_string())?;

    let mut settings = state.db.get_settings().map_err(|e| e.to_string())?;
    if settings
        .cookies_file
        .as_deref()
        .is_some_and(|active| paths_equal(active, &target_str))
    {
        settings.cookies_file = None;
        settings.use_cookies = false;
        state.db.save_settings(&settings).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
pub async fn activate_cookie_profile(
    state: State<'_, AppState>,
    profile_name: Option<String>,
) -> Result<AppSettings, String> {
    let mut settings = state.db.get_settings().map_err(|e| e.to_string())?;
    match profile_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => {
            let path = resolve_profile_path(name);
            if !path.is_file() {
                return Err(format!("Cookie profile '{name}' was not found."));
            }
            settings.cookies_file = Some(path.to_string_lossy().to_string());
            settings.use_cookies = true;
        }
        None => {
            settings.cookies_file = None;
            settings.use_cookies = false;
        }
    }
    state.db.save_settings(&settings).map_err(|e| e.to_string())?;
    Ok(settings)
}

#[tauri::command]
pub async fn test_cookie_profile(
    state: State<'_, AppState>,
    profile_name: String,
    test_url: Option<String>,
) -> Result<CookieTestResult, String> {
    let path = resolve_profile_path(&profile_name);
    if !path.is_file() {
        return Ok(CookieTestResult {
            ok: false,
            profile_name,
            message: "Cookie profile file does not exist.".to_string(),
        });
    }

    let ytdlp = state
        .binaries
        .resolve_binary("yt-dlp")
        .ok_or_else(|| "yt-dlp binary is not installed".to_string())?;

    let target_url = test_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_TEST_URL)
        .to_string();

    let mut args = vec![
        "--simulate".to_string(),
        "--no-playlist".to_string(),
        "--encoding".to_string(),
        "utf-8".to_string(),
        "--cookies".to_string(),
        path.to_string_lossy().to_string(),
    ];
    append_js_runtime_args(&mut args, &state.binaries);
    args.push("--".to_string());
    args.push(target_url);

    let mut cmd = tokio::process::Command::new(ytdlp);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8");
    configure_tokio_command_no_window(&mut cmd);

    let output = tokio::time::timeout(Duration::from_secs(30), cmd.output())
        .await
        .map_err(|_| "Cookie test timed out after 30 seconds.".to_string())?
        .map_err(|e| format!("Failed to run yt-dlp cookie test: {e}"))?;

    if output.status.success() {
        Ok(CookieTestResult {
            ok: true,
            profile_name,
            message: "yt-dlp accepted this cookie profile successfully.".to_string(),
        })
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr
            .lines()
            .map(str::trim)
            .rfind(|l| !l.is_empty())
            .unwrap_or("yt-dlp rejected or failed to use this cookie profile.")
            .to_string();
        Ok(CookieTestResult {
            ok: false,
            profile_name,
            message: msg,
        })
    }
}

#[tauri::command]
pub async fn clear_cookie_browser_session(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(COOKIE_WINDOW_LABEL) {
        let _ = win.close();
        tokio::time::sleep(Duration::from_millis(350)).await;
    }
    clear_cookie_webview_data().map_err(|e| e.to_string())
}
