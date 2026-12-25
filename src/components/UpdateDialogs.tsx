import type { UpdateDownloadProgressEvent, UpdateInfo } from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { formatBytes } from "../utils/format";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

interface StartupUpdateChoiceDialogProps {
  open: boolean;
  t: Translations;
  onAccept: () => void;
  onDecline: () => void;
}

export function StartupUpdateChoiceDialog({
  open,
  t,
  onAccept,
  onDecline,
}: StartupUpdateChoiceDialogProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onDecline}
      ariaLabelledBy="startup-update-choice-title"
      panelClassName="rounded-[28px] bg-surface-container-high border border-outline-variant/60 shadow-2xl overflow-hidden"
    >
      <div className="p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
            <Icon name="system_update" filled size={24} />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h1
              id="startup-update-choice-title"
              className="text-lg font-bold text-on-surface leading-snug"
            >
              {t.updates.startupPromptTitle}
            </h1>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {t.updates.startupPromptDesc}
            </p>
            <p className="text-xs text-on-surface-variant/90">
              {t.updates.startupPromptHint}
            </p>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onDecline}
            className="h-10 px-4 rounded-full bg-surface-container-highest hover:bg-surface-container text-on-surface text-xs sm:text-sm font-semibold border border-outline-variant/60 transition-colors"
          >
            {t.updates.startupPromptNo}
          </button>
          <button
            type="button"
            autoFocus
            onClick={onAccept}
            className="h-10 px-5 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold hover:brightness-105 transition-all inline-flex items-center justify-center gap-1.5"
          >
            <Icon name="check" size={18} />
            <span>{t.updates.startupPromptYes}</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

interface UpdateAvailableDialogProps {
  open: boolean;
  info: UpdateInfo | null;
  downloading: boolean;
  progress: UpdateDownloadProgressEvent | null;
  error: string | null;
  t: Translations;
  onClose: () => void;
  onDownloadAndInstall: (info: UpdateInfo) => void;
  onOpenReleasePage: (url: string) => void;
  onDisableStartupCheck: () => void;
}

function getStageLabel(
  progress: UpdateDownloadProgressEvent | null,
  t: Translations
): string {
  if (!progress) return t.updates.stageDownloading;
  switch (progress.stage) {
    case "verifying":
      return t.updates.stageVerifying;
    case "launching":
      return t.updates.stageLaunching;
    case "completed":
      return t.updates.stageCompleted;
    case "failed":
      return progress.message || t.updates.stageFailed;
    default:
      return t.updates.stageDownloading;
  }
}

