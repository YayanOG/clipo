# Clipo — IPC Contract (`crates/core` ↔ `src-tauri` ↔ `src`)

This document is the **single frozen contract** shared across:
- **`crates/core` (`clipo-core`)**: Rust business logic, SQLite persistence, binary management, metadata extraction, and concurrent download queue.
- **`src-tauri` (`clipo`)**: Tauri v2 desktop bridge exposing `#[tauri::command]` handlers and forwarding real-time `tauri::Emitter` events.
- **`src/`**: React + TypeScript + Tailwind CSS Material 3 frontend.

> **Serialization Rule:** All Rust structs derive `Debug, Clone, Serialize, Deserialize` with `#[serde(rename_all = "camelCase")]`. All Rust enums derive `Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize` with `#[serde(rename_all = "lowercase")]`. Binary names use exact lowercase strings: `"yt-dlp" | "ffmpeg" | "ffprobe" | "aria2c"`.

---

## 1. Shared Data Models

### `BinaryInfo`
```ts
export type BinaryName = "yt-dlp" | "ffmpeg" | "ffprobe" | "aria2c";

export interface BinaryInfo {
  name: BinaryName;
  installed: boolean;
  version: string | null;
  path: string | null;
  source: "local" | "system" | "missing";
}
```

### `BinaryInstallProgressEvent`
```ts
export interface BinaryInstallProgressEvent {
  binary: BinaryName;
  stage: "checking" | "downloading" | "extracting" | "completed" | "failed";
  percent: number; // 0..100
  message: string;
}
```

### `MediaMetadata` & Nested Types
```ts
export interface PlaylistEntryMetadata {
  index: number;
  id: string;
  title: string;
  url: string;
  duration: number | null;
  thumbnail: string | null;
  uploader: string | null;
}

export interface MediaFormat {
  formatId: string;
  ext: string;
  resolution: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesize: number | null;
  filesizeApprox: number | null;
  tbr: number | null;
  vbr: number | null;
  abr: number | null;
  formatNote: string | null;
  hasVideo: boolean;
  hasAudio: boolean;
  language?: string | null;
  languagePreference?: number | null;
  audioChannels?: number | null;
  asr?: number | null;
  audioTrack?: string | null;
  isPremium?: boolean;
}

export interface MediaChapter {
  title: string;
  startTime: number;
  endTime: number;
}

export interface SubtitleTrack {
  lang: string;
  name: string;
  isAuto: boolean;
  exts: string[];
}

export interface MediaMetadata {
  id: string;
  url: string;
  title: string;
  uploader: string | null;
  channel: string | null;
  duration: number | null;
  durationString: string | null;
  thumbnail: string | null;
  webpageUrl: string | null;
  extractor: string | null;
  viewCount: number | null;
  uploadDate: string | null;
  description: string | null;
  isPlaylist: boolean;
  playlistTitle: string | null;
  playlistCount: number | null;
  entries: PlaylistEntryMetadata[];
  formats: MediaFormat[];
  chapters: MediaChapter[];
  subtitles: SubtitleTrack[];
}
```

### Download Configuration Types
```ts
export type DownloadMode = "video" | "audio" | "command";

export type DownloadEngine = "auto" | "native" | "aria2c";

export type QueuePhase =
  | "preparing"
  | "downloading"
  | "muxing"
  | "converting_audio"
  | "embedding";

export type QueueStatus =
  | "queued"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface TrimRange {
  start: string | null; // e.g. "00:00:15" or "15"
  end: string | null;   // e.g. "00:01:30" or "90"
  forceKeyframes: boolean;
}

export interface EnqueueRequest {
  url: string;
  title: string | null;
  author: string | null;
  thumbnail: string | null;
  duration: number | null;
  mode: DownloadMode;
  formatSelector: string | null;
  videoFormatId?: string | null;
  audioFormatIds?: string[];
  audioMultistreams?: boolean;
  recodeAudioForCompat?: boolean;
  container: string | null;
  audioBitrate: string | null;
  outputDir: string | null;
  filenameTemplate: string | null;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  embedChapters: boolean;
  writeSubs: boolean;
  writeAutoSubs?: boolean;
  subFormat?: string | null;
  subLangs: string | null;
  embedSubs: boolean;
  sponsorblockRemove: string | null; // e.g. "sponsor,intro,outro"
  trim: TrimRange | null;
  cookiesFile: string | null;
  cookiesFromBrowser: string | null; // e.g. "chrome", "edge", "firefox", "brave"
  useAria2c: boolean;
  downloadEngine?: DownloadEngine | null;
  concurrentFragments?: number | null;
  customArgs: string | null;
  templateId: number | null;
  playlistItems: string | null; // e.g. "1,3,5-8"
}
```

