import { AlertTriangle, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { SheetDialog } from './SheetDialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  testId?: string;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = '取消',
  tone = 'primary',
  busy = false,
  error,
  onConfirm,
  onClose,
  testId = 'confirm-dialog',
}: ConfirmDialogProps) {
  return (
    <SheetDialog
      open={open}
      title={title}
      size="sm"
      onClose={onClose}
      dismissible={!busy}
      testId={testId}
      footer={
        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'danger' : 'primary'}`}
            onClick={onConfirm}
            disabled={busy}
            data-testid="confirm-dialog-submit"
          >
            {busy ? '处理中…' : confirmLabel}
          </button>
        </div>
      }
    >
      <div className={`confirm-content${tone === 'danger' ? ' is-danger' : ''}`}>
        <div className="confirm-icon" aria-hidden="true">
          {tone === 'danger' ? <AlertTriangle size={22} /> : <Info size={22} />}
        </div>
        <div className="confirm-copy">{children}</div>
      </div>
      {error ? (
        <p className="form-banner error" role="alert">
          {error}
        </p>
      ) : null}
    </SheetDialog>
  );
}
