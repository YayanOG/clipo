import type {
  AccentColor,
  AppLanguage,
  AppSettings,
  BinaryInfo,
  BinaryInstallProgressEvent,
  DownloadEngine,
  ThemeMode,
  UpdateDownloadProgressEvent,
  UpdateInfo,
} from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { ACCENT_ORDER, ACCENT_PALETTES } from "../theme/palettes";
import { pickDirectory } from "../services/tauri";
import { formatBytes } from "../utils/format";
import { ClipoLogo } from "./ClipoLogo";
import { CookieAuthPanel } from "./CookieAuthPanel";
import { Icon } from "./Icon";

interface SettingsViewProps {
  settings: AppSettings;
  binaries: BinaryInfo[];
  binaryProgress: BinaryInstallProgressEvent | null;
  installingBinaries: boolean;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  checkingUpdates: boolean;
  updateError: string | null;
  downloadingUpdate: boolean;
  updateProgress: UpdateDownloadProgressEvent | null;
  t: Translations;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onInstallBinaries: (targets?: string[]) => void;
  onCheckForUpdates: () => void;
  onDownloadAndInstallUpdate: (info: UpdateInfo) => void;
  onOpenReleasePage: (url: string) => void;
  onNotify: (message: string, tone: "info" | "success" | "error") => void;
}

const FILENAME_VARS = [
  "%(title)s",
  "%(uploader)s",
  "%(id)s",
  "%(resolution)s",
  "%(ext)s",
];

const VIDEO_CONTAINERS = ["mp4", "mkv", "webm", "mov"];
const AUDIO_CONTAINERS = ["mp3", "m4a", "opus", "flac", "wav"];

