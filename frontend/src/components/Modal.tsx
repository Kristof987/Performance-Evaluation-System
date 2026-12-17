import { useRef, type ReactNode } from 'react';
import { useDialog } from './useDialog';

const VARIANTS = {
  default: { backdrop: 'modal-backdrop open', dialog: 'modal', head: 'modal-head', close: 'close' },
  forms: {
    backdrop: 'forms-editor-modal-backdrop',
    dialog: 'forms-editor-modal',
    head: 'forms-editor-modal-head',
    close: 'forms-editor-modal-close',
  },
  campaign: {
    backdrop: 'campaign-modal-backdrop',
    dialog: 'campaign-modal',
    head: 'campaign-modal-header',
    close: 'campaign-modal-close',
  },
};

/**
 * Modal dialog with the app's keyboard behaviour. With a title it renders the standard header
 * (title, optional description, close button); without one the children bring their own.
 * While busy it cannot be dismissed.
 */
export default function Modal({
  id,
  variant = 'default',
  className,
  title,
  description,
  closeLabel = 'Close',
  onClose,
  busy = false,
  showClose = true,
  dismissOnBackdrop = variant !== 'forms',
  role = 'dialog',
  labelledBy,
  describedBy,
  children,
}: {
  id: string;
  variant?: keyof typeof VARIANTS;
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  closeLabel?: string;
  onClose?: () => void;
  busy?: boolean;
  showClose?: boolean;
  dismissOnBackdrop?: boolean;
  role?: 'dialog' | 'alertdialog';
  labelledBy?: string;
  describedBy?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const styles = VARIANTS[variant];
  const close = onClose && !busy ? onClose : undefined;
  useDialog(ref, close);
  const Heading = variant === 'forms' ? 'h3' : 'h2';
  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (dismissOnBackdrop && event.target === event.currentTarget) close?.();
      }}
    >
      <div
        ref={ref}
        id={id}
        className={className ? `${styles.dialog} ${className}` : styles.dialog}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy ?? `${id}-title`}
        aria-describedby={describedBy ?? (description ? `${id}-description` : undefined)}
      >
        {title !== undefined && (
          <div className={styles.head}>
            <div>
              <Heading id={`${id}-title`}>{title}</Heading>
              {description && <p id={`${id}-description`}>{description}</p>}
            </div>
            {showClose && onClose && (
              <button className={styles.close} type="button" aria-label={closeLabel} disabled={busy} onClick={onClose}>
                ×
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
