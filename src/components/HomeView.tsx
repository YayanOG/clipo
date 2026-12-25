import { useEffect, useMemo, useState } from "react";
import type {
  AppLanguage,
  BinaryInfo,
  BinaryInstallProgressEvent,
  DownloadMode,
  MediaMetadata,
  PlaylistEntryMetadata,
} from "../types/ipc";
import type { Translations } from "../i18n/translations";
import {
  compressIndicesToRanges,
  formatDuration,
  formatViewCount,
} from "../utils/format";
import { Icon } from "./Icon";

export type SearchProvider = "url" | "youtube" | "ytmusic" | "soundcloud";

interface HomeViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  provider: SearchProvider;
  onProviderChange: (provider: SearchProvider) => void;
  loading: boolean;
  error: string | null;
  metadata: MediaMetadata | null;
  searchResults: MediaMetadata | null;
  binaries: BinaryInfo[];
  binaryProgress: BinaryInstallProgressEvent | null;
  installingBinaries: boolean;
  onInstallBinaries: () => void;
  onSubmitSearch: (overrideQuery?: string, overrideProvider?: SearchProvider) => void;
  onPasteFromClipboard: () => void;
  onQuickDownload: (url: string, mode: DownloadMode, meta?: Partial<PlaylistEntryMetadata & MediaMetadata>) => void;
  onConfigureMedia: (meta: MediaMetadata, mode: DownloadMode, playlistItems?: string) => void;
  onAnalyzeUrl: (url: string, openConfiguratorMode?: DownloadMode) => void;
  clipboardBannerUrl: string | null;
  onDismissClipboardBanner: () => void;
  language: AppLanguage;
  t: Translations;
}