### Queue, History, Template & Settings Types
```ts
export interface QueueItem {
  id: string;
  url: string;
  title: string;
  author: string | null;
  thumbnail: string | null;
  duration: number | null;
  mode: DownloadMode;
  status: QueueStatus;
  phase?: QueuePhase | null;
  phaseStartedAt?: string | null;
  percent: number;
  speed: string | null;
  eta: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  outputDir: string;
  outputPath: string | null;
  errorMessage: string | null;
  requestJson: string;
  logTail: string[];
  createdAt: string;
  updatedAt: string;
}

export interface QueueProgressEvent {
  id: string;
  status: QueueStatus;
  phase?: QueuePhase | null;
  phaseStartedAt?: string | null;
  percent: number;
  speed: string | null;
  eta: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  outputPath: string | null;
  line: string | null;
  errorMessage: string | null;
}
```

> **Progress Invariant (`QueueItem` / `QueueProgressEvent`):** `percent` is strictly `< 100.0` while `status !== "completed"` (`0.0` when `status === "failed"` with zero media stream bytes downloaded; `100.0` exclusively when `status === "completed"`). Auxiliary thumbnail and subtitle downloads never drive video progress.

```ts

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  author: string | null;
  thumbnail: string | null;
  duration: number | null;
  mode: DownloadMode;
  formatNote: string | null;
  container: string | null;
  filePath: string;
  fileSize: number | null;
  fileExists: boolean;
  completedAt: string;
}

export interface CommandTemplate {
  id: number;
  name: string;
  content: string;
  description: string | null;
  useAsExtraArgs: boolean;
  shortcutName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommandTemplateInput {
  id: number | null;
  name: string;
  content: string;
  description: string | null;
  useAsExtraArgs: boolean;
  shortcutName: string | null;
}

export type ThemeMode = "light" | "dark" | "amoled" | "system";
export type AccentColor =
  | "blue"
  | "red"
  | "green"
  | "purple"
  | "yellow"
  | "orange"
  | "monochrome";
export type AppLanguage = "es" | "en";

export interface AppSettings {
  downloadDir: string;
  maxConcurrent: number;
  themeMode: ThemeMode;
  accentColor: AccentColor;
  language: AppLanguage;
  filenameTemplate: string;
  defaultVideoContainer: string;
  defaultAudioContainer: string;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  embedChapters: boolean;
  useAria2c: boolean;
  downloadEngine: DownloadEngine;
  concurrentFragments: number; // 1..16, default 8
  minimizeToTrayOnActiveDownloads: boolean; // default true
  useCookies: boolean;
  cookiesFile: string | null;
  cookiesFromBrowser: string | null;
  sponsorblockDefault: string | null;
  clipboardAutoDetect: boolean;
  checkUpdatesOnStartup: boolean;
  startupUpdateChoiceAsked: boolean;
  youtubePremiumIosExperimental: boolean; // default false
}

export interface CookieProfileInfo {
  name: string;
  filePath: string;
  domains: string[];
  cookieCount: number;
  updatedAt: string;
  active: boolean;
  source: string;
}

export interface CookieBrowserStatus {
  open: boolean;
  currentUrl: string | null;
  profileDir: string;
}

export interface CookieTestResult {
  ok: boolean;
  profileName: string;
  message: string;
}

export type UpdateAssetKind = "nsis" | "msi" | "portable" | "releasepage";

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string | null;
  updateAvailable: boolean;
  isPortable: boolean;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number | null;
  assetKind: UpdateAssetKind;
  expectedSha256: string | null;
  checkedAt: string;
}

export interface UpdateDownloadProgressEvent {
  stage: "downloading" | "verifying" | "launching" | "completed" | "failed";
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  message: string;
}

export interface UpdateDownloadResult {
  filePath: string;
  sha256: string;
  verified: boolean;
  launched: boolean;
}
```

---

## 2. Public Rust API (`crates/core/src/lib.rs`, crate `clipo_core`)

Re-export all models from `pub mod models;` via `pub use models::*;`.

