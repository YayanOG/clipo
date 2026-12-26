export type BinaryName = "yt-dlp" | "ffmpeg" | "ffprobe" | "aria2c";

export interface BinaryInfo {
  name: BinaryName;
  installed: boolean;
  version: string | null;
  path: string | null;
  source: "local" | "system" | "missing";
}

export interface BinaryInstallProgressEvent {
  binary: BinaryName;
  stage: "checking" | "downloading" | "extracting" | "completed" | "failed";
  percent: number;
  message: string;
}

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
  isPremium?: boolean;
  language?: string | null;
  languagePreference?: number | null;
  audioChannels?: number | null;
  asr?: number | null;
  audioTrack?: string | null;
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
  start: string | null;
  end: string | null;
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
  sponsorblockRemove: string | null;
  trim: TrimRange | null;
  cookiesFile: string | null;
  cookiesFromBrowser: string | null;
  useAria2c: boolean;
  downloadEngine?: DownloadEngine | null;
  concurrentFragments?: number | null;
  customArgs: string | null;
  templateId: number | null;
  playlistItems: string | null;
}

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
  concurrentFragments: number;
  minimizeToTrayOnActiveDownloads: boolean;
  useCookies: boolean;
  cookiesFile: string | null;
  cookiesFromBrowser: string | null;
  youtubePremiumIosExperimental: boolean;
  sponsorblockDefault: string | null;
  clipboardAutoDetect: boolean;
  checkUpdatesOnStartup: boolean;
  startupUpdateChoiceAsked: boolean;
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
