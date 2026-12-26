use crate::binaries::BinaryManager;
use crate::models::{
    AppSettings, DownloadEngine, DownloadMode, EnqueueRequest, MediaChapter, MediaFormat,
    MediaMetadata, ParsedProgress, PlaylistEntryMetadata, SubtitleTrack,
};
use crate::process_util::configure_tokio_command_no_window;
use anyhow::{anyhow, Context, Result};
use regex::Regex;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, OnceLock};

pub const PROGRESS_TEMPLATE: &str = "download:CLIPO_PROG|%(progress._percent_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.filename)s";
pub const AFTER_MOVE_TEMPLATE: &str = "after_move:CLIPO_FILE|%(filepath)s";
const DEFAULT_FILENAME_TEMPLATE: &str = "%(title)s [%(id)s].%(ext)s";
const ARIA2C_DOWNLOADER_ARGS: &str = "aria2c:-x 16 -s 16 -k 1M --file-allocation=none --summary-interval=1 --console-log-level=notice";

/// Returns `true` only for non-streaming direct file URLs where aria2c excels.
pub fn is_direct_download_url(url: &str) -> bool {
    let trimmed = url.trim();
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or("");
    if without_scheme.is_empty() {
        return false;
    }

    let (authority, rest) = match without_scheme.find('/') {
        Some(idx) => (&without_scheme[..idx], &without_scheme[idx..]),
        None => return false,
    };

    let host = authority
        .split('@')
        .next_back()
        .unwrap_or(authority)
        .split(':')
        .next()
        .unwrap_or(authority)
        .to_ascii_lowercase();

    const STREAMING_HOSTS: [&str; 11] = [
        "youtube",
        "youtu.be",
        "vimeo",
        "dailymotion",
        "twitch",
        "reddit",
        "tiktok",
        "twitter",
        "x.com",
        "instagram",
        "facebook",
    ];
    if STREAMING_HOSTS.iter().any(|h| host.contains(h)) {
        return false;
    }

    let path = rest
        .split('#')
        .next()
        .unwrap_or(rest)
        .split('?')
        .next()
        .unwrap_or(rest)
        .to_ascii_lowercase();

    const DIRECT_EXTS: [&str; 10] = [
        ".mp4", ".mkv", ".webm", ".mov", ".mp3", ".m4a", ".flac", ".wav", ".zip", ".bin",
    ];
    DIRECT_EXTS.iter().any(|ext| path.ends_with(ext))
}

fn push_native_speed_args(args: &mut Vec<String>, fragments: u8) {
    args.push("--concurrent-fragments".to_string());
    args.push(fragments.clamp(1, 16).to_string());
    args.push("--retries".to_string());
    args.push("infinite".to_string());
    args.push("--fragment-retries".to_string());
    args.push("infinite".to_string());
}

fn push_aria2c_args(args: &mut Vec<String>) {
    args.push("--downloader".to_string());
    args.push("aria2c".to_string());
    args.push("--downloader-args".to_string());
    args.push(ARIA2C_DOWNLOADER_ARGS.to_string());
}

pub struct Extractor {
    binaries: Arc<BinaryManager>,
}

/// Returns `true` if the URL points to a YouTube host (case-insensitive).
pub fn is_youtube_url(url: &str) -> bool {
    let trimmed = url.trim();
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);
    let authority = without_scheme.split('/').next().unwrap_or(without_scheme);
    let host = authority
        .split('@')
        .next_back()
        .unwrap_or(authority)
        .split(':')
        .next()
        .unwrap_or(authority)
        .to_ascii_lowercase();

    matches!(
        host.as_str(),
        "youtube.com" | "youtu.be" | "music.youtube.com" | "m.youtube.com"
    ) || host.ends_with(".youtube.com")
        || host.ends_with(".youtu.be")
}

fn is_youtube_premium_format_id(format_id: &str) -> bool {
    let base_id = format_id
        .split(['-', '.'])
        .next()
        .unwrap_or(format_id)
        .trim();
    matches!(
        base_id,
        "356" | "616" | "617" | "712" | "721" | "141" | "774"
    )
}

fn selector_targets_youtube_premium(selector: &str) -> bool {
    selector
        .split(|c: char| {
            c.is_whitespace() || matches!(c, '+' | '/' | ',' | '"' | '\'' | '(' | ')')
        })
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .any(is_youtube_premium_format_id)
}

fn custom_args_target_youtube_premium(raw: &str) -> bool {
    let tokens = tokenize_args(raw);
    let mut i = 0;
    while i < tokens.len() {
        let tok = tokens[i].as_str();
        if tok == "-f" || tok == "--format" {
            if let Some(next) = tokens.get(i + 1) {
                if selector_targets_youtube_premium(next) {
                    return true;
                }
            }
            i += 2;
            continue;
        }
        if let Some(rest) = tok.strip_prefix("--format=") {
            if selector_targets_youtube_premium(rest) {
                return true;
            }
        } else if !tok.starts_with("--") {
            if let Some(after_f) = tok.strip_prefix("-f").filter(|s| !s.is_empty()) {
                let rest = after_f.strip_prefix('=').unwrap_or(after_f);
                if selector_targets_youtube_premium(rest) {
                    return true;
                }
            } else if !tok.starts_with('-')
                && tok.contains('+')
                && selector_targets_youtube_premium(tok)
            {
                return true;
            }
        }
        i += 1;
    }
    false
}

/// Returns `true` when a format represents a YouTube Premium / enhanced bitrate stream.
pub fn is_youtube_premium_format(
    format_id: &str,
    format_note: Option<&str>,
    is_youtube: bool,
) -> bool {
    if let Some(note) = format_note {
        let lower = note.to_ascii_lowercase();
        if lower.contains("premium") || lower.contains("enhanced") {
            return true;
        }
    }

    if is_youtube {
        return is_youtube_premium_format_id(format_id);
    }

    false
}

/// Returns `true` if a download request explicitly targets a YouTube Premium format ID.
pub fn request_targets_youtube_premium(req: &EnqueueRequest) -> bool {
    if !is_youtube_url(&req.url) {
        return false;
    }

    if req
        .video_format_id
        .as_deref()
        .is_some_and(|id| is_youtube_premium_format(id, None, true))
    {
        return true;
    }

    if req
        .audio_format_ids
        .iter()
        .any(|id| is_youtube_premium_format(id, None, true))
    {
        return true;
    }

    if req
        .format_selector
        .as_deref()
        .is_some_and(selector_targets_youtube_premium)
    {
        return true;
    }

    req.custom_args
        .as_deref()
        .is_some_and(custom_args_target_youtube_premium)
}

fn has_extractor_args(args: &[String]) -> bool {
    args.iter()
        .any(|a| a == "--extractor-args" || a.starts_with("--extractor-args="))
}

fn has_cookie_args(args: &[String]) -> bool {
    args.iter().any(|a| {
        a == "--cookies"
            || a.starts_with("--cookies=")
            || a == "--cookies-from-browser"
            || a.starts_with("--cookies-from-browser=")
    })
}

/// Appends experimental `ios` player client args to expose 1080p Premium formats when no cookies are configured.
pub fn append_youtube_premium_experimental_args(
    args: &mut Vec<String>,
    url: &str,
    cookies_file: Option<&str>,
    cookies_from_browser: Option<&str>,
    settings: &AppSettings,
) {
    if settings.youtube_premium_ios_experimental
        && is_youtube_url(url)
        && non_empty(cookies_file).is_none()
        && non_empty(cookies_from_browser).is_none()
        && !has_extractor_args(args)
    {
        args.push("--extractor-args".to_string());
        args.push("youtube:player_client=default,ios;formats=missing_pot".to_string());
    }
}

/// Appends YouTube client flags tailored for downloads:
/// - Only enables experimental `ios;formats=missing_pot` when the request explicitly targets a Premium format.
/// - Otherwise excludes `visionos` when a JS runtime is available to avoid broken `c=VISIONOS` HTTPS duplicates.
pub fn append_youtube_download_client_args(
    args: &mut Vec<String>,
    req: &EnqueueRequest,
    binaries: &BinaryManager,
) {
    if !is_youtube_url(&req.url)
        || non_empty(req.cookies_file.as_deref()).is_some()
        || non_empty(req.cookies_from_browser.as_deref()).is_some()
        || has_cookie_args(args)
        || has_extractor_args(args)
    {
        return;
    }

    if request_targets_youtube_premium(req) {
        args.push("--extractor-args".to_string());
        args.push("youtube:player_client=default,ios;formats=missing_pot".to_string());
    } else if binaries.detect_js_runtime().is_some() {
        args.push("--extractor-args".to_string());
        args.push("youtube:player_client=default,-visionos".to_string());
    }
}

pub fn append_js_runtime_args(args: &mut Vec<String>, binaries: &BinaryManager) {
    if args.iter().any(|a| a == "--js-runtimes" || a == "--no-js-runtimes") {
        return;
    }
    if let Some((runtime, path)) = binaries.detect_js_runtime() {
        args.push("--js-runtimes".to_string());
        args.push(format!("{runtime}:{}", path.display()));
    }
}

impl Extractor {
    pub fn new(binaries: Arc<BinaryManager>) -> Self {
        Self { binaries }
    }

    pub async fn extract_metadata(
        &self,
        url: &str,
        cookies_file: Option<&str>,
        cookies_from_browser: Option<&str>,
    ) -> Result<MediaMetadata> {
        self.extract_metadata_with_settings(
            url,
            cookies_file,
            cookies_from_browser,
            &AppSettings::default(),
        )
        .await
    }