### `pub mod process_util`
- `pub fn configure_command_no_window(cmd: &mut std::process::Command)`
- `pub fn configure_tokio_command_no_window(cmd: &mut tokio::process::Command)`
- `pub async fn kill_process_tree(pid: u32)`

### `pub mod binaries`
- `pub struct BinaryManager`
  - `pub fn new(app_data_dir: PathBuf) -> Self`
  - `pub fn bin_dir(&self) -> &Path`
  - `pub fn resolve_binary(&self, name: &str) -> Option<PathBuf>`
  - `pub async fn check_all(&self) -> Vec<BinaryInfo>`
  - `pub async fn install_or_update<F>(&self, targets: Option<Vec<String>>, on_progress: F) -> anyhow::Result<Vec<BinaryInfo>> where F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static`

### `pub mod extractor`
- `pub struct Extractor`
  - `pub fn new(binaries: Arc<BinaryManager>) -> Self`
  - `pub async fn extract_metadata(&self, url: &str, cookies_file: Option<&str>, cookies_from_browser: Option<&str>) -> anyhow::Result<MediaMetadata>`
  - `pub async fn extract_metadata_with_settings(&self, url: &str, cookies_file: Option<&str>, cookies_from_browser: Option<&str>, settings: &AppSettings) -> anyhow::Result<MediaMetadata>`
  - `pub async fn search(&self, query: &str, provider: Option<&str>, limit: u32) -> anyhow::Result<MediaMetadata>`
- `pub fn build_ytdlp_args(req: &EnqueueRequest, binaries: &BinaryManager, default_output_dir: &Path, is_resume: bool) -> Vec<String>`
- `pub fn preview_command(req: &EnqueueRequest, binaries: &BinaryManager, default_output_dir: &Path) -> String`
- `pub fn tokenize_args(raw: &str) -> Vec<String>`
- `pub fn parse_progress_line(line: &str) -> Option<ParsedProgress>`
- `pub fn parse_after_move_line(line: &str) -> Option<String>`

### `pub mod db`
- `pub struct Database` (Clone-able, backed by `Arc<Mutex<rusqlite::Connection>>`)
  - `pub fn open(db_path: &Path) -> anyhow::Result<Self>`
  - `pub fn open_in_memory() -> anyhow::Result<Self>`
  - `pub fn get_settings(&self) -> anyhow::Result<AppSettings>`
  - `pub fn save_settings(&self, settings: &AppSettings) -> anyhow::Result<()>`
  - `pub fn list_queue(&self) -> anyhow::Result<Vec<QueueItem>>`
  - `pub fn get_queue_item(&self, id: &str) -> anyhow::Result<Option<QueueItem>>`
  - `pub fn upsert_queue_item(&self, item: &QueueItem) -> anyhow::Result<()>`
  - `pub fn update_queue_status(&self, id: &str, status: QueueStatus, error: Option<&str>) -> anyhow::Result<()>`
  - `pub fn mark_running_as_paused(&self) -> anyhow::Result<usize>`
  - `pub fn delete_queue_item(&self, id: &str) -> anyhow::Result<()>`
  - `pub fn clear_finished_queue(&self) -> anyhow::Result<usize>`
  - `pub fn list_history(&self, search: Option<&str>, mode_filter: Option<&str>) -> anyhow::Result<Vec<HistoryItem>>`
  - `pub fn get_history_item(&self, id: &str) -> anyhow::Result<Option<HistoryItem>>`
  - `pub fn insert_history_item(&self, item: &HistoryItem) -> anyhow::Result<()>`
  - `pub fn delete_history_item(&self, id: &str) -> anyhow::Result<()>`
  - `pub fn clear_history(&self) -> anyhow::Result<()>`
  - `pub fn list_templates(&self) -> anyhow::Result<Vec<CommandTemplate>>`
  - `pub fn upsert_template(&self, input: &CommandTemplateInput) -> anyhow::Result<CommandTemplate>`
  - `pub fn delete_template(&self, id: i64) -> anyhow::Result<()>`

