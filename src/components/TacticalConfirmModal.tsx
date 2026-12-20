import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, Info, X } from 'lucide-react';

export interface TacticalConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  severity?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  onCancel: () => void;
}

export const TacticalConfirmModal: React.FC<TacticalConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm Action',
  cancelLabel = 'Cancel',
  severity = 'danger',
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onConfirm, onCancel]);

  if (!isOpen) return null;

  const isDanger = severity === 'danger';
  const isWarning = severity === 'warning';

  const borderColor = isDanger
    ? 'border-[var(--danger-border)]'
    : isWarning
    ? 'border-[var(--warn-border)]'
    : 'border-[var(--border-strong)]';

  const iconBoxClasses = isDanger
    ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-bright)]'
    : isWarning
    ? 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn-bright)]'
    : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]';

  const confirmBtnClasses = isDanger
    ? 'bg-[var(--danger)] hover:bg-[var(--danger-bright)] text-white border-transparent'
    : isWarning
    ? 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white border-transparent'
    : 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white border-transparent';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fade-in"
      onClick={onCancel}
    >
      <div
        className={`w-full max-w-md bg-[var(--bg-surface)] border ${borderColor} rounded-xl shadow-2xl overflow-hidden text-[var(--text-primary)]`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tactical-confirm-title"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${iconBoxClasses}`}>
              {isDanger ? (
                <Trash2 className="w-4 h-4" />
              ) : isWarning ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <Info className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 id="tactical-confirm-title" className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                {title}
              </h3>
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {isDanger ? 'Permanent action' : isWarning ? 'Confirmation required' : 'Confirm'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1 rounded-md hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Cancel (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 text-xs text-[var(--text-secondary)] leading-relaxed">
          <p className="text-[13px] text-[var(--text-primary)] whitespace-pre-line">{message}</p>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 px-3.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            className={`h-8 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${confirmBtnClasses}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