export function HomeView({
  query,
  onQueryChange,
  provider,
  onProviderChange,
  loading,
  error,
  metadata,
  searchResults,
  binaries,
  binaryProgress,
  installingBinaries,
  onInstallBinaries,
  onSubmitSearch,
  onPasteFromClipboard,
  onQuickDownload,
  onConfigureMedia,
  onAnalyzeUrl,
  clipboardBannerUrl,
  onDismissClipboardBanner,
  language,
  t,
}: HomeViewProps) {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  const missingRequired = useMemo(
    () =>
      binaries.filter(
        (b) => !b.installed && (b.name === "yt-dlp" || b.name === "ffmpeg" || b.name === "ffprobe")
      ),
    [binaries]
  );

  // Default select all playlist entries when a playlist loads
  useEffect(() => {
    if (metadata?.isPlaylist && metadata.entries.length > 0) {
      setSelectedIndices(metadata.entries.map((e) => e.index));
    } else {
      setSelectedIndices([]);
    }
  }, [metadata]);

  const providers: Array<{ id: SearchProvider; icon: string; label: string }> = [
    { id: "url", icon: "link", label: t.home.providerUrl },
    { id: "youtube", icon: "smart_display", label: t.home.providerYoutube },
    { id: "ytmusic", icon: "library_music", label: t.home.providerYtMusic },
    { id: "soundcloud", icon: "graphic_eq", label: t.home.providerSoundCloud },
  ];

  const toggleIndex = (index: number) => {
    setSelectedIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  const handleConfigureSelectedPlaylist = () => {
    if (!metadata) return;
    const rangeStr =
      selectedIndices.length === metadata.entries.length
        ? ""
        : compressIndicesToRanges(selectedIndices);
    onConfigureMedia(metadata, "video", rangeStr);
  };

  const hasContent = Boolean(metadata || searchResults || loading || error);

  return (
    <div className="space-y-5">
      {/* Missing Binaries Setup Banner */}
      {missingRequired.length > 0 && (
        <section className="rounded-[24px] bg-tertiary-container text-on-tertiary-container border border-tertiary/25 p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-tertiary/15 flex items-center justify-center shrink-0">
                <Icon name="build_circle" filled size={24} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold leading-snug">
                  {t.home.setupBannerTitle}
                </h2>
                <p className="text-xs sm:text-sm opacity-90 mt-0.5 leading-relaxed">
                  {t.home.setupBannerDesc}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[11px] font-semibold opacity-75">
                    {t.home.missingBinariesList}
                  </span>
                  {missingRequired.map((b) => (
                    <span
                      key={b.name}
                      className="px-2 py-0.5 rounded-full bg-background/40 text-[11px] font-mono font-semibold"
                    >
                      {b.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onInstallBinaries}
              disabled={installingBinaries}
              className="h-10 px-5 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Icon
                name={installingBinaries ? "hourglass_top" : "download"}
                size={18}
              />
              <span>
                {installingBinaries
                  ? t.home.installingBinaries
                  : t.home.setupInstallAll}
              </span>
            </button>
          </div>

          {installingBinaries && binaryProgress && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="font-mono">
                  {binaryProgress.binary} — {binaryProgress.message}
                </span>
                <span className="font-bold">
                  {Math.round(binaryProgress.percent)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-background/40 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${Math.min(100, Math.max(2, binaryProgress.percent))}%` }}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Clipboard Auto-Detect Pill */}
      {clipboardBannerUrl && (
        <div className="rounded-2xl bg-secondary-container text-on-secondary-container px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border border-outline-variant/40">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Icon name="content_paste" size={18} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">{t.home.clipboardDetected}</div>
              <div className="text-[11px] font-mono truncate opacity-80">
                {clipboardBannerUrl}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onAnalyzeUrl(clipboardBannerUrl)}
              className="h-8 px-3.5 rounded-full bg-primary text-on-primary text-xs font-bold hover:brightness-105 transition-all"
            >
              {t.home.clipboardOpen}
            </button>
            <button
              type="button"
              onClick={onDismissClipboardBanner}
              className="h-8 px-2.5 rounded-full text-xs font-semibold hover:bg-background/30 transition-colors"
            >
              {t.home.clipboardDismiss}
            </button>
          </div>
        </div>
      )}

      {/* Search / URL Pill Bar */}
      <section className="space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitSearch();
          }}
          className="flex items-center gap-2 h-14 pl-4 pr-2 rounded-full bg-surface-container-high border border-outline-variant/60 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 shadow-sm transition-all"
        >
          <Icon
            name={provider === "url" ? "link" : "search"}
            size={22}
            className="text-on-surface-variant shrink-0"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t.home.searchPlaceholder}
            className="flex-1 min-w-0 bg-transparent border-0 text-sm sm:text-base text-on-surface placeholder:text-on-surface-variant/75 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest transition-colors shrink-0"
              aria-label={t.common.clear}
            >
              <Icon name="close" size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={onPasteFromClipboard}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-surface-container-lowest/70 hover:bg-surface-container-highest text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
            title={t.home.pasteAction}
          >
            <Icon name="content_paste" size={16} />
            <span>{t.home.pasteAction}</span>
          </button>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="h-10 px-4 sm:px-5 rounded-full bg-primary text-on-primary text-sm font-bold hover:brightness-105 active:scale-[0.98] disabled:opacity-50 transition-all inline-flex items-center gap-1.5 shrink-0"
          >
            <Icon name={loading ? "hourglass_top" : "arrow_forward"} size={18} />
            <span className="hidden sm:inline">{t.home.fetchButton}</span>
          </button>
        </form>

        {/* Provider Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {providers.map((p) => {
            const active = provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onProviderChange(p.id)}
                className={`h-8 px-3.5 rounded-[10px] inline-flex items-center gap-1.5 text-xs font-semibold border whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? "bg-secondary-container text-on-secondary-container border-primary/35"
                    : "bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-high hover:text-on-surface"
                }`}
              >
                <Icon name={active ? "check" : p.icon} filled={active} size={16} />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Error State */}
      {error && !loading && (
        <div className="rounded-2xl bg-error-container text-on-error-container border border-error/25 p-4 flex items-start gap-3">
          <Icon name="error" filled size={22} className="shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">{t.home.extractionError}</div>
            <p className="text-xs mt-1 font-mono break-words opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Shimmer Skeletons */}
      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-on-surface-variant">
            <Icon name="progress_activity" size={18} className="animate-spin text-primary" />
            <span>{provider === "url" ? t.home.extracting : t.home.searching}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-[24px] bg-surface-container border border-outline-variant/40 overflow-hidden p-3 space-y-3"
              >
                <div className="media-thumb rounded-2xl clipo-shimmer" />
                <div className="h-4 w-4/5 rounded-full clipo-shimmer" />
                <div className="h-3 w-1/2 rounded-full clipo-shimmer" />
                <div className="flex gap-2 pt-1">
                  <div className="h-9 flex-1 rounded-full clipo-shimmer" />
                  <div className="h-9 flex-1 rounded-full clipo-shimmer" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extracted Single Video Hero Card */}
      {!loading && metadata && !metadata.isPlaylist && (
        <section className="rounded-[28px] bg-surface-container border border-outline-variant/50 overflow-hidden shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_1fr] gap-0">
            <div className="relative bg-surface-container-highest">
              {metadata.thumbnail ? (
                <img
                  src={metadata.thumbnail}
                  alt={metadata.title}
                  className="media-thumb h-full"
                />
              ) : (
                <div className="media-thumb h-full flex items-center justify-center text-on-surface-variant">
                  <Icon name="movie" size={52} />
                </div>
              )}
              {(metadata.durationString || metadata.duration) && (
                <span className="absolute right-3 bottom-3 px-2.5 py-1 rounded-lg bg-black/80 text-white text-xs font-mono font-bold">
                  {metadata.durationString || formatDuration(metadata.duration)}
                </span>
              )}
              {metadata.extractor && (
                <span className="absolute left-3 top-3 px-2.5 py-1 rounded-lg bg-black/75 text-white text-[11px] font-semibold backdrop-blur-sm">
                  {metadata.extractor}
                </span>
              )}
            </div>

            <div className="p-5 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-2.5">
                <h2 className="text-lg sm:text-2xl font-bold leading-snug text-on-surface break-words">
                  {metadata.title}
                </h2>
                <p className="text-sm font-medium text-on-surface-variant flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="person" size={16} />
                    {metadata.uploader || metadata.channel || "—"}
                  </span>
                  {metadata.viewCount != null && (
                    <span className="opacity-75">
                      • {formatViewCount(metadata.viewCount, language)} {t.home.viewsSuffix}
                    </span>
                  )}
                </p>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {metadata.formats.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-surface-container-highest text-xs font-semibold text-on-surface-variant">
                      {metadata.formats.length} {t.home.formatsCount}
                    </span>
                  )}
                  {metadata.chapters.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-surface-container-highest text-xs font-semibold text-on-surface-variant">
                      {metadata.chapters.length} {t.home.chaptersCount}
                    </span>
                  )}
                  {metadata.subtitles.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-surface-container-highest text-xs font-semibold text-on-surface-variant">
                      {metadata.subtitles.length} {t.home.subtitlesCount}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onConfigureMedia(metadata, "video")}
                  className="h-11 px-5 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:brightness-105 active:scale-[0.98] transition-all inline-flex items-center gap-2"
                >
                  <Icon name="tune" size={19} />
                  <span>{t.common.configure}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onQuickDownload(metadata.webpageUrl || metadata.url, "video", metadata)
                  }
                  className="h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container text-sm font-semibold hover:brightness-95 transition-all inline-flex items-center gap-2"
                >
                  <Icon name="videocam" size={18} />
                  <span>{t.home.downloadVideo}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onQuickDownload(metadata.webpageUrl || metadata.url, "audio", metadata)
                  }
                  className="h-11 px-4 rounded-full bg-tertiary-container text-on-tertiary-container text-sm font-semibold hover:brightness-95 transition-all inline-flex items-center gap-2"
                >
                  <Icon name="music_note" size={18} />
                  <span>{t.home.downloadAudio}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Extracted Playlist Card */}
      {!loading && metadata && metadata.isPlaylist && (
        <section className="rounded-[28px] bg-surface-container border border-outline-variant/50 overflow-hidden shadow-sm">
          <div className="p-5 sm:p-6 border-b border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">
                <Icon name="playlist_play" size={16} />
                <span>
                  {t.home.playlistDetected} • {metadata.playlistCount ?? metadata.entries.length}{" "}
                  {t.common.videosCount}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-on-surface truncate">
                {metadata.playlistTitle || metadata.title}
              </h2>
              {metadata.uploader && (
                <p className="text-xs text-on-surface-variant">{metadata.uploader}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedIndices(metadata.entries.map((e) => e.index))}
                className="h-9 px-3 rounded-full bg-surface-container-highest text-xs font-semibold hover:brightness-95"
              >
                {t.home.selectAll}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIndices([])}
                className="h-9 px-3 rounded-full bg-surface-container-highest text-xs font-semibold hover:brightness-95"
              >
                {t.home.selectNone}
              </button>
              <button
                type="button"
                onClick={handleConfigureSelectedPlaylist}
                disabled={selectedIndices.length === 0}
                className="h-10 px-4 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Icon name="download" size={18} />
                <span>
                  {t.home.configureSelected} ({selectedIndices.length})
                </span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-outline-variant/30 max-h-[520px] overflow-y-auto">
            {metadata.entries.map((entry) => {
              const checked = selectedIndices.includes(entry.index);
              return (
                <div
                  key={`${entry.id}-${entry.index}`}
                  className={`flex items-center gap-3 p-3 sm:px-5 transition-colors ${
                    checked ? "bg-primary-container/20" : "hover:bg-surface-container-high/60"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleIndex(entry.index)}
                    className="w-4 h-4 rounded shrink-0"
                    aria-label={entry.title}
                  />
                  <span className="w-7 text-xs font-mono font-bold text-on-surface-variant text-center shrink-0">
                    {entry.index}
                  </span>
                  <div className="w-24 sm:w-28 shrink-0 rounded-xl overflow-hidden bg-surface-container-highest relative">
                    {entry.thumbnail ? (
                      <img src={entry.thumbnail} alt="" className="media-thumb" />
                    ) : (
                      <div className="media-thumb flex items-center justify-center text-on-surface-variant">
                        <Icon name="movie" size={20} />
                      </div>
                    )}
                    {entry.duration != null && (
                      <span className="absolute right-1 bottom-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">
                        {formatDuration(entry.duration)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-on-surface line-clamp-2 leading-snug">
                      {entry.title}
                    </div>
                    {entry.uploader && (
                      <div className="text-xs text-on-surface-variant truncate mt-0.5">
                        {entry.uploader}
                      </div>
                    )}
                  </div>
                  <div className="hidden sm:flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickDownload(entry.url, "audio", entry)}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-tertiary-container hover:text-on-tertiary-container transition-colors"
                      title={t.home.downloadAudio}
                    >
                      <Icon name="music_note" size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAnalyzeUrl(entry.url, "video")}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-primary-container hover:text-on-primary-container transition-colors"
                      title={t.common.configure}
                    >
                      <Icon name="tune" size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search Results Grid */}
      {!loading && searchResults && searchResults.entries.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-on-surface">
              {t.home.resultsTitle}
            </h2>
            <span className="text-xs font-semibold text-on-surface-variant">
              {searchResults.entries.length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {searchResults.entries.map((entry) => (
              <article
                key={`${entry.id}-${entry.index}`}
                className="rounded-[20px] bg-surface-container border border-outline-variant/50 overflow-hidden flex flex-col hover:border-primary/40 hover:shadow-md transition-all"
              >
                <div className="relative bg-surface-container-highest">
                  {entry.thumbnail ? (
                    <img
                      src={entry.thumbnail}
                      alt={entry.title}
                      className="media-thumb"
                      loading="lazy"
                    />
                  ) : (
                    <div className="media-thumb flex items-center justify-center text-on-surface-variant">
                      <Icon name="movie" size={36} />
                    </div>
                  )}
                  {entry.duration != null && (
                    <span className="absolute right-2 bottom-2 px-2 py-0.5 rounded-md bg-black/80 text-white text-[11px] font-mono font-semibold">
                      {formatDuration(entry.duration)}
                    </span>
                  )}
                </div>
                <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface line-clamp-2 leading-snug">
                      {entry.title}
                    </h3>
                    {entry.uploader && (
                      <p className="text-xs text-on-surface-variant truncate mt-1">
                        {entry.uploader}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onQuickDownload(entry.url, "audio", entry)}
                      className="flex-1 h-9 px-2.5 rounded-full bg-surface-container-high hover:bg-tertiary-container hover:text-on-tertiary-container text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <Icon name="music_note" size={16} />
                      <span>{t.common.audio}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickDownload(entry.url, "video", entry)}
                      className="flex-1 h-9 px-2.5 rounded-full bg-surface-container-high hover:bg-secondary-container hover:text-on-secondary-container text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <Icon name="videocam" size={16} />
                      <span>{t.common.video}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAnalyzeUrl(entry.url, "video")}
                      className="h-9 px-3 rounded-full bg-primary-container text-on-primary-container hover:brightness-95 text-xs font-bold inline-flex items-center justify-center gap-1 transition-all"
                      title={t.common.configure}
                    >
                      <Icon name="tune" size={16} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Clean Empty State */}
      {!hasContent && (
        <section className="rounded-[28px] bg-surface-container-low border border-outline-variant/45 px-6 py-12 sm:py-16 text-center flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-[22px] bg-primary-container text-on-primary-container flex items-center justify-center shadow-sm">
            <Icon name="cloud_download" filled size={34} />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-on-surface">
              {t.home.quickEmptyTitle}
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {t.home.quickEmptyDesc}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant border border-outline-variant/40">
              <Icon name="keyboard" size={15} className="text-primary" />
              {t.home.hintCtrlV}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant border border-outline-variant/40">
              <Icon name="drag_indicator" size={15} className="text-primary" />
              {t.home.hintDragDrop}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant border border-outline-variant/40">
              <Icon name="auto_awesome" size={15} className="text-primary" />
              {t.home.hintMultiSite}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
