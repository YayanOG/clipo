import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import pkg from "../package.json";
import type {
  AppSettings,
  BinaryInfo,
  BinaryInstallProgressEvent,
  CommandTemplate,
  CommandTemplateInput,
  DownloadMode,
  EnqueueRequest,
  HistoryItem,
  MediaMetadata,
  PlaylistEntryMetadata,
  QueueItem,
  QueueProgressEvent,
  UpdateDownloadProgressEvent,
  UpdateInfo,
} from "./types/ipc";
import { getTranslations } from "./i18n/translations";
import {
  ACCENT_KEY,
  THEME_MODE_KEY,
  applyTheme,
  getNextQuickThemeMode,
  isValidAccentColor,
  isValidThemeMode,
  readStoredAccentColor,
  readStoredThemeMode,
} from "./theme/theme";
import {
  cancelDownload,
  checkBinaries,
  checkForUpdates,
  clearFinishedQueue,
  clearHistory,
  deleteHistoryItem,
  deleteTemplate,
  downloadAndInstallUpdate,
  enqueueDownload,
  extractMetadata,
  getAppVersion,
  getHistory,
  getQueue,
  getSettings,
  getTemplates,
  installOrUpdateBinaries,
  isTauriRuntime,
  listenBinaryProgress,
  listenQueueProgress,
  listenUpdaterProgress,
  openExternalUrl,
  openPathInExplorer,
  pauseDownload,
  removeQueueItem,
  resumeDownload,
  retryDownload,
  searchVideos,
  updateSettings,
  upsertTemplate,
} from "./services/tauri";
import { buildErrorMessage, extractFirstUrl, looksLikeUrl } from "./utils/format";
import { DownloadConfigurator } from "./components/DownloadConfigurator";
import { HistoryView } from "./components/HistoryView";
import { HomeView, type SearchProvider } from "./components/HomeView";
import { Icon } from "./components/Icon";
import { NavShell, type NavTab } from "./components/NavShell";
import { QueueView } from "./components/QueueView";
import { SettingsView } from "./components/SettingsView";
import { TemplatesView } from "./components/TemplatesView";
import { ToastContainer, type ToastItem, type ToastTone } from "./components/Toast";
import {
  StartupUpdateChoiceDialog,
  UpdateAvailableDialog,
} from "./components/UpdateDialogs";

