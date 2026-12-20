import React, { useEffect } from 'react';
import {
  Puzzle,
  AlertTriangle,
  Download,
  X,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { Addon, AddonVersion, Mod } from '../types';

interface AddonDependencyPromptModalProps {
  isOpen: boolean;
  addon: Addon | null;
  addonVersion: AddonVersion | null;
  parentMod: Mod | null;
  onInstallBoth: () => void;
  onInstallAddonOnly: () => void;
  onClose: () => void;
}

export const AddonDependencyPromptModal: React.FC<AddonDependencyPromptModalProps> = ({
  isOpen,
  addon,
  addonVersion,
  parentMod,
  onInstallBoth,
  onInstallAddonOnly,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !addon) return null;

  const parentName = addon.mod?.name || parentMod?.name || 'Base Mod';
  const parentAuthor = addon.mod?.authors?.[0]?.name || parentMod?.owner?.name || 'Community Author';
  const versionConstraint = addonVersion?.mod_version_constraint;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-lg shadow-2xl flex flex-col overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)]">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Parent Mod Required</h2>
              <p className="text-[11.5px] text-[var(--text-secondary)]">
                This addon extends a base mod that is not installed yet
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Target Addon Info */}
          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)] shrink-0">
              <Puzzle className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)] truncate">{addon.name}</span>
                {addonVersion && (
                  <span className="font-mono text-[10.5px] text-[var(--text-muted)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)]">
                    v{addonVersion.version}
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 line-clamp-1">
                {addon.teaser || 'Addon package'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center text-[var(--text-muted)]">
            <ArrowRight className="w-3.5 h-3.5 rotate-90 sm:rotate-0" />
            <span className="mx-2 font-mono text-[10.5px] uppercase tracking-wider">
              Requires Base Mod
            </span>
            <ArrowRight className="w-3.5 h-3.5 rotate-90 sm:rotate-0" />
          </div>

          {/* Missing Parent Mod Alert Box */}
          <div className="bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-xl p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--accent-bright)] shrink-0" />
                <span className="font-semibold text-sm text-[var(--text-primary)]">{parentName}</span>
              </div>
              <span className="text-[10.5px] font-mono font-semibold text-[var(--accent-bright)] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--accent-border)]">
                Not Installed
              </span>
            </div>

            <p className="text-[var(--text-secondary)] text-[11.5px] leading-relaxed">
              <strong className="text-[var(--text-primary)]">{addon.name}</strong> was built for{' '}
              <strong className="text-[var(--text-primary)]">{parentName}</strong> by {parentAuthor}.
              Without the base mod installed, this addon may fail to load in SPT.
            </p>

            {versionConstraint && (
              <div className="text-[11px] font-mono text-[var(--accent-bright)] pt-1.5 border-t border-[var(--accent-border)]">
                Version requirement: {versionConstraint}
              </div>
            )}
          </div>

          <div className="bg-[var(--bg-input)] rounded-xl p-3 border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]">
            Download and install <strong className="text-[var(--text-primary)]">{parentName}</strong> alongside this addon?
          </div>
        </div>

        {/* Modal Footer / Actions */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex flex-col sm:flex-row items-center justify-end gap-2">
          <button
            onClick={onClose}
            type="button"
            className="w-full sm:w-auto h-8 px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            onClick={onInstallAddonOnly}
            type="button"
            className="w-full sm:w-auto h-8 px-3 text-xs font-medium rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
          >
            Install Addon Only
          </button>

          <button
            onClick={onInstallBoth}
            type="button"
            className="w-full sm:w-auto h-8 px-4 text-xs font-semibold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install Parent + Addon</span>
          </button>
        </div>
      </div>
    </div>
  );
};
