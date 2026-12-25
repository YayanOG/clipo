use std::backtrace::Backtrace;
use std::fs::OpenOptions;
use std::io::Write;
use std::panic::PanicHookInfo;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

static DIALOG_SHOWN: AtomicBool = AtomicBool::new(false);

pub fn crash_log_path() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        PathBuf::from(local_app_data).join("Clipo").join("crash.log")
    } else {
        std::env::temp_dir().join("clipo-crash.log")
    }
}

pub fn record_fatal_error(kind: &str, summary: &str, details: &str) {
    let log_path = crash_log_path();
    if let Some(parent) = log_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    let timestamp = chrono::Utc::now().to_rfc3339();
    let version = env!("CARGO_PKG_VERSION");
    let entry = format!(
        "========================================\n\
         [{timestamp}] Clipo v{version} — {kind}\n\
         Summary: {summary}\n\
         Details:\n{details}\n\n"
    );

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&log_path) {
        let _ = file.write_all(entry.as_bytes());
        let _ = file.flush();
    }

    if !DIALOG_SHOWN.swap(true, Ordering::SeqCst) {
        let dialog_title = format!("Clipo v{version} — {kind}");
        let dialog_body = format!(
            "Clipo encountered a fatal error and had to close.\n\n\
             {summary}\n\n\
             A diagnostic log has been saved to:\n{}",
            log_path.display()
        );
        show_error_dialog(&dialog_title, &dialog_body);
    }
}

pub fn install_panic_hook() {
    std::panic::set_hook(Box::new(|info: &PanicHookInfo<'_>| {
        let message = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "Unknown panic payload".to_string()
        };

        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown location".to_string());

        let summary = format!("{message}\nLocation: {location}");
        let backtrace = Backtrace::force_capture().to_string();

        eprintln!("FATAL PANIC: {summary}\n{backtrace}");
        record_fatal_error("Panic", &summary, &backtrace);
    }));
}

#[cfg(target_os = "windows")]
fn show_error_dialog(title: &str, body: &str) {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    const MB_OK: u32 = 0x0000_0000;
    const MB_ICONERROR: u32 = 0x0000_0010;
    const MB_TOPMOST: u32 = 0x0004_0000;

    extern "system" {
        fn MessageBoxW(
            hwnd: *mut core::ffi::c_void,
            lp_text: *const u16,
            lp_caption: *const u16,
            u_type: u32,
        ) -> i32;
    }

    let wide_text: Vec<u16> = OsStr::new(body)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let wide_title: Vec<u16> = OsStr::new(title)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let _ = MessageBoxW(
            std::ptr::null_mut(),
            wide_text.as_ptr(),
            wide_title.as_ptr(),
            MB_OK | MB_ICONERROR | MB_TOPMOST,
        );
    }
}

#[cfg(not(target_os = "windows"))]
fn show_error_dialog(title: &str, body: &str) {
    eprintln!("{title}\n{body}");
}
