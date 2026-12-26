import { useEffect, useMemo, useState } from "react";
import type { QueueItem, QueuePhase, QueueStatus } from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { formatBytes } from "../utils/format";
import { Icon } from "./Icon";

function isPostProcessingPhase(phase: QueuePhase | null | undefined): boolean {
  return (
    phase === "muxing" ||
    phase === "converting_audio" ||
    phase === "embedding"
  );
}

function getPostProcessingBadge(
  phase: QueuePhase | null | undefined,
  t: Translations
): { label: string; className: string; icon: string } | null {
  switch (phase) {
    case "muxing":
      return {
        label: t.queue.phaseMuxing,
        className: "bg-tertiary-container text-on-tertiary-container",
        icon: "merge",
      };
    case "converting_audio":
      return {
        label: t.queue.phaseConvertingAudio,
        className: "bg-tertiary-container text-on-tertiary-container",
        icon: "graphic_eq",
      };
    case "embedding":
      return {
        label: t.queue.phaseEmbedding,
        className: "bg-tertiary-container text-on-tertiary-container",
        icon: "label",
      };
    default:
      return null;
  }
}

function formatElapsed(startIso: string | null | undefined, nowMs: number): string {
  if (!startIso) return "0:00";
  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) return "0:00";
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

type QueueFilter = "all" | "active" | "paused" | "completed" | "failed";

interface QueueViewProps {
  items: QueueItem[];
  maxConcurrent: number;
  t: Translations;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenFolder: (path: string) => void;
  onClearFinished: () => void;
  onGoHome: () => void;
}

function getStatusBadge(
  status: QueueStatus,
  t: Translations
): { label: string; className: string; icon: string } {
  switch (status) {
    case "running":
      return {
        label: t.queue.labelRunning,
        className: "bg-primary-container text-on-primary-container",
        icon: "downloading",
      };
    case "queued":
      return {
        label: t.queue.labelQueued,
        className: "bg-secondary-container text-on-secondary-container",
        icon: "schedule",
      };
    case "paused":
      return {
        label: t.queue.labelPaused,
        className: "bg-tertiary-container text-on-tertiary-container",
        icon: "pause_circle",
      };
    case "completed":
      return {
        label: t.queue.labelCompleted,
        className: "bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)]",
        icon: "check_circle",
      };
    case "failed":
      return {
        label: t.queue.labelFailed,
        className: "bg-error-container text-on-error-container",
        icon: "error",
      };
    case "cancelled":
    default:
      return {
        label: t.queue.labelCancelled,
        className: "bg-surface-container-highest text-on-surface-variant",
        icon: "cancel",
      };
  }
}

