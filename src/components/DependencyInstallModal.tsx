import React, { useState, useEffect } from 'react';
import { Mod, ResolvedDependencyItem } from '../types';
import {
  PackageCheck,
  CheckCircle2,
  Download,
  X,
  Layers,
  CheckSquare,
  Square,
  ShieldAlert,
} from 'lucide-react';

interface DependencyInstallModalProps {
  isOpen: boolean;
  targetMod: Mod;
  targetVersion: string;
  targetDownloadUrl?: string;
  dependencies: ResolvedDependencyItem[];
  onConfirm: (selectedDeps: ResolvedDependencyItem[], installStandalone: boolean) => void;
  onClose: () => void;
}

export const DependencyInstallModal: React.FC<DependencyInstallModalProps> = ({
  isOpen,
  targetMod,
  targetVersion,
  dependencies,
  onConfirm,
  onClose,
}) => {
  const [selectedItems, setSelectedItems] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isOpen) {
      const initial: Record<string, boolean> = {};
      dependencies.forEach((d) => {
        initial[d.guid] = !d.isInstalled;
      });
      setSelectedItems(initial);
    }
  }, [isOpen, dependencies]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleItem = (guid: string) => {
    setSelectedItems((prev) => ({
      ...prev,
      [guid]: !prev[guid],
    }));
  };

  const handleSelectAll = (select: boolean) => {
    const next: Record<string, boolean> = {};
    dependencies.forEach((d) => {
      next[d.guid] = select;
    });
    setSelectedItems(next);
  };

  const missingDeps = dependencies.filter((d) => !d.isInstalled);
  const selectedCount = dependencies.filter((d) => selectedItems[d.guid]).length;
  const hasConflicts = dependencies.some((d) => d.conflict);

  const formatBytes = (bytes?: number | null) => {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-2xl max-w-2xl w-full flex flex-col max-h-[85vh] overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                Dependency Resolver
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Review and select prerequisites required by this package
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            title="Cancel (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {/* Target mod banner */}
          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 flex items-center gap-3">
            {targetMod.thumbnail ? (
              <img
                src={targetMod.thumbnail}
                alt=""
                className="w-12 h-12 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] font-mono text-xs shrink-0">
                SPT
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] font-semibold text-[var(--accent-bright)] uppercase tracking-wider">
                  Target Mod
                </span>
                <span className="text-[11px] font-mono text-[var(--green-bright)] bg-[var(--green-soft)] border border-[var(--green-border)] px-1.5 py-0.5 rounded">
                  v{targetVersion}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate mt-0.5">
                {targetMod.name}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                by {targetMod.owner?.name || 'Community'}
              </p>
            </div>
          </div>

          {/* Conflict warning banner if needed */}
          {hasConflicts && (
            <div className="bg-[var(--danger-soft)] border border-[var(--danger-border)] rounded-xl p-3 flex items-start gap-2.5 text-[var(--danger-bright)]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold">Potential Dependency Conflict Detected</p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  One or more items in the dependency tree report a compatibility conflict. Review carefully before installing.
                </p>
              </div>
            </div>
          )}

          {/* Dependencies header & actions */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Required Dependencies</span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {dependencies.length} detected ({missingDeps.length} missing)
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleSelectAll(true)}
                className="text-[var(--accent-bright)] hover:underline font-medium cursor-pointer"
              >
                Select All
              </button>
              <span className="text-[var(--border-strong)]">|</span>
              <button
                type="button"
                onClick={() => handleSelectAll(false)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Deselect All
              </button>
            </div>
          </div>

          {/* Dependency items list */}
          <div className="space-y-2">
            {dependencies.map((dep) => {
              const isChecked = !!selectedItems[dep.guid];
              const sizeLabel = formatBytes(dep.contentLength);

              return (
                <div
                  key={dep.guid}
                  onClick={() => toggleItem(dep.guid)}
                  className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                    dep.conflict
                      ? 'bg-[var(--danger-soft)] border-[var(--danger-border)]'
                      : isChecked
                      ? 'bg-[var(--bg-elevated)] border-[var(--accent-border)]'
                      : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleItem(dep.guid);
                      }}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-[var(--accent-bright)]" />
                      ) : (
                        <Square className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                          {dep.name}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)]">
                          v{dep.version}
                        </span>
                        {dep.conflict && (
                          <span className="text-[10.5px] bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--danger-bright)] px-1.5 py-0.5 rounded font-semibold">
                            Conflict
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5 font-mono">
                        {dep.guid}
                      </p>
                    </div>
                  </div>

                  {/* Status badge on right */}
                  <div className="flex items-center gap-2 shrink-0">
                    {sizeLabel && (
                      <span className="text-[11px] text-[var(--text-muted)] font-mono hidden sm:inline">
                        {sizeLabel}
                      </span>
                    )}
                    {dep.isInstalled ? (
                      <span className="text-[11px] bg-[var(--green-soft)] border border-[var(--green-border)] text-[var(--green-bright)] font-medium px-2 py-0.5 rounded flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Installed{dep.installedVersion ? ` (v${dep.installedVersion})` : ''}
                      </span>
                    ) : (
                      <span className="text-[11px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] font-semibold px-2 py-0.5 rounded">
                        Missing
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-xs text-[var(--text-secondary)] space-y-1">
            <p className="flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
              <PackageCheck className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
              Sequential Installation Guarantee
            </p>
            <p>
              Prerequisites are staged and extracted in order into your SPT directory before the target mod is deployed.
            </p>
          </div>
        </div>

        {/* Footer controls */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onConfirm([], true)}
              className="h-8 px-3 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-lg transition-colors cursor-pointer"
              title="Skip downloading dependencies and install only the target mod"
            >
              Install Without Dependencies
            </button>

            <button
              type="button"
              onClick={() => {
                const selected = dependencies.filter((d) => selectedItems[d.guid]);
                onConfirm(selected, false);
              }}
              className="h-8 px-4 text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-bright)] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {selectedCount > 0
                  ? `Install with Selected (${selectedCount + 1} Mods)`
                  : 'Install Target Mod'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
