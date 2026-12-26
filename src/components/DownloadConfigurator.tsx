import { useEffect, useId, useMemo, useState } from "react";
import type {
  AppLanguage,
  AppSettings,
  CommandTemplate,
  DownloadMode,
  EnqueueRequest,
  MediaMetadata,
} from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { pickDirectory, previewCommand } from "../services/tauri";
import {
  checkContainerCompatibility,
  formatBytes,
  formatDuration,
  getAudioLanguageLabel,
  getFormatSize,
  getResolutionLabel,
  hasDistinctAudioLanguages,
  isPremiumFormat,
  pickBestStreamPerLanguage,
  shortCodec,
  sortAudioFormats,
  sortVideoFormats,
} from "../utils/format";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

interface DownloadConfiguratorProps {
  open: boolean;
  metadata: MediaMetadata | null;
  initialMode?: DownloadMode;
  initialPlaylistItems?: string;
  settings: AppSettings;
  templates: CommandTemplate[];
  hasAria2c: boolean;
  language: AppLanguage;
  t: Translations;
  onClose: () => void;
  onConfirm: (request: EnqueueRequest) => Promise<void>;
  onOpenCookiesSettings?: () => void;
}

const VIDEO_CONTAINERS = ["mp4", "mkv", "webm", "mov"];
const AUDIO_CONTAINERS = ["mp3", "m4a", "opus", "flac", "wav"];
const AUDIO_BITRATES = ["320k", "256k", "192k", "128k", "96k"];
const SUB_FORMATS = ["srt", "vtt", "ass"];

const SPONSORBLOCK_OPTIONS = [
  { id: "sponsor", labelKey: "sbSponsor" as const },
  { id: "intro", labelKey: "sbIntro" as const },
  { id: "outro", labelKey: "sbOutro" as const },
  { id: "selfpromo", labelKey: "sbSelfPromo" as const },
  { id: "interaction", labelKey: "sbInteraction" as const },
  { id: "music_offtopic", labelKey: "sbMusicOfftopic" as const },
  { id: "preview", labelKey: "sbPreview" as const },
];

