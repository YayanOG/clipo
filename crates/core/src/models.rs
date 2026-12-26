use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryInfo {
    pub name: String,
    pub installed: bool,
    pub version: Option<String>,
    pub path: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryInstallProgressEvent {
    pub binary: String,
    pub stage: String,
    pub percent: f64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistEntryMetadata {
    pub index: usize,
    pub id: String,
    pub title: String,
    pub url: String,
    pub duration: Option<f64>,
    pub thumbnail: Option<String>,
    pub uploader: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFormat {
    pub format_id: String,
    pub ext: String,
    pub resolution: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<f64>,
    pub vcodec: Option<String>,
    pub acodec: Option<String>,
    pub filesize: Option<u64>,
    pub filesize_approx: Option<u64>,
    pub tbr: Option<f64>,
    pub vbr: Option<f64>,
    pub abr: Option<f64>,
    pub format_note: Option<String>,
    pub has_video: bool,
    pub has_audio: bool,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub language_preference: Option<i64>,
    #[serde(default)]
    pub audio_channels: Option<u32>,
    #[serde(default)]
    pub asr: Option<u32>,
    #[serde(default)]
    pub audio_track: Option<String>,
    #[serde(default)]
    pub is_premium: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaChapter {
    pub title: String,
    pub start_time: f64,
    pub end_time: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    pub lang: String,
    pub name: String,
    pub is_auto: bool,
    pub exts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaMetadata {
    pub id: String,
    pub url: String,
    pub title: String,
    pub uploader: Option<String>,
    pub channel: Option<String>,
    pub duration: Option<f64>,
    pub duration_string: Option<String>,
    pub thumbnail: Option<String>,
    pub webpage_url: Option<String>,
    pub extractor: Option<String>,
    pub view_count: Option<u64>,
    pub upload_date: Option<String>,
    pub description: Option<String>,
    pub is_playlist: bool,
    pub playlist_title: Option<String>,
    pub playlist_count: Option<usize>,
    pub entries: Vec<PlaylistEntryMetadata>,
    pub formats: Vec<MediaFormat>,
    pub chapters: Vec<MediaChapter>,
    pub subtitles: Vec<SubtitleTrack>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadMode {
    Video,
    Audio,
    Command,
}

impl DownloadMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            DownloadMode::Video => "video",
            DownloadMode::Audio => "audio",
            DownloadMode::Command => "command",
        }
    }
}

impl fmt::Display for DownloadMode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for DownloadMode {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "video" => Ok(DownloadMode::Video),
            "audio" => Ok(DownloadMode::Audio),
            "command" => Ok(DownloadMode::Command),
            other => Err(anyhow::anyhow!("Invalid download mode: {other}")),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadEngine {
    #[default]
    Auto,
    Native,
    Aria2c,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum QueueStatus {
    Queued,
    Running,
    Paused,
    Completed,
    Failed,
    Cancelled,
}

impl QueueStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            QueueStatus::Queued => "queued",
            QueueStatus::Running => "running",
            QueueStatus::Paused => "paused",
            QueueStatus::Completed => "completed",
            QueueStatus::Failed => "failed",
            QueueStatus::Cancelled => "cancelled",
        }
    }
}

impl fmt::Display for QueueStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for QueueStatus {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "queued" => Ok(QueueStatus::Queued),
            "running" => Ok(QueueStatus::Running),
            "paused" => Ok(QueueStatus::Paused),
            "completed" => Ok(QueueStatus::Completed),
            "failed" => Ok(QueueStatus::Failed),
            "cancelled" => Ok(QueueStatus::Cancelled),
            other => Err(anyhow::anyhow!("Invalid queue status: {other}")),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimRange {
    pub start: Option<String>,
    pub end: Option<String>,
    pub force_keyframes: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueRequest {
    pub url: String,
    pub title: Option<String>,
    pub author: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<f64>,
    pub mode: DownloadMode,
    pub format_selector: Option<String>,
    #[serde(default)]
    pub video_format_id: Option<String>,
    #[serde(default)]
    pub audio_format_ids: Vec<String>,
    #[serde(default)]
    pub audio_multistreams: bool,
    #[serde(default)]
    pub recode_audio_for_compat: bool,
    pub container: Option<String>,
    pub audio_bitrate: Option<String>,
    pub output_dir: Option<String>,
    pub filename_template: Option<String>,
    pub embed_metadata: bool,
    pub embed_thumbnail: bool,
    pub embed_chapters: bool,
    pub write_subs: bool,
    #[serde(default)]
    pub write_auto_subs: bool,
    #[serde(default)]
    pub sub_format: Option<String>,
    pub sub_langs: Option<String>,
    pub embed_subs: bool,
    pub sponsorblock_remove: Option<String>,
    pub trim: Option<TrimRange>,
    pub cookies_file: Option<String>,
    pub cookies_from_browser: Option<String>,
    pub use_aria2c: bool,
    #[serde(default)]
    pub download_engine: Option<DownloadEngine>,
    #[serde(default)]
    pub concurrent_fragments: Option<u8>,
    pub custom_args: Option<String>,
    pub template_id: Option<i64>,
    pub playlist_items: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueItem {
    pub id: String,
    pub url: String,
    pub title: String,
    pub author: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<f64>,
    pub mode: DownloadMode,
    pub status: QueueStatus,
    #[serde(default)]
    pub phase: Option<String>,
    #[serde(default)]
    pub phase_started_at: Option<String>,
    pub percent: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub output_dir: String,
    pub output_path: Option<String>,
    pub error_message: Option<String>,
    pub request_json: String,
    pub log_tail: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueProgressEvent {
    pub id: String,
    pub status: QueueStatus,
    #[serde(default)]
    pub phase: Option<String>,
    #[serde(default)]
    pub phase_started_at: Option<String>,
    pub percent: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub output_path: Option<String>,
    pub line: Option<String>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub url: String,
    pub title: String,
    pub author: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<f64>,
    pub mode: DownloadMode,
    pub format_note: Option<String>,
    pub container: Option<String>,
    pub file_path: String,
    pub file_size: Option<u64>,
    pub file_exists: bool,
    pub completed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandTemplate {
    pub id: i64,
    pub name: String,
    pub content: String,
    pub description: Option<String>,
    pub use_as_extra_args: bool,
    pub shortcut_name: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandTemplateInput {
    pub id: Option<i64>,
    pub name: String,
    pub content: String,
    pub description: Option<String>,
    pub use_as_extra_args: bool,
    pub shortcut_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Light,
    Dark,
    Amoled,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccentColor {
    Blue,
    Red,
    Green,
    Purple,
    Yellow,
    Orange,
    Monochrome,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AppLanguage {
    Es,
    En,
}

fn default_concurrent_fragments() -> u8 {
    8
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub download_dir: String,
    pub max_concurrent: usize,
    pub theme_mode: ThemeMode,
    pub accent_color: AccentColor,
    pub language: AppLanguage,
    pub filename_template: String,
    pub default_video_container: String,
    pub default_audio_container: String,
    pub embed_metadata: bool,
    pub embed_thumbnail: bool,
    pub embed_chapters: bool,
    pub use_aria2c: bool,
    #[serde(default)]
    pub download_engine: DownloadEngine,
    #[serde(default = "default_concurrent_fragments")]
    pub concurrent_fragments: u8,
    #[serde(default = "default_true")]
    pub minimize_to_tray_on_active_downloads: bool,
    #[serde(default)]
    pub use_cookies: bool,
    pub cookies_file: Option<String>,
    pub cookies_from_browser: Option<String>,
    pub sponsorblock_default: Option<String>,
    pub clipboard_auto_detect: bool,
    #[serde(default)]
    pub check_updates_on_startup: bool,
    #[serde(default)]
    pub startup_update_choice_asked: bool,
    #[serde(default)]
    pub youtube_premium_ios_experimental: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        let download_dir = directories::UserDirs::new()
            .and_then(|u| u.download_dir().map(|p| p.join("Clipo")))
            .or_else(|| std::env::current_dir().ok().map(|p| p.join("Downloads").join("Clipo")))
            .unwrap_or_else(|| std::path::PathBuf::from("Downloads/Clipo"))
            .to_string_lossy()
            .to_string();

        Self {
            download_dir,
            max_concurrent: 3,
            theme_mode: ThemeMode::System,
            accent_color: AccentColor::Blue,
            language: AppLanguage::Es,
            filename_template: "%(title)s [%(id)s].%(ext)s".to_string(),
            default_video_container: "mp4".to_string(),
            default_audio_container: "mp3".to_string(),
            embed_metadata: true,
            embed_thumbnail: true,
            embed_chapters: true,
            use_aria2c: false,
            download_engine: DownloadEngine::Auto,
            concurrent_fragments: 8,
            minimize_to_tray_on_active_downloads: true,
            use_cookies: false,
            cookies_file: None,
            cookies_from_browser: None,
            sponsorblock_default: None,
            clipboard_auto_detect: true,
            check_updates_on_startup: false,
            startup_update_choice_asked: false,
            youtube_premium_ios_experimental: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedProgress {
    pub percent: f64,
    pub downloaded_bytes: Option<u64>,
    pub total_bytes: Option<u64>,
    pub speed: Option<String>,
    pub eta: Option<String>,
    #[serde(default)]
    pub phase: Option<String>,
}

/// Safe metadata about a saved cookie profile. Never contains cookie values.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieProfileInfo {
    pub name: String,
    pub file_path: String,
    pub domains: Vec<String>,
    pub cookie_count: usize,
    pub updated_at: String,
    pub active: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieBrowserStatus {
    pub open: bool,
    pub current_url: Option<String>,
    pub profile_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieTestResult {
    pub ok: bool,
    pub profile_name: String,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateAssetKind {
    Nsis,
    Msi,
    Portable,
    ReleasePage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub tag_name: String,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub published_at: Option<String>,
    pub update_available: bool,
    pub is_portable: bool,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
    pub asset_kind: UpdateAssetKind,
    pub expected_sha256: Option<String>,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgressEvent {
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: f64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadResult {
    pub file_path: String,
    pub sha256: String,
    pub verified: bool,
    pub launched: bool,
}