export function UpdateAvailableDialog({
  open,
  info,
  downloading,
  progress,
  error,
  t,
  onClose,
  onDownloadAndInstall,
  onOpenReleasePage,
  onDisableStartupCheck,
}: UpdateAvailableDialogProps) {
  if (!info) return null;

  const canDirectDownload =
    !info.isPortable &&
    Boolean(info.assetUrl) &&
    (info.assetKind === "nsis" || info.assetKind === "msi");

  const hasDeterminateProgress =
    progress &&
    progress.stage === "downloading" &&
    progress.totalBytes != null &&
    progress.totalBytes > 0;

  return (
    <ModalDialog
      open={open}
      onClose={downloading ? () => {} : onClose}
      ariaLabelledBy="update-available-title"
      panelClassName="rounded-[28px] bg-surface-container-high border border-outline-variant/60 shadow-2xl overflow-hidden"
    >
      <div className="p-6 space-y-4 max-h-[82dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Icon name="new_releases" filled size={24} />
            </div>
            <div className="min-w-0 space-y-1">
              <h1
                id="update-available-title"
                className="text-lg font-bold text-on-surface"
              >
                {t.updates.availableTitle}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-surface-container-highest font-mono font-semibold text-on-surface-variant">
                  v{info.currentVersion}
                </span>
                <Icon name="arrow_forward" size={14} className="text-on-surface-variant" />
                <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary font-mono font-bold">
                  v{info.latestVersion}
                </span>
                {info.expectedSha256 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)] font-semibold">
                    <Icon name="verified_user" filled size={12} />
                    <span>{t.updates.sha256Badge}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {!downloading && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="w-9 h-9 rounded-full hover:bg-surface-container-highest flex items-center justify-center text-on-surface-variant shrink-0"
            >
              <Icon name="close" size={20} />
            </button>
          )}
        </div>

        {(info.assetName || info.publishedAt) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant">
            {info.assetName && (
              <span className="font-mono">
                {info.assetName}
                {info.assetSize ? ` (${formatBytes(info.assetSize)})` : ""}
              </span>
            )}
            {info.publishedAt && (
              <span>
                {t.updates.publishedLabel}:{" "}
                {new Date(info.publishedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
            {t.updates.releaseNotesLabel}
          </div>
          <div className="rounded-2xl bg-surface-container-low border border-outline-variant/50 p-3.5 max-h-56 overflow-y-auto text-xs text-on-surface whitespace-pre-wrap leading-relaxed font-sans">
            {info.releaseNotes.trim() || t.updates.noReleaseNotes}
          </div>
        </div>

        {info.isPortable && (
          <div className="flex items-start gap-2 p-3 rounded-2xl bg-tertiary-container text-on-tertiary-container text-xs">
            <Icon name="info" size={16} className="shrink-0 mt-0.5" />
            <span>{t.updates.portableNotice}</span>
          </div>
        )}

        {downloading && (
          <div className="rounded-2xl bg-surface-container-low border border-outline-variant/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span role="status" aria-live="polite" className="font-semibold text-on-surface">
                {getStageLabel(progress, t)}
              </span>
              {hasDeterminateProgress && (
                <span className="font-mono font-bold text-primary">
                  {Math.round(progress.percent)}%
                </span>
              )}
            </div>
            <progress
              className="clipo-progress"
              aria-label={t.updates.stageDownloading}
              max={100}
              value={
                progress?.stage === "verifying" ||
                progress?.stage === "launching" ||
                progress?.stage === "completed"
                  ? 100
                  : hasDeterminateProgress
                  ? Math.min(100, Math.max(0, progress.percent))
                  : undefined
              }
            />
            {progress && progress.downloadedBytes > 0 && (
              <div className="text-[11px] font-mono text-on-surface-variant text-right">
                {formatBytes(progress.downloadedBytes)}
                {progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)}` : ""}
              </div>
            )}
          </div>
        )}

        {error && !downloading && (
          <div className="flex items-start gap-2 p-3 rounded-2xl bg-error-container text-on-error-container text-xs">
            <Icon name="error" filled size={16} className="shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            disabled={downloading}
            onClick={onDisableStartupCheck}
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface disabled:opacity-50 text-left sm:text-center px-2 py-1"
          >
            {t.updates.disableStartupBtn}
          </button>

          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={onClose}
              className="h-10 px-4 rounded-full bg-surface-container-highest hover:bg-surface-container disabled:opacity-50 text-on-surface text-xs sm:text-sm font-semibold border border-outline-variant/60 transition-colors"
            >
              {t.updates.laterBtn}
            </button>

            {canDirectDownload ? (
              <button
                type="button"
                disabled={downloading}
                onClick={() => onDownloadAndInstall(info)}
                className="h-10 px-5 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold disabled:opacity-60 hover:brightness-105 transition-all inline-flex items-center justify-center gap-1.5"
              >
                <Icon name={downloading ? "hourglass_top" : "download"} size={18} />
                <span>{t.updates.downloadAndInstallBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenReleasePage(info.releaseUrl)}
                className="h-10 px-5 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold hover:brightness-105 transition-all inline-flex items-center justify-center gap-1.5"
              >
                <Icon name="open_in_new" size={18} />
                <span>{t.updates.openReleasePageBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
