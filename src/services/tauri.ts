import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import pkg from "../../package.json";
import type {
  AppSettings,
  BinaryInfo,
  BinaryInstallProgressEvent,
  CommandTemplate,
  CommandTemplateInput,
  CookieBrowserStatus,
  CookieProfileInfo,
  CookieTestResult,
  EnqueueRequest,
  HistoryItem,
  MediaMetadata,
  QueueItem,
  QueueProgressEvent,
  UpdateDownloadProgressEvent,
  UpdateDownloadResult,
  UpdateInfo,
} from "../types/ipc";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

const DEFAULT_BROWSER_SETTINGS: AppSettings = {
  downloadDir: "",
  maxConcurrent: 3,
  themeMode: "system",
  accentColor: "blue",
  language: "es",
  filenameTemplate: "%(title)s [%(id)s].%(ext)s",
  defaultVideoContainer: "mp4",
  defaultAudioContainer: "mp3",
  embedMetadata: true,
  embedThumbnail: true,
  embedChapters: true,
  useAria2c: false,
  downloadEngine: "auto",
  concurrentFragments: 8,
  minimizeToTrayOnActiveDownloads: true,
  useCookies: false,
  cookiesFile: null,
  cookiesFromBrowser: null,
  youtubePremiumIosExperimental: false,
  sponsorblockDefault: null,
  clipboardAutoDetect: true,
  checkUpdatesOnStartup: false,
  startupUpdateChoiceAsked: false,
};

function requireTauri(): void {
  if (!isTauriRuntime()) {
    throw new Error("Tauri desktop runtime is not available in browser preview.");
  }
}

export async function checkBinaries(): Promise<BinaryInfo[]> {
  if (!isTauriRuntime()) {
    return [
      { name: "yt-dlp", installed: false, version: null, path: null, source: "missing" },
      { name: "ffmpeg", installed: false, version: null, path: null, source: "missing" },
      { name: "ffprobe", installed: false, version: null, path: null, source: "missing" },
      { name: "aria2c", installed: false, version: null, path: null, source: "missing" },
    ];
  }
  return invoke<BinaryInfo[]>("check_binaries", {});
}

export async function installOrUpdateBinaries(
  targets?: string[] | null
): Promise<BinaryInfo[]> {
  requireTauri();
  return invoke<BinaryInfo[]>("install_or_update_binaries", {
    targets: targets ?? null,
  });
}

export async function extractMetadata(
  url: string,
  cookiesFile?: string | null,
  cookiesFromBrowser?: string | null
): Promise<MediaMetadata> {
  requireTauri();
  return invoke<MediaMetadata>("extract_metadata", {
    url,
    cookiesFile: cookiesFile ?? null,
    cookiesFromBrowser: cookiesFromBrowser ?? null,
  });
}

export async function searchVideos(
  query: string,
  provider?: string | null,
  limit?: number | null
): Promise<MediaMetadata> {
  requireTauri();
  return invoke<MediaMetadata>("search_videos", {
    query,
    provider: provider ?? null,
    limit: limit ?? 12,
  });
}

export async function previewCommand(request: EnqueueRequest): Promise<string> {
  if (!isTauriRuntime()) {
    const parts = ["yt-dlp"];
    if (request.mode === "audio") {
      parts.push("-x", "--audio-format", request.container || "mp3");
      if (request.audioBitrate) parts.push("--audio-quality", request.audioBitrate);
    } else if (request.mode === "video") {
      if (request.formatSelector) parts.push("-f", request.formatSelector);
      if (request.container) parts.push("--merge-output-format", request.container);
    }
    if (request.embedMetadata) parts.push("--embed-metadata");
    if (request.embedThumbnail) parts.push("--embed-thumbnail");
    if (request.embedChapters) parts.push("--embed-chapters");
    if (request.sponsorblockRemove) {
      parts.push("--sponsorblock-remove", request.sponsorblockRemove);
    }
    if (request.trim?.start || request.trim?.end) {
      parts.push(
        "--download-sections",
        `*${request.trim.start || "0"}-${request.trim.end || "inf"}`
      );
      if (request.trim.forceKeyframes) parts.push("--force-keyframes-at-cuts");
    }
    if (request.writeSubs) {
      parts.push("--write-subs");
      if (request.subLangs) parts.push("--sub-langs", request.subLangs);
      if (request.embedSubs) parts.push("--embed-subs");
    }
    if (request.playlistItems) parts.push("--playlist-items", request.playlistItems);
    if (request.customArgs) parts.push(request.customArgs);
    parts.push(`"${request.url}"`);
    return parts.join(" ");
  }
  return invoke<string>("preview_command", { request });
}

export async function getQueue(): Promise<QueueItem[]> {
  if (!isTauriRuntime()) return [];
  return invoke<QueueItem[]>("get_queue", {});
}

export async function enqueueDownload(request: EnqueueRequest): Promise<QueueItem> {
  requireTauri();
  return invoke<QueueItem>("enqueue_download", { request });
}

export async function pauseDownload(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("pause_download", { id });
}

export async function resumeDownload(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("resume_download", { id });
}

export async function cancelDownload(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("cancel_download", { id });
}

export async function retryDownload(id: string): Promise<QueueItem> {
  requireTauri();
  return invoke<QueueItem>("retry_download", { id });
}

