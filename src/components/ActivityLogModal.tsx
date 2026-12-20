import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  History,
  Download,
  ArrowUpCircle,
  Trash2,
  Power,
  Pin,
  Search,
  FileDown,
} from 'lucide-react';
import { ModActivityEntry, ModActivityType } from '../types';
import { ShowToastFn } from '../hooks/useToastQueue';

interface ActivityLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: ModActivityEntry[];
  onClearLog: () => void;
  onShowToast: ShowToastFn;
}

type ActivityFilter = 'all' | 'install' | 'update' | 'uninstall' | 'toggle' | 'pin';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getEntryMeta(type: ModActivityType): {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  toneClass: string;
  badgeClass: string;
} {
  switch (type) {
    case 'install':
      return {
        label: 'Installed',
        icon: Download,
        toneClass: 'text-[var(--green-bright)]',
        badgeClass: 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-bright)]',
      };
    case 'update':
      return {
        label: 'Updated',
        icon: ArrowUpCircle,
        toneClass: 'text-[var(--accent-bright)]',
        badgeClass: 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]',
      };
    case 'uninstall':
      return {
        label: 'Uninstalled',
        icon: Trash2,
        toneClass: 'text-[var(--danger-bright)]',
        badgeClass: 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-bright)]',
      };
    case 'enable':
      return {
        label: 'Enabled',
        icon: Power,
        toneClass: 'text-[var(--green-bright)]',
        badgeClass: 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-bright)]',
      };
    case 'disable':
      return {
        label: 'Disabled',
        icon: Power,
        toneClass: 'text-[var(--text-secondary)]',
        badgeClass: 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]',
      };
    case 'pin':
      return {
        label: 'Pinned',
        icon: Pin,
        toneClass: 'text-[var(--warn-bright)]',
        badgeClass: 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn-bright)]',
      };
    case 'unpin':
      return {
        label: 'Unpinned',
        icon: Pin,
        toneClass: 'text-[var(--text-secondary)]',
        badgeClass: 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]',
      };
  }
}

export const ActivityLogModal: React.FC<ActivityLogModalProps> = ({
  isOpen,
  onClose,
  entries,
  onClearLog,
  onShowToast,
}) => {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const counts = useMemo(() => {
    return {
      all: entries.length,
      install: entries.filter((e) => e.type === 'install').length,
      update: entries.filter((e) => e.type === 'update').length,
      uninstall: entries.filter((e) => e.type === 'uninstall').length,
      toggle: entries.filter((e) => e.type === 'enable' || e.type === 'disable').length,
      pin: entries.filter((e) => e.type === 'pin' || e.type === 'unpin').length,
    };
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === 'install' && entry.type !== 'install') return false;
      if (filter === 'update' && entry.type !== 'update') return false;
      if (filter === 'uninstall' && entry.type !== 'uninstall') return false;
      if (filter === 'toggle' && entry.type !== 'enable' && entry.type !== 'disable') return false;
      if (filter === 'pin' && entry.type !== 'pin' && entry.type !== 'unpin') return false;
      if (q) {
        const hay = `${entry.modName} ${entry.version || ''} ${entry.previousVersion || ''} ${entry.details || ''} ${entry.type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, filter, search]);

  const handleExportJson = () => {
    if (entries.length === 0) return;
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    anchor.href = url;
    anchor.download = `blacksite-activity-log-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    onShowToast('Activity Log Exported', `Saved ${entries.length} activity event${entries.length === 1 ? '' : 's'} as JSON.`, 'success');
  };

  if (!isOpen) return null;

  const filterOptions: { id: ActivityFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'install', label: 'Installs', count: counts.install },
    { id: 'update', label: 'Updates', count: counts.update },
    { id: 'uninstall', label: 'Uninstalls', count: counts.uninstall },
    { id: 'toggle', label: 'Toggles', count: counts.toggle },
    { id: 'pin', label: 'Pins', count: counts.pin },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-log-title"
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-3xl h-[74vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)] shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 id="activity-log-title" className="text-sm font-semibold text-[var(--text-primary)]">
                Mod Activity Log
              </h2>
              <p className="text-[11.5px] text-[var(--text-secondary)]">
                Recent installs, updates, uninstalls, toggles, and pins ({entries.length} stored)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              disabled={entries.length === 0}
              className="h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Export activity log as JSON"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>

            {confirmClear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onClearLog();
                    setConfirmClear(false);
                    onShowToast('Activity Log Cleared', 'All recorded mod activity entries were removed.', 'info');
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[var(--danger)] hover:bg-[var(--danger-bright)] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 px-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={entries.length === 0}
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-bright)] disabled:opacity-40 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Clear activity history"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              aria-label="Close activity log"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search mods or versions..."
              className="w-full h-7 pl-8 pr-6 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-md text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors cursor-pointer ${
                  filter === opt.id
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label} ({opt.count})
              </button>
            ))}
          </div>
        </div>

        {/* Timeline List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filtered.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center text-[var(--text-muted)]">
              <History className="w-8 h-8 opacity-40 mb-2" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {entries.length === 0 ? 'No activity recorded yet' : 'No entries matched your filter'}
              </p>
              <p className="text-xs mt-1 max-w-sm">
                {entries.length === 0
                  ? 'Install, update, uninstall, toggle, or pin a mod to start building your timeline.'
                  : 'Try switching categories or clearing your search text.'}
              </p>
            </div>
          ) : (
            filtered.map((entry) => {
              const meta = getEntryMeta(entry.type);
              const Icon = meta.icon;
              return (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${meta.badgeClass}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {entry.modName}
                        </span>
                        <span className={`text-[10.5px] font-medium ${meta.toneClass}`}>
                          {meta.label}
                        </span>
                        {entry.previousVersion && entry.version && entry.previousVersion !== entry.version ? (
                          <span className="text-[10.5px] font-mono text-[var(--accent-bright)]">
                            v{entry.previousVersion.replace(/^v/i, '')} → v{entry.version.replace(/^v/i, '')}
                          </span>
                        ) : entry.version ? (
                          <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                            v{entry.version.replace(/^v/i, '')}
                          </span>
                        ) : null}
                      </div>
                      {entry.details && (
                        <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {entry.details}
                        </p>
                      )}
                    </div>
                  </div>

                  <span
                    className="text-[11px] font-mono text-[var(--text-muted)] shrink-0"
                    title={new Date(entry.timestamp).toLocaleString()}
                  >
                    {formatTimestamp(entry.timestamp)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