export function QueueView({
  items,
  maxConcurrent,
  t,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onOpenFolder,
  onClearFinished,
  onGoHome,
}: QueueViewProps) {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasPostProcessing = useMemo(
    () =>
      items.some(
        (item) => item.status === "running" && isPostProcessingPhase(item.phase)
      ),
    [items]
  );

  useEffect(() => {
    if (!hasPostProcessing) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasPostProcessing]);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let completed = 0;
    let failed = 0;
    for (const item of items) {
      if (item.status === "running" || item.status === "queued") active += 1;
      else if (item.status === "paused") paused += 1;
      else if (item.status === "completed") completed += 1;
      else if (item.status === "failed" || item.status === "cancelled") failed += 1;
    }
    return { all: items.length, active, paused, completed, failed };
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filter === "all") return true;
      if (filter === "active") return item.status === "running" || item.status === "queued";
      if (filter === "paused") return item.status === "paused";
      if (filter === "completed") return item.status === "completed";
      return item.status === "failed" || item.status === "cancelled";
    });
  }, [items, filter]);

  const hasFinished = counts.completed > 0 || counts.failed > 0;

  const chips: Array<{ id: QueueFilter; label: string; count: number }> = [
    { id: "all", label: t.queue.statusAll, count: counts.all },
    { id: "active", label: t.queue.statusActive, count: counts.active },
    { id: "paused", label: t.queue.statusPaused, count: counts.paused },
    { id: "completed", label: t.queue.statusCompleted, count: counts.completed },
    { id: "failed", label: t.queue.statusFailed, count: counts.failed },
  ];

  const toggleLog = (id: string) => {
    setExpandedLogs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {chips.map((c) => {
            const active = filter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilter(c.id)}
                className={`h-8 px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold border whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? "bg-secondary-container text-on-secondary-container border-primary/35"
                    : "bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-high hover:text-on-surface"
                }`}
              >
                <span>{c.label}</span>
                <span className="opacity-70 font-mono text-[11px]">{c.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface-container-high text-xs font-semibold text-on-surface-variant border border-outline-variant/50">
            <Icon name="speed" size={15} className="text-primary" />
            <span>
              {t.queue.concurrency}: {maxConcurrent}
            </span>
          </span>
          {hasFinished && (
            <button
              type="button"
              onClick={onClearFinished}
              className="h-8 px-3.5 rounded-full bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold text-on-surface border border-outline-variant/50 inline-flex items-center gap-1.5 transition-colors"
            >
              <Icon name="clear_all" size={16} />
              <span>{t.queue.clearFinished}</span>
            </button>
          )}
        </div>
      </div>

      {/* Queue List */}
      {filtered.length === 0 ? (
        items.length === 0 ? (
          <section className="rounded-[28px] bg-surface-container-low border border-outline-variant/45 px-6 py-14 text-center flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-[22px] bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <Icon name="downloading" size={32} />
            </div>
            <h2 className="text-lg font-bold text-on-surface">{t.queue.emptyTitle}</h2>
            <p className="text-sm text-on-surface-variant max-w-sm">{t.queue.emptyDesc}</p>
            <button
              type="button"
              onClick={onGoHome}
              className="mt-2 h-10 px-5 rounded-full bg-primary text-on-primary text-sm font-bold inline-flex items-center gap-2 hover:brightness-105 transition-all"
            >
              <Icon name="home" size={18} />
              <span>{t.queue.goHome}</span>
            </button>
          </section>
        ) : (
          <section className="rounded-[28px] bg-surface-container-low border border-outline-variant/45 px-6 py-14 text-center flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-[22px] bg-surface-container-highest text-on-surface-variant flex items-center justify-center">
              <Icon name="filter_list_off" size={32} />
            </div>
            <h2 className="text-lg font-bold text-on-surface">
              {t.queue.filterEmptyTitle}
            </h2>
            <p className="text-sm text-on-surface-variant max-w-sm">
              {t.queue.filterEmptyDesc}
            </p>
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="mt-2 h-10 px-5 rounded-full bg-secondary-container text-on-secondary-container text-sm font-bold inline-flex items-center gap-2 hover:brightness-95 transition-all"
            >
              <Icon name="clear_all" size={18} />
              <span>{t.queue.showAllFilter}</span>
            </button>
          </section>
        )
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const postBadge =
              item.status === "running"
                ? getPostProcessingBadge(item.phase, t)
                : null;
            const isPostProcessing = Boolean(postBadge);
            const badge = postBadge ?? getStatusBadge(item.status, t);
            const elapsedText = isPostProcessing
              ? formatElapsed(item.phaseStartedAt || item.updatedAt, nowMs)
              : "";
            const rawPercent = item.percent || 0;
            const pct =
              item.status === "completed"
                ? 100
                : item.status === "failed"
                ? item.downloadedBytes <= 0 || rawPercent >= 100
                  ? 0
                  : Math.min(99.0, Math.max(0, rawPercent))
                : Math.min(99.9, Math.max(0, rawPercent));
            const isFailedFullCollision =
              item.status === "failed" &&
              item.totalBytes != null &&
              item.downloadedBytes >= item.totalBytes;
            const showFailedZeroBytes =
              isFailedFullCollision &&
              rawPercent >= 100 &&
              item.downloadedBytes > 0;
            const bytesLabel = showFailedZeroBytes
              ? formatBytes(0)
              : `${formatBytes(item.downloadedBytes)}${
                  item.totalBytes && !isFailedFullCollision
                    ? ` / ${formatBytes(item.totalBytes)}`
                    : ""
                }`;
            const logOpen = Boolean(expandedLogs[item.id]);
            const modeIcon =
              item.mode === "audio"
                ? "music_note"
                : item.mode === "command"
                ? "terminal"
                : "videocam";

            return (
              <article
                key={item.id}
                className={`rounded-[20px] bg-surface-container overflow-hidden flex flex-col shadow-sm border transition-colors ${
                  item.status === "running"
                    ? "border-primary/50 bg-primary-container/20"
                    : "border-outline-variant/55"
                }`}
              >
                <div className="p-4 flex gap-3.5 items-start">
                  {/* Thumbnail */}
                  <div className="relative w-28 sm:w-32 shrink-0 rounded-2xl overflow-hidden bg-surface-container-highest">
                    {item.thumbnail ? (
                      <img src={item.thumbnail} alt="" className="media-thumb" />
                    ) : (
                      <div className="media-thumb flex items-center justify-center text-on-surface-variant">
                        <Icon name={modeIcon} size={26} />
                      </div>
                    )}
                    <span className="absolute left-1.5 top-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center backdrop-blur-sm">
                      <Icon name={modeIcon} size={13} />
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-on-surface line-clamp-2 leading-snug">
                        {item.title}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${badge.className}`}
                      >
                        <Icon name={badge.icon} filled size={13} />
                        <span>{badge.label}</span>
                      </span>
                    </div>
                    {item.author && (
                      <p className="text-xs text-on-surface-variant truncate">
                        {item.author}
                      </p>
                    )}

                    {/* Progress Stats */}
                    <div className="pt-1 space-y-1.5">
                      {isPostProcessing ? (
                        <div
                          className="w-full h-2 rounded-full bg-surface-container-highest clipo-indeterminate-bar"
                          role="progressbar"
                          aria-label={item.title}
                        />
                      ) : item.status === "running" && pct <= 0 ? (
                        <div
                          className="w-full h-2 rounded-full bg-surface-container-highest clipo-indeterminate-bar"
                          role="progressbar"
                          aria-label={item.title}
                        />
                      ) : (
                        <div
                          className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(pct)}
                          aria-label={item.title}
                        >
                          <div
                            className={`h-full rounded-full transition-[width] duration-200 ${
                              item.status === "failed"
                                ? "bg-error"
                                : item.status === "completed"
                                ? "bg-primary"
                                : item.status === "paused"
                                ? "bg-tertiary"
                                : "bg-primary"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono text-on-surface-variant">
                        <span className="font-bold text-on-surface">
                          {isPostProcessing && postBadge
                            ? `${postBadge.label} • ${elapsedText}`
                            : `${pct.toFixed(1)}%`}
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          <span>{bytesLabel}</span>
                          {item.speed && !isPostProcessing && <span>• {item.speed}</span>}
                          {item.eta && !isPostProcessing && (
                            <span>
                              • {t.queue.eta} {item.eta}
                            </span>
                          )}
                        </span>
                      </div>
                      {item.status === "running" && item.logTail.length > 0 && !logOpen && (
                        <p
                          className="text-[11px] font-mono text-on-surface-variant/85 truncate"
                          title={item.logTail[item.logTail.length - 1]}
                        >
                          {item.logTail[item.logTail.length - 1]}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Error Message */}
                {item.errorMessage && (
                  <div className="mx-4 mb-3 px-3 py-2 rounded-xl bg-error-container text-on-error-container text-xs font-mono break-words">
                    {item.errorMessage}
                  </div>
                )}

                {/* Action Bar */}
                <div className="px-4 py-2.5 bg-surface-container-low/80 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleLog(item.id)}
                    className="h-8 px-2.5 rounded-full text-xs font-semibold text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface inline-flex items-center gap-1 transition-colors"
                  >
                    <Icon name="terminal" size={15} />
                    <span>{logOpen ? t.queue.hideLog : t.queue.showLog}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {(item.status === "running" || item.status === "queued") && (
                      <button
                        type="button"
                        onClick={() => onPause(item.id)}
                        className="h-8 px-3 rounded-[14px] bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                        title={t.queue.pause}
                      >
                        <Icon name="pause" size={16} />
                        <span className="hidden sm:inline">{t.queue.pause}</span>
                      </button>
                    )}

                    {item.status === "paused" && (
                      <button
                        type="button"
                        onClick={() => onResume(item.id)}
                        className="h-8 px-3 rounded-[14px] bg-primary-container text-on-primary-container hover:brightness-95 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        title={t.queue.resume}
                      >
                        <Icon name="play_arrow" filled size={16} />
                        <span className="hidden sm:inline">{t.queue.resume}</span>
                      </button>
                    )}

                    {(item.status === "running" ||
                      item.status === "queued" ||
                      item.status === "paused") && (
                      <button
                        type="button"
                        onClick={() => onCancel(item.id)}
                        className="w-8 h-8 rounded-[14px] flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                        title={t.common.cancel}
                        aria-label={t.common.cancel}
                      >
                        <Icon name="stop" size={18} />
                      </button>
                    )}

                    {(item.status === "failed" || item.status === "cancelled") && (
                      <button
                        type="button"
                        onClick={() => onRetry(item.id)}
                        className="h-8 px-3 rounded-full bg-secondary-container text-on-secondary-container hover:brightness-95 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        title={t.common.retry}
                      >
                        <Icon name="refresh" size={16} />
                        <span>{t.common.retry}</span>
                      </button>
                    )}

                    {item.status === "completed" && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenFolder(item.outputPath || item.outputDir)
                        }
                        className="h-8 px-3 rounded-full bg-primary-container text-on-primary-container hover:brightness-95 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        title={t.common.openFolder}
                      >
                        <Icon name="folder_open" size={16} />
                        <span className="hidden sm:inline">{t.common.openFolder}</span>
                      </button>
                    )}

                    {(item.status === "completed" ||
                      item.status === "failed" ||
                      item.status === "cancelled") && (
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface transition-colors"
                        title={t.common.remove}
                        aria-label={t.common.remove}
                      >
                        <Icon name="delete" size={18} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible live yt-dlp log tail */}
                {logOpen && (
                  <pre className="m-0 px-4 py-3 bg-surface-container-lowest border-t border-outline-variant/40 text-[11px] font-mono text-on-surface-variant leading-relaxed max-h-44 overflow-y-auto whitespace-pre-wrap break-all">
                    {item.logTail.length > 0
                      ? item.logTail.join("\n")
                      : t.queue.noLogsYet}
                  </pre>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
