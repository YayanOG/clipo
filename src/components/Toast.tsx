import { Icon } from "./Icon";

export type ToastTone = "info" | "success" | "error";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
  closeLabel?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
  closeLabel,
}: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed z-50 left-4 right-4 bottom-24 sm:left-auto sm:right-6 sm:bottom-6 sm:w-auto sm:max-w-md flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const iconName =
          toast.tone === "success"
            ? "check_circle"
            : toast.tone === "error"
            ? "error"
            : "info";
        const toneClasses =
          toast.tone === "error"
            ? "bg-error-container text-on-error-container border border-error/25"
            : "bg-inverse-surface text-inverse-on-surface border border-white/10";
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl shadow-lg text-sm font-medium transition-all ${toneClasses}`}
          >
            <Icon name={iconName} filled size={20} />
            <span className="flex-1 leading-snug break-words">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="opacity-75 hover:opacity-100 rounded-full p-1 transition-opacity"
              aria-label={closeLabel ?? "Dismiss notification"}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
