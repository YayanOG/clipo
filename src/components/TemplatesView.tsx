import { useId, useState } from "react";
import type { CommandTemplate, CommandTemplateInput } from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

interface TemplatesViewProps {
  templates: CommandTemplate[];
  t: Translations;
  onSaveTemplate: (input: CommandTemplateInput) => Promise<void>;
  onDeleteTemplate: (id: number) => Promise<void>;
  onNotifyCopy: () => void;
}

export function TemplatesView({
  templates,
  t,
  onSaveTemplate,
  onDeleteTemplate,
  onNotifyCopy,
}: TemplatesViewProps) {
  const editorTitleId = useId();
  const deleteTitleId = useId();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [shortcutName, setShortcutName] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [useAsExtraArgs, setUseAsExtraArgs] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CommandTemplate | null>(null);

  const openCreate = () => {
    setEditingId(null);
    setName("");
    setShortcutName("");
    setDescription("");
    setContent("");
    setUseAsExtraArgs(true);
    setEditorOpen(true);
  };

  const openEdit = (tpl: CommandTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setShortcutName(tpl.shortcutName || "");
    setDescription(tpl.description || "");
    setContent(tpl.content);
    setUseAsExtraArgs(tpl.useAsExtraArgs);
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !content.trim() || saving) return;
    setSaving(true);
    try {
      await onSaveTemplate({
        id: editingId,
        name: name.trim(),
        content: content.trim(),
        description: description.trim() || null,
        useAsExtraArgs,
        shortcutName: shortcutName.trim() || null,
      });
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotifyCopy();
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    await onDeleteTemplate(pendingDelete.id);
    setPendingDelete(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-on-surface-variant">{t.templates.subtitle}</p>
        <button
          type="button"
          onClick={openCreate}
          className="h-10 px-5 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:brightness-105 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Icon name="add" size={20} />
          <span>{t.templates.newTemplate}</span>
        </button>
      </div>

      {/* Templates Grid */}
      {templates.length === 0 ? (
        <section className="rounded-[28px] bg-surface-container-low border border-outline-variant/45 px-6 py-14 text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-[22px] bg-tertiary-container text-on-tertiary-container flex items-center justify-center">
            <Icon name="terminal" size={32} />
          </div>
          <h2 className="text-lg font-bold text-on-surface">{t.templates.emptyTitle}</h2>
          <p className="text-sm text-on-surface-variant max-w-sm">
            {t.templates.emptyDesc}
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-2 h-10 px-5 rounded-full bg-primary-container text-on-primary-container text-sm font-bold inline-flex items-center gap-2"
          >
            <Icon name="add" size={18} />
            <span>{t.templates.newTemplate}</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-[24px] bg-surface-container border border-outline-variant/55 p-4 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-on-surface truncate">
                        {tpl.name}
                      </h3>
                      {tpl.shortcutName && (
                        <span className="px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[10px] font-bold uppercase">
                          {tpl.shortcutName}
                        </span>
                      )}
                    </div>
                    {tpl.description && (
                      <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">
                        {tpl.description}
                      </p>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-surface-container-highest text-[10px] font-semibold text-on-surface-variant shrink-0">
                    {tpl.useAsExtraArgs
                      ? t.templates.modeExtraArgs
                      : t.templates.modeFullCommand}
                  </span>
                </div>

                <pre className="m-0 p-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-mono text-on-surface whitespace-pre-wrap break-all max-h-28 overflow-y-auto">
                  {tpl.content}
                </pre>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/35">
                <button
                  type="button"
                  onClick={() => handleCopy(tpl.content)}
                  className="h-8 px-3 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold inline-flex items-center gap-1.5 hover:brightness-95 transition-all"
                >
                  <Icon name="content_copy" size={15} />
                  <span>{t.common.copy}</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(tpl)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface transition-colors"
                    title={t.common.edit}
                    aria-label={t.common.edit}
                  >
                    <Icon name="edit" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(tpl)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                    title={t.common.delete}
                    aria-label={t.common.delete}
                  >
                    <Icon name="delete" size={18} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Template Modal */}
      <ModalDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        ariaLabelledBy={editorTitleId}
        variant="modal"
        panelClassName="bg-surface-container-high text-on-surface rounded-[28px] shadow-2xl border border-outline-variant/60 p-6"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 id={editorTitleId} className="text-lg font-bold">
              {editingId ? t.templates.editTemplate : t.templates.newTemplate}
            </h3>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-highest"
              aria-label={t.common.close}
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
            <label className="block">
              <span className="block text-xs font-semibold text-on-surface-variant mb-1">
                {t.templates.nameLabel}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.templates.namePlaceholder}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-on-surface-variant mb-1">
                {t.templates.shortcutLabel}
              </span>
              <input
                type="text"
                value={shortcutName}
                onChange={(e) => setShortcutName(e.target.value)}
                placeholder={t.templates.shortcutPlaceholder}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="block text-xs font-semibold text-on-surface-variant mb-1">
              {t.templates.descLabel} ({t.common.optional})
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.templates.descPlaceholder}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm focus:border-primary focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-on-surface-variant mb-1">
              {t.templates.contentLabel}
            </span>
            <textarea
              required
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t.templates.contentPlaceholder}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-mono focus:border-primary focus:outline-none resize-none"
            />
          </label>

          <label className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container border border-outline-variant/45 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useAsExtraArgs}
              onChange={(e) => setUseAsExtraArgs(e.target.checked)}
              className="w-4 h-4 rounded mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold">{t.templates.extraArgsLabel}</div>
              <div className="text-xs text-on-surface-variant">
                {t.templates.extraArgsDesc}
              </div>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="h-10 px-4 rounded-full text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim() || !content.trim()}
              className="h-10 px-5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        ariaLabelledBy={deleteTitleId}
        variant="modal"
        panelClassName="bg-surface-container-high text-on-surface rounded-[28px] shadow-2xl border border-outline-variant/60 p-6 space-y-4"
      >
        <h3 id={deleteTitleId} className="text-lg font-bold">
          {t.templates.deleteTitle}
        </h3>
        <p className="text-sm text-on-surface-variant">
          {t.templates.deleteDesc}{" "}
          {pendingDelete && (
            <strong className="text-on-surface">{pendingDelete.name}</strong>
          )}
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setPendingDelete(null)}
            className="h-10 px-4 rounded-full text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            className="h-10 px-5 rounded-full bg-error text-on-error text-sm font-bold"
          >
            {t.common.delete}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
