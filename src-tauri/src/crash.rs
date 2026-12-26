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

fn redact_header_value(line: &str) -> String {
    let lower = line.to_ascii_lowercase();
    for header in ["set-cookie:", "cookie:"] {
        if let Some(pos) = lower.find(header) {
            let preceded_ok = pos == 0
                || lower[..pos]
                    .chars()
                    .next_back()
                    .is_some_and(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-');
            if preceded_ok {
                let end = pos + header.len();
                return format!("{} [REDACTED]", &line[..end]);
            }
        }
    }
    line.to_string()
}

fn redact_cookie_kv(input: &str) -> String {
    const KEYS: [&str; 5] = [
        "__secure-1psid=",
        "__secure-3psid=",
        "sapisid=",
        "login_info=",
        "sid=",
    ];

    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    let bytes = input.as_bytes();

    while i < bytes.len() {
        let rest = &input[i..];
        let mut matched_key: Option<&str> = None;
        for key in KEYS {
            if rest.len() >= key.len() && rest[..key.len()].eq_ignore_ascii_case(key) {
                let prev_ok = i == 0
                    || input[..i]
                        .chars()
                        .next_back()
                        .is_some_and(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-');
                if prev_ok {
                    matched_key = Some(key);
                    break;
                }
            }
        }

        if let Some(key) = matched_key {
            let key_end = i + key.len();
            out.push_str(&input[i..key_end]);
            out.push_str("[REDACTED]");
            let mut j = key_end;
            while j < bytes.len() {
                let ch = bytes[j] as char;
                if ch.is_ascii_whitespace()
                    || matches!(ch, ';' | ',' | '"' | '\'' | '&' | ')' | ']' | '}')
                {
                    break;
                }
                j += 1;
            }
            i = j;
        } else {
            let Some(ch) = rest.chars().next() else {
                break;
            };
            out.push(ch);
            i += ch.len_utf8();
        }
    }

    out
}

pub(crate) fn sanitize_crash_text(raw: &str) -> String {
    let mut lines = Vec::new();
    for line in raw.split('\n') {
        let header_redacted = redact_header_value(line);
        lines.push(redact_cookie_kv(&header_redacted));
    }
    lines.join("\n")
}

pub fn record_fatal_error(kind: &str, summary: &str, details: &str) {
    let log_path = crash_log_path();
    if let Some(parent) = log_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    let safe_summary = sanitize_crash_text(summary);
    let safe_details = sanitize_crash_text(details);

    let timestamp = chrono::Utc::now().to_rfc3339();
    let version = env!("CARGO_PKG_VERSION");
    let entry = format!(
        "========================================\n\
         [{timestamp}] Clipo v{version} — {kind}\n\
         Summary: {safe_summary}\n\
         Details:\n{safe_details}\n\n"
    );

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&log_path) {
        let _ = file.write_all(entry.as_bytes());
        let _ = file.flush();
    }

    if !DIALOG_SHOWN.swap(true, Ordering::SeqCst) {
        let dialog_title = format!("Clipo v{version} — {kind}");
        let dialog_body = format!(
            "Clipo encountered a fatal error and had to close.\n\n\
             {safe_summary}\n\n\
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

#[cfg(test)]
mod tests {
    use super::sanitize_crash_text;

    #[test]
    fn redacts_cookie_headers_and_known_auth_tokens() {
        let raw = "Header error\n\
                   Cookie: SID=secret1; SAPISID=secret2\n\
                   Set-Cookie: __Secure-1PSID=secret3; HttpOnly\n\
                   token=__Secure-3PSID=secret4&LOGIN_INFO=secret5; ok=1\n\
                   Location: src/lib.rs:42:9";
        let sanitized = sanitize_crash_text(raw);
        assert!(sanitized.contains("Cookie: [REDACTED]"));
        assert!(sanitized.contains("Set-Cookie: [REDACTED]"));
        assert!(sanitized.contains("__Secure-3PSID=[REDACTED]&LOGIN_INFO=[REDACTED]; ok=1"));
        assert!(sanitized.contains("Location: src/lib.rs:42:9"));
        for secret in ["secret1", "secret2", "secret3", "secret4", "secret5"] {
            assert!(!sanitized.contains(secret));
        }
    }

    #[test]
    fn leaves_unrelated_identifiers_untouched() {
        let raw = "RESID=12345; SESSION_ID=abc; normal=value";
        assert_eq!(sanitize_crash_text(raw), raw);
    }
}