export function SettingsView({
  settings,
  binaries,
  binaryProgress,
  installingBinaries,
  appVersion,
  updateInfo,
  checkingUpdates,
  updateError,
  downloadingUpdate,
  updateProgress,
  t,
  onUpdateSettings,
  onInstallBinaries,
  onCheckForUpdates,
  onDownloadAndInstallUpdate,
  onOpenReleasePage,
  onNotify,
}: SettingsViewProps) {
  const themeModes: Array<{ id: ThemeMode; icon: string; label: string }> = [
    { id: "light", icon: "light_mode", label: t.theme.light },
    { id: "dark", icon: "dark_mode", label: t.theme.dark },
    { id: "amoled", icon: "contrast", label: t.theme.amoled },
    { id: "system", icon: "brightness_auto", label: t.theme.system },
  ];

  const handleBrowseFolder = async () => {
    const dir = await pickDirectory(settings.downloadDir);
    if (dir) onUpdateSettings({ downloadDir: dir });
  };

  const appendTemplateVar = (token: string) => {
    const current = settings.filenameTemplate || "";
    if (current.includes(token)) return;
    if (current.includes(".%(ext)s") && token !== "%(ext)s") {
      onUpdateSettings({
        filenameTemplate: current.replace(".%(ext)s", ` - ${token}.%(ext)s`),
      });
    } else {
      onUpdateSettings({
        filenameTemplate: current ? `${current} ${token}` : token,
      });
    }
  };

  const isDarkSwatches =
    settings.themeMode === "dark" || settings.themeMode === "amoled";

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Appearance & Language */}
      <section className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Icon name="palette" filled size={22} className="text-primary" />
          <h2 className="text-base sm:text-lg font-bold">
            {t.settings.appearanceSection}
          </h2>
        </div>

        {/* Language */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-sm font-semibold">{t.settings.languageLabel}</span>
          <div className="inline-flex rounded-full bg-surface-container-high p-1 border border-outline-variant/50">
            {(
              [
                { id: "es" as AppLanguage, label: "Español" },
                { id: "en" as AppLanguage, label: "English" },
              ] as const
            ).map((opt) => {
              const active = settings.language === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ language: opt.id })}
                  className={`h-9 px-4 rounded-full text-xs font-bold transition-all ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Theme Mode */}
        <div className="space-y-2">
          <span className="block text-sm font-semibold">{t.settings.themeModeLabel}</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {themeModes.map((mode) => {
              const active = settings.themeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({ themeMode: mode.id })}
                  className={`h-11 px-3 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-all ${
                    active
                      ? "bg-primary-container text-on-primary-container border-primary/50 ring-1 ring-primary/40"
                      : "bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-high hover:text-on-surface"
                  }`}
                >
                  <Icon name={mode.icon} filled={active} size={18} />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 7 Material 3 Accent Color Swatches */}
        <div className="space-y-2.5">
          <span className="block text-sm font-semibold">{t.settings.accentColorLabel}</span>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2.5">
            {ACCENT_ORDER.map((accent: AccentColor) => {
              const pal = ACCENT_PALETTES[accent];
              const active = settings.accentColor === accent;
              const primaryHex = isDarkSwatches ? pal.swatchDark : pal.swatchLight;
              const containerHex = isDarkSwatches
                ? pal.swatchContainerDark
                : pal.swatchContainerLight;
              return (
                <button
                  key={accent}
                  type="button"
                  onClick={() => onUpdateSettings({ accentColor: accent })}
                  className={`flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border transition-all ${
                    active
                      ? "bg-surface-container-high border-primary ring-2 ring-primary/30"
                      : "bg-surface-container-low border-outline-variant/50 hover:bg-surface-container-high"
                  }`}
                >
                  <span
                    className="w-10 h-10 rounded-full flex items-center justify-center shadow-sm border border-black/10"
                    style={{
                      background: `linear-gradient(135deg, ${primaryHex} 50%, ${containerHex} 50%)`,
                    }}
                  >
                    {active && (
                      <span className="w-5 h-5 rounded-full bg-surface text-on-surface flex items-center justify-center shadow">
                        <Icon name="check" size={14} />
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-semibold text-on-surface truncate max-w-full">
                    {t.accents[accent]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Downloads & Files */}
      <section className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Icon name="folder" filled size={22} className="text-primary" />
          <h2 className="text-base sm:text-lg font-bold">
            {t.settings.downloadsSection}
          </h2>
        </div>

        {/* Download Folder */}
        <div className="space-y-1.5">
          <label className="block text-sm font-semibold">
            {t.settings.downloadDirLabel}
          </label>
          <p className="text-xs text-on-surface-variant">
            {t.settings.downloadDirDesc}
          </p>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={settings.downloadDir}
              onChange={(e) => onUpdateSettings({ downloadDir: e.target.value })}
              placeholder="C:\Users\...\Downloads"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs sm:text-sm font-mono focus:border-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={handleBrowseFolder}
              className="h-10 px-4 rounded-xl bg-secondary-container text-on-secondary-container text-xs sm:text-sm font-semibold hover:brightness-95 transition-all shrink-0 inline-flex items-center gap-1.5"
            >
              <Icon name="folder_open" size={18} />
              <span>{t.common.browse}</span>
            </button>
          </div>
        </div>

        {/* Filename Template */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold">
            {t.settings.filenameTemplateLabel}
          </label>
          <input
            type="text"
            value={settings.filenameTemplate}
            onChange={(e) => onUpdateSettings({ filenameTemplate: e.target.value })}
            className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs sm:text-sm font-mono focus:border-primary focus:outline-none"
          />
          <p className="text-xs text-on-surface-variant">
            {t.settings.filenameTemplateDesc}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {FILENAME_VARS.map((token) => (
              <button
                key={token}
                type="button"
                onClick={() => appendTemplateVar(token)}
                className="px-2.5 py-1 rounded-full bg-surface-container-high hover:bg-primary-container hover:text-on-primary-container text-[11px] font-mono font-semibold border border-outline-variant/50 transition-colors"
              >
                {token}
              </button>
            ))}
          </div>
        </div>

        {/* Default Containers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">
              {t.settings.defaultVideoContainer}
            </span>
            <select
              value={settings.defaultVideoContainer}
              onChange={(e) =>
                onUpdateSettings({ defaultVideoContainer: e.target.value })
              }
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm uppercase font-semibold focus:border-primary focus:outline-none"
            >
              {VIDEO_CONTAINERS.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">
              {t.settings.defaultAudioContainer}
            </span>
            <select
              value={settings.defaultAudioContainer}
              onChange={(e) =>
                onUpdateSettings({ defaultAudioContainer: e.target.value })
              }
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm uppercase font-semibold focus:border-primary focus:outline-none"
            >
              {AUDIO_CONTAINERS.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Max Concurrent Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">
                {t.settings.maxConcurrentLabel}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.maxConcurrentDesc}
              </div>
            </div>
            <span className="min-w-[40px] h-8 px-2.5 rounded-full bg-primary-container text-on-primary-container font-mono font-bold text-sm inline-flex items-center justify-center">
              {settings.maxConcurrent}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={settings.maxConcurrent}
            onChange={(e) =>
              onUpdateSettings({ maxConcurrent: Number(e.target.value) })
            }
            className="w-full"
          />
        </div>

        {/* Download Engine Selector (3-way) */}
        <div className="space-y-2.5 pt-1">
          <div>
            <div className="text-sm font-semibold">
              {t.settings.downloadEngineLabel}
            </div>
            <div className="text-xs text-on-surface-variant">
              {t.settings.downloadEngineDesc}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "auto" as DownloadEngine,
                  icon: "auto_awesome",
                  label: t.settings.engineAuto,
                  desc: t.settings.engineAutoDesc,
                },
                {
                  id: "native" as DownloadEngine,
                  icon: "bolt",
                  label: t.settings.engineNative,
                  desc: t.settings.engineNativeDesc,
                },
                {
                  id: "aria2c" as DownloadEngine,
                  icon: "rocket_launch",
                  label: t.settings.engineAria2c,
                  desc: t.settings.engineAria2cDesc,
                },
              ] as const
            ).map((opt) => {
              const active = settings.downloadEngine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      downloadEngine: opt.id,
                      useAria2c: opt.id === "aria2c",
                    })
                  }
                  className={`text-left p-3.5 rounded-2xl border transition-all flex flex-col gap-1.5 ${
                    active
                      ? "bg-primary-container/80 text-on-primary-container border-primary/50 ring-1 ring-primary/40"
                      : "bg-surface-container-low text-on-surface border-outline-variant/55 hover:bg-surface-container-high"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                    <Icon name={opt.icon} filled={active} size={18} />
                    <span>{opt.label}</span>
                  </div>
                  <p className="text-[11px] opacity-80 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Concurrent Fragments Slider (1-16) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">
                {t.settings.concurrentFragmentsLabel}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.concurrentFragmentsDesc}
              </div>
            </div>
            <span className="min-w-[40px] h-8 px-2.5 rounded-full bg-primary-container text-on-primary-container font-mono font-bold text-sm inline-flex items-center justify-center">
              {settings.concurrentFragments}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={16}
            step={1}
            value={settings.concurrentFragments}
            onChange={(e) =>
              onUpdateSettings({ concurrentFragments: Number(e.target.value) })
            }
            className="w-full"
          />
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-1 gap-3 pt-1">
          <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-semibold text-on-surface">
                {t.settings.minimizeToTrayLabel}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.minimizeToTrayDesc}
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="clipo-switch"
              checked={settings.minimizeToTrayOnActiveDownloads}
              onChange={(e) =>
                onUpdateSettings({
                  minimizeToTrayOnActiveDownloads: e.target.checked,
                })
              }
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-semibold text-on-surface">
                {t.settings.youtubePremiumExperimentalLabel}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.youtubePremiumExperimentalDesc}
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="clipo-switch"
              checked={settings.youtubePremiumIosExperimental}
              onChange={(e) =>
                onUpdateSettings({
                  youtubePremiumIosExperimental: e.target.checked,
                })
              }
            />
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.clipboardAutoDetect}
              onChange={(e) =>
                onUpdateSettings({ clipboardAutoDetect: e.target.checked })
              }
              className="w-4 h-4 rounded mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold">
                {t.settings.clipboardAutoDetectLabel}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.clipboardAutoDetectDesc}
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Metadata & SponsorBlock */}
      <section className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Icon name="label" filled size={22} className="text-primary" />
          <h2 className="text-base sm:text-lg font-bold">
            {t.settings.metadataSection}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.embedMetadata}
              onChange={(e) => onUpdateSettings({ embedMetadata: e.target.checked })}
              className="w-4 h-4 rounded mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold">{t.configurator.embedMetadata}</div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.embedMetadataDesc}
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.embedThumbnail}
              onChange={(e) =>
                onUpdateSettings({ embedThumbnail: e.target.checked })
              }
              className="w-4 h-4 rounded mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold">
                {t.configurator.embedThumbnail}
              </div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.embedThumbnailDesc}
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.embedChapters}
              onChange={(e) => onUpdateSettings({ embedChapters: e.target.checked })}
              className="w-4 h-4 rounded mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold">{t.configurator.embedChapters}</div>
              <div className="text-xs text-on-surface-variant">
                {t.settings.embedChaptersDesc}
              </div>
            </div>
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">
            {t.settings.sponsorblockDefaultLabel}
          </span>
          <input
            type="text"
            value={settings.sponsorblockDefault || ""}
            onChange={(e) =>
              onUpdateSettings({
                sponsorblockDefault: e.target.value.trim() || null,
              })
            }
            placeholder="sponsor,intro,outro"
            className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs sm:text-sm font-mono focus:border-primary focus:outline-none"
          />
        </label>
      </section>

      {/* Cookies / Sessions (Built-in isolated WebView2 browser) */}
      <CookieAuthPanel
        settings={settings}
        t={t}
        onUpdateSettings={onUpdateSettings}
        onNotify={onNotify}
      />

      {/* Native Binaries Manager */}
      <section className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Icon name="memory" filled size={22} className="text-primary mt-0.5" />
            <div>
              <h2 className="text-base sm:text-lg font-bold">
                {t.settings.binariesSection}
              </h2>
              <p className="text-xs text-on-surface-variant">
                {t.settings.binariesDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onInstallBinaries()}
            disabled={installingBinaries}
            className="h-10 px-4 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2 shrink-0"
          >
            <Icon
              name={installingBinaries ? "hourglass_top" : "sync"}
              size={18}
            />
            <span>{t.settings.installUpdateAll}</span>
          </button>
        </div>

        {installingBinaries && binaryProgress && (
          <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span>
                {binaryProgress.binary}: {binaryProgress.message}
              </span>
              <span className="font-bold">
                {Math.round(binaryProgress.percent)}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${Math.min(100, Math.max(2, binaryProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-2xl border border-outline-variant/45 bg-surface-container-low">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-outline-variant/45 text-[11px] uppercase tracking-wider text-on-surface-variant">
                <th className="py-2.5 px-4 font-bold">{t.settings.colName}</th>
                <th className="py-2.5 px-4 font-bold">{t.settings.colStatus}</th>
                <th className="py-2.5 px-4 font-bold">{t.settings.colVersion}</th>
                <th className="py-2.5 px-4 font-bold">{t.settings.colSource}</th>
                <th className="py-2.5 px-4 font-bold text-right">
                  {t.settings.colAction}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/35">
              {binaries.map((bin) => (
                <tr key={bin.name}>
                  <td className="py-3 px-4 font-mono font-bold text-on-surface">
                    {bin.name}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        bin.installed
                          ? "bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)]"
                          : "bg-error-container text-on-error-container"
                      }`}
                    >
                      <Icon
                        name={bin.installed ? "check_circle" : "cancel"}
                        filled
                        size={13}
                      />
                      <span>
                        {bin.installed
                          ? t.settings.statusInstalled
                          : t.settings.statusMissing}
                      </span>
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-on-surface-variant max-w-[180px] truncate">
                    {bin.version || "—"}
                  </td>
                  <td className="py-3 px-4 text-xs text-on-surface-variant">
                    {bin.source === "local"
                      ? t.settings.sourceLocal
                      : bin.source === "system"
                      ? t.settings.sourceSystem
                      : t.settings.sourceMissing}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onInstallBinaries([bin.name])}
                      disabled={installingBinaries}
                      className="h-8 px-3 rounded-full bg-surface-container-highest hover:bg-primary-container hover:text-on-primary-container disabled:opacity-50 text-xs font-semibold transition-colors"
                    >
                      {bin.installed ? t.settings.update : t.settings.install}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Updates Section */}
      <section
        id="updates-section"
        className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Icon name="system_update" filled size={22} className="text-primary mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold">
                  {t.updates.sectionTitle}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-bold font-mono">
                  v{appVersion}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                {t.updates.sectionDesc}
              </p>
              <p className="text-[11px] text-on-surface-variant/90 mt-1">
                {t.updates.lastCheckedLabel}:{" "}
                <span className="font-mono">
                  {updateInfo?.checkedAt
                    ? new Date(updateInfo.checkedAt).toLocaleString()
                    : t.updates.neverChecked}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCheckForUpdates}
            disabled={checkingUpdates || downloadingUpdate}
            className="h-10 px-4 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2 shrink-0"
          >
            <Icon
              name={checkingUpdates ? "hourglass_top" : "refresh"}
              size={18}
            />
            <span>
              {checkingUpdates ? t.updates.checkingBtn : t.updates.checkNowBtn}
            </span>
          </button>
        </div>

        {/* Check on startup toggle */}
        <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/45 cursor-pointer select-none">
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-semibold text-on-surface">
              {t.updates.checkOnStartupLabel}
            </div>
            <div className="text-xs text-on-surface-variant">
              {t.updates.checkOnStartupDesc}
            </div>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="clipo-switch"
            checked={settings.checkUpdatesOnStartup}
            onChange={(e) =>
              onUpdateSettings({
                checkUpdatesOnStartup: e.target.checked,
                startupUpdateChoiceAsked: true,
              })
            }
          />
        </label>

        {/* Update check error */}
        {updateError && !checkingUpdates && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-error-container text-on-error-container text-xs">
            <Icon name="error" filled size={18} className="shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold">{t.updates.errorTitle}</div>
              <div className="break-words opacity-90">{updateError}</div>
            </div>
          </div>
        )}

        {/* Up to date state */}
        {updateInfo && !updateInfo.updateAvailable && !checkingUpdates && !updateError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)] text-xs">
            <Icon name="check_circle" filled size={18} className="shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">{t.updates.upToDateTitle}</div>
              <div className="opacity-90">
                {t.updates.upToDateDesc} (v{updateInfo.latestVersion})
              </div>
            </div>
          </div>
        )}

        {/* Update available card */}
        {updateInfo && updateInfo.updateAvailable && (
          <div className="rounded-2xl bg-surface-container-low border border-primary/40 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Icon name="new_releases" filled size={20} className="text-primary" />
                <span className="text-sm font-bold text-on-surface">
                  {t.updates.availableTitle}:{" "}
                  <span className="font-mono text-primary">
                    v{updateInfo.latestVersion}
                  </span>
                </span>
                {updateInfo.expectedSha256 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)] text-[11px] font-semibold">
                    <Icon name="verified_user" filled size={12} />
                    <span>{t.updates.sha256Badge}</span>
                  </span>
                )}
              </div>
              {updateInfo.assetName && (
                <span className="text-[11px] font-mono text-on-surface-variant">
                  {updateInfo.assetName}
                  {updateInfo.assetSize
                    ? ` (${formatBytes(updateInfo.assetSize)})`
                    : ""}
                </span>
              )}
            </div>

            {updateInfo.releaseNotes.trim() && (
              <div className="rounded-xl bg-surface-container border border-outline-variant/45 p-3 max-h-44 overflow-y-auto text-xs text-on-surface whitespace-pre-wrap leading-relaxed">
                {updateInfo.releaseNotes.trim()}
              </div>
            )}

            {updateInfo.isPortable && (
              <p className="text-xs text-on-surface-variant">
                {t.updates.portableNotice}
              </p>
            )}

            {downloadingUpdate && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span role="status" aria-live="polite" className="font-semibold">
                    {updateProgress?.stage === "verifying"
                      ? t.updates.stageVerifying
                      : updateProgress?.stage === "launching"
                      ? t.updates.stageLaunching
                      : updateProgress?.stage === "completed"
                      ? t.updates.stageCompleted
                      : t.updates.stageDownloading}
                  </span>
                  {updateProgress &&
                    updateProgress.stage === "downloading" &&
                    updateProgress.totalBytes != null &&
                    updateProgress.totalBytes > 0 && (
                      <span className="font-mono font-bold text-primary">
                        {Math.round(updateProgress.percent)}%
                      </span>
                    )}
                </div>
                <progress
                  className="clipo-progress"
                  aria-label={t.updates.stageDownloading}
                  max={100}
                  value={
                    updateProgress?.stage === "verifying" ||
                    updateProgress?.stage === "launching" ||
                    updateProgress?.stage === "completed"
                      ? 100
                      : updateProgress &&
                        updateProgress.stage === "downloading" &&
                        updateProgress.totalBytes != null &&
                        updateProgress.totalBytes > 0
                      ? Math.min(100, Math.max(0, updateProgress.percent))
                      : undefined
                  }
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-0.5">
              {!updateInfo.isPortable &&
              updateInfo.assetUrl &&
              (updateInfo.assetKind === "nsis" ||
                updateInfo.assetKind === "msi") ? (
                <button
                  type="button"
                  disabled={downloadingUpdate}
                  onClick={() => onDownloadAndInstallUpdate(updateInfo)}
                  className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <Icon
                    name={downloadingUpdate ? "hourglass_top" : "download"}
                    size={16}
                  />
                  <span>{t.updates.downloadAndInstallBtn}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => onOpenReleasePage(updateInfo.releaseUrl)}
                className="h-9 px-4 rounded-full bg-surface-container-highest hover:bg-primary-container hover:text-on-primary-container text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Icon name="open_in_new" size={16} />
                <span>{t.updates.viewOnGithubBtn}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* About Clipo */}
      <section className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 flex flex-col sm:flex-row items-start gap-4">
        <ClipoLogo size={54} className="shrink-0" />
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-on-surface">{t.appName}</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold font-mono">
              v{appVersion}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant text-xs font-semibold">
              GPL-3.0
            </span>
          </div>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t.settings.aboutDesc}
          </p>
          <p className="text-xs text-on-surface-variant">
            <strong className="text-on-surface">
              {t.settings.inspirationLabel}:
            </strong>{" "}
            {t.settings.inspirationText}
          </p>
        </div>
      </section>
    </div>
  );
}