    pub async fn extract_metadata_with_settings(
        &self,
        url: &str,
        cookies_file: Option<&str>,
        cookies_from_browser: Option<&str>,
        settings: &AppSettings,
    ) -> Result<MediaMetadata> {
        let ytdlp = self
            .binaries
            .resolve_binary("yt-dlp")
            .ok_or_else(|| anyhow!("yt-dlp binary is not installed"))?;

        let trimmed = url.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("URL cannot be empty"));
        }

        let mut args = vec![
            "--dump-single-json".to_string(),
            "--no-warnings".to_string(),
            "--encoding".to_string(),
            "utf-8".to_string(),
        ];

        append_js_runtime_args(&mut args, &self.binaries);

        if looks_like_playlist(trimmed) {
            args.push("--flat-playlist".to_string());
        } else {
            args.push("--no-playlist".to_string());
        }

        if let Some(cf) = non_empty(cookies_file) {
            args.push("--cookies".to_string());
            args.push(cf.to_string());
        } else if let Some(browser) = non_empty(cookies_from_browser) {
            args.push("--cookies-from-browser".to_string());
            args.push(browser.to_string());
        }

        let no_cookies =
            non_empty(cookies_file).is_none() && non_empty(cookies_from_browser).is_none();
        if is_youtube_url(trimmed) && no_cookies && !has_extractor_args(&args) {
            if settings.youtube_premium_ios_experimental {
                append_youtube_premium_experimental_args(
                    &mut args,
                    trimmed,
                    cookies_file,
                    cookies_from_browser,
                    settings,
                );
            } else if self.binaries.detect_js_runtime().is_some() {
                args.push("--extractor-args".to_string());
                args.push("youtube:player_client=default,-visionos".to_string());
            }
        }

        args.push("--".to_string());
        args.push(trimmed.to_string());

        let mut cmd = tokio::process::Command::new(ytdlp);
        cmd.args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("PYTHONUNBUFFERED", "1")
            .env("PYTHONIOENCODING", "utf-8");
        configure_tokio_command_no_window(&mut cmd);

        let output = cmd
            .output()
            .await
            .context("Failed to execute yt-dlp for metadata extraction")?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let msg = stderr
                .lines()
                .map(str::trim)
                .rfind(|l| !l.is_empty())
                .unwrap_or("yt-dlp exited with an error");
            return Err(anyhow!("{msg}"));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let value: Value =
            serde_json::from_str(stdout.trim()).context("Failed to parse yt-dlp JSON output")?;

        Ok(parse_metadata_json(&value, trimmed))
    }

    pub async fn search(
        &self,
        query: &str,
        provider: Option<&str>,
        limit: u32,
    ) -> Result<MediaMetadata> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("Search query cannot be empty"));
        }

        if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            return self.extract_metadata(trimmed, None, None).await;
        }

        let ytdlp = self
            .binaries
            .resolve_binary("yt-dlp")
            .ok_or_else(|| anyhow!("yt-dlp binary is not installed"))?;

        let count = limit.max(1);
        let search_expr = match provider.map(|p| p.trim().to_ascii_lowercase()).as_deref() {
            Some("ytmusic") => format!("ytsearch{count}:{trimmed} music"),
            Some("soundcloud") => format!("scsearch{count}:{trimmed}"),
            _ => format!("ytsearch{count}:{trimmed}"),
        };

        let mut args = vec![
            "--dump-single-json".to_string(),
            "--flat-playlist".to_string(),
            "--no-warnings".to_string(),
            "--encoding".to_string(),
            "utf-8".to_string(),
        ];
        append_js_runtime_args(&mut args, &self.binaries);
        args.push("--".to_string());
        args.push(search_expr.clone());

        let mut cmd = tokio::process::Command::new(ytdlp);
        cmd.args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("PYTHONUNBUFFERED", "1")
            .env("PYTHONIOENCODING", "utf-8");
        configure_tokio_command_no_window(&mut cmd);

        let output = cmd
            .output()
            .await
            .context("Failed to execute yt-dlp search")?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let msg = stderr
                .lines()
                .map(str::trim)
                .rfind(|l| !l.is_empty())
                .unwrap_or("yt-dlp search failed");
            return Err(anyhow!("{msg}"));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let value: Value =
            serde_json::from_str(stdout.trim()).context("Failed to parse yt-dlp search JSON")?;

        Ok(parse_metadata_json(&value, &search_expr))
    }
}

fn non_empty(opt: Option<&str>) -> Option<&str> {
    opt.map(str::trim).filter(|s| !s.is_empty())
}

fn looks_like_playlist(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    (lower.contains("list=") && !lower.contains("v="))
        || lower.contains("/playlist")
        || lower.contains("/channel/")
        || lower.contains("/@")
        || lower.contains("/sets/")
}

fn pick_best_thumbnail(value: &Value) -> Option<String> {
    if let Some(thumbs) = value.get("thumbnails").and_then(|v| v.as_array()) {
        let best = thumbs
            .iter()
            .filter_map(|t| {
                let url = t.get("url")?.as_str()?.trim();
                if url.is_empty() {
                    return None;
                }
                let is_https = url.starts_with("https://");
                let pref = t.get("preference").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let w = t.get("width").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let h = t.get("height").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let area = w * h;
                Some((is_https, pref, area, url.to_string()))
            })
            .max_by(|a, b| {
                a.0.cmp(&b.0)
                    .then_with(|| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
                    .then_with(|| a.2.partial_cmp(&b.2).unwrap_or(std::cmp::Ordering::Equal))
            });

        if let Some((_, _, _, url)) = best {
            return Some(url);
        }
    }

    value
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
}

fn format_duration_seconds(seconds: f64) -> String {
    let total = seconds.max(0.0).round() as u64;
    let h = total / 3600;
    let m = (total % 3600) / 60;
    let s = total % 60;
    if h > 0 {
        format!("{h}:{m:02}:{s:02}")
    } else {
        format!("{m}:{s:02}")
    }
}

fn is_https_format(f: &Value) -> bool {
    matches!(
        f.get("protocol")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_ascii_lowercase())
            .as_deref(),
        Some("https" | "http")
    )
}

fn is_visionos_url(f: &Value) -> bool {
    f.get("url")
        .and_then(|v| v.as_str())
        .is_some_and(|u| u.to_ascii_lowercase().contains("c=visionos"))
}

