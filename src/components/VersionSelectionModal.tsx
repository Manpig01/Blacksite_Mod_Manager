import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  Calendar,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Sparkles,
  FolderOpen,
} from 'lucide-react';
import { Mod, ModVersion } from '../types';
import { apiService } from '../services/apiService';
import { sortModVersionsByMostRecent, isSptVersionCompatible } from '../utils/versionUtils';

interface VersionSelectionModalProps {
  mod: Mod | null;
  targetSptVersion?: string | null;
  recoveryNotice?: string | null;
  onClose: () => void;
  onSelectVersion: (mod: Mod, version: ModVersion) => void;
  onInstallFromFile?: (file: File) => void;
}

export const VersionSelectionModal: React.FC<VersionSelectionModalProps> = ({
  mod,
  targetSptVersion,
  recoveryNotice,
  onClose,
  onSelectVersion,
  onInstallFromFile,
}) => {
  const [versions, setVersions] = useState<ModVersion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!mod) return;
    setLoading(true);
    apiService
      .getModVersions(mod.id)
      .then((res) => {
        if (res && res.length > 0) {
          setVersions(sortModVersionsByMostRecent(res));
        } else if (mod.versions && mod.versions.length > 0) {
          setVersions(sortModVersionsByMostRecent(mod.versions));
        } else {
          setVersions([]);
        }
      })
      .catch(() => {
        if (mod.versions && mod.versions.length > 0) {
          setVersions(sortModVersionsByMostRecent(mod.versions));
        } else {
          setVersions([]);
        }
      })
      .finally(() => setLoading(false));
  }, [mod]);

  useEffect(() => {
    if (!mod) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mod, onClose]);

  if (!mod) return null;

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && onInstallFromFile) {
      onInstallFromFile(e.target.files[0]);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                Version History & Selection
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                {mod.name} by {mod.owner?.name || 'Community'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer"
            type="button"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 404 Recovery notice banner */}
        {recoveryNotice && (
          <div className="px-5 py-3 bg-[var(--accent-soft)] border-b border-[var(--accent-border)] flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[var(--accent-bright)] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-[var(--accent-bright)]">Download Link Unavailable</p>
              <p className="text-[var(--text-primary)]">{recoveryNotice}</p>
              <p className="text-[var(--text-secondary)] text-[11px]">
                Select a verified release below, or install a manually downloaded archive.
              </p>
            </div>
          </div>
        )}

        {/* Content */}
        <div className="p-4 flex-1 overflow-y-auto space-y-2.5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-[var(--text-secondary)]">
              <div className="w-6 h-6 border-2 border-[var(--accent-bright)] border-t-transparent rounded-full animate-spin mb-2.5" />
              <p className="text-xs">Querying latest releases and compatibility...</p>
            </div>
          ) : versions.length === 0 ? (
            <div className="py-8 text-center text-[var(--text-secondary)] space-y-2">
              <p className="text-sm">No version history retrieved for this mod.</p>
              {mod.detail_url && (
                <a
                  href={mod.detail_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-bright)] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View on sp-mod.com
                </a>
              )}
            </div>
          ) : (
            versions.map((ver, idx) => {
              const isLatest = idx === 0;
              const sizeMb = ver.content_length
                ? (ver.content_length / (1024 * 1024)).toFixed(2)
                : null;
              const cleanDescription = ver.description
                ? ver.description.replace(/<[^>]+>/g, ' ').trim()
                : 'Stable release update.';

              const isTargetMatch = Boolean(
                targetSptVersion &&
                  targetSptVersion !== 'All' &&
                  isSptVersionCompatible(ver.spt_version_constraint, targetSptVersion)
              );
              const isHighlighted = isTargetMatch || (!targetSptVersion && isLatest);

              return (
                <div
                  key={ver.id || ver.version}
                  className={`border rounded-xl p-3.5 space-y-2.5 transition-colors ${
                    isHighlighted
                      ? 'bg-[var(--bg-elevated)] border-[var(--accent-border)]'
                      : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[var(--text-primary)] font-mono">
                        v{ver.version}
                      </span>
                      {isTargetMatch && (
                        <span className="bg-[var(--green-soft)] border border-[var(--green-border)] text-[var(--green-bright)] text-[10.5px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Matches SPT {targetSptVersion}
                        </span>
                      )}
                      {isLatest && !isTargetMatch && (
                        <span className="bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] text-[10.5px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Latest
                        </span>
                      )}
                      {ver.spt_version_constraint && (
                        <span className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[10.5px] font-mono px-2 py-0.5 rounded">
                          SPT {ver.spt_version_constraint}
                        </span>
                      )}
                      {ver.fika_compatibility === 'compatible' && (
                        <span className="bg-[var(--green-soft)] border border-[var(--green-border)] text-[var(--green-bright)] text-[10.5px] font-medium px-1.5 py-0.5 rounded">
                          Fika
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => onSelectVersion(mod, ver)}
                      className={`h-8 text-xs font-semibold px-3 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                        isHighlighted
                          ? 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
                          : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                      }`}
                      type="button"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {isTargetMatch
                          ? `Install for SPT ${targetSptVersion}`
                          : isLatest
                          ? 'Install Latest'
                          : 'Install Release'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-[var(--text-muted)] flex-wrap font-mono tabular-nums">
                    {ver.published_at && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {new Date(ver.published_at).toLocaleDateString()}
                      </span>
                    )}
                    {sizeMb && (
                      <span className="flex items-center gap-1">
                        <HardDrive className="w-3 h-3" />
                        {sizeMb} MB
                      </span>
                    )}
                    {ver.downloads > 0 && <span>{ver.downloads.toLocaleString()} downloads</span>}
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface)] p-2.5 rounded-lg border border-[var(--border-subtle)] leading-relaxed line-clamp-3">
                    {cleanDescription}
                  </p>
                </div>
              );
            })
          )}
        </div>

        {/* Footer with Forge link & manual file upload */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {mod.detail_url && (
              <a
                href={mod.detail_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-bright)] flex items-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open sp-mod.com page</span>
              </a>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onInstallFromFile && (
              <label className="cursor-pointer h-8 px-3 text-xs text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-lg transition-colors flex items-center gap-1.5 font-medium">
                <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                <span>Choose local archive...</span>
                <input
                  type="file"
                  accept=".zip,.7z,.rar"
                  className="hidden"
                  onChange={handleFileInput}
                />
              </label>
            )}
            <button
              onClick={onClose}
              type="button"
              className="h-8 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
