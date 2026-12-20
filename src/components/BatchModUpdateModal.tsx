import React, { useState, useEffect } from 'react';
import {
  X,
  ArrowUpCircle,
  Check,
  Loader2,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';
import { InstalledMod } from '../types';
import { apiService } from '../services/apiService';
import { SafeHtmlContent } from '../utils/safeHtmlRenderer';

interface BatchModUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  modsToUpdate: InstalledMod[];
  onExecuteUpdateMod: (mod: InstalledMod) => Promise<boolean | void>;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
  sptVersion?: string;
}

type ModUpdateStatus = 'idle' | 'updating' | 'completed' | 'failed';

export const BatchModUpdateModal: React.FC<BatchModUpdateModalProps> = ({
  isOpen,
  onClose,
  modsToUpdate,
  onExecuteUpdateMod,
  onShowToast,
  sptVersion = '4.1.6',
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, ModUpdateStatus>>({});
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [completedCount, setCompletedCount] = useState(0);
  const [expandedChangelogId, setExpandedChangelogId] = useState<string | null>(null);
  const [changelogMap, setChangelogMap] = useState<Record<string, { loading: boolean; html: string | null; version?: string }>>({});

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set(modsToUpdate.map((m) => m.id)));
      setStatuses({});
      setIsProcessing(false);
      setCurrentIndex(-1);
      setCompletedCount(0);
      setExpandedChangelogId(null);
    }
  }, [isOpen, modsToUpdate]);

  useEffect(() => {
    if (!isOpen || isProcessing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isProcessing, onClose]);

  if (!isOpen) return null;

  const targetMods = modsToUpdate.filter((m) => selectedIds.has(m.id));

  const toggleSelect = (id: string) => {
    if (isProcessing) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (isProcessing) return;
    if (selectedIds.size === modsToUpdate.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(modsToUpdate.map((m) => m.id)));
    }
  };

  const handleToggleChangelog = async (mod: InstalledMod, e: React.MouseEvent) => {
    e.stopPropagation();
    if (expandedChangelogId === mod.id) {
      setExpandedChangelogId(null);
      return;
    }
    setExpandedChangelogId(mod.id);
    if (changelogMap[mod.id] && !changelogMap[mod.id].loading) return;

    if (!mod.modId) {
      setChangelogMap((prev) => ({ ...prev, [mod.id]: { loading: false, html: null } }));
      return;
    }

    setChangelogMap((prev) => ({ ...prev, [mod.id]: { loading: true, html: null } }));
    try {
      const versions = await apiService.getModVersions(mod.modId);
      const target =
        (mod.latestVersion &&
          versions.find((v) => v.version.replace(/^v/i, '') === mod.latestVersion!.replace(/^v/i, ''))) ||
        versions[0];
      setChangelogMap((prev) => ({
        ...prev,
        [mod.id]: {
          loading: false,
          html: target?.description?.trim() ? target.description : null,
          version: target?.version || mod.latestVersion,
        },
      }));
    } catch {
      setChangelogMap((prev) => ({ ...prev, [mod.id]: { loading: false, html: null } }));
    }
  };

  const handleStartBatch = async () => {
    if (targetMods.length === 0 || isProcessing) return;

    setIsProcessing(true);
    let successful = 0;

    for (let i = 0; i < targetMods.length; i++) {
      const mod = targetMods[i];
      setCurrentIndex(i);
      setStatuses((prev) => ({ ...prev, [mod.id]: 'updating' }));

      try {
        await onExecuteUpdateMod(mod);
        setStatuses((prev) => ({ ...prev, [mod.id]: 'completed' }));
        successful++;
        setCompletedCount(successful);
      } catch (err) {
        console.error(`Failed batch updating ${mod.name}:`, err);
        setStatuses((prev) => ({ ...prev, [mod.id]: 'failed' }));
      }

      await new Promise((r) => setTimeout(r, 450));
    }

    setIsProcessing(false);
    setCurrentIndex(-1);

    if (successful > 0) {
      onShowToast(
        'Batch Update Complete',
        `Successfully updated ${successful} of ${targetMods.length} mod${successful > 1 ? 's' : ''} to latest releases.`,
        'success'
      );
    } else {
      onShowToast('Batch Update Encountered Issues', 'None of the queued mods could be updated.', 'error');
    }
  };

  const isAllDone = completedCount === targetMods.length && targetMods.length > 0 && !isProcessing;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={() => !isProcessing && onClose()}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-2xl max-w-2xl w-full flex flex-col overflow-hidden max-h-[85vh] text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center">
              <ArrowUpCircle className="w-4 h-4 text-[var(--accent-bright)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <span>Batch Mod Updater</span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-2 py-0.5 rounded border border-[var(--border-subtle)]">
                  SPT {sptVersion}
                </span>
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Download and install the latest compatible releases for outdated mods.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            type="button"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-40 cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Config Safety Callout */}
        <div className="px-5 py-2.5 bg-[var(--green-soft)] border-b border-[var(--green-border)] flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-[var(--green-bright)] shrink-0" />
          <span>
            <strong className="text-[var(--green-bright)] font-semibold">Config-Safe Update:</strong> Your custom JSON and CFG configurations are preserved during installation.
          </span>
        </div>

        {/* Progress Bar */}
        {(isProcessing || completedCount > 0) && (
          <div className="px-5 py-2.5 bg-[var(--bg-input)] border-b border-[var(--border-subtle)]">
            <div className="flex items-center justify-between text-xs mb-1.5 font-medium">
              <span className="text-[var(--text-primary)]">
                {isProcessing
                  ? `Updating mod ${currentIndex + 1} of ${targetMods.length}...`
                  : `Batch update finished (${completedCount}/${targetMods.length} successful)`}
              </span>
              <span className="text-[var(--accent-bright)] font-mono tabular-nums">
                {Math.round((completedCount / (targetMods.length || 1)) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent-bright)] transition-all duration-300 rounded-full"
                style={{
                  width: `${Math.round((completedCount / (targetMods.length || 1)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Mod List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {modsToUpdate.length === 0 ? (
            <div className="text-center py-10 text-xs text-[var(--text-secondary)]">
              <Check className="w-8 h-8 text-[var(--green-bright)] mx-auto mb-2" />
              <p className="font-semibold text-[var(--text-primary)]">All installed mods are up to date</p>
              <p className="mt-1 text-[var(--text-muted)]">No pending updates found for your current SPT version.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-1 text-xs text-[var(--text-secondary)]">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  disabled={isProcessing}
                  className="hover:text-[var(--text-primary)] transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.size === modsToUpdate.length}
                    onChange={toggleSelectAll}
                    disabled={isProcessing}
                    className="accent-[var(--accent)] cursor-pointer"
                  />
                  <span>Select All ({modsToUpdate.length})</span>
                </button>
                <span className="font-mono tabular-nums text-[var(--text-muted)]">{selectedIds.size} queued</span>
              </div>

              {modsToUpdate.map((mod) => {
                const isSelected = selectedIds.has(mod.id);
                const status = statuses[mod.id] || 'idle';
                const isChangelogOpen = expandedChangelogId === mod.id;
                const changelog = changelogMap[mod.id];

                return (
                  <div
                    key={mod.id}
                    className={`rounded-xl border transition-colors overflow-hidden text-xs ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
                        : 'bg-[var(--bg-input)] border-[var(--border-subtle)] opacity-75'
                    }`}
                  >
                    <div
                      onClick={() => !isProcessing && toggleSelect(mod.id)}
                      className="p-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(mod.id)}
                          disabled={isProcessing}
                          className="accent-[var(--accent)] cursor-pointer"
                          onClick={(e) => e.stopPropagation()}
                        />

                        {mod.thumbnail ? (
                          <img
                            src={mod.thumbnail}
                            alt={mod.name}
                            className="w-9 h-9 rounded-md object-cover bg-[var(--bg-surface)] border border-[var(--border-subtle)] shrink-0"
                            onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-muted)] font-semibold text-xs">
                            {mod.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">{mod.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span>{mod.author || 'Community Author'}</span>
                            <span>·</span>
                            <span>{mod.kind}</span>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={(e) => handleToggleChangelog(mod, e)}
                              className="inline-flex items-center gap-1 text-[var(--accent-bright)] hover:underline cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Changelog</span>
                              {isChangelogOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <span className="text-[var(--text-secondary)] bg-[var(--bg-surface)] px-2 py-0.5 rounded border border-[var(--border-subtle)]">
                            v{mod.version}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[var(--accent-bright)]" />
                          <span className="font-semibold bg-[var(--accent-soft)] border border-[var(--accent-border)] px-2 py-0.5 rounded text-[var(--accent-bright)]">
                            v{mod.latestVersion || 'Latest'}
                          </span>
                        </div>

                        <div className="w-20 flex justify-end">
                          {status === 'idle' && <span className="text-[11px] text-[var(--text-muted)]">Ready</span>}
                          {status === 'updating' && (
                            <span className="text-[11px] text-[var(--accent-bright)] flex items-center gap-1 font-medium">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Updating...
                            </span>
                          )}
                          {status === 'completed' && (
                            <span className="text-[11px] text-[var(--green-bright)] flex items-center gap-1 font-medium">
                              <Check className="w-3.5 h-3.5" />
                              Updated
                            </span>
                          )}
                          {status === 'failed' && (
                            <span className="text-[11px] text-[var(--danger-bright)] flex items-center gap-1 font-medium">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Failed
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isChangelogOpen && (
                      <div className="px-4 py-3 bg-[var(--bg-input)] border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)] max-h-48 overflow-y-auto">
                        {changelog?.loading ? (
                          <div className="flex items-center gap-2 text-[var(--text-muted)] py-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-bright)]" />
                            <span>Loading release notes…</span>
                          </div>
                        ) : changelog?.html ? (
                          <div className="space-y-1.5">
                            <div className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                              Release Notes · v{(changelog.version || mod.latestVersion || '').replace(/^v/i, '')}
                            </div>
                            <SafeHtmlContent html={changelog.html} className="prose prose-invert prose-xs max-w-none leading-relaxed" />
                          </div>
                        ) : (
                          <p className="text-[var(--text-muted)]">No changelog notes published for this release.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between">
          <div className="text-xs text-[var(--text-secondary)]">
            {targetMods.length > 0 && (
              <span>
                Ready to update <strong className="text-[var(--text-primary)]">{targetMods.length}</strong> mod{targetMods.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="h-8 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-40 cursor-pointer"
            >
              {isAllDone ? 'Close' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleStartBatch}
              disabled={isProcessing || targetMods.length === 0}
              className="h-8 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Updating ({currentIndex + 1}/{targetMods.length})...</span>
                </>
              ) : isAllDone ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Update Again</span>
                </>
              ) : (
                <>
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  <span>Update All ({targetMods.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