export function DownloadConfigurator({
  open,
  metadata,
  initialMode = "video",
  initialPlaylistItems = "",
  settings,
  templates,
  hasAria2c,
  language,
  t,
  onClose,
  onConfirm,
  onOpenCookiesSettings,
}: DownloadConfiguratorProps) {
  const titleId = useId();
  const [mode, setMode] = useState<DownloadMode>(initialMode);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");

  // Modular Video + Multi-Audio state
  const [videoFormatId, setVideoFormatId] = useState<string>("");
  const [audioFormatIds, setAudioFormatIds] = useState<string[]>([]);
  const [recodeAudioForCompat, setRecodeAudioForCompat] = useState<boolean>(false);

  const [container, setContainer] = useState<string>("mp4");
  const [audioBitrate, setAudioBitrate] = useState<string>("192k");
  const [outputDir, setOutputDir] = useState<string>("");
  const [filenameTemplate, setFilenameTemplate] = useState<string>("");
  const [playlistItems, setPlaylistItems] = useState<string>("");
  const [trimStart, setTrimStart] = useState("");
  const [trimEnd, setTrimEnd] = useState("");
  const [forceKeyframes, setForceKeyframes] = useState(false);
  const [sponsorCategories, setSponsorCategories] = useState<string[]>([]);

  // Independent subtitle controls
  const [writeSubs, setWriteSubs] = useState(false);
  const [embedSubs, setEmbedSubs] = useState(false);
  const [writeAutoSubs, setWriteAutoSubs] = useState(false);
  const [subFormat, setSubFormat] = useState("srt");
  const [selectedSubLangs, setSelectedSubLangs] = useState<string[]>([]);
  const [customSubLangs, setCustomSubLangs] = useState("");

  const [embedMetadata, setEmbedMetadata] = useState(true);
  const [embedThumbnail, setEmbedThumbnail] = useState(true);
  const [embedChapters, setEmbedChapters] = useState(true);
  const [useCookiesForItem, setUseCookiesForItem] = useState(false);
  const [useAria2c, setUseAria2c] = useState(false);
  const [customArgs, setCustomArgs] = useState("");
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [cliPreview, setCliPreview] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [urlCopied, setUrlCopied] = useState(false);

  useEffect(() => {
    if (!open || !metadata) return;
    setMode(initialMode);
    setTitle(
      metadata.isPlaylist
        ? metadata.playlistTitle || metadata.title
        : metadata.title
    );
    setAuthor(metadata.uploader || metadata.channel || "");
    setVideoFormatId("");
    setAudioFormatIds([]);
    setRecodeAudioForCompat(false);
    setContainer(
      initialMode === "audio"
        ? settings.defaultAudioContainer || "mp3"
        : settings.defaultVideoContainer || "mp4"
    );
    setAudioBitrate("192k");
    setOutputDir(settings.downloadDir || "");
    setFilenameTemplate(settings.filenameTemplate || "%(title)s [%(id)s].%(ext)s");
    setPlaylistItems(initialPlaylistItems);
    setTrimStart("");
    setTrimEnd("");
    setForceKeyframes(false);
    setSponsorCategories(
      settings.sponsorblockDefault
        ? settings.sponsorblockDefault
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : []
    );
    setWriteSubs(false);
    setEmbedSubs(false);
    setWriteAutoSubs(false);
    setSubFormat("srt");
    setSelectedSubLangs([]);
    setCustomSubLangs("");
    setEmbedMetadata(settings.embedMetadata);
    setEmbedThumbnail(settings.embedThumbnail);
    setEmbedChapters(settings.embedChapters);
    setUseCookiesForItem(
      Boolean(
        settings.useCookies &&
          (settings.cookiesFile || settings.cookiesFromBrowser)
      )
    );
    setUseAria2c(settings.downloadEngine === "aria2c" && hasAria2c);
    setCustomArgs("");
    setTemplateId(null);
    setSubmitting(false);
  }, [open, metadata, initialMode, initialPlaylistItems, settings, hasAria2c]);

  const handleModeChange = (next: DownloadMode) => {
    setMode(next);
    if (next === "audio") {
      if (!AUDIO_CONTAINERS.includes(container)) {
        setContainer(settings.defaultAudioContainer || "mp3");
      }
      if (audioFormatIds.length > 1) {
        setAudioFormatIds([audioFormatIds[0]]);
      }
    } else if (next === "video") {
      if (!VIDEO_CONTAINERS.includes(container)) {
        setContainer(settings.defaultVideoContainer || "mp4");
      }
    }
  };

  const videoFormats = useMemo(
    () => (metadata ? sortVideoFormats(metadata.formats) : []),
    [metadata]
  );
  const audioFormats = useMemo(
    () => (metadata ? sortAudioFormats(metadata.formats) : []),
    [metadata]
  );
  const hasMultipleDubs = useMemo(
    () => hasDistinctAudioLanguages(audioFormats),
    [audioFormats]
  );

  const selectedVideoFmt = useMemo(
    () => videoFormats.find((f) => f.formatId === videoFormatId) ?? null,
    [videoFormats, videoFormatId]
  );
  const selectedAudioFmts = useMemo(
    () => audioFormats.filter((f) => audioFormatIds.includes(f.formatId)),
    [audioFormats, audioFormatIds]
  );

  const compatibility = useMemo(
    () =>
      mode === "video"
        ? checkContainerCompatibility(
            container,
            selectedVideoFmt,
            selectedAudioFmts,
            embedSubs
          )
        : { needsAudioRecode: false, reason: "ok" as const, warnSubsInWebm: false },
    [mode, container, selectedVideoFmt, selectedAudioFmts, embedSubs]
  );

  const manualSubs = useMemo(
    () => (metadata ? metadata.subtitles.filter((s) => !s.isAuto) : []),
    [metadata]
  );
  const autoSubs = useMemo(
    () => (metadata ? metadata.subtitles.filter((s) => s.isAuto) : []),
    [metadata]
  );

  const effectiveSubLangs = useMemo(() => {
    const manual = customSubLangs
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const merged = Array.from(new Set([...selectedSubLangs, ...manual]));
    return merged.join(",");
  }, [selectedSubLangs, customSubLangs]);

  const toggleAudioId = (id: string) => {
    if (mode === "audio") {
      setAudioFormatIds((prev) => (prev.includes(id) ? [] : [id]));
      return;
    }
    setAudioFormatIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSubLang = (lang: string, isAuto: boolean) => {
    setSelectedSubLangs((prev) => {
      const next = prev.includes(lang)
        ? prev.filter((x) => x !== lang)
        : [...prev, lang];
      if (!prev.includes(lang) && isAuto) {
        setWriteAutoSubs(true);
      }
      if (next.length > 0 && !writeSubs && !embedSubs) {
        setEmbedSubs(true);
      }
      return next;
    });
  };

  const handleSelectAllSubs = () => {
    if (!metadata) return;
    const all = Array.from(new Set(metadata.subtitles.map((s) => s.lang)));
    setSelectedSubLangs(all);
    if (autoSubs.length > 0) setWriteAutoSubs(true);
    if (!writeSubs && !embedSubs) setEmbedSubs(true);
  };

  const handleSelectManualSubs = () => {
    const all = Array.from(new Set(manualSubs.map((s) => s.lang)));
    setSelectedSubLangs(all);
    setWriteAutoSubs(false);
    if (all.length > 0 && !writeSubs && !embedSubs) setEmbedSubs(true);
  };

  const handleClearSubs = () => {
    setSelectedSubLangs([]);
    setCustomSubLangs("");
  };

  const computedFormatSelector = useMemo<string | null>(() => {
    if (mode === "command") return null;
    if (mode === "audio") {
      return audioFormatIds.length > 0 ? audioFormatIds[0] : null;
    }
    if (videoFormatId && audioFormatIds.length > 0) {
      return `${videoFormatId}+${audioFormatIds.join("+")}`;
    }
    if (videoFormatId) {
      return `${videoFormatId}+bestaudio/${videoFormatId}/best`;
    }
    if (audioFormatIds.length > 0) {
      return `bestvideo+${audioFormatIds.join("+")}`;
    }
    return null;
  }, [mode, videoFormatId, audioFormatIds]);

  const buildRequest = useMemo<EnqueueRequest | null>(() => {
    if (!metadata) return null;
    const hasTrim = Boolean(trimStart.trim() || trimEnd.trim());
    const sb = sponsorCategories.length > 0 ? sponsorCategories.join(",") : null;
    const subsActive = writeSubs || embedSubs || writeAutoSubs;
    const hasAutoSelected = selectedSubLangs.some((lang) =>
      autoSubs.some((s) => s.lang === lang) &&
      !manualSubs.some((s) => s.lang === lang)
    );
    const effectiveWriteAutoSubs = subsActive && (writeAutoSubs || hasAutoSelected);

    return {
      url: metadata.webpageUrl || metadata.url,
      title: title.trim() || metadata.title,
      author: author.trim() || null,
      thumbnail: metadata.thumbnail,
      duration: metadata.duration,
      mode,
      formatSelector: computedFormatSelector,
      videoFormatId: mode === "video" && videoFormatId ? videoFormatId : null,
      audioFormatIds: mode === "command" ? [] : audioFormatIds,
      audioMultistreams: mode === "video" && audioFormatIds.length > 1,
      recodeAudioForCompat:
        mode === "video" &&
        (container === "mp4" || container === "mov") &&
        recodeAudioForCompat,
      container: mode === "command" ? null : container,
      audioBitrate: mode === "audio" ? audioBitrate : null,
      outputDir: outputDir.trim() || null,
      filenameTemplate: filenameTemplate.trim() || null,
      embedMetadata,
      embedThumbnail,
      embedChapters,
      writeSubs,
      writeAutoSubs: effectiveWriteAutoSubs,
      subFormat: writeSubs ? subFormat : null,
      subLangs: subsActive ? effectiveSubLangs || null : null,
      embedSubs,
      sponsorblockRemove: sb,
      trim: hasTrim
        ? {
            start: trimStart.trim() || null,
            end: trimEnd.trim() || null,
            forceKeyframes,
          }
        : null,
      cookiesFile: useCookiesForItem ? settings.cookiesFile : null,
      cookiesFromBrowser: useCookiesForItem ? settings.cookiesFromBrowser : null,
      useAria2c,
      downloadEngine: useAria2c
        ? "aria2c"
        : settings.downloadEngine === "native"
        ? "native"
        : "auto",
      concurrentFragments: settings.concurrentFragments,
      customArgs: customArgs.trim() || null,
      templateId,
      playlistItems: metadata.isPlaylist ? playlistItems.trim() || null : null,
    };
  }, [
    metadata,
    title,
    author,
    mode,
    computedFormatSelector,
    videoFormatId,
    audioFormatIds,
    recodeAudioForCompat,
    container,
    audioBitrate,
    outputDir,
    filenameTemplate,
    embedMetadata,
    embedThumbnail,
    embedChapters,
    writeSubs,
    writeAutoSubs,
    subFormat,
    selectedSubLangs,
    autoSubs,
    manualSubs,
    effectiveSubLangs,
    embedSubs,
    sponsorCategories,
    trimStart,
    trimEnd,
    forceKeyframes,
    useCookiesForItem,
    settings.cookiesFile,
    settings.cookiesFromBrowser,
    useAria2c,
    settings.downloadEngine,
    settings.concurrentFragments,
    customArgs,
    templateId,
    playlistItems,
  ]);

  // Debounced live CLI preview
  useEffect(() => {
    if (!open || !buildRequest) return;
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      previewCommand(buildRequest)
        .then((cmd) => {
          if (!cancelled) setCliPreview(cmd);
        })
        .catch(() => {
          if (!cancelled) setCliPreview("");
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, buildRequest]);

  const toggleSponsorCategory = (id: string) => {
    setSponsorCategories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApplyTemplate = (tpl: CommandTemplate) => {
    setTemplateId(tpl.id);
    if (tpl.useAsExtraArgs) {
      setCustomArgs((prev) =>
        prev.includes(tpl.content)
          ? prev
          : [prev.trim(), tpl.content.trim()].filter(Boolean).join(" ")
      );
    } else {
      setMode("command");
      setCustomArgs(tpl.content);
    }
  };

  const handlePickOutputDir = async () => {
    const picked = await pickDirectory(outputDir || settings.downloadDir);
    if (picked) setOutputDir(picked);
  };

  const handleCopyPreview = async () => {
    if (!cliPreview) return;
    try {
      await navigator.clipboard.writeText(cliPreview);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopySourceUrl = async () => {
    const sourceUrl = metadata?.webpageUrl || metadata?.url;
    if (!sourceUrl) return;
    try {
      await navigator.clipboard.writeText(sourceUrl);
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async () => {
    if (!buildRequest || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(buildRequest);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (!metadata) return null;

  const durationText = metadata.durationString || formatDuration(metadata.duration);
  const hasAnyCookieSource = Boolean(
    settings.cookiesFile || settings.cookiesFromBrowser
  );

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      ariaLabelledBy={titleId}
      variant="sheet"
      panelClassName="bg-surface-container-low text-on-surface rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-outline-variant/60 flex flex-col max-h-[92dvh] sm:max-h-[calc(100dvh-40px)] lg:max-h-[min(900px,calc(100dvh-40px))] overflow-hidden"
    >
      {/* Mobile drag-handle pill */}
      <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
        <div className="w-9 h-1 rounded-full bg-outline-variant" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-4 px-5 sm:px-6 pt-3 pb-3 border-b border-outline-variant/50 shrink-0">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg sm:text-xl font-bold truncate">
            {t.configurator.title}
          </h2>
          <p className="text-xs text-on-surface-variant truncate">
            {t.configurator.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface transition-colors shrink-0"
          aria-label={t.common.close}
        >
          <Icon name="close" size={20} />
        </button>
      </div>

      {/* Body: stacks on mobile/tablet, 2-column split on desktop (>=1024px) */}
      <div className="flex-1 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
        {/* LEFT COLUMN */}
        <div className="p-5 sm:p-6 space-y-4 lg:overflow-y-auto lg:border-r lg:border-outline-variant/50">
          {/* 16:9 Media preview */}
          <div className="relative rounded-2xl overflow-hidden bg-surface-container-highest border border-outline-variant/40">
            {metadata.thumbnail ? (
              <img
                src={metadata.thumbnail}
                alt={metadata.title}
                className="media-thumb"
              />
            ) : (
              <div className="media-thumb flex items-center justify-center text-on-surface-variant">
                <Icon
                  name={metadata.isPlaylist ? "playlist_play" : "movie"}
                  size={44}
                />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-center justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
              <div className="flex items-center gap-1.5 flex-wrap">
                {metadata.extractor && (
                  <span className="px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-semibold backdrop-blur-sm">
                    {metadata.extractor}
                  </span>
                )}
                {metadata.isPlaylist && (
                  <span className="px-2 py-0.5 rounded-md bg-primary text-on-primary text-[11px] font-semibold">
                    {t.common.playlist} (
                    {metadata.playlistCount ?? metadata.entries.length})
                  </span>
                )}
              </div>
              {durationText && (
                <span className="px-2 py-0.5 rounded-md bg-black/75 text-white text-[11px] font-mono font-semibold">
                  {durationText}
                </span>
              )}
            </div>
          </div>

          {/* Source URL pill */}
          <div className="flex items-center gap-2 h-10 pl-3.5 pr-1.5 rounded-full bg-surface-container border border-outline-variant/50">
            <Icon name="link" size={16} className="text-primary shrink-0" />
            <span className="flex-1 min-w-0 text-xs font-mono text-on-surface-variant truncate">
              {metadata.webpageUrl || metadata.url}
            </span>
            <button
              type="button"
              onClick={handleCopySourceUrl}
              className="h-7 px-2.5 rounded-full bg-surface-container-highest hover:bg-primary-container hover:text-on-primary-container text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
              title={t.common.copy}
            >
              <Icon name={urlCopied ? "check" : "content_copy"} size={13} />
              <span>{urlCopied ? t.common.copied : t.common.copy}</span>
            </button>
          </div>

          {/* Quick Cookies status pill */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-surface-container border border-outline-variant/50">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none min-w-0">
              <input
                type="checkbox"
                checked={useCookiesForItem}
                disabled={!hasAnyCookieSource}
                onChange={(e) => setUseCookiesForItem(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <Icon
                name="cookie"
                size={16}
                className={
                  useCookiesForItem ? "text-primary" : "text-on-surface-variant"
                }
              />
              <span className="truncate">
                {useCookiesForItem
                  ? t.configurator.cookiesActiveChip
                  : t.configurator.cookiesOffChip}
              </span>
            </label>
            {onOpenCookiesSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCookiesSettings();
                }}
                className="h-7 px-2.5 rounded-full bg-surface-container-highest hover:bg-secondary-container text-[11px] font-semibold shrink-0"
              >
                {t.configurator.manageCookies}
              </button>
            )}
          </div>

          {/* Editable Title & Author */}
          <div className="grid grid-cols-1 gap-2.5">
            <label className="block">
              <span className="block text-xs font-semibold text-on-surface-variant mb-1">
                {t.configurator.titleLabel}
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-highest/60 border border-outline-variant/60 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-on-surface-variant mb-1">
                {t.configurator.authorLabel}
              </span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-highest/60 border border-outline-variant/60 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          {metadata.isPlaylist && (
            <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/50 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon
                  name="playlist_add_check"
                  size={18}
                  className="text-primary"
                />
                <span>{t.configurator.playlistItems}</span>
              </div>
              <input
                type="text"
                value={playlistItems}
                onChange={(e) => setPlaylistItems(e.target.value)}
                placeholder="1,3,5-8"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm font-mono text-on-surface focus:border-primary focus:outline-none"
              />
              <p className="text-[11px] text-on-surface-variant">
                {t.configurator.playlistItemsHint}
              </p>
            </div>
          )}

          {/* Mobile Advanced Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="lg:hidden w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-surface-container text-sm font-semibold"
          >
            <span className="flex items-center gap-2">
              <Icon name="tune" size={18} className="text-primary" />
              <span>{t.configurator.outputOptions}</span>
            </span>
            <Icon
              name={showAdvanced ? "expand_less" : "expand_more"}
              size={20}
            />
          </button>

          <div
            className={`${
              showAdvanced ? "space-y-4" : "hidden lg:block lg:space-y-4"
            }`}
          >
            {/* Subtitles: independent Embed vs Save External */}
            <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Icon name="subtitles" size={18} className="text-primary" />
                  <span>{t.configurator.subtitles}</span>
                </div>
                {metadata.subtitles.length > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleSelectAllSubs}
                      className="px-2 py-0.5 rounded-lg bg-surface-container-highest hover:bg-secondary-container text-[10px] font-semibold"
                    >
                      {t.configurator.subSelectAll}
                    </button>
                    {manualSubs.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectManualSubs}
                        className="px-2 py-0.5 rounded-lg bg-surface-container-highest hover:bg-secondary-container text-[10px] font-semibold"
                      >
                        {t.configurator.subSelectManual}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearSubs}
                      className="px-2 py-0.5 rounded-lg bg-surface-container-highest hover:bg-secondary-container text-[10px] font-semibold"
                    >
                      {t.configurator.subSelectNone}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={embedSubs}
                    onChange={(e) => setEmbedSubs(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.embedSubs}</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={writeSubs}
                    onChange={(e) => setWriteSubs(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.writeSubs}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={writeAutoSubs}
                    onChange={(e) => setWriteAutoSubs(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.writeAutoSubs}</span>
                </label>
                {writeSubs && (
                  <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                    <span className="shrink-0">{t.configurator.subFormat}:</span>
                    <select
                      value={subFormat}
                      onChange={(e) => setSubFormat(e.target.value)}
                      className="h-7 px-2 rounded-lg bg-surface-container-low border border-outline-variant/60 text-xs font-mono uppercase"
                    >
                      {SUB_FORMATS.map((sf) => (
                        <option key={sf} value={sf}>
                          {sf.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {compatibility.warnSubsInWebm && (
                <div className="px-2.5 py-1.5 rounded-xl bg-tertiary-container/70 text-on-tertiary-container text-[11px]">
                  {t.configurator.subWebmWarning}
                </div>
              )}

              {metadata.subtitles.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                  {[...manualSubs, ...autoSubs].map((sub) => {
                    const key = `${sub.lang}-${sub.isAuto ? "a" : "m"}`;
                    const active = selectedSubLangs.includes(sub.lang);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleSubLang(sub.lang, sub.isAuto)}
                        title={sub.name}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                          active
                            ? "bg-primary-container text-on-primary-container border-primary/50"
                            : "bg-surface-container-low text-on-surface-variant border-outline-variant/50 hover:text-on-surface"
                        }`}
                      >
                        <span className="font-mono font-bold">{sub.lang}</span>
                        <span className="text-[9px] uppercase opacity-75">
                          {sub.isAuto
                            ? t.configurator.subAutoBadge
                            : t.configurator.subManualBadge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-on-surface-variant">
                  {t.configurator.subNoTracks}
                </p>
              )}

              {(embedSubs || writeSubs || writeAutoSubs) && (
                <input
                  type="text"
                  value={customSubLangs}
                  onChange={(e) => setCustomSubLangs(e.target.value)}
                  placeholder={t.configurator.subLangsPlaceholder}
                  className="w-full h-8 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                />
              )}
            </div>

            {/* Trim Range */}
            <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/50 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon name="content_cut" size={18} className="text-primary" />
                <span>{t.configurator.trimSection}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="block text-[11px] font-medium text-on-surface-variant mb-1">
                    {t.configurator.trimStart}
                  </span>
                  <input
                    type="text"
                    value={trimStart}
                    onChange={(e) => setTrimStart(e.target.value)}
                    placeholder="00:00:00"
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-on-surface-variant mb-1">
                    {t.configurator.trimEnd}
                  </span>
                  <input
                    type="text"
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(e.target.value)}
                    placeholder={durationText || "00:01:30"}
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-on-surface-variant cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={forceKeyframes}
                  onChange={(e) => setForceKeyframes(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>{t.configurator.forceKeyframes}</span>
              </label>
            </div>

            {/* SponsorBlock Chips */}
            <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/50 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon name="shield" size={18} className="text-primary" />
                <span>{t.configurator.sponsorblock}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SPONSORBLOCK_OPTIONS.map((opt) => {
                  const active = sponsorCategories.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleSponsorCategory(opt.id)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        active
                          ? "bg-primary-container text-on-primary-container border-primary/40"
                          : "bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:text-on-surface"
                      }`}
                    >
                      {t.configurator[opt.labelKey]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Output folder & Embed toggles */}
            <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/50 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon name="folder_open" size={18} className="text-primary" />
                <span>{t.configurator.outputOptions}</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  placeholder={settings.downloadDir || "Downloads"}
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePickOutputDir}
                  className="h-9 px-3 rounded-xl bg-surface-container-highest text-xs font-semibold text-on-surface hover:brightness-95 transition-all shrink-0"
                >
                  {t.common.browse}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={embedMetadata}
                    onChange={(e) => setEmbedMetadata(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.embedMetadata}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={embedThumbnail}
                    onChange={(e) => setEmbedThumbnail(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.embedThumbnail}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={embedChapters}
                    onChange={(e) => setEmbedChapters(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.embedChapters}</span>
                </label>
                <label
                  className={`flex items-center gap-2 text-xs cursor-pointer select-none ${
                    hasAria2c
                      ? "text-on-surface-variant"
                      : "text-on-surface-variant/50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={useAria2c}
                    disabled={!hasAria2c}
                    onChange={(e) => setUseAria2c(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{t.configurator.useAria2c}</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Modular Video + Multi-Audio + Container + Preview */}
        <div className="flex flex-col min-h-0 lg:overflow-hidden">
          <div className="p-5 sm:p-6 space-y-5 flex-1 lg:overflow-y-auto">
            {/* Segmented Mode Tabs */}
            <div
              className="grid grid-cols-3 rounded-full bg-surface-container-high p-1 border border-outline-variant/60"
              role="tablist"
            >
              {(
                [
                  { id: "audio" as const, icon: "music_note", label: t.common.audio },
                  { id: "video" as const, icon: "videocam", label: t.common.video },
                  { id: "command" as const, icon: "terminal", label: t.common.command },
                ] as const
              ).map((tab) => {
                const selected = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleModeChange(tab.id)}
                    className={`h-10 rounded-full flex items-center justify-center gap-2 text-sm font-semibold transition-all ${
                      selected
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <Icon name={tab.icon} filled={selected} size={18} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Container & Bitrate */}
            {mode !== "command" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    {t.configurator.container}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(mode === "video" ? VIDEO_CONTAINERS : AUDIO_CONTAINERS).map(
                      (c) => {
                        const active = container === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setContainer(c)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase border transition-colors ${
                              active
                                ? "bg-secondary-container text-on-secondary-container border-primary/40"
                                : "bg-surface-container text-on-surface-variant border-outline-variant/60 hover:text-on-surface"
                            }`}
                          >
                            {c}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {mode === "audio" && (
                  <div>
                    <span className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                      {t.configurator.audioBitrate}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {AUDIO_BITRATES.map((br) => {
                        const active = audioBitrate === br;
                        return (
                          <button
                            key={br}
                            type="button"
                            onClick={() => setAudioBitrate(br)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                              active
                                ? "bg-secondary-container text-on-secondary-container border-primary/40"
                                : "bg-surface-container text-on-surface-variant border-outline-variant/60 hover:text-on-surface"
                            }`}
                          >
                            {br}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Compatibility warning when pairing VP9/Opus/Vorbis with MP4/MOV */}
            {mode === "video" &&
              (compatibility.needsAudioRecode ||
                compatibility.reason === "vp9_in_mp4") && (
                <div className="p-3.5 rounded-2xl bg-tertiary-container/65 border border-tertiary/35 text-on-tertiary-container space-y-2">
                  <div className="flex items-start gap-2 text-xs font-semibold">
                    <Icon name="warning" size={16} className="shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div>{t.configurator.compatMp4OpusTitle}</div>
                      <p className="font-normal opacity-90">
                        {compatibility.needsAudioRecode
                          ? t.configurator.compatMp4OpusDesc
                          : t.configurator.compatVp9Mp4Desc}
                      </p>
                    </div>
                  </div>
                  {compatibility.needsAudioRecode && (
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none pl-6">
                      <input
                        type="checkbox"
                        checked={recodeAudioForCompat}
                        onChange={(e) =>
                          setRecodeAudioForCompat(e.target.checked)
                        }
                        className="w-4 h-4 rounded"
                      />
                      <span>{t.configurator.compatRecodeAudioLabel}</span>
                    </label>
                  )}
                </div>
              )}

            {/* VIDEO STREAM PICKER (Video tab) */}
            {mode === "video" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant flex items-center gap-1.5">
                    <Icon name="videocam" size={15} className="text-primary" />
                    {t.configurator.videoStreamSection}
                  </span>
                  <span className="text-[11px] font-medium text-on-surface-variant">
                    {videoFormats.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setVideoFormatId("")}
                  className={`w-full text-left px-3.5 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    videoFormatId === ""
                      ? "bg-primary-container/70 border-primary text-on-primary-container ring-1 ring-primary/40"
                      : "bg-surface-container border-outline-variant/60 hover:bg-surface-container-high text-on-surface"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold truncate">
                      {t.configurator.bestQuality}
                    </div>
                    <div className="text-[11px] opacity-80 truncate">
                      {t.configurator.bestQualityVideoDesc}
                    </div>
                  </div>
                  <Icon
                    name={
                      videoFormatId === ""
                        ? "check_circle"
                        : "radio_button_unchecked"
                    }
                    filled={videoFormatId === ""}
                    size={19}
                    className="shrink-0"
                  />
                </button>

                {videoFormats.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[200px] overflow-y-auto pr-0.5">
                    {videoFormats.slice(0, 30).map((f) => {
                      const selected = videoFormatId === f.formatId;
                      const premium = isPremiumFormat(f);
                      const size = getFormatSize(f);
                      const codec = shortCodec(f.vcodec);
                      const videoBitrate = Math.round(f.tbr ?? f.vbr ?? 0);
                      return (
                        <button
                          key={f.formatId}
                          type="button"
                          onClick={() => setVideoFormatId(f.formatId)}
                          className={`text-left p-2.5 rounded-2xl border transition-all flex flex-col gap-1 ${
                            selected
                              ? "bg-primary-container/70 border-primary text-on-primary-container ring-1 ring-primary/40"
                              : premium
                              ? "bg-tertiary-container/35 border-tertiary/60 hover:bg-tertiary-container/55 text-on-surface ring-1 ring-tertiary/25"
                              : "bg-surface-container border-outline-variant/50 hover:bg-surface-container-high text-on-surface"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-bold truncate inline-flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{getResolutionLabel(f)}</span>
                              {premium && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold shrink-0">
                                  <Icon name="workspace_premium" filled size={12} />
                                  <span>
                                    {f.height
                                      ? `${f.height}p Premium`
                                      : t.configurator.premiumBadge}
                                  </span>
                                </span>
                              )}
                            </span>
                            <span className="text-[11px] font-mono font-semibold opacity-75 shrink-0">
                              {formatBytes(size)}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/90 text-on-surface text-[10px] font-bold uppercase">
                              {f.ext}
                            </span>
                            {codec && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/90 text-on-surface-variant text-[10px] font-semibold">
                                {codec}
                              </span>
                            )}
                            {f.fps && f.fps >= 24 && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/90 text-on-surface-variant text-[10px] font-semibold">
                                {Math.round(f.fps)} FPS
                              </span>
                            )}
                            {premium && videoBitrate > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-tertiary-container text-on-tertiary-container text-[10px] font-mono font-bold">
                                {videoBitrate} kbps
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/60 text-on-surface-variant text-[10px] font-mono">
                              #{f.formatId}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SIMULTANEOUS AUDIO / MULTI-DUB PICKER (Video & Audio tabs) */}
            {mode !== "command" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant flex items-center gap-1.5">
                      <Icon name="music_note" size={15} className="text-primary" />
                      {t.configurator.audioStreamSection}
                    </span>
                    {mode === "video" && audioFormatIds.length > 1 && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                        {t.configurator.audioMultiBadge}: {audioFormatIds.length}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {mode === "video" && hasMultipleDubs && (
                      <button
                        type="button"
                        onClick={() =>
                          setAudioFormatIds(
                            pickBestStreamPerLanguage(audioFormats)
                          )
                        }
                        className="px-2 py-0.5 rounded-lg bg-secondary-container text-on-secondary-container text-[10px] font-bold"
                      >
                        {t.configurator.audioAllDubs}
                      </button>
                    )}
                    {audioFormatIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAudioFormatIds([])}
                        className="px-2 py-0.5 rounded-lg bg-surface-container-highest text-[10px] font-semibold"
                      >
                        {t.configurator.audioClearSelection}
                      </button>
                    )}
                  </div>
                </div>

                {/* Auto best audio option */}
                <button
                  type="button"
                  onClick={() => setAudioFormatIds([])}
                  className={`w-full text-left px-3.5 py-2 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                    audioFormatIds.length === 0
                      ? "bg-secondary-container/75 border-primary/60 text-on-secondary-container"
                      : "bg-surface-container border-outline-variant/50 text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span className="text-xs font-bold">
                    {t.configurator.audioAutoBest}
                  </span>
                  <Icon
                    name={
                      audioFormatIds.length === 0
                        ? "check_circle"
                        : "radio_button_unchecked"
                    }
                    filled={audioFormatIds.length === 0}
                    size={18}
                  />
                </button>

                {audioFormats.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-0.5">
                    {audioFormats.slice(0, 40).map((f) => {
                      const selected = audioFormatIds.includes(f.formatId);
                      const premium = isPremiumFormat(f);
                      const size = getFormatSize(f);
                      const codec = shortCodec(f.acodec);
                      const langLabel = getAudioLanguageLabel(f, language);
                      return (
                        <button
                          key={f.formatId}
                          type="button"
                          onClick={() => toggleAudioId(f.formatId)}
                          className={`text-left p-2.5 rounded-2xl border transition-all flex items-start gap-2.5 ${
                            selected
                              ? "bg-primary-container/70 border-primary text-on-primary-container ring-1 ring-primary/40"
                              : premium
                              ? "bg-tertiary-container/35 border-tertiary/60 hover:bg-tertiary-container/55 text-on-surface ring-1 ring-tertiary/25"
                              : "bg-surface-container border-outline-variant/50 hover:bg-surface-container-high text-on-surface"
                          }`}
                        >
                          <Icon
                            name={
                              mode === "video"
                                ? selected
                                  ? "check_box"
                                  : "check_box_outline_blank"
                                : selected
                                ? "radio_button_checked"
                                : "radio_button_unchecked"
                            }
                            filled={selected}
                            size={18}
                            className="shrink-0 mt-0.5"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold truncate inline-flex items-center gap-1 min-w-0">
                                <span>{Math.round(f.abr ?? f.tbr ?? 0) || "?"} kbps</span>
                                {premium && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold shrink-0">
                                    <Icon name="workspace_premium" filled size={11} />
                                    <span>{t.configurator.premiumAudioBadge}</span>
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] font-mono opacity-75 shrink-0">
                                {formatBytes(size)}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/90 text-on-surface text-[10px] font-bold uppercase">
                                {f.ext}
                              </span>
                              {codec && (
                                <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/90 text-on-surface-variant text-[10px] font-semibold">
                                  {codec}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/80 text-on-surface-variant text-[10px] font-medium truncate max-w-[120px]">
                                {langLabel}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest/60 text-on-surface-variant text-[10px] font-mono">
                                #{f.formatId}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-on-surface-variant bg-surface-container rounded-xl px-3.5 py-2.5 border border-outline-variant/40">
                    {t.configurator.noFormatsFound}
                  </p>
                )}
              </div>
            )}

            {/* Command Templates shortcuts */}
            {templates.length > 0 && (
              <div className="space-y-2">
                <span className="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                  {t.configurator.commandTemplates}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((tpl) => {
                    const active = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyTemplate(tpl)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? "bg-tertiary-container text-on-tertiary-container border-tertiary/40"
                            : "bg-surface-container text-on-surface-variant border-outline-variant/60 hover:text-on-surface"
                        }`}
                        title={tpl.content}
                      >
                        <Icon name="bolt" size={14} />
                        <span>{tpl.shortcutName || tpl.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Custom args / command input */}
            <label className="block">
              <span className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                {t.configurator.customArgs}
              </span>
              <textarea
                rows={mode === "command" ? 3 : 2}
                value={customArgs}
                onChange={(e) => setCustomArgs(e.target.value)}
                placeholder={t.configurator.customArgsPlaceholder}
                className="w-full px-3 py-2 rounded-2xl bg-surface-container border border-outline-variant/60 text-xs font-mono text-on-surface focus:border-primary focus:outline-none resize-none"
              />
            </label>

            {/* Live CLI Preview */}
            <div className="rounded-2xl bg-surface-container-highest/55 border border-outline-variant/60 overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-outline-variant/40">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <Icon name="terminal" size={15} className="text-primary" />
                  <span>{t.configurator.cliPreview}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPreview}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                >
                  <Icon name="content_copy" size={13} />
                  <span>{t.common.copy}</span>
                </button>
              </div>
              <pre className="p-3 m-0 text-[11px] leading-relaxed font-mono text-on-surface whitespace-pre-wrap break-all max-h-28 overflow-y-auto">
                {previewLoading && !cliPreview
                  ? t.configurator.cliPreviewLoading
                  : cliPreview || "yt-dlp ..."}
              </pre>
            </div>
          </div>

          {/* Sticky Bottom CTA */}
          <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 bg-surface-container border-t border-outline-variant/50 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-5 rounded-full text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="h-11 px-6 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition-all inline-flex items-center gap-2"
            >
              <Icon
                name={submitting ? "hourglass_top" : "download"}
                size={20}
              />
              <span>
                {metadata.isPlaylist
                  ? t.configurator.downloadAllMode
                  : t.configurator.startDownload}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