### `pub mod queue`
- `pub struct QueueEngine`
  - `pub fn new(db: Database, binaries: Arc<BinaryManager>, progress_tx: tokio::sync::broadcast::Sender<QueueProgressEvent>) -> Arc<Self>`
  - `pub async fn enqueue(self: &Arc<Self>, req: EnqueueRequest) -> anyhow::Result<QueueItem>`
  - `pub async fn pause(self: &Arc<Self>, id: &str) -> anyhow::Result<()>`
  - `pub async fn resume(self: &Arc<Self>, id: &str) -> anyhow::Result<()>`
  - `pub async fn cancel(self: &Arc<Self>, id: &str) -> anyhow::Result<()>`
  - `pub async fn retry(self: &Arc<Self>, id: &str) -> anyhow::Result<QueueItem>`
  - `pub async fn remove(self: &Arc<Self>, id: &str) -> anyhow::Result<()>`
  - `pub async fn clear_finished(self: &Arc<Self>) -> anyhow::Result<usize>`
  - `pub async fn set_max_concurrent(self: &Arc<Self>, limit: usize)`

---

## 3. Tauri v2 Commands (`invoke`)

> Tauri v2 automatically maps Rust `snake_case` parameters to JS `camelCase` keys. Return errors as `Result<T, String>`.

| Command Name | JS `invoke` Payload | Return Type |
| :--- | :--- | :--- |
| `check_binaries` | `{}` | `BinaryInfo[]` |
| `install_or_update_binaries` | `{ targets?: string[] \| null }` | `BinaryInfo[]` |
| `extract_metadata` | `{ url: string, cookiesFile?: string \| null, cookiesFromBrowser?: string \| null }` | `MediaMetadata` |
| `search_videos` | `{ query: string, provider?: string \| null, limit?: number \| null }` | `MediaMetadata` |
| `preview_command` | `{ request: EnqueueRequest }` | `string` |
| `get_queue` | `{}` | `QueueItem[]` |
| `enqueue_download` | `{ request: EnqueueRequest }` | `QueueItem` |
| `pause_download` | `{ id: string }` | `void` |
| `resume_download` | `{ id: string }` | `void` |
| `cancel_download` | `{ id: string }` | `void` |
| `retry_download` | `{ id: string }` | `QueueItem` |
| `remove_queue_item` | `{ id: string }` | `void` |
| `clear_finished_queue` | `{}` | `number` |
| `get_history` | `{ search?: string \| null, modeFilter?: string \| null }` | `HistoryItem[]` |
| `delete_history_item` | `{ id: string, deleteFile: boolean }` | `void` |
| `clear_history` | `{}` | `void` |
| `get_templates` | `{}` | `CommandTemplate[]` |
| `upsert_template` | `{ input: CommandTemplateInput }` | `CommandTemplate` |
| `delete_template` | `{ id: number }` | `void` |
| `get_settings` | `{}` | `AppSettings` |
| `update_settings` | `{ settings: AppSettings }` | `AppSettings` |
| `open_path_in_explorer` | `{ path: string, revealInFolder: boolean }` | `void` |
| `get_app_version` | `{}` | `string` |
| `check_for_updates` | `{}` | `UpdateInfo` |
| `download_and_install_update` | `{ info: UpdateInfo }` | `UpdateDownloadResult` |
| `open_external_url` | `{ url: string }` | `void` |
| `open_cookie_browser` | `{ url: string }` | `CookieBrowserStatus` |
| `get_cookie_browser_status` | `{}` | `CookieBrowserStatus` |
| `close_cookie_browser` | `{}` | `void` |
| `extract_cookie_browser_session` | `{ profileName: string, closeAfter: boolean, activate: boolean }` | `CookieProfileInfo` |
| `list_cookie_profiles` | `{}` | `CookieProfileInfo[]` |
| `import_cookie_profile` | `{ sourcePath: string, profileName?: string \| null, activate: boolean }` | `CookieProfileInfo` |
| `delete_cookie_profile` | `{ profileName: string }` | `void` |
| `activate_cookie_profile` | `{ profileName: string \| null }` | `AppSettings` |
| `test_cookie_profile` | `{ profileName: string, testUrl?: string \| null }` | `CookieTestResult` |
| `clear_cookie_browser_session` | `{}` | `void` |

---

## 4. Tauri v2 Live Events (`listen`)

| Event Name | Payload Type | Emitted When |
| :--- | :--- | :--- |
| `"queue://progress"` | `QueueProgressEvent` | Status changes, stdout/stderr log lines, `%`/speed/ETA updates, completion, or error |
| `"binaries://progress"` | `BinaryInstallProgressEvent` | Checking, downloading, extracting, completing, or failing binary installation/update |
| `"updater://progress"` | `UpdateDownloadProgressEvent` | Downloading, verifying SHA-256, launching installer, completing, or failing an app update |
