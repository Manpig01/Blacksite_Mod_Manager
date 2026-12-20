import React, { useEffect } from 'react';
import { X, RotateCw, Trash2, CheckCircle, AlertCircle, ArrowDown } from 'lucide-react';
import { QueueItem } from '../types';

interface InstallQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  queue: QueueItem[];
  onCancelItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onClearCompleted: () => void;
}

export const InstallQueueModal: React.FC<InstallQueueModalProps> = ({
  isOpen,
  onClose,
  queue,
  onCancelItem,
  onRetryItem,
  onClearCompleted,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeCount = queue.filter(
    (i) => i.status === 'downloading' || i.status === 'extracting' || i.status === 'routing'
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl animate-fade-in overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between select-none">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Installation Queue</h2>
            {activeCount > 0 ? (
              <span className="bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] text-[11px] font-medium px-2 py-0.5 rounded-md tabular-nums">
                {activeCount} Active
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                {queue.length} total
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClearCompleted}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] px-2.5 py-1 rounded-md transition-colors cursor-pointer"
              title="Clear completed or failed installations from list"
              type="button"
            >
              Clear Completed
            </button>
            <button
              onClick={onClose}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1 hover:bg-[var(--bg-elevated)] rounded-md transition-colors cursor-pointer"
              type="button"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content list */}
        <div className="p-4 flex-1 overflow-y-auto space-y-2.5">
          {queue.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-[var(--text-secondary)]">
              <ArrowDown className="w-7 h-7 opacity-40 mb-2" />
              <p className="text-sm font-medium text-[var(--text-primary)]">Installation queue is empty</p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Install mods from Browse or drop an archive anywhere onto the window.
              </p>
            </div>
          ) : (
            queue.map((item) => {
              const isDone = item.status === 'installed';
              const isFailed = item.status === 'failed';
              const isExtracting = item.status === 'extracting';
              const isRouting = item.status === 'routing';

              const transferLabel =
                item.bytesReceived > 0 && item.totalBytes > 0
                  ? `${(item.bytesReceived / (1024 * 1024)).toFixed(1)} MB / ${(item.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                  : item.bytesReceived > 0
                  ? `${(item.bytesReceived / (1024 * 1024)).toFixed(1)} MB downloaded`
                  : item.status === 'downloading'
                  ? 'Connecting...'
                  : item.status;

              return (
                <div
                  key={item.id}
                  className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt=""
                          className="w-9 h-9 rounded-md object-cover border border-[var(--border-subtle)] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-md bg-[var(--bg-elevated)] flex items-center justify-center text-xs font-semibold text-[var(--text-muted)] shrink-0">
                          {item.modName.charAt(0)}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {item.modName}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] font-mono">v{item.version}</span>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] truncate block">
                          by {item.author}
                        </span>
                      </div>
                    </div>

                    {/* Status & controls */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isDone && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--green-bright)] bg-[var(--green-soft)] px-2 py-0.5 rounded-md border border-[var(--green-border)]">
                          <CheckCircle className="w-3 h-3" /> Installed
                        </span>
                      )}
                      {isFailed && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--danger-bright)] bg-[var(--danger-soft)] px-2 py-0.5 rounded-md border border-[var(--danger-border)]">
                          <AlertCircle className="w-3 h-3" /> Failed
                        </span>
                      )}
                      {isExtracting && (
                        <span className="text-[11px] font-medium text-[var(--accent-bright)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md border border-[var(--accent-border)]">
                          {item.downloadSpeed || 'Extracting...'}
                        </span>
                      )}
                      {isRouting && (
                        <span className="text-[11px] font-medium text-[var(--green-bright)] bg-[var(--green-soft)] px-2 py-0.5 rounded-md border border-[var(--green-border)]">
                          {item.downloadSpeed || 'Deploying to SPT...'}
                        </span>
                      )}
                      {item.status === 'downloading' && (
                        <span className="text-[11px] font-mono tabular-nums text-[var(--accent-bright)]">
                          {item.downloadSpeed}
                        </span>
                      )}

                      {isFailed && (
                        <button
                          onClick={() => onRetryItem(item.id)}
                          className="p-1 hover:bg-[var(--bg-elevated)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                          title="Retry install"
                          type="button"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isDone && (
                        <button
                          onClick={() => onCancelItem(item.id)}
                          className="p-1 hover:bg-[var(--danger-soft)] rounded text-[var(--text-secondary)] hover:text-[var(--danger-bright)] cursor-pointer transition-colors"
                          title={isFailed ? 'Remove failed item' : 'Cancel download & install'}
                          type="button"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress bar */}
                  {!isDone && (
                    <div className="space-y-1">
                      <div className="w-full bg-[var(--bg-elevated)] h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 rounded-full ${
                            isFailed ? 'bg-[var(--danger)]' : 'bg-[var(--accent-bright)]'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, item.progressPercent))}%` }}
                        />
                      </div>

                      <div className="flex justify-between text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        <span>{transferLabel}</span>
                        <span>{item.progressPercent}%</span>
                      </div>
                    </div>
                  )}

                  {item.errorMessage && (
                    <p className="text-xs text-[var(--danger-bright)] font-mono bg-[var(--danger-soft)] p-2 rounded-md border border-[var(--danger-border)]">
                      {item.errorMessage}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

