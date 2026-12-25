import { useEffect, useRef, type ReactNode } from "react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  variant?: "modal" | "sheet";
  panelClassName?: string;
  children: ReactNode;
}

/**
 * Native <dialog> opened with .showModal().
 * Uses closedby="any" + pointerdown/pointerup bounds check for reliable
 * light-dismiss without accidental closes while selecting text.
 * Does NOT set role="dialog", aria-modal, or lock body overflow.
 */
export function ModalDialog({
  open,
  onClose,
  ariaLabelledBy,
  ariaLabel,
  variant = "modal",
  panelClassName = "",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      onClose();
    };

    const isOutside = (ev: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return (
        ev.clientX < rect.left ||
        ev.clientX > rect.right ||
        ev.clientY < rect.top ||
        ev.clientY > rect.bottom
      );
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownOutsideRef.current = ev.target === dialog && isOutside(ev);
    };

    const handlePointerUp = (ev: PointerEvent) => {
      if (pointerDownOutsideRef.current && ev.target === dialog && isOutside(ev)) {
        dialog.close();
      }
      pointerDownOutsideRef.current = false;
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, [onClose]);

  const dialogClass = variant === "sheet" ? "clipo-sheet" : "clipo-modal";

  return (
    <dialog
      ref={dialogRef}
      className={dialogClass}
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className={`clipo-dialog-panel ${panelClassName}`}>{children}</div>
    </dialog>
  );
}