const INITIAL_SETTINGS: AppSettings = {
  downloadDir: "",
  maxConcurrent: 3,
  themeMode: readStoredThemeMode(),
  accentColor: readStoredAccentColor(),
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

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [navExpanded, setNavExpanded] = useState<boolean>(true);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [binaries, setBinaries] = useState<BinaryInfo[]>([]);
  const [binaryProgress, setBinaryProgress] =
    useState<BinaryInstallProgressEvent | null>(null);
  const [installingBinaries, setInstallingBinaries] = useState(false);

  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState<SearchProvider>("url");
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [searchResults, setSearchResults] = useState<MediaMetadata | null>(null);

  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [templates, setTemplates] = useState<CommandTemplate[]>([]);

  const [configOpen, setConfigOpen] = useState(false);
  const [configMeta, setConfigMeta] = useState<MediaMetadata | null>(null);
  const [configMode, setConfigMode] = useState<DownloadMode>("video");
  const [configPlaylistItems, setConfigPlaylistItems] = useState("");

  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const [clipboardBannerUrl, setClipboardBannerUrl] = useState<string | null>(null);
  const lastDismissedClipboardRef = useRef<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(1);
  const toastTimersRef = useRef<Map<number, number>>(new Map());

  const [appVersion, setAppVersion] = useState(pkg.version);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] =
    useState<UpdateDownloadProgressEvent | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [startupChoiceOpen, setStartupChoiceOpen] = useState(false);
  const startupUpdateHandledRef = useRef(false);

  const t = useMemo(() => getTranslations(settings.language), [settings.language]);

  const showToast = useCallback((message: string, tone: ToastTone = "info") => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3800);
    toastTimersRef.current.set(id, timerId);
  }, []);

  const dismissToast = useCallback((id: number) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // Keep <meta name="color-scheme">, data-theme-mode, data-accent, and <html lang> in sync
  useEffect(() => {
    applyTheme(settings.themeMode, settings.accentColor, true);
    document.documentElement.lang = settings.language;
  }, [settings.themeMode, settings.accentColor, settings.language]);

  // Listen to cross-tab localStorage theme updates
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === THEME_MODE_KEY) {
        const nextMode = isValidThemeMode(ev.newValue) ? ev.newValue : "system";
        setSettings((prev) => ({ ...prev, themeMode: nextMode }));
      } else if (ev.key === ACCENT_KEY && isValidAccentColor(ev.newValue)) {
        setSettings((prev) => ({ ...prev, accentColor: ev.newValue as AppSettings["accentColor"] }));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const refreshQueue = useCallback(async () => {
    try {
      const list = await getQueue();
      setQueueItems(list);
    } catch {
      // Ignore refresh errors
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const list = await getHistory();
      setHistoryItems(list);
    } catch {
      // Ignore refresh errors
    }
  }, []);

  const refreshTemplates = useCallback(async () => {
    try {
      const list = await getTemplates();
      setTemplates(list);
    } catch {
      // Ignore refresh errors
    }
  }, []);

  const refreshBinaries = useCallback(async () => {
    try {
      const list = await checkBinaries();
      setBinaries(list);
    } catch {
      // Ignore refresh errors
    }
  }, []);

  // Initial data bootstrap
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loadedSettings, ver] = await Promise.all([
          getSettings(),
          getAppVersion(),
        ]);
        if (active) {
          setAppVersion(ver);
          // Prefer persisted backend settings when running in Tauri
          if (isTauriRuntime()) {
            setSettings(loadedSettings);
          }
          setSettingsLoaded(true);
        }
      } catch {
        if (active) setSettingsLoaded(true);
      }
      await Promise.all([
        refreshBinaries(),
        refreshQueue(),
        refreshHistory(),
        refreshTemplates(),
      ]);
    })();
    return () => {
      active = false;
    };
  }, [refreshBinaries, refreshQueue, refreshHistory, refreshTemplates]);

  // Subscribe to Tauri live events (with disposed guard against StrictMode race)
  useEffect(() => {
    let disposed = false;
    let unlistenQueue: (() => void) | undefined;
    let unlistenBins: (() => void) | undefined;

    listenQueueProgress((ev: QueueProgressEvent) => {
      if (disposed) return;
      setQueueItems((prev) => {
        const idx = prev.findIndex((item) => item.id === ev.id);
        if (idx === -1) {
          void refreshQueue();
          return prev;
        }
        const next = prev.slice();
        const existing = next[idx];
        const isFreshRetryReset =
          ev.status === "queued" &&
          ev.percent === 0 &&
          ev.downloadedBytes === 0;
        if (isFreshRetryReset) {
          next[idx] = {
            ...existing,
            status: "queued",
            phase: null,
            phaseStartedAt: null,
            percent: 0,
            speed: null,
            eta: null,
            downloadedBytes: 0,
            totalBytes: null,
            outputPath: null,
            errorMessage: null,
            logTail: [],
            updatedAt: new Date().toISOString(),
          };
        } else {
          const nextLog = ev.line
            ? [...existing.logTail.slice(-159), ev.line]
            : existing.logTail;
          next[idx] = {
            ...existing,
            status: ev.status,
            phase: ev.status === "running" ? (ev.phase ?? existing.phase) : null,
            phaseStartedAt:
              ev.status === "running"
                ? (ev.phaseStartedAt ?? existing.phaseStartedAt ?? null)
                : null,
            percent: ev.percent,
            speed: ev.speed,
            eta: ev.eta,
            downloadedBytes: ev.downloadedBytes,
            totalBytes: ev.totalBytes,
            outputPath: ev.outputPath ?? existing.outputPath,
            errorMessage:
              ev.errorMessage ??
              (ev.status === "running" ? null : existing.errorMessage),
            logTail: nextLog,
            updatedAt: new Date().toISOString(),
          };
        }
        return next;
      });

      if (ev.status === "completed") {
        void refreshHistory();
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlistenQueue = fn;
    });

    listenBinaryProgress((ev: BinaryInstallProgressEvent) => {
      if (disposed) return;
      setBinaryProgress(ev);
    }).then((fn) => {
      if (disposed) fn();
      else unlistenBins = fn;
    });

    let unlistenUpdater: (() => void) | undefined;
    listenUpdaterProgress((ev: UpdateDownloadProgressEvent) => {
      if (disposed) return;
      setUpdateProgress(ev);
    }).then((fn) => {
      if (disposed) fn();
      else unlistenUpdater = fn;
    });

    return () => {
      disposed = true;
      if (unlistenQueue) unlistenQueue();
      if (unlistenBins) unlistenBins();
      if (unlistenUpdater) unlistenUpdater();
    };
  }, [refreshQueue, refreshHistory]);

  const handleUpdateSettings = useCallback(
    async (partial: Partial<AppSettings>, silent = false) => {
      setSettings((prev) => {
        const updated = { ...prev, ...partial };
        void updateSettings(updated).catch((err) => {
          showToast(buildErrorMessage(err), "error");
        });
        return updated;
      });
      if (!silent) {
        showToast(t.settings.savedToast, "success");
      }
    },
    [showToast, t.settings.savedToast]
  );

  const handleToggleLanguage = useCallback(() => {
    const nextLang = settings.language === "es" ? "en" : "es";
    void handleUpdateSettings({ language: nextLang }, true);
  }, [settings.language, handleUpdateSettings]);

  const handleCycleTheme = useCallback(() => {
    const nextMode = getNextQuickThemeMode(settings.themeMode);
    void handleUpdateSettings({ themeMode: nextMode }, true);
  }, [settings.themeMode, handleUpdateSettings]);

  const handleInstallBinaries = useCallback(
    async (targets?: string[]) => {
      if (!isTauriRuntime()) {
        showToast(t.common.browserPreviewNotice, "info");
        return;
      }
      setInstallingBinaries(true);
      setBinaryProgress(null);
      try {
        const updated = await installOrUpdateBinaries(targets ?? null);
        setBinaries(updated);
        showToast(t.settings.binariesUpdatedToast, "success");
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      } finally {
        setInstallingBinaries(false);
      }
    },
    [showToast, t.common.browserPreviewNotice, t.settings.binariesUpdatedToast]
  );

  const handleCheckForUpdates = useCallback(
    async (silent = false) => {
      if (!isTauriRuntime()) {
        if (!silent) showToast(t.common.browserPreviewNotice, "info");
        return;
      }
      setCheckingUpdates(true);
      if (!silent) setUpdateError(null);
      try {
        const info = await checkForUpdates();
        setUpdateInfo(info);
        setUpdateError(null);
        if (info.updateAvailable) {
          setUpdateModalOpen(true);
        } else if (!silent) {
          showToast(t.updates.upToDateTitle, "success");
        }
      } catch (err) {
        const msg = buildErrorMessage(err);
        if (!silent) {
          setUpdateError(msg);
          showToast(`${t.updates.checkFailedToast}: ${msg}`, "error");
        }
      } finally {
        setCheckingUpdates(false);
      }
    },
    [
      showToast,
      t.common.browserPreviewNotice,
      t.updates.checkFailedToast,
      t.updates.upToDateTitle,
    ]
  );

  const handleDownloadAndInstallUpdate = useCallback(
    async (info: UpdateInfo) => {
      if (!isTauriRuntime()) {
        showToast(t.common.browserPreviewNotice, "info");
        return;
      }
      setDownloadingUpdate(true);
      setUpdateError(null);
      setUpdateProgress({
        stage: "downloading",
        downloadedBytes: 0,
        totalBytes: info.assetSize,
        percent: 0,
        message: t.updates.stageDownloading,
      });
      try {
        await downloadAndInstallUpdate(info);
        showToast(t.updates.installerStartedToast, "success");
      } catch (err) {
        const msg = buildErrorMessage(err);
        setUpdateError(msg);
        showToast(msg, "error");
        setDownloadingUpdate(false);
      }
    },
    [
      showToast,
      t.common.browserPreviewNotice,
      t.updates.installerStartedToast,
      t.updates.stageDownloading,
    ]
  );

  const handleOpenReleasePage = useCallback(
    async (url: string) => {
      try {
        await openExternalUrl(url);
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      }
    },
    [showToast]
  );

  // First-launch choice prompt & conditional startup update check
  useEffect(() => {
    if (!settingsLoaded || !isTauriRuntime() || startupUpdateHandledRef.current) {
      return;
    }
    startupUpdateHandledRef.current = true;
    if (!settings.startupUpdateChoiceAsked) {
      setStartupChoiceOpen(true);
      return;
    }
    if (settings.checkUpdatesOnStartup) {
      void handleCheckForUpdates(true);
    }
  }, [
    settingsLoaded,
    settings.startupUpdateChoiceAsked,
    settings.checkUpdatesOnStartup,
    handleCheckForUpdates,
  ]);

  const runAnalyzeUrl = useCallback(
    async (rawUrl: string, openConfiguratorMode?: DownloadMode) => {
      const cleaned = rawUrl.trim();
      if (!cleaned) return;
      setActiveTab("home");
      setQuery(cleaned);
      setProvider("url");
      setClipboardBannerUrl(null);
      setExtractError(null);
      setSearchResults(null);
      setExtractLoading(true);
      try {
        const data = await extractMetadata(
          cleaned,
          settings.useCookies ? settings.cookiesFile : null,
          settings.useCookies ? settings.cookiesFromBrowser : null
        );
        setMetadata(data);
        if (openConfiguratorMode) {
          setConfigMeta(data);
          setConfigMode(openConfiguratorMode);
          setConfigPlaylistItems("");
          setConfigOpen(true);
        }
      } catch (err) {
        const msg = buildErrorMessage(err);
        setExtractError(msg);
        showToast(msg, "error");
      } finally {
        setExtractLoading(false);
      }
    },
    [settings.useCookies, settings.cookiesFile, settings.cookiesFromBrowser, showToast]
  );

  const handleSubmitSearch = useCallback(
    async (overrideQuery?: string, overrideProvider?: SearchProvider) => {
      const text = (overrideQuery ?? query).trim();
      if (!text) return;
      const effectiveProvider = overrideProvider ?? provider;

      // Auto-detect pasted URLs regardless of selected chip
      if (effectiveProvider === "url" || looksLikeUrl(text)) {
        const url = extractFirstUrl(text) || text;
        await runAnalyzeUrl(url);
        return;
      }

      setActiveTab("home");
      setExtractError(null);
      setMetadata(null);
      setExtractLoading(true);
      try {
        const data = await searchVideos(text, effectiveProvider, 12);
        setSearchResults(data);
      } catch (err) {
        const msg = buildErrorMessage(err);
        setExtractError(msg);
        showToast(msg, "error");
      } finally {
        setExtractLoading(false);
      }
    },
    [query, provider, runAnalyzeUrl, showToast]
  );

  const handlePasteFromClipboard = useCallback(async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) return;
      const extracted = extractFirstUrl(clip);
      if (extracted) {
        await runAnalyzeUrl(extracted);
      } else {
        setActiveTab("home");
        setQuery(clip);
        setProvider("youtube");
        await handleSubmitSearch(clip, "youtube");
      }
    } catch {
      showToast(t.home.extractionError, "error");
    }
  }, [runAnalyzeUrl, handleSubmitSearch, showToast, t.home.extractionError]);

  // Global Ctrl+V quick paste handler (when focus is not inside an editable field)
  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      const text = ev.clipboardData?.getData("text/plain")?.trim();
      if (!text) return;
      const url = extractFirstUrl(text);
      if (url) {
        ev.preventDefault();
        void runAnalyzeUrl(url);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [runAnalyzeUrl]);

  // Subtle clipboard auto-detect on window focus
  useEffect(() => {
    if (!settings.clipboardAutoDetect) {
      setClipboardBannerUrl(null);
      return;
    }
    const checkClipboard = async () => {
      try {
        if (!document.hasFocus()) return;
        const clip = (await navigator.clipboard.readText()).trim();
        const url = extractFirstUrl(clip);
        if (url && url !== lastDismissedClipboardRef.current && url !== query) {
          setClipboardBannerUrl(url);
        }
      } catch {
        // Ignore clipboard permission denials on focus
      }
    };
    window.addEventListener("focus", checkClipboard);
    return () => window.removeEventListener("focus", checkClipboard);
  }, [settings.clipboardAutoDetect, query]);

  // Full-window Drag & Drop URL overlay
  useEffect(() => {
    const hasLinkOrText = (dt: DataTransfer | null): boolean => {
      if (!dt) return false;
      return (
        dt.types.includes("text/uri-list") || dt.types.includes("text/plain")
      );
    };
    const onDragEnter = (ev: DragEvent) => {
      if (!hasLinkOrText(ev.dataTransfer)) return;
      ev.preventDefault();
      dragDepthRef.current += 1;
      setDragActive(true);
    };
    const onDragOver = (ev: DragEvent) => {
      if (!hasLinkOrText(ev.dataTransfer)) return;
      ev.preventDefault();
    };
    const onDragLeave = (ev: DragEvent) => {
      if (!hasLinkOrText(ev.dataTransfer)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    };
    const onDrop = (ev: DragEvent) => {
      dragDepthRef.current = 0;
      setDragActive(false);
      const raw =
        ev.dataTransfer?.getData("text/uri-list") ||
        ev.dataTransfer?.getData("text/plain") ||
        "";
      const url = extractFirstUrl(raw);
      if (url) {
        ev.preventDefault();
        void runAnalyzeUrl(url);
      }
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [runAnalyzeUrl]);

  const hasAria2c = useMemo(
    () => binaries.some((b) => b.name === "aria2c" && b.installed),
    [binaries]
  );

  const activeQueueCount = useMemo(
    () =>
      queueItems.filter(
        (item) => item.status === "running" || item.status === "queued"
      ).length,
    [queueItems]
  );

  const handleConfigureMedia = useCallback(
    (meta: MediaMetadata, mode: DownloadMode, playlistItems = "") => {
      setConfigMeta(meta);
      setConfigMode(mode);
      setConfigPlaylistItems(playlistItems);
      setConfigOpen(true);
    },
    []
  );

  const handleEnqueueRequest = useCallback(
    async (req: EnqueueRequest) => {
      if (!isTauriRuntime()) {
        showToast(t.common.browserPreviewNotice, "info");
        return;
      }
      try {
        const created = await enqueueDownload(req);
        setQueueItems((prev) => [
          created,
          ...prev.filter((item) => item.id !== created.id),
        ]);
        showToast(t.configurator.enqueuedSuccess, "success");
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
        throw err;
      }
    },
    [showToast, t.common.browserPreviewNotice, t.configurator.enqueuedSuccess]
  );

  const handleQuickDownload = useCallback(
    async (
      url: string,
      mode: DownloadMode,
      meta?: Partial<PlaylistEntryMetadata & MediaMetadata>
    ) => {
      const req: EnqueueRequest = {
        url,
        title: meta?.title ?? null,
        author: meta?.uploader ?? meta?.channel ?? null,
        thumbnail: meta?.thumbnail ?? null,
        duration: meta?.duration ?? null,
        mode,
        formatSelector: null,
        container:
          mode === "audio"
            ? settings.defaultAudioContainer
            : settings.defaultVideoContainer,
        audioBitrate: mode === "audio" ? "192k" : null,
        outputDir: settings.downloadDir || null,
        filenameTemplate: settings.filenameTemplate || null,
        embedMetadata: settings.embedMetadata,
        embedThumbnail: settings.embedThumbnail,
        embedChapters: settings.embedChapters,
        writeSubs: false,
        subLangs: null,
        embedSubs: false,
        sponsorblockRemove: settings.sponsorblockDefault,
        trim: null,
        cookiesFile: settings.useCookies ? settings.cookiesFile : null,
        cookiesFromBrowser: settings.useCookies ? settings.cookiesFromBrowser : null,
        useAria2c: settings.downloadEngine === "aria2c" && hasAria2c,
        downloadEngine: settings.downloadEngine,
        concurrentFragments: settings.concurrentFragments,
        customArgs: null,
        templateId: null,
        playlistItems: null,
      };
      await handleEnqueueRequest(req).catch(() => {});
    },
    [settings, hasAria2c, handleEnqueueRequest]
  );

  const handleQueueAction = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
        await refreshQueue();
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      }
    },
    [refreshQueue, showToast]
  );

  const handleClearFinished = useCallback(async () => {
    try {
      const count = await clearFinishedQueue();
      await refreshQueue();
      showToast(`${count} ${t.queue.clearedCount}`, "info");
    } catch (err) {
      showToast(buildErrorMessage(err), "error");
    }
  }, [refreshQueue, showToast, t.queue.clearedCount]);

  const handleOpenPath = useCallback(
    async (path: string, revealInFolder: boolean) => {
      if (!isTauriRuntime()) {
        showToast(t.common.browserPreviewNotice, "info");
        return;
      }
      try {
        await openPathInExplorer(path, revealInFolder);
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      }
    },
    [showToast, t.common.browserPreviewNotice]
  );

  const handleDeleteHistoryItem = useCallback(
    async (id: string, deleteFile: boolean) => {
      try {
        await deleteHistoryItem(id, deleteFile);
        await refreshHistory();
        showToast(t.history.deletedToast, "info");
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      }
    },
    [refreshHistory, showToast, t.history.deletedToast]
  );

  const handleClearHistory = useCallback(async () => {
    try {
      await clearHistory();
      await refreshHistory();
      showToast(t.history.clearedToast, "info");
    } catch (err) {
      showToast(buildErrorMessage(err), "error");
    }
  }, [refreshHistory, showToast, t.history.clearedToast]);

  const handleSaveTemplate = useCallback(
    async (input: CommandTemplateInput) => {
      try {
        await upsertTemplate(input);
        await refreshTemplates();
        showToast(t.templates.savedToast, "success");
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
        throw err;
      }
    },
    [refreshTemplates, showToast, t.templates.savedToast]
  );

  const handleDeleteTemplate = useCallback(
    async (id: number) => {
      try {
        await deleteTemplate(id);
        await refreshTemplates();
        showToast(t.templates.deletedToast, "info");
      } catch (err) {
        showToast(buildErrorMessage(err), "error");
      }
    },
    [refreshTemplates, showToast, t.templates.deletedToast]
  );

  const handleOpenCookiesSettings = useCallback(() => {
    setActiveTab("settings");
    window.setTimeout(() => {
      const el = document.getElementById("cookies-section");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  }, []);

  const cookiesActive = Boolean(
    settings.useCookies && (settings.cookiesFile || settings.cookiesFromBrowser)
  );

  return (
    <>
      <NavShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        expanded={navExpanded}
        onToggleExpand={() => setNavExpanded((v) => !v)}
        activeQueueCount={activeQueueCount}
        appVersion={appVersion}
        cookiesActive={cookiesActive}
        onOpenCookies={handleOpenCookiesSettings}
        language={settings.language}
        onToggleLanguage={handleToggleLanguage}
        themeMode={settings.themeMode}
        onCycleTheme={handleCycleTheme}
        onPasteLink={handlePasteFromClipboard}
        t={t}
      >
        {activeTab === "home" && (
          <HomeView
            query={query}
            onQueryChange={setQuery}
            provider={provider}
            onProviderChange={setProvider}
            loading={extractLoading}
            error={extractError}
            metadata={metadata}
            searchResults={searchResults}
            binaries={binaries}
            binaryProgress={binaryProgress}
            installingBinaries={installingBinaries}
            onInstallBinaries={() => void handleInstallBinaries()}
            onSubmitSearch={handleSubmitSearch}
            onPasteFromClipboard={handlePasteFromClipboard}
            onQuickDownload={handleQuickDownload}
            onConfigureMedia={handleConfigureMedia}
            onAnalyzeUrl={runAnalyzeUrl}
            clipboardBannerUrl={clipboardBannerUrl}
            onDismissClipboardBanner={() => {
              lastDismissedClipboardRef.current = clipboardBannerUrl;
              setClipboardBannerUrl(null);
            }}
            language={settings.language}
            t={t}
          />
        )}

        {activeTab === "queue" && (
          <QueueView
            items={queueItems}
            maxConcurrent={settings.maxConcurrent}
            t={t}
            onPause={(id) => void handleQueueAction(() => pauseDownload(id))}
            onResume={(id) => void handleQueueAction(() => resumeDownload(id))}
            onCancel={(id) => void handleQueueAction(() => cancelDownload(id))}
            onRetry={(id) => void handleQueueAction(() => retryDownload(id))}
            onRemove={(id) => void handleQueueAction(() => removeQueueItem(id))}
            onOpenFolder={(p) => void handleOpenPath(p, true)}
            onClearFinished={() => void handleClearFinished()}
            onGoHome={() => setActiveTab("home")}
          />
        )}

        {activeTab === "history" && (
          <HistoryView
            items={historyItems}
            language={settings.language}
            t={t}
            onOpenFile={(p) => void handleOpenPath(p, false)}
            onRevealFile={(p) => void handleOpenPath(p, true)}
            onRedownload={(url) => void runAnalyzeUrl(url, "video")}
            onDeleteItem={handleDeleteHistoryItem}
            onClearHistory={handleClearHistory}
          />
        )}

        {activeTab === "templates" && (
          <TemplatesView
            templates={templates}
            t={t}
            onSaveTemplate={handleSaveTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onNotifyCopy={() => showToast(t.common.copied, "success")}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            binaries={binaries}
            binaryProgress={binaryProgress}
            installingBinaries={installingBinaries}
            appVersion={appVersion}
            updateInfo={updateInfo}
            checkingUpdates={checkingUpdates}
            updateError={updateError}
            downloadingUpdate={downloadingUpdate}
            updateProgress={updateProgress}
            t={t}
            onUpdateSettings={(partial) => void handleUpdateSettings(partial)}
            onInstallBinaries={(targets) => void handleInstallBinaries(targets)}
            onCheckForUpdates={() => void handleCheckForUpdates(false)}
            onDownloadAndInstallUpdate={(info) =>
              void handleDownloadAndInstallUpdate(info)
            }
            onOpenReleasePage={(url) => void handleOpenReleasePage(url)}
            onNotify={showToast}
          />
        )}
      </NavShell>

      {/* Download Configurator (Bottom Sheet <640px | Centered Modal 640-1024px | 2-Col Split >1024px) */}
      <DownloadConfigurator
        open={configOpen}
        metadata={configMeta}
        initialMode={configMode}
        initialPlaylistItems={configPlaylistItems}
        settings={settings}
        templates={templates}
        hasAria2c={hasAria2c}
        language={settings.language}
        t={t}
        onClose={() => setConfigOpen(false)}
        onConfirm={handleEnqueueRequest}
        onOpenCookiesSettings={handleOpenCookiesSettings}
      />

      {/* Full-window Drag & Drop Overlay */}
      {dragActive && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="w-full max-w-md rounded-[32px] border-2 border-dashed border-primary bg-primary-container/90 text-on-primary-container p-10 text-center space-y-3 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-primary text-on-primary flex items-center justify-center">
              <Icon name="link" size={34} />
            </div>
            <h2 className="text-xl font-bold">{t.home.dropOverlayTitle}</h2>
            <p className="text-sm opacity-85">{t.home.dropOverlayDesc}</p>
          </div>
        </div>
      )}

      {/* Snackbar Notifications */}
      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        closeLabel={t.common.dismissNotification}
      />

      {/* First-Launch Update Check Opt-In Dialog */}
      <StartupUpdateChoiceDialog
        open={startupChoiceOpen}
        t={t}
        onAccept={() => {
          setStartupChoiceOpen(false);
          void handleUpdateSettings(
            {
              checkUpdatesOnStartup: true,
              startupUpdateChoiceAsked: true,
            },
            true
          );
          void handleCheckForUpdates(true);
        }}
        onDecline={() => {
          setStartupChoiceOpen(false);
          void handleUpdateSettings(
            {
              checkUpdatesOnStartup: false,
              startupUpdateChoiceAsked: true,
            },
            true
          );
        }}
      />

      {/* Update Available Dialog */}
      <UpdateAvailableDialog
        open={updateModalOpen}
        info={updateInfo}
        downloading={downloadingUpdate}
        progress={updateProgress}
        error={updateError}
        t={t}
        onClose={() => setUpdateModalOpen(false)}
        onDownloadAndInstall={(info) => void handleDownloadAndInstallUpdate(info)}
        onOpenReleasePage={(url) => void handleOpenReleasePage(url)}
        onDisableStartupCheck={() => {
          setUpdateModalOpen(false);
          void handleUpdateSettings({
            checkUpdatesOnStartup: false,
            startupUpdateChoiceAsked: true,
          });
        }}
      />
    </>
  );
}

export default App;
