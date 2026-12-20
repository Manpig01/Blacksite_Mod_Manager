import React from 'react';
import { X, Undo2 } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((toast) => {
        let dotColor = 'bg-[var(--green-bright)]';
        let titleColor = 'text-[var(--green-bright)]';
        let borderColor = 'border-[var(--border-strong)]';

        if (toast.type === 'error') {
          dotColor = 'bg-[var(--danger-bright)]';
          titleColor = 'text-[var(--danger-bright)]';
          borderColor = 'border-[var(--danger-border)]';
        } else if (toast.type === 'warning') {
          dotColor = 'bg-[var(--warn-bright)]';
          titleColor = 'text-[var(--warn-bright)]';
          borderColor = 'border-[var(--warn-border)]';
        } else if (toast.type === 'info') {
          dotColor = 'bg-[var(--info-bright)]';
          titleColor = 'text-[var(--info-bright)]';
          borderColor = 'border-[var(--info-border)]';
        }

        return (
          <div
            key={toast.id}
            onClick={() => onDismiss(toast.id)}
            className={`pointer-events-auto bg-[var(--bg-surface)]/95 backdrop-blur-md border ${borderColor} rounded-xl p-3 shadow-2xl animate-toast cursor-pointer transition-colors hover:bg-[var(--bg-elevated)] group`}
            role="alert"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className={`text-xs font-semibold ${titleColor} flex items-center gap-1.5`}>
                <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                <span>{toast.title}</span>
              </h4>
              <X className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="flex items-end justify-between gap-3 mt-1">
              <p className="text-xs text-[var(--text-secondary)] leading-snug whitespace-pre-line flex-1">
                {toast.message}
              </p>
              {toast.action && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const fn = toast.action!.onClick;
                    onDismiss(toast.id);
                    fn();
                  }}
                  className="shrink-0 h-6 px-2.5 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent)] border border-[var(--accent-border)] text-[var(--accent-bright)] hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>{toast.action.label}</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