export async function removeQueueItem(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("remove_queue_item", { id });
}

export async function clearFinishedQueue(): Promise<number> {
  requireTauri();
  return invoke<number>("clear_finished_queue", {});
}

export async function getHistory(
  search?: string | null,
  modeFilter?: string | null
): Promise<HistoryItem[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryItem[]>("get_history", {
    search: search ?? null,
    modeFilter: modeFilter ?? null,
  });
}

export async function deleteHistoryItem(
  id: string,
  deleteFile: boolean
): Promise<void> {
  requireTauri();
  return invoke<void>("delete_history_item", { id, deleteFile });
}

export async function clearHistory(): Promise<void> {
  requireTauri();
  return invoke<void>("clear_history", {});
}

export async function getTemplates(): Promise<CommandTemplate[]> {
  if (!isTauriRuntime()) return [];
  return invoke<CommandTemplate[]>("get_templates", {});
}

export async function upsertTemplate(
  input: CommandTemplateInput
): Promise<CommandTemplate> {
  requireTauri();
  return invoke<CommandTemplate>("upsert_template", { input });
}

export async function deleteTemplate(id: number): Promise<void> {
  requireTauri();
  return invoke<void>("delete_template", { id });
}

export async function getSettings(): Promise<AppSettings> {
  if (!isTauriRuntime()) return { ...DEFAULT_BROWSER_SETTINGS };
  return invoke<AppSettings>("get_settings", {});
}

export async function updateSettings(settings: AppSettings): Promise<AppSettings> {
  if (!isTauriRuntime()) return settings;
  return invoke<AppSettings>("update_settings", { settings });
}

export async function openPathInExplorer(
  path: string,
  revealInFolder: boolean
): Promise<void> {
  requireTauri();
  return invoke<void>("open_path_in_explorer", { path, revealInFolder });
}

export async function listenQueueProgress(
  handler: (event: QueueProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<QueueProgressEvent>("queue://progress", (ev) => {
    handler(ev.payload);
  });
}

export async function listenBinaryProgress(
  handler: (event: BinaryInstallProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<BinaryInstallProgressEvent>("binaries://progress", (ev) => {
    handler(ev.payload);
  });
}

export async function pickDirectory(defaultPath?: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const result = await open({
    directory: true,
    multiple: false,
    defaultPath: defaultPath || undefined,
  });
  return typeof result === "string" ? result : null;
}

export async function pickFile(
  filters?: Array<{ name: string; extensions: string[] }>
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const result = await open({
    directory: false,
    multiple: false,
    filters,
  });
  return typeof result === "string" ? result : null;
}

export async function openCookieBrowser(url: string): Promise<CookieBrowserStatus> {
  requireTauri();
  return invoke<CookieBrowserStatus>("open_cookie_browser", { url });
}

export async function getCookieBrowserStatus(): Promise<CookieBrowserStatus> {
  if (!isTauriRuntime()) {
    return { open: false, currentUrl: null, profileDir: "" };
  }
  return invoke<CookieBrowserStatus>("get_cookie_browser_status", {});
}

export async function closeCookieBrowser(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("close_cookie_browser", {});
}

export async function extractCookieBrowserSession(
  profileName: string,
  closeAfter = false,
  activate = true
): Promise<CookieProfileInfo> {
  requireTauri();
  return invoke<CookieProfileInfo>("extract_cookie_browser_session", {
    profileName,
    closeAfter,
    activate,
  });
}

export async function listCookieProfiles(): Promise<CookieProfileInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<CookieProfileInfo[]>("list_cookie_profiles", {});
}

export async function importCookieProfile(
  sourcePath: string,
  profileName?: string | null,
  activate = true
): Promise<CookieProfileInfo> {
  requireTauri();
  return invoke<CookieProfileInfo>("import_cookie_profile", {
    sourcePath,
    profileName: profileName ?? null,
    activate,
  });
}

export async function deleteCookieProfile(profileName: string): Promise<void> {
  requireTauri();
  return invoke<void>("delete_cookie_profile", { profileName });
}

export async function activateCookieProfile(
  profileName: string | null
): Promise<AppSettings> {
  requireTauri();
  return invoke<AppSettings>("activate_cookie_profile", { profileName });
}

export async function testCookieProfile(
  profileName: string,
  testUrl?: string | null
): Promise<CookieTestResult> {
  requireTauri();
  return invoke<CookieTestResult>("test_cookie_profile", {
    profileName,
    testUrl: testUrl ?? null,
  });
}

export async function clearCookieBrowserSession(): Promise<void> {
  requireTauri();
  return invoke<void>("clear_cookie_browser_session", {});
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return pkg.version;
  try {
    return await getVersion();
  } catch {
    try {
      return await invoke<string>("get_app_version", {});
    } catch {
      return pkg.version;
    }
  }
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  requireTauri();
  return invoke<UpdateInfo>("check_for_updates", {});
}

export async function downloadAndInstallUpdate(
  info: UpdateInfo
): Promise<UpdateDownloadResult> {
  requireTauri();
  return invoke<UpdateDownloadResult>("download_and_install_update", { info });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke<void>("open_external_url", { url });
}

export async function listenUpdaterProgress(
  handler: (event: UpdateDownloadProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<UpdateDownloadProgressEvent>("updater://progress", (ev) => {
    handler(ev.payload);
  });
}
