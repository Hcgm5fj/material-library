import { X } from 'lucide-react';
import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';

interface SheetDialogProps {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  dismissible?: boolean;
  fullHeight?: boolean;
  hideClose?: boolean;
  testId?: string;
}

/**
 * Native <dialog> wrapper: focus trapping and accessibility come from the platform,
 * while CSS turns it into a bottom sheet on phones and a centred dialog on larger screens.
 */
export function SheetDialog({
  open,
  title,
  subtitle,
  eyebrow,
  onClose,
  children,
  footer,
  size = 'md',
  dismissible = true,
  fullHeight = false,
  hideClose = false,
  testId,
}: SheetDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(
    () => () => {
      const dialog = ref.current;
      if (dialog?.open) dialog.close();
    },
    [],
  );

  function handleBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (dismissible && event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={ref}
      className={`sheet-dialog size-${size}${fullHeight ? ' full-height' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={handleBackdrop}
      data-testid={testId}
    >
      <div className="sheet-surface">
        <div className="dialog-grabber" aria-hidden="true" />
        <header className="dialog-header">
          <div className="dialog-heading">
            {eyebrow ? <p className="dialog-eyebrow">{eyebrow}</p> : null}
            <h2 id={titleId} className="dialog-title">
              {title}
            </h2>
            {subtitle ? <p className="dialog-subtitle">{subtitle}</p> : null}
          </div>
          {hideClose ? null : (
            <button type="button" className="icon-button dialog-close" onClick={onClose} aria-label="关闭弹窗">
              <X size={20} />
            </button>
          )}
        </header>
        <div className="dialog-body">{children}</div>
        {footer ? <footer className="dialog-footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
