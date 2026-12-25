import { useId, useMemo, useState } from "react";
import type { AppLanguage, DownloadMode, HistoryItem } from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { formatBytes, formatDuration, formatRelativeTime } from "../utils/format";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

type HistoryModeFilter = "all" | DownloadMode;

interface HistoryViewProps {
  items: HistoryItem[];
  language: AppLanguage;
  t: Translations;
  onOpenFile: (path: string) => void;
  onRevealFile: (path: string) => void;
  onRedownload: (url: string) => void;
  onDeleteItem: (id: string, deleteFile: boolean) => Promise<void>;
  onClearHistory: () => Promise<void>;
}

export function HistoryView({
  items,
  language,
  t,
  onOpenFile,
  onRevealFile,
  onRedownload,
  onDeleteItem,
  onClearHistory,
}: HistoryViewProps) {
  const deleteTitleId = useId();
  const clearTitleId = useId();
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<HistoryModeFilter>("all");
  const [pendingDelete, setPendingDelete] = useState<HistoryItem | null>(null);
  const [deleteFileFromDisk, setDeleteFileFromDisk] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (modeFilter !== "all" && item.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.author && item.author.toLowerCase().includes(q)) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [items, search, modeFilter]);

  const modeChips: Array<{ id: HistoryModeFilter; label: string; icon: string }> = [
    { id: "all", label: t.common.all, icon: "apps" },
    { id: "video", label: t.common.video, icon: "videocam" },
    { id: "audio", label: t.common.audio, icon: "music_note" },
    { id: "command", label: t.common.command, icon: "terminal" },
  ];

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    await onDeleteItem(pendingDelete.id, deleteFileFromDisk);
    setPendingDelete(null);
    setDeleteFileFromDisk(false);
  };

  const handleConfirmClear = async () => {
    await onClearHistory();
    setClearDialogOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Search + Mode Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 h-11 px-4 rounded-full bg-surface-container-high border border-outline-variant/60 focus-within:border-primary flex-1 max-w-md transition-colors">
          <Icon name="search" size={19} className="text-on-surface-variant shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.history.searchPlaceholder}
            className="flex-1 min-w-0 bg-transparent border-0 text-sm text-on-surface placeholder:text-on-surface-variant/75 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-on-surface-variant hover:text-on-surface"
              aria-label={t.common.clear}
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {modeChips.map((chip) => {
            const active = modeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setModeFilter(chip.id)}
                className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold border whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? "bg-secondary-container text-on-secondary-container border-primary/35"
                    : "bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-high hover:text-on-surface"
                }`}
              >
                <Icon name={chip.icon} filled={active} size={15} />
                <span>{chip.label}</span>
              </button>
            );
          })}

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setClearDialogOpen(true)}
              className="h-8 px-3 rounded-full bg-surface-container-high hover:bg-error-container hover:text-on-error-container text-xs font-semibold border border-outline-variant/50 inline-flex items-center gap-1 whitespace-nowrap transition-colors shrink-0"
            >
              <Icon name="delete_sweep" size={16} />
              <span>{t.history.clearAll}</span>
            </button>
          )}
        </div>
      </div>

      {/* History Grid */}
      {filtered.length === 0 ? (
        <section className="rounded-[28px] bg-surface-container-low border border-outline-variant/45 px-6 py-14 text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-[22px] bg-surface-container-highest text-on-surface-variant flex items-center justify-center">
            <Icon name="history" size={32} />
          </div>
          <h2 className="text-lg font-bold text-on-surface">{t.history.emptyTitle}</h2>
          <p className="text-sm text-on-surface-variant max-w-sm">
            {t.history.emptyDesc}
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const modeIcon =
              item.mode === "audio"
                ? "music_note"
                : item.mode === "command"
                ? "terminal"
                : "videocam";
            return (
              <article
                key={item.id}
                className="rounded-[20px] bg-surface-container border border-outline-variant/50 overflow-hidden flex flex-col hover:border-primary/40 hover:shadow-md transition-all"
              >
                <div className="relative bg-surface-container-highest">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="media-thumb"
                      loading="lazy"
                    />
                  ) : (
                    <div className="media-thumb flex items-center justify-center text-on-surface-variant">
                      <Icon name={modeIcon} size={36} />
                    </div>
                  )}
                  <div className="absolute left-2 top-2 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/75 text-white text-[11px] font-bold uppercase backdrop-blur-sm">
                      <Icon name={modeIcon} size={13} />
                      <span>{item.container || item.mode}</span>
                    </span>
                    {!item.fileExists && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-error-container text-on-error-container text-[10px] font-bold">
                        <Icon name="warning" size={12} />
                        <span>{t.history.missingFile}</span>
                      </span>
                    )}
                  </div>
                  {item.duration != null && (
                    <span className="absolute right-2 bottom-2 px-2 py-0.5 rounded-md bg-black/80 text-white text-[11px] font-mono font-semibold">
                      {formatDuration(item.duration)}
                    </span>
                  )}
                </div>

                <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-on-surface line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-on-surface-variant">
                      {item.author && <span className="truncate max-w-[160px]">{item.author}</span>}
                      <span>• {formatBytes(item.fileSize)}</span>
                      <span>• {formatRelativeTime(item.completedAt, language)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-outline-variant/35">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenFile(item.filePath)}
                        disabled={!item.fileExists}
                        className="h-8 px-3 rounded-full bg-primary-container text-on-primary-container disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1 hover:brightness-95 transition-all"
                        title={t.common.openFile}
                      >
                        <Icon name="play_arrow" filled size={16} />
                        <span>{t.common.openFile}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRevealFile(item.filePath)}
                        disabled={!item.fileExists}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest disabled:opacity-40 transition-colors"
                        title={t.common.revealInExplorer}
                        aria-label={t.common.revealInExplorer}
                      >
                        <Icon name="folder_open" size={18} />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRedownload(item.url)}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-secondary-container hover:text-on-secondary-container transition-colors"
                        title={t.history.redownload}
                        aria-label={t.history.redownload}
                      >
                        <Icon name="refresh" size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingDelete(item);
                          setDeleteFileFromDisk(false);
                        }}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                        title={t.common.delete}
                        aria-label={t.common.delete}
                      >
                        <Icon name="delete" size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ModalDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        ariaLabelledBy={deleteTitleId}
        variant="modal"
        panelClassName="bg-surface-container-high text-on-surface rounded-[28px] shadow-2xl border border-outline-variant/60 p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-error-container text-on-error-container flex items-center justify-center shrink-0">
            <Icon name="delete" size={20} />
          </div>
          <div className="min-w-0">
            <h3 id={deleteTitleId} className="text-lg font-bold">
              {t.history.deleteTitle}
            </h3>
            <p className="text-sm text-on-surface-variant mt-1">
              {t.history.deleteDesc}
            </p>
            {pendingDelete && (
              <p className="text-xs font-semibold text-on-surface mt-2 truncate">
                {pendingDelete.title}
              </p>
            )}
          </div>
        </div>

        {pendingDelete?.fileExists && (
          <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-surface-container border border-outline-variant/50 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={deleteFileFromDisk}
              onChange={(e) => setDeleteFileFromDisk(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span>{t.history.deleteAlsoFile}</span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setPendingDelete(null)}
            className="h-10 px-4 rounded-full text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest transition-colors"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            className="h-10 px-5 rounded-full bg-error text-on-error text-sm font-bold hover:brightness-105 transition-all"
          >
            {t.common.delete}
          </button>
        </div>
      </ModalDialog>

      {/* Clear All Confirmation Dialog */}
      <ModalDialog
        open={clearDialogOpen}
        onClose={() => setClearDialogOpen(false)}
        ariaLabelledBy={clearTitleId}
        variant="modal"
        panelClassName="bg-surface-container-high text-on-surface rounded-[28px] shadow-2xl border border-outline-variant/60 p-6 space-y-4"
      >
        <h3 id={clearTitleId} className="text-lg font-bold">
          {t.history.clearAll}
        </h3>
        <p className="text-sm text-on-surface-variant">{t.history.clearAllConfirm}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setClearDialogOpen(false)}
            className="h-10 px-4 rounded-full text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleConfirmClear}
            className="h-10 px-5 rounded-full bg-error text-on-error text-sm font-bold"
          >
            {t.common.clear}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