pub fn parse_metadata_json(value: &Value, fallback_url: &str) -> MediaMetadata {
    let str_field = |k: &str| {
        value
            .get(k)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
    };

    let id = str_field("id").unwrap_or_default();
    let webpage_url = str_field("webpage_url");
    let url = webpage_url
        .clone()
        .or_else(|| str_field("original_url"))
        .or_else(|| str_field("url"))
        .unwrap_or_else(|| fallback_url.to_string());
    let title = str_field("title").unwrap_or_else(|| "Untitled".to_string());
    let duration = value.get("duration").and_then(|v| v.as_f64());
    let duration_string = str_field("duration_string")
        .or_else(|| duration.map(format_duration_seconds));

    let raw_entries = value.get("entries").and_then(|v| v.as_array());
    let is_playlist = value.get("_type").and_then(|v| v.as_str()) == Some("playlist")
        || raw_entries.is_some_and(|e| !e.is_empty());

    let entries: Vec<PlaylistEntryMetadata> = raw_entries
        .map(|arr| {
            arr.iter()
                .enumerate()
                .filter_map(|(idx, e)| {
                    if e.is_null() {
                        return None;
                    }
                    let e_id = e
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let e_url = e
                        .get("webpage_url")
                        .or_else(|| e.get("url"))
                        .and_then(|v| v.as_str())
                        .map(|s| {
                            if s.starts_with("http://") || s.starts_with("https://") {
                                s.to_string()
                            } else if !e_id.is_empty() {
                                format!("https://www.youtube.com/watch?v={e_id}")
                            } else {
                                s.to_string()
                            }
                        })
                        .unwrap_or_default();
                    let e_title = e
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Untitled")
                        .to_string();

                    Some(PlaylistEntryMetadata {
                        index: idx + 1,
                        id: e_id,
                        title: e_title,
                        url: e_url,
                        duration: e.get("duration").and_then(|v| v.as_f64()),
                        thumbnail: pick_best_thumbnail(e),
                        uploader: e
                            .get("uploader")
                            .or_else(|| e.get("channel"))
                            .and_then(|v| v.as_str())
                            .map(ToString::to_string),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let playlist_count = value
        .get("playlist_count")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .or(if is_playlist {
            Some(entries.len())
        } else {
            None
        });

    let playlist_title = if is_playlist {
        Some(title.clone())
    } else {
        str_field("playlist_title")
    };

    let extractor = str_field("extractor");
    let is_youtube = extractor
        .as_deref()
        .is_some_and(|e| e.to_ascii_lowercase().contains("youtube"))
        || is_youtube_url(&url);

    let formats: Vec<MediaFormat> = value
        .get("formats")
        .and_then(|v| v.as_array())
        .map(|arr| {
            let has_healthy_non_visionos_https = is_youtube
                && arr
                    .iter()
                    .any(|f| is_https_format(f) && !is_visionos_url(f));

            arr.iter()
                .filter(|f| {
                    !(has_healthy_non_visionos_https && is_https_format(f) && is_visionos_url(f))
                })
                .filter_map(|f| {
                    let format_id = f.get("format_id")?.as_str()?.to_string();
                    let ext = f
                        .get("ext")
                        .and_then(|v| v.as_str())
                        .unwrap_or("unknown")
                        .to_string();
                    let vcodec = f
                        .get("vcodec")
                        .and_then(|v| v.as_str())
                        .map(ToString::to_string);
                    let acodec = f
                        .get("acodec")
                        .and_then(|v| v.as_str())
                        .map(ToString::to_string);
                    let has_video = vcodec
                        .as_deref()
                        .is_some_and(|c| !c.is_empty() && c != "none");
                    let has_audio = acodec
                        .as_deref()
                        .is_some_and(|c| !c.is_empty() && c != "none");

                    let language = f
                        .get("language")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("none"))
                        .map(ToString::to_string);
                    let format_note = f
                        .get("format_note")
                        .and_then(|v| v.as_str())
                        .map(ToString::to_string);
                    let is_premium =
                        is_youtube_premium_format(&format_id, format_note.as_deref(), is_youtube);
                    let audio_track = f
                        .get("audio_track")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(ToString::to_string)
                        .or_else(|| {
                            if has_audio && !has_video {
                                language.clone().or_else(|| format_note.clone())
                            } else {
                                None
                            }
                        });

                    Some(MediaFormat {
                        format_id,
                        ext,
                        resolution: f
                            .get("resolution")
                            .and_then(|v| v.as_str())
                            .map(ToString::to_string),
                        width: f.get("width").and_then(|v| v.as_u64()).map(|n| n as u32),
                        height: f.get("height").and_then(|v| v.as_u64()).map(|n| n as u32),
                        fps: f.get("fps").and_then(|v| v.as_f64()),
                        vcodec,
                        acodec,
                        filesize: f.get("filesize").and_then(|v| v.as_u64()),
                        filesize_approx: f.get("filesize_approx").and_then(|v| v.as_u64()),
                        tbr: f.get("tbr").and_then(|v| v.as_f64()),
                        vbr: f.get("vbr").and_then(|v| v.as_f64()),
                        abr: f.get("abr").and_then(|v| v.as_f64()),
                        format_note,
                        has_video,
                        has_audio,
                        language,
                        language_preference: f.get("language_preference").and_then(|v| v.as_i64()),
                        audio_channels: f.get("audio_channels").and_then(|v| v.as_u64()).map(|n| n as u32),
                        asr: f.get("asr").and_then(|v| v.as_u64()).map(|n| n as u32),
                        audio_track,
                        is_premium,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let chapters: Vec<MediaChapter> = value
        .get("chapters")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|c| {
                    let start_time = c.get("start_time")?.as_f64()?;
                    let end_time = c.get("end_time")?.as_f64()?;
                    let title = c
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Chapter")
                        .to_string();
                    Some(MediaChapter {
                        title,
                        start_time,
                        end_time,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let mut subtitles = Vec::new();
    for (field, is_auto) in [("subtitles", false), ("automatic_captions", true)] {
        if let Some(map) = value.get(field).and_then(|v| v.as_object()) {
            let mut sorted: BTreeMap<&String, &Value> = BTreeMap::new();
            for (k, v) in map {
                sorted.insert(k, v);
            }
            for (lang, tracks) in sorted {
                let mut exts = Vec::new();
                let mut name = lang.clone();
                if let Some(arr) = tracks.as_array() {
                    for t in arr {
                        if let Some(n) = t.get("name").and_then(|v| v.as_str()) {
                            if !n.trim().is_empty() {
                                name = n.to_string();
                            }
                        }
                        if let Some(ext) = t.get("ext").and_then(|v| v.as_str()) {
                            let ext_s = ext.to_string();
                            if !exts.contains(&ext_s) {
                                exts.push(ext_s);
                            }
                        }
                    }
                }
                subtitles.push(SubtitleTrack {
                    lang: lang.clone(),
                    name,
                    is_auto,
                    exts,
                });
            }
        }
    }

    MediaMetadata {
        id,
        url,
        title,
        uploader: str_field("uploader"),
        channel: str_field("channel"),
        duration,
        duration_string,
        thumbnail: pick_best_thumbnail(value),
        webpage_url,
        extractor,
        view_count: value.get("view_count").and_then(|v| v.as_u64()),
        upload_date: str_field("upload_date"),
        description: str_field("description"),
        is_playlist,
        playlist_title,
        playlist_count,
        entries,
        formats,
        chapters,
        subtitles,
    }
}

/// Tokenize a raw CLI argument string respecting single quotes, double quotes, and escapes.
/// Preserves literal Windows backslashes like `C:\Users\name\file.txt`.
pub fn tokenize_args(raw: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_token = false;
    let mut in_single = false;
    let mut in_double = false;
    let mut chars = raw.chars().peekable();

    while let Some(c) = chars.next() {
        if in_single {
            if c == '\'' {
                in_single = false;
            } else {
                current.push(c);
            }
        } else if in_double {
            match c {
                '"' => in_double = false,
                '\\' => {
                    if let Some(&next) = chars.peek() {
                        if next == '"' || next == '\\' {
                            current.push(next);
                            chars.next();
                        } else {
                            current.push('\\');
                        }
                    } else {
                        current.push('\\');
                    }
                }
                _ => current.push(c),
            }
        } else {
            match c {
                '\'' => {
                    in_single = true;
                    in_token = true;
                }
                '"' => {
                    in_double = true;
                    in_token = true;
                }
                '\\' => {
                    in_token = true;
                    if let Some(&next) = chars.peek() {
                        if next.is_whitespace() || next == '"' || next == '\'' || next == '\\' {
                            current.push(next);
                            chars.next();
                        } else {
                            current.push('\\');
                        }
                    } else {
                        current.push('\\');
                    }
                }
                ch if ch.is_whitespace() => {
                    if in_token {
                        tokens.push(std::mem::take(&mut current));
                        in_token = false;
                    }
                }
                ch => {
                    in_token = true;
                    current.push(ch);
                }
            }
        }
    }

    if in_token {
        tokens.push(current);
    }

    tokens
}

pub fn build_ytdlp_args(
    req: &EnqueueRequest,
    binaries: &BinaryManager,
    default_output_dir: &Path,
    is_resume: bool,
) -> Vec<String> {
    build_ytdlp_args_with_settings(
        req,
        binaries,
        default_output_dir,
        is_resume,
        &AppSettings::default(),
    )
}

fn split_hyphenated_audio_base(id: &str) -> Option<&str> {
    let trimmed = id.trim();
    let (base, suffix) = trimmed.split_once('-')?;
    if !base.is_empty()
        && !suffix.is_empty()
        && base.chars().all(|c| c.is_ascii_digit())
        && suffix.chars().all(|c| c.is_ascii_digit())
    {
        Some(base)
    } else {
        None
    }
}

fn build_resilient_youtube_selector(
    selector: &str,
    mode: DownloadMode,
    is_youtube: bool,
    targets_premium: bool,
) -> String {
    if !is_youtube || targets_premium || selector.contains('/') {
        return selector.to_string();
    }

    match mode {
        DownloadMode::Video => {
            let mut parts = selector.split('+');
            if let (Some(vid), Some(aid), None) = (parts.next(), parts.next(), parts.next()) {
                let vid = vid.trim();
                let aid = aid.trim();
                if !vid.is_empty() {
                    if let Some(base) = split_hyphenated_audio_base(aid) {
                        return format!("{vid}+{aid}/{vid}+ba[format_id^={base}]/{vid}+ba");
                    }
                }
            }
            selector.to_string()
        }
        DownloadMode::Audio => {
            let trimmed = selector.trim();
            if let Some(base) = split_hyphenated_audio_base(trimmed) {
                return format!("{trimmed}/ba[format_id^={base}]/ba");
            }
            selector.to_string()
        }
        DownloadMode::Command => selector.to_string(),
    }
}

fn normalize_audio_quality(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(num) = trimmed.strip_suffix('k') {
        if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
            return format!("{num}K");
        }
    }
    trimmed.to_string()
}

pub fn build_ytdlp_youtube_403_fallback_args(
    req: &EnqueueRequest,
    binaries: &BinaryManager,
    default_output_dir: &Path,
    settings: &AppSettings,
) -> Vec<String> {
    let base = build_ytdlp_args_with_settings(req, binaries, default_output_dir, false, settings);
    let mut args = Vec::with_capacity(base.len() + 4);
    let mut skip_next = false;

    for (idx, tok) in base.iter().enumerate() {
        if skip_next {
            skip_next = false;
            continue;
        }
        if tok == "--extractor-args" {
            if let Some(val) = base.get(idx + 1) {
                if val.contains("missing_pot") || val.contains("-visionos") {
                    skip_next = true;
                    continue;
                }
            }
        } else if tok.starts_with("--extractor-args=")
            && (tok.contains("missing_pot") || tok.contains("-visionos"))
        {
            continue;
        }
        args.push(tok.clone());
    }

    let insert_pos = args.iter().position(|a| a == "--").unwrap_or(args.len());
    let mut extra = vec!["--rm-cache-dir".to_string()];
    if request_targets_youtube_premium(req) {
        extra.push("--extractor-args".to_string());
        extra.push("youtube:player_client=visionos,ios;formats=missing_pot".to_string());
    } else {
        extra.push("-S".to_string());
        extra.push("proto:m3u8".to_string());
    }

    args.splice(insert_pos..insert_pos, extra);
    args
}

pub fn build_ytdlp_args_with_settings(
    req: &EnqueueRequest,
    binaries: &BinaryManager,
    default_output_dir: &Path,
    is_resume: bool,
    settings: &AppSettings,
) -> Vec<String> {
    // IMPORTANT: `--print` implicitly enables `--quiet` in yt-dlp, which hides all
    // extraction, download, warning, and ffmpeg merge output. Always pass
    // `--no-quiet` and `--no-simulate` so live progress and diagnostics stay visible.
    let mut args = vec![
        "--newline".to_string(),
        "--no-quiet".to_string(),
        "--no-simulate".to_string(),
        "--encoding".to_string(),
        "utf-8".to_string(),
        "--progress".to_string(),
        "--progress-template".to_string(),
        PROGRESS_TEMPLATE.to_string(),
        "--print".to_string(),
        AFTER_MOVE_TEMPLATE.to_string(),
    ];

    if is_resume {
        args.push("--continue".to_string());
    }

    append_js_runtime_args(&mut args, binaries);

    if let Some(ffmpeg_path) = binaries.resolve_binary("ffmpeg") {
        if let Some(parent) = ffmpeg_path.parent() {
            args.push("--ffmpeg-location".to_string());
            args.push(parent.to_string_lossy().to_string());
        }
    }

    let output_dir = non_empty(req.output_dir.as_deref())
        .map(ToString::to_string)
        .unwrap_or_else(|| default_output_dir.to_string_lossy().to_string());
    args.push("-P".to_string());
    args.push(output_dir);

    let template = non_empty(req.filename_template.as_deref())
        .unwrap_or(DEFAULT_FILENAME_TEMPLATE);
    args.push("-o".to_string());
    args.push(template.to_string());

    let mut url_already_present = false;
    let audio_ids: Vec<String> = req
        .audio_format_ids
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect();

    let is_youtube = is_youtube_url(&req.url);
    let targets_premium = request_targets_youtube_premium(req);

    match req.mode {
        DownloadMode::Video => {
            let vid = non_empty(req.video_format_id.as_deref());
            let raw_selector = match (vid, audio_ids.is_empty()) {
                (Some(v), false) => format!("{v}+{}", audio_ids.join("+")),
                (Some(v), true) => {
                    if let Some(explicit) = non_empty(req.format_selector.as_deref()) {
                        explicit.to_string()
                    } else {
                        format!("{v}+bestaudio/{v}/best")
                    }
                }
                (None, false) => format!("bestvideo+{}", audio_ids.join("+")),
                (None, true) => non_empty(req.format_selector.as_deref())
                    .unwrap_or("bestvideo+bestaudio/best")
                    .to_string(),
            };
            let selector = if audio_ids.len() <= 1 {
                build_resilient_youtube_selector(
                    &raw_selector,
                    DownloadMode::Video,
                    is_youtube,
                    targets_premium,
                )
            } else {
                raw_selector
            };
            args.push("-f".to_string());
            args.push(selector.clone());

            let multi_stream_count = selector
                .split('/')
                .next()
                .map(|part| part.matches('+').count())
                .unwrap_or(0);
            if audio_ids.len() > 1 || req.audio_multistreams || multi_stream_count >= 2 {
                args.push("--audio-multistreams".to_string());
            }

            let container = non_empty(req.container.as_deref())
                .unwrap_or("mp4")
                .to_ascii_lowercase();
            args.push("--merge-output-format".to_string());
            args.push(container.clone());
            args.push("--remux-video".to_string());
            args.push(container.clone());

            if req.recode_audio_for_compat && (container == "mp4" || container == "mov") {
                args.push("--postprocessor-args".to_string());
                args.push("Merger+ffmpeg_o:-c:v copy -c:a aac -b:a 192k".to_string());
                args.push("--postprocessor-args".to_string());
                args.push("VideoRemuxer+ffmpeg_o:-c:v copy -c:a aac -b:a 192k".to_string());
            }
        }
        DownloadMode::Audio => {
            if let Some(first_audio) = audio_ids.first() {
                let selector = build_resilient_youtube_selector(
                    first_audio,
                    DownloadMode::Audio,
                    is_youtube,
                    targets_premium,
                );
                args.push("-f".to_string());
                args.push(selector);
            } else if let Some(explicit) = non_empty(req.format_selector.as_deref()) {
                let selector = build_resilient_youtube_selector(
                    explicit,
                    DownloadMode::Audio,
                    is_youtube,
                    targets_premium,
                );
                args.push("-f".to_string());
                args.push(selector);
            }

            args.push("-x".to_string());

            let container = non_empty(req.container.as_deref())
                .unwrap_or("mp3")
                .to_ascii_lowercase();
            args.push("--audio-format".to_string());
            args.push(container.clone());

            let quality = non_empty(req.audio_bitrate.as_deref())
                .map(normalize_audio_quality)
                .unwrap_or_else(|| "0".to_string());
            args.push("--audio-quality".to_string());
            args.push(quality);

            if req.embed_thumbnail
                && matches!(container.as_str(), "mp3" | "m4a" | "flac" | "opus")
            {
                args.push("--convert-thumbnails".to_string());
                args.push("jpg".to_string());
            }
        }
        DownloadMode::Command => {
            if let Some(raw) = non_empty(req.custom_args.as_deref()) {
                let extra = tokenize_args(raw);
                let url_trimmed = req.url.trim();
                if !url_trimmed.is_empty() && extra.iter().any(|t| t == url_trimmed) {
                    url_already_present = true;
                }
                args.extend(extra);
            }
        }
    }

    if req.mode != DownloadMode::Command {
        if req.embed_metadata {
            args.push("--embed-metadata".to_string());
        }
        if req.embed_thumbnail {
            args.push("--embed-thumbnail".to_string());
        }
        if req.embed_chapters {
            args.push("--embed-chapters".to_string());
        }

        // In yt-dlp, `--embed-subs` requires `--write-subs` (and/or `--write-auto-subs`)
        // to actually fetch the subtitle tracks before muxing. When the user only wants
        // embedded subs (not standalone external files), `--compat-options no-keep-subs`
        // cleans up the temporary subtitle file after embedding.
        if req.write_subs || req.embed_subs {
            args.push("--write-subs".to_string());
        }
        if req.write_auto_subs {
            args.push("--write-auto-subs".to_string());
        }
        if req.embed_subs {
            args.push("--embed-subs".to_string());
            if !req.write_subs {
                args.push("--compat-options".to_string());
                args.push("no-keep-subs".to_string());
            }
        }
        if req.write_subs || req.write_auto_subs || req.embed_subs {
            if let Some(langs) = non_empty(req.sub_langs.as_deref()) {
                args.push("--sub-langs".to_string());
                args.push(langs.to_string());
            }
            if req.write_subs {
                if let Some(fmt) = non_empty(req.sub_format.as_deref()) {
                    let fmt_lower = fmt.to_ascii_lowercase();
                    args.push("--sub-format".to_string());
                    args.push(format!("{fmt_lower}/best"));
                    args.push("--convert-subtitles".to_string());
                    args.push(fmt_lower);
                }
            }
        }

        if let Some(sb) = non_empty(req.sponsorblock_remove.as_deref()) {
            args.push("--sponsorblock-remove".to_string());
            args.push(sb.to_string());
        }

        if let Some(trim) = &req.trim {
            let start = non_empty(trim.start.as_deref());
            let end = non_empty(trim.end.as_deref());
            if start.is_some() || end.is_some() {
                let section = format!("*{}-{}", start.unwrap_or("0"), end.unwrap_or("inf"));
                args.push("--download-sections".to_string());
                args.push(section);
                if trim.force_keyframes {
                    args.push("--force-keyframes-at-cuts".to_string());
                }
            }
        }

        if let Some(items) = non_empty(req.playlist_items.as_deref()) {
            args.push("--playlist-items".to_string());
            args.push(items.to_string());
        }

        if let Some(raw) = non_empty(req.custom_args.as_deref()) {
            args.extend(tokenize_args(raw));
        }
    }

    if let Some(cf) = non_empty(req.cookies_file.as_deref()) {
        if !args.iter().any(|a| a == "--cookies") {
            args.push("--cookies".to_string());
            args.push(cf.to_string());
        }
    } else if let Some(browser) = non_empty(req.cookies_from_browser.as_deref()) {
        if !args.iter().any(|a| a == "--cookies-from-browser") {
            args.push("--cookies-from-browser".to_string());
            args.push(browser.to_string());
        }
    }

    append_youtube_download_client_args(&mut args, req, binaries);

    if !args.iter().any(|a| a == "--downloader") {
        let engine = req.download_engine.unwrap_or(settings.download_engine);
        let fragments = req
            .concurrent_fragments
            .unwrap_or(settings.concurrent_fragments)
            .clamp(1, 16);
        let aria2c_available = binaries.resolve_binary("aria2c").is_some();

        match engine {
            DownloadEngine::Auto => {
                if is_direct_download_url(&req.url) && aria2c_available {
                    push_aria2c_args(&mut args);
                } else {
                    push_native_speed_args(&mut args, fragments);
                }
            }
            DownloadEngine::Native => {
                push_native_speed_args(&mut args, fragments);
            }
            DownloadEngine::Aria2c => {
                if aria2c_available {
                    push_aria2c_args(&mut args);
                } else {
                    push_native_speed_args(&mut args, fragments);
                }
            }
        }
    }

    if !url_already_present {
        args.push("--".to_string());
        args.push(req.url.clone());
    }

    args
}

fn quote_preview_arg(arg: &str) -> String {
    if arg.is_empty() {
        return "\"\"".to_string();
    }
    if arg.chars().any(|c| c.is_whitespace() || c == '"') {
        format!("\"{}\"", arg.replace('"', "\\\""))
    } else {
        arg.to_string()
    }
}

pub fn preview_command(
    req: &EnqueueRequest,
    binaries: &BinaryManager,
    default_output_dir: &Path,
) -> String {
    preview_command_with_settings(req, binaries, default_output_dir, &AppSettings::default())
}

pub fn preview_command_with_settings(
    req: &EnqueueRequest,
    binaries: &BinaryManager,
    default_output_dir: &Path,
    settings: &AppSettings,
) -> String {
    let args = build_ytdlp_args_with_settings(req, binaries, default_output_dir, false, settings);
    let mut parts = Vec::with_capacity(args.len() + 1);
    parts.push("yt-dlp".to_string());
    for arg in args {
        parts.push(quote_preview_arg(&arg));
    }
    parts.join(" ")
}

fn clean_progress_field(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    match trimmed.to_ascii_lowercase().as_str() {
        "na" | "n/a" | "none" | "unknown" => None,
        _ => Some(trimmed.to_string()),
    }
}

fn parse_bytes_field(raw: &str) -> Option<u64> {
    let cleaned = clean_progress_field(raw)?;
    if let Ok(v) = cleaned.parse::<u64>() {
        return Some(v);
    }
    cleaned
        .parse::<f64>()
        .ok()
        .filter(|v| v.is_finite() && *v >= 0.0)
        .map(|v| v.round() as u64)
}

fn parse_human_size(raw: &str) -> Option<u64> {
    static SIZE_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let re = SIZE_RE
        .get_or_init(|| Regex::new(r"(?i)^([0-9]+(?:\.[0-9]+)?)\s*([KMGT]?i?B)$").ok())
        .as_ref()?;
    let caps = re.captures(raw.trim())?;
    let val: f64 = caps.get(1)?.as_str().parse().ok()?;
    let unit = caps.get(2)?.as_str().to_ascii_lowercase();
    let mult: f64 = match unit.as_str() {
        "b" => 1.0,
        "kib" => 1024.0,
        "mib" => 1024.0 * 1024.0,
        "gib" => 1024.0 * 1024.0 * 1024.0,
        "tib" => 1024.0 * 1024.0 * 1024.0 * 1024.0,
        "kb" => 1000.0,
        "mb" => 1000.0 * 1000.0,
        "gb" => 1000.0 * 1000.0 * 1000.0,
        "tb" => 1000.0 * 1000.0 * 1000.0 * 1000.0,
        _ => return None,
    };
    Some((val * mult).round() as u64)
}

/// Returns `true` when `filename` (ignoring trailing `.part`/`.ytdl`/`.aria2`) is an auxiliary thumbnail, subtitle, or metadata file.
pub fn is_auxiliary_download_filename(filename: &str) -> bool {
    let mut normalized = filename.trim().to_ascii_lowercase();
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

    const AUX_EXTS: [&str; 16] = [
        ".info.json",
        ".webp",
        ".jpg",
        ".jpeg",
        ".png",
        ".vtt",
        ".srt",
        ".ass",
        ".ssa",
        ".ttml",
        ".srv1",
        ".srv2",
        ".srv3",
        ".json3",
        ".description",
        ".json",
    ];
    AUX_EXTS.iter().any(|ext| normalized.ends_with(ext))
}

/// Extracts the filename field (7th field) from a `CLIPO_PROG|...` line when present and non-empty.
pub fn extract_progress_filename(line: &str) -> Option<String> {
    let rest = line.trim().strip_prefix("CLIPO_PROG|")?;
    let mut parts = rest.splitn(7, '|');
    let filename = parts.nth(6)?;
    clean_progress_field(filename)
}

pub fn parse_progress_line(line: &str) -> Option<ParsedProgress> {
    let trimmed = line.trim();

    if let Some(rest) = trimmed.strip_prefix("CLIPO_PROG|") {
        let parts: Vec<&str> = rest.splitn(7, '|').collect();
        if parts.len() < 6 {
            return None;
        }
        if let Some(filename) = parts.get(6).and_then(|f| clean_progress_field(f)) {
            if is_auxiliary_download_filename(&filename) {
                return None;
            }
        }
        let pct_str = clean_progress_field(parts[0])?;
        let pct_num = pct_str
            .trim_end_matches('%')
            .trim()
            .parse::<f64>()
            .ok()?
            .clamp(0.0, 100.0);

        let downloaded_bytes = parse_bytes_field(parts[1]);
        let total_bytes = parse_bytes_field(parts[2]).or_else(|| parse_bytes_field(parts[3]));
        let speed = clean_progress_field(parts[4]);
        let eta = clean_progress_field(parts[5]);

        return Some(ParsedProgress {
            percent: pct_num,
            downloaded_bytes,
            total_bytes,
            speed,
            eta,
            phase: Some("downloading".to_string()),
        });
    }

    if trimmed.starts_with("[ExtractAudio]") || trimmed.starts_with("[VideoConvertor]") {
        return Some(ParsedProgress {
            percent: 99.0,
            downloaded_bytes: None,
            total_bytes: None,
            speed: None,
            eta: None,
            phase: Some("converting_audio".to_string()),
        });
    }

    if trimmed.starts_with("[EmbedThumbnail]")
        || trimmed.starts_with("[Metadata]")
        || trimmed.starts_with("[EmbedSubtitle]")
        || trimmed.starts_with("[ModifyChapters]")
        || trimmed.starts_with("[ThumbnailsConvertor]")
        || trimmed.starts_with("[FixupM4a]")
    {
        return Some(ParsedProgress {
            percent: 99.0,
            downloaded_bytes: None,
            total_bytes: None,
            speed: None,
            eta: None,
            phase: Some("embedding".to_string()),
        });
    }

    if trimmed.starts_with("[Merger]")
        || trimmed.starts_with("[VideoRemuxer]")
        || trimmed.starts_with("[FixupM3u8]")
        || trimmed.starts_with("[FixupTimestamp]")
        || trimmed.contains("Merging formats into")
    {
        return Some(ParsedProgress {
            percent: 99.0,
            downloaded_bytes: None,
            total_bytes: None,
            speed: None,
            eta: None,
            phase: Some("muxing".to_string()),
        });
    }

    static ARIA2C_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let aria_re = ARIA2C_RE
        .get_or_init(|| {
            Regex::new(
                r"(?i)\[#[0-9a-f]+\s+([0-9]+(?:\.[0-9]+)?[KMGT]?i?B)/([0-9]+(?:\.[0-9]+)?[KMGT]?i?B)\((\d+(?:\.\d+)?)%\)(?:\s+CN:\d+)?(?:\s+DL:([0-9]+(?:\.[0-9]+)?[KMGT]?i?B(?:/s)?))?(?:\s+ETA:([^\s\]]+))?",
            )
            .ok()
        })
        .as_ref()?;

    if let Some(caps) = aria_re.captures(trimmed) {
        let downloaded_bytes = caps.get(1).and_then(|m| parse_human_size(m.as_str()));
        let total_bytes = caps.get(2).and_then(|m| parse_human_size(m.as_str()));
        let percent = caps
            .get(3)?
            .as_str()
            .parse::<f64>()
            .ok()?
            .clamp(0.0, 100.0);
        let speed = caps.get(4).and_then(|m| {
            let s = clean_progress_field(m.as_str())?;
            if s.to_ascii_lowercase().ends_with("/s") {
                Some(s)
            } else {
                Some(format!("{s}/s"))
            }
        });
        let eta = caps.get(5).and_then(|m| clean_progress_field(m.as_str()));

        return Some(ParsedProgress {
            percent,
            downloaded_bytes,
            total_bytes,
            speed,
            eta,
            phase: Some("downloading".to_string()),
        });
    }

    static FALLBACK_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let re = FALLBACK_RE
        .get_or_init(|| {
            Regex::new(
                r"\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([0-9.]+[A-Za-z]+)(?:\s+at\s+([^\s]+))?(?:\s+(?:ETA\s+([^\s]+)|in\s+\S+))?",
            )
            .ok()
        })
        .as_ref()?;

    if let Some(caps) = re.captures(trimmed) {
        let percent = caps
            .get(1)?
            .as_str()
            .parse::<f64>()
            .ok()?
            .clamp(0.0, 100.0);
        let total_bytes = caps.get(2).and_then(|m| parse_human_size(m.as_str()));
        let downloaded_bytes = total_bytes.map(|t| ((t as f64) * (percent / 100.0)).round() as u64);
        let speed = caps.get(3).and_then(|m| clean_progress_field(m.as_str()));
        let eta = caps.get(4).and_then(|m| clean_progress_field(m.as_str()));

        return Some(ParsedProgress {
            percent,
            downloaded_bytes,
            total_bytes,
            speed,
            eta,
            phase: Some("downloading".to_string()),
        });
    }

    None
}

pub fn parse_after_move_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let path = trimmed.strip_prefix("CLIPO_FILE|")?.trim();
    if path.is_empty() {
        None
    } else {
        Some(path.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TrimRange;
    use std::path::PathBuf;

    fn base_request(mode: DownloadMode) -> EnqueueRequest {
        EnqueueRequest {
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ".to_string(),
            title: Some("Sample Video".to_string()),
            author: Some("Sample Author".to_string()),
            thumbnail: None,
            duration: Some(120.0),
            mode,
            format_selector: None,
            video_format_id: None,
            audio_format_ids: Vec::new(),
            audio_multistreams: false,
            recode_audio_for_compat: false,
            container: None,
            audio_bitrate: None,
            output_dir: None,
            filename_template: None,
            embed_metadata: false,
            embed_thumbnail: false,
            embed_chapters: false,
            write_subs: false,
            write_auto_subs: false,
            sub_format: None,
            sub_langs: None,
            embed_subs: false,
            sponsorblock_remove: None,
            trim: None,
            cookies_file: None,
            cookies_from_browser: None,
            use_aria2c: false,
            download_engine: None,
            concurrent_fragments: None,
            custom_args: None,
            template_id: None,
            playlist_items: None,
        }
    }

    #[test]
    fn parses_structured_progress_line() {
        let line = "CLIPO_PROG| 67.4%|36524032|54190080|NA| 4.12MiB/s|00:04";
        let p = parse_progress_line(line).expect("should parse CLIPO_PROG");
        assert!((p.percent - 67.4).abs() < 0.01);
        assert_eq!(p.downloaded_bytes, Some(36524032));
        assert_eq!(p.total_bytes, Some(54190080));
        assert_eq!(p.speed.as_deref(), Some("4.12MiB/s"));
        assert_eq!(p.eta.as_deref(), Some("00:04"));
        assert_eq!(p.phase.as_deref(), Some("downloading"));
    }

    #[test]
    fn parses_structured_progress_with_na_and_estimate() {
        let line = "CLIPO_PROG| 12.5%|1024|NA|8192|Unknown|N/A";
        let p = parse_progress_line(line).expect("should parse estimate fallback");
        assert!((p.percent - 12.5).abs() < 0.01);
        assert_eq!(p.downloaded_bytes, Some(1024));
        assert_eq!(p.total_bytes, Some(8192));
        assert_eq!(p.speed, None);
        assert_eq!(p.eta, None);
        assert_eq!(p.phase.as_deref(), Some("downloading"));
    }

    #[test]
    fn parses_fallback_download_progress_line() {
        let line = "[download]  67.4% of ~54.20MiB at  4.12MiB/s ETA 00:04";
        let p = parse_progress_line(line).expect("should parse fallback line");
        assert!((p.percent - 67.4).abs() < 0.01);
        assert!(p.total_bytes.is_some());
        assert!(p.downloaded_bytes.is_some());
        assert_eq!(p.speed.as_deref(), Some("4.12MiB/s"));
        assert_eq!(p.eta.as_deref(), Some("00:04"));
        assert_eq!(p.phase.as_deref(), Some("downloading"));

        let done = "[download] 100% of 54.20MiB in 00:12";
        let p_done = parse_progress_line(done).expect("should parse completed fallback line");
        assert!((p_done.percent - 100.0).abs() < 0.01);
        assert!(p_done.total_bytes.is_some());
        assert_eq!(p_done.speed, None);
        assert_eq!(p_done.eta, None);
        assert_eq!(p_done.phase.as_deref(), Some("downloading"));
    }

    #[test]
    fn parses_aria2c_progress_lines() {
        let line = "[#ecd836 590MiB/0.9GiB(59%) CN:8 DL:1.6MiB ETA:3m59s]";
        let p = parse_progress_line(line).expect("should parse aria2c progress line");
        assert!((p.percent - 59.0).abs() < 0.01);
        assert_eq!(p.downloaded_bytes, Some((590.0_f64 * 1024.0 * 1024.0).round() as u64));
        assert_eq!(p.total_bytes, Some((0.9_f64 * 1024.0 * 1024.0 * 1024.0).round() as u64));
        assert_eq!(p.speed.as_deref(), Some("1.6MiB/s"));
        assert_eq!(p.eta.as_deref(), Some("3m59s"));
        assert_eq!(p.phase.as_deref(), Some("downloading"));

        let no_eta = "[#abc123 12.5MiB/100MiB(12%) CN:16 DL:14.2MiB]";
        let p2 = parse_progress_line(no_eta).expect("should parse aria2c without ETA");
        assert!((p2.percent - 12.0).abs() < 0.01);
        assert_eq!(p2.speed.as_deref(), Some("14.2MiB/s"));
        assert_eq!(p2.eta, None);
        assert_eq!(p2.phase.as_deref(), Some("downloading"));

        let zero_bytes = "[#00ff11 0B/50MiB(0%) CN:1 DL:0B]";
        let p3 = parse_progress_line(zero_bytes).expect("should parse aria2c with 0B");
        assert!((p3.percent - 0.0).abs() < 0.01);
        assert_eq!(p3.downloaded_bytes, Some(0));
        assert_eq!(p3.speed.as_deref(), Some("0B/s"));
        assert_eq!(p3.phase.as_deref(), Some("downloading"));

        let kib_line = "[#12ab34 512KiB/2GiB(1%) CN:4 DL:256KiB ETA:1h2m]";
        let p4 = parse_progress_line(kib_line).expect("should parse aria2c KiB/GiB");
        assert_eq!(p4.downloaded_bytes, Some(512 * 1024));
        assert_eq!(p4.total_bytes, Some(2 * 1024 * 1024 * 1024));
        assert_eq!(p4.speed.as_deref(), Some("256KiB/s"));
        assert_eq!(p4.eta.as_deref(), Some("1h2m"));
    }

    #[test]
    fn parses_muxing_progress_lines() {
        let merger = r#"[Merger] Merging formats into "video.mp4""#;
        let p = parse_progress_line(merger).expect("should parse merger line");
        assert!((p.percent - 99.0).abs() < 0.01);
        assert_eq!(p.phase.as_deref(), Some("muxing"));
        assert_eq!(p.speed, None);
        assert_eq!(p.eta, None);

        let non_mux = "Muxing streams into output container...";
        assert_eq!(parse_progress_line(non_mux), None);

        let remux = "[VideoRemuxer] Not remuxing media file";
        assert_eq!(
            parse_progress_line(remux).and_then(|p| p.phase),
            Some("muxing".to_string())
        );

        let fixup = "[FixupM3u8] Fixing MPEG-TS in MP4 container";
        assert_eq!(
            parse_progress_line(fixup).and_then(|p| p.phase),
            Some("muxing".to_string())
        );

        let extract = "[ExtractAudio] Destination: track.mp3";
        let p_extract = parse_progress_line(extract).expect("should parse ExtractAudio");
        assert!((p_extract.percent - 99.0).abs() < 0.01);
        assert_eq!(p_extract.phase.as_deref(), Some("converting_audio"));
        assert_eq!(p_extract.speed, None);
        assert_eq!(p_extract.eta, None);

        let convertor = "[VideoConvertor] Converting video from webm to mp4";
        assert_eq!(
            parse_progress_line(convertor).and_then(|p| p.phase),
            Some("converting_audio".to_string())
        );

        for line in [
            "[EmbedThumbnail] ffmpeg: Adding thumbnail to \"track.mp3\"",
            "[Metadata] Adding metadata to \"track.mp3\"",
            "[EmbedSubtitle] Embedding subtitles in \"video.mkv\"",
            "[ModifyChapters] Removing chapters from \"video.mp4\"",
            "[ThumbnailsConvertor] Converting thumbnail to jpg",
        ] {
            let p_emb = parse_progress_line(line).expect("should parse embedding line");
            assert!((p_emb.percent - 99.0).abs() < 0.01);
            assert_eq!(p_emb.phase.as_deref(), Some("embedding"));
            assert_eq!(p_emb.speed, None);
            assert_eq!(p_emb.eta, None);
        }
    }

    #[test]
    fn detects_and_preserves_youtube_premium_formats() {
        let json = serde_json::json!({
            "id": "abc123",
            "title": "Premium Test",
            "webpage_url": "https://www.youtube.com/watch?v=abc123",
            "extractor": "youtube",
            "formats": [
                { "format_id": "137", "ext": "mp4", "height": 1080, "vcodec": "avc1", "acodec": "none", "format_note": "1080p" },
                { "format_id": "616", "ext": "mp4", "height": 1080, "vcodec": "vp9", "acodec": "none", "format_note": "1080p Premium" },
                { "format_id": "356", "ext": "mp4", "height": 1080, "vcodec": "vp9", "acodec": "none" },
                { "format_id": "712", "ext": "mp4", "height": 1080, "vcodec": "av01", "acodec": "none" },
                { "format_id": "721-drc", "ext": "mp4", "height": 1080, "vcodec": "av01", "acodec": "none" },
                { "format_id": "141", "ext": "m4a", "vcodec": "none", "acodec": "mp4a" },
                { "format_id": "774.0", "ext": "webm", "vcodec": "none", "acodec": "opus" },
                { "format_id": "999", "ext": "mp4", "height": 1080, "vcodec": "avc1", "acodec": "none", "format_note": "1080p Premium" }
            ]
        });

        let meta = parse_metadata_json(&json, "https://www.youtube.com/watch?v=abc123");
        assert_eq!(meta.formats.len(), 8);

        let by_id = |id: &str| meta.formats.iter().find(|f| f.format_id == id).unwrap();
        assert!(!by_id("137").is_premium);
        assert!(by_id("616").is_premium);
        assert!(by_id("356").is_premium);
        assert!(by_id("712").is_premium);
        assert!(by_id("721-drc").is_premium);
        assert!(by_id("141").is_premium);
        assert!(by_id("774.0").is_premium);
        assert!(by_id("999").is_premium);
    }

    #[test]
    fn builds_experimental_youtube_premium_ios_args() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-ios-bin"));
        let out = PathBuf::from("Downloads/Clipo");
        let settings = AppSettings {
            youtube_premium_ios_experimental: true,
            ..Default::default()
        };

        let mut req = base_request(DownloadMode::Video);
        req.video_format_id = Some("616".to_string());
        let args = build_ytdlp_args_with_settings(&req, &bm, &out, false, &settings);
        let idx = args
            .iter()
            .position(|a| a == "--extractor-args")
            .expect("should include --extractor-args");
        assert_eq!(
            args.get(idx + 1).map(String::as_str),
            Some("youtube:player_client=default,ios;formats=missing_pot")
        );

        let mut with_cookies = base_request(DownloadMode::Video);
        with_cookies.cookies_file = Some("cookies.txt".to_string());
        let cookie_args =
            build_ytdlp_args_with_settings(&with_cookies, &bm, &out, false, &settings);
        assert!(!cookie_args.contains(&"--extractor-args".to_string()));

        let mut with_browser_cookies = base_request(DownloadMode::Video);
        with_browser_cookies.cookies_from_browser = Some("chrome".to_string());
        let browser_args =
            build_ytdlp_args_with_settings(&with_browser_cookies, &bm, &out, false, &settings);
        assert!(!browser_args.contains(&"--extractor-args".to_string()));

        let mut non_yt = base_request(DownloadMode::Video);
        non_yt.url = "https://vimeo.com/123456".to_string();
        let non_yt_args = build_ytdlp_args_with_settings(&non_yt, &bm, &out, false, &settings);
        assert!(!non_yt_args.contains(&"--extractor-args".to_string()));
    }

    #[test]
    fn detects_direct_download_urls() {
        assert!(is_direct_download_url("https://cdn.example.com/files/movie.mp4"));
        assert!(is_direct_download_url("https://files.example.org/archive.zip?token=abc#dl"));
        assert!(is_direct_download_url("http://mirror.example.net/audio/track.FLAC"));
        assert!(!is_direct_download_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(!is_direct_download_url("https://youtu.be/abc123.mp4"));
        assert!(!is_direct_download_url("https://vimeo.com/123456.mp4"));
        assert!(!is_direct_download_url("https://x.com/user/video.mp4"));
        assert!(!is_direct_download_url("https://cdn.example.com/watch?id=123"));
        assert!(!is_direct_download_url("not-a-url"));
    }

    #[test]
    fn parses_after_move_line() {
        assert_eq!(
            parse_after_move_line("CLIPO_FILE|C:\\Downloads\\Clipo\\video.mp4"),
            Some("C:\\Downloads\\Clipo\\video.mp4".to_string())
        );
        assert_eq!(parse_after_move_line("CLIPO_FILE|   "), None);
        assert_eq!(parse_after_move_line("other output"), None);
    }

    #[test]
    fn tokenizes_args_with_quotes_and_windows_paths() {
        let raw = r#"-f "bv*[height<=1080]+ba/b" --cookies C:\Users\Test\cookies.txt --sub-langs 'en.*,es.*' --add-header "X-Test: \"ok\"""#;
        let tokens = tokenize_args(raw);
        assert_eq!(
            tokens,
            vec![
                "-f",
                "bv*[height<=1080]+ba/b",
                "--cookies",
                r"C:\Users\Test\cookies.txt",
                "--sub-langs",
                "en.*,es.*",
                "--add-header",
                r#"X-Test: "ok""#,
            ]
        );
    }

    #[test]
    fn builds_video_args_with_options_and_resume() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-nonexistent-bin"));
        let mut req = base_request(DownloadMode::Video);
        req.format_selector = Some("bestvideo[height<=1080]+bestaudio".to_string());
        req.container = Some("mkv".to_string());
        req.embed_metadata = true;
        req.embed_thumbnail = true;
        req.embed_chapters = true;
        req.write_subs = true;
        req.sub_langs = Some("en,es".to_string());
        req.embed_subs = true;
        req.sponsorblock_remove = Some("sponsor,intro".to_string());
        req.trim = Some(TrimRange {
            start: Some("00:00:15".to_string()),
            end: None,
            force_keyframes: true,
        });
        req.cookies_from_browser = Some("chrome".to_string());
        req.playlist_items = Some("1,3".to_string());

        let args = build_ytdlp_args(&req, &bm, &PathBuf::from("Downloads/Clipo"), true);
        assert!(args.contains(&"--no-quiet".to_string()));
        assert!(args.contains(&"--no-simulate".to_string()));
        assert!(args.contains(&"--continue".to_string()));
        assert!(args.contains(&"-f".to_string()));
        assert!(args.contains(&"bestvideo[height<=1080]+bestaudio".to_string()));
        assert!(args.contains(&"--merge-output-format".to_string()));
        assert!(args.contains(&"--remux-video".to_string()));
        assert!(args.contains(&"mkv".to_string()));
        assert!(args.contains(&"--embed-metadata".to_string()));
        assert!(args.contains(&"--embed-thumbnail".to_string()));
        assert!(args.contains(&"--embed-chapters".to_string()));
        assert!(args.contains(&"--write-subs".to_string()));
        assert!(args.contains(&"--embed-subs".to_string()));
        assert!(args.contains(&"en,es".to_string()));
        assert!(args.contains(&"--sponsorblock-remove".to_string()));
        assert!(args.contains(&"*00:00:15-inf".to_string()));
        assert!(args.contains(&"--force-keyframes-at-cuts".to_string()));
        assert!(args.contains(&"--cookies-from-browser".to_string()));
        assert!(args.contains(&"chrome".to_string()));
        assert!(args.contains(&"--playlist-items".to_string()));
        assert_eq!(args.last().map(String::as_str), Some(req.url.as_str()));
    }

    #[test]
    fn builds_modular_multi_audio_and_compat_recode_args() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-nonexistent-bin"));
        let mut req = base_request(DownloadMode::Video);
        req.video_format_id = Some("247".to_string());
        req.audio_format_ids = vec!["251-1".to_string(), "251-2".to_string()];
        req.container = Some("mp4".to_string());
        req.recode_audio_for_compat = true;
        req.embed_subs = true;
        req.write_subs = false;
        req.write_auto_subs = true;
        req.sub_langs = Some("es,en".to_string());

        let args = build_ytdlp_args(&req, &bm, &PathBuf::from("Downloads/Clipo"), false);
        assert!(args.contains(&"247+251-1+251-2".to_string()));
        assert!(args.contains(&"--audio-multistreams".to_string()));
        assert!(args.contains(&"--postprocessor-args".to_string()));
        assert!(args.contains(&"Merger+ffmpeg_o:-c:v copy -c:a aac -b:a 192k".to_string()));
        assert!(args.contains(&"--embed-subs".to_string()));
        assert!(args.contains(&"--write-auto-subs".to_string()));
        assert!(args.contains(&"--write-subs".to_string()));
        assert!(args.contains(&"--compat-options".to_string()));
        assert!(args.contains(&"no-keep-subs".to_string()));
    }

    #[test]
    fn builds_audio_args_and_command_args() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-nonexistent-bin"));
        let mut audio_req = base_request(DownloadMode::Audio);
        audio_req.audio_format_ids = vec!["251".to_string()];
        audio_req.container = Some("flac".to_string());
        audio_req.audio_bitrate = Some("320K".to_string());
        audio_req.embed_thumbnail = true;
        let audio_args =
            build_ytdlp_args(&audio_req, &bm, &PathBuf::from("Downloads/Clipo"), false);
        assert!(audio_args.contains(&"-f".to_string()));
        assert!(audio_args.contains(&"251".to_string()));
        assert!(audio_args.contains(&"-x".to_string()));
        assert!(audio_args.contains(&"flac".to_string()));
        assert!(audio_args.contains(&"320K".to_string()));
        assert!(audio_args.contains(&"--convert-thumbnails".to_string()));
        assert!(audio_args.contains(&"jpg".to_string()));

        let mut cmd_req = base_request(DownloadMode::Command);
        cmd_req.custom_args = Some("-F --list-formats".to_string());
        let cmd_args = build_ytdlp_args(&cmd_req, &bm, &PathBuf::from("Downloads/Clipo"), false);
        assert!(cmd_args.contains(&"-F".to_string()));
        assert!(cmd_args.contains(&"--list-formats".to_string()));
        assert!(cmd_args.contains(&"--".to_string()));
        assert_eq!(cmd_args.last().map(String::as_str), Some(cmd_req.url.as_str()));

        // When URL is already embedded in custom_args, it must not be duplicated
        cmd_req.custom_args = Some(format!("-F {}", cmd_req.url));
        let embedded_args =
            build_ytdlp_args(&cmd_req, &bm, &PathBuf::from("Downloads/Clipo"), false);
        let url_count = embedded_args.iter().filter(|a| *a == &cmd_req.url).count();
        assert_eq!(url_count, 1);
    }

    #[test]
    fn engine_resolution_for_auto_native_and_aria2c() {
        let temp_root = std::env::temp_dir().join(format!("clipo-aria-test-{}", uuid::Uuid::new_v4()));
        let bm = BinaryManager::new(temp_root.clone());
        let out = PathBuf::from("Downloads/Clipo");

        let mut yt_req = base_request(DownloadMode::Video);
        yt_req.download_engine = Some(DownloadEngine::Aria2c);

        // Missing aria2c binary -> fallback to native optimized flags
        let settings = AppSettings {
            concurrent_fragments: 12,
            ..Default::default()
        };
        let args_missing = build_ytdlp_args_with_settings(&yt_req, &bm, &out, false, &settings);
        assert!(!args_missing.contains(&"--downloader".to_string()));
        assert!(args_missing.contains(&"--concurrent-fragments".to_string()));
        assert!(args_missing.contains(&"12".to_string()));
        assert!(args_missing.contains(&"--retries".to_string()));
        assert!(args_missing.contains(&"infinite".to_string()));
        assert!(args_missing.contains(&"--fragment-retries".to_string()));

        // Create fake aria2c binary
        let bin_dir = bm.bin_dir().to_path_buf();
        std::fs::create_dir_all(&bin_dir).unwrap();
        #[cfg(windows)]
        let aria_file = bin_dir.join("aria2c.exe");
        #[cfg(not(windows))]
        let aria_file = bin_dir.join("aria2c");
        std::fs::write(&aria_file, b"").unwrap();

        // Explicit Aria2c -> uses aria2c with -x 16 -s 16
        let args_aria = build_ytdlp_args_with_settings(&yt_req, &bm, &out, false, &settings);
        assert!(args_aria.contains(&"--downloader".to_string()));
        assert!(args_aria.contains(&"aria2c".to_string()));
        assert!(args_aria.contains(&ARIA2C_DOWNLOADER_ARGS.to_string()));

        // Auto on YouTube -> stays native even when aria2c is installed
        let mut auto_yt = base_request(DownloadMode::Video);
        auto_yt.download_engine = Some(DownloadEngine::Auto);
        auto_yt.concurrent_fragments = Some(16);
        let args_auto_yt = build_ytdlp_args_with_settings(&auto_yt, &bm, &out, false, &settings);
        assert!(!args_auto_yt.contains(&"--downloader".to_string()));
        assert!(args_auto_yt.contains(&"--concurrent-fragments".to_string()));
        assert!(args_auto_yt.contains(&"16".to_string()));

        // Auto on direct URL -> uses aria2c when installed
        let mut auto_direct = base_request(DownloadMode::Video);
        auto_direct.url = "https://cdn.example.com/archive/sample.mp4".to_string();
        auto_direct.download_engine = Some(DownloadEngine::Auto);
        let args_auto_direct =
            build_ytdlp_args_with_settings(&auto_direct, &bm, &out, false, &settings);
        assert!(args_auto_direct.contains(&"--downloader".to_string()));
        assert!(args_auto_direct.contains(&ARIA2C_DOWNLOADER_ARGS.to_string()));

        // Native on direct URL -> always native
        let mut native_direct = base_request(DownloadMode::Video);
        native_direct.url = "https://cdn.example.com/archive/sample.mp4".to_string();
        native_direct.download_engine = Some(DownloadEngine::Native);
        native_direct.concurrent_fragments = Some(4);
        let args_native_direct =
            build_ytdlp_args_with_settings(&native_direct, &bm, &out, false, &settings);
        assert!(!args_native_direct.contains(&"--downloader".to_string()));
        assert!(args_native_direct.contains(&"--concurrent-fragments".to_string()));
        assert!(args_native_direct.contains(&"4".to_string()));

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn preview_command_quotes_spaces() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-nonexistent-bin"));
        let mut req = base_request(DownloadMode::Video);
        req.output_dir = Some("C:\\My Downloads\\Clipo".to_string());
        let preview = preview_command(&req, &bm, &PathBuf::from("Downloads/Clipo"));
        assert!(preview.starts_with("yt-dlp "));
        assert!(preview.contains("\"C:\\My Downloads\\Clipo\""));
    }

    #[test]
    fn isolates_youtube_premium_ios_args_from_normal_formats() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-isolate-bin"));
        let out = PathBuf::from("Downloads/Clipo");
        let settings = AppSettings {
            youtube_premium_ios_experimental: true,
            ..Default::default()
        };

        let mut normal_req = base_request(DownloadMode::Video);
        normal_req.video_format_id = Some("399".to_string());
        normal_req.audio_format_ids = vec!["251".to_string()];
        let normal_args =
            build_ytdlp_args_with_settings(&normal_req, &bm, &out, false, &settings);
        assert!(
            !normal_args.iter().any(|a| a.contains("missing_pot")),
            "normal download must not include missing_pot: {normal_args:?}"
        );

        let mut retries_req = base_request(DownloadMode::Video);
        retries_req.custom_args = Some("--retries 356".to_string());
        assert!(!request_targets_youtube_premium(&retries_req));

        let mut prem_req = base_request(DownloadMode::Video);
        prem_req.video_format_id = Some("617".to_string());
        assert!(request_targets_youtube_premium(&prem_req));
        let prem_args = build_ytdlp_args_with_settings(&prem_req, &bm, &out, false, &settings);
        assert!(prem_args
            .iter()
            .any(|a| a == "youtube:player_client=default,ios;formats=missing_pot"));

        let mut custom_prem = base_request(DownloadMode::Command);
        custom_prem.custom_args = Some("-f 616+bestaudio".to_string());
        assert!(request_targets_youtube_premium(&custom_prem));
    }

    #[test]
    fn filters_broken_visionos_https_duplicates_while_preserving_616_hls() {
        let json = serde_json::json!({
            "id": "vis123",
            "title": "VisionOS Test",
            "webpage_url": "https://www.youtube.com/watch?v=vis123",
            "extractor": "youtube",
            "formats": [
                {
                    "format_id": "251-1",
                    "ext": "webm",
                    "protocol": "https",
                    "vcodec": "none",
                    "acodec": "opus",
                    "url": "https://rr1.googlevideo.com/videoplayback?c=TVHTML5"
                },
                {
                    "format_id": "251-3",
                    "ext": "webm",
                    "protocol": "https",
                    "vcodec": "none",
                    "acodec": "opus",
                    "url": "https://rr1.googlevideo.com/videoplayback?c=VISIONOS"
                },
                {
                    "format_id": "616",
                    "ext": "mp4",
                    "protocol": "m3u8_native",
                    "height": 1080,
                    "vcodec": "vp9",
                    "acodec": "none",
                    "url": "https://manifest.googlevideo.com/api/manifest/hls_playlist/c/VISIONOS"
                }
            ]
        });

        let meta = parse_metadata_json(&json, "https://www.youtube.com/watch?v=vis123");
        let ids: Vec<&str> = meta.formats.iter().map(|f| f.format_id.as_str()).collect();
        assert_eq!(ids, vec!["251-1", "616"]);
    }

    #[test]
    fn expands_resilient_youtube_multitrack_selector() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-resilient-bin"));
        let out = PathBuf::from("Downloads/Clipo");

        let mut video_req = base_request(DownloadMode::Video);
        video_req.video_format_id = Some("399".to_string());
        video_req.audio_format_ids = vec!["251-3".to_string()];
        let video_args = build_ytdlp_args(&video_req, &bm, &out, false);
        assert!(video_args.contains(&"399+251-3/399+ba[format_id^=251]/399+ba".to_string()));
        assert!(!video_args.contains(&"--audio-multistreams".to_string()));

        let mut explicit_req = base_request(DownloadMode::Video);
        explicit_req.format_selector = Some("399+251-3".to_string());
        let explicit_args = build_ytdlp_args(&explicit_req, &bm, &out, false);
        assert!(explicit_args.contains(&"399+251-3/399+ba[format_id^=251]/399+ba".to_string()));

        let mut audio_req = base_request(DownloadMode::Audio);
        audio_req.audio_format_ids = vec!["251-3".to_string()];
        let audio_args = build_ytdlp_args(&audio_req, &bm, &out, false);
        assert!(audio_args.contains(&"251-3/ba[format_id^=251]/ba".to_string()));
    }

    #[test]
    fn ignores_thumbnail_and_subtitle_progress_lines() {
        let thumb_line = "CLIPO_PROG|100.0%|45120|45120|NA|1.2MiB/s|00:00|C:\\Downloads\\video.webp.part";
        assert_eq!(parse_progress_line(thumb_line), None);

        let sub_line = "CLIPO_PROG| 50.0%|2048|4096|NA|512KiB/s|00:01|video.en.vtt";
        assert_eq!(parse_progress_line(sub_line), None);

        let media_line = "CLIPO_PROG| 42.0%|4200|10000|NA|1.0MiB/s|00:05|C:\\Downloads\\video.f399.mp4.part";
        let p = parse_progress_line(media_line).expect("media progress line must parse");
        assert!((p.percent - 42.0).abs() < 0.01);
        assert_eq!(
            extract_progress_filename(media_line).as_deref(),
            Some("C:\\Downloads\\video.f399.mp4.part")
        );
    }

    #[test]
    fn fixup_m4a_does_not_trigger_muxing_phase() {
        let line = "[FixupM4a] Correcting container of \"track.m4a\"";
        let p = parse_progress_line(line).expect("FixupM4a should parse");
        assert_eq!(p.phase.as_deref(), Some("embedding"));
        assert_ne!(p.phase.as_deref(), Some("muxing"));
    }

    #[test]
    fn builds_youtube_403_fallback_args_with_rm_cache_and_m3u8() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-403-bin"));
        let out = PathBuf::from("Downloads/Clipo");
        let settings = AppSettings::default();

        let mut normal_req = base_request(DownloadMode::Video);
        normal_req.video_format_id = Some("399".to_string());
        normal_req.audio_format_ids = vec!["251-3".to_string()];
        let args = build_ytdlp_youtube_403_fallback_args(&normal_req, &bm, &out, &settings);
        assert!(args.contains(&"--rm-cache-dir".to_string()));
        assert!(args.contains(&"-S".to_string()));
        assert!(args.contains(&"proto:m3u8".to_string()));
        assert!(!args.iter().any(|a| a.contains("-visionos")));
        assert!(!args.iter().any(|a| a.contains("missing_pot")));

        let mut prem_req = base_request(DownloadMode::Video);
        prem_req.video_format_id = Some("616".to_string());
        let prem_args = build_ytdlp_youtube_403_fallback_args(&prem_req, &bm, &out, &settings);
        assert!(prem_args.contains(&"--rm-cache-dir".to_string()));
        assert!(prem_args
            .iter()
            .any(|a| a == "youtube:player_client=visionos,ios;formats=missing_pot"));
    }

    #[test]
    fn normalizes_audio_bitrate_and_remuxer_compat_args() {
        let bm = BinaryManager::new(std::env::temp_dir().join("clipo-test-compat-bin"));
        let out = PathBuf::from("Downloads/Clipo");

        let mut audio_req = base_request(DownloadMode::Audio);
        audio_req.audio_bitrate = Some("192k".to_string());
        let audio_args = build_ytdlp_args(&audio_req, &bm, &out, false);
        let q_idx = audio_args
            .iter()
            .position(|a| a == "--audio-quality")
            .expect("should include --audio-quality");
        assert_eq!(audio_args.get(q_idx + 1).map(String::as_str), Some("192K"));

        let mut video_req = base_request(DownloadMode::Video);
        video_req.container = Some("mp4".to_string());
        video_req.recode_audio_for_compat = true;
        let video_args = build_ytdlp_args(&video_req, &bm, &out, false);
        assert!(video_args.contains(&"Merger+ffmpeg_o:-c:v copy -c:a aac -b:a 192k".to_string()));
        assert!(
            video_args.contains(&"VideoRemuxer+ffmpeg_o:-c:v copy -c:a aac -b:a 192k".to_string())
        );
    }
}
