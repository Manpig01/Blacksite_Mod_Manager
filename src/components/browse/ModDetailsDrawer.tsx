import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Download,
  Heart,
  ExternalLink,
  Check,
  CheckCircle2,
  Calendar,
  HardDrive,
  ThumbsUp,
  Layers,
  History,
  FileText,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Mod, ModVersion, InstalledMod, ResolvedDependencyItem } from '../../types';
import { apiService } from '../../services/apiService';
import {
  sortModVersionsByMostRecent,
  findMatchingModVersion,
  isSptVersionCompatible,
} from '../../utils/versionUtils';
import { SafeHtmlContent } from '../../utils/safeHtmlRenderer';
import { ModThumbnail } from '../ModThumbnail';

interface ModDetailsDrawerProps {
  mod: Mod | null;
  isInstalled: boolean;
  isFavorite: boolean;
  activeTargetSptVersion: string;
  installedMods: InstalledMod[];
  initialVersions?: ModVersion[];
  onClose: () => void;
  onToggleFavorite: (mod: Mod, e?: React.MouseEvent) => void;
  onInstallMod: (mod: Mod, version?: string, targetSptVersion?: string) => void;
}

export const ModDetailsDrawer: React.FC<ModDetailsDrawerProps> = ({
  mod,
  isInstalled,
  isFavorite,
  activeTargetSptVersion,
  installedMods,
  initialVersions,
  onClose,
  onToggleFavorite,
  onInstallMod,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'releases'>('overview');
  const [versions, setVersions] = useState<ModVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [dependencies, setDependencies] = useState<ResolvedDependencyItem[]>([]);
  const [loadingDeps, setLoadingDeps] = useState(false);

  // Close on Escape
  useEffect(() => {
    if (!mod) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mod, onClose]);

  // Load versions whenever mod changes
  useEffect(() => {
    if (!mod) return;
    let cancelled = false;
    setActiveSubTab('overview');
    setDependencies([]);

    const seeded =
      (initialVersions && initialVersions.length > 0 && initialVersions) ||
      (mod.versions && mod.versions.length > 0 && mod.versions) ||
      [];

    if (seeded.length > 0) {
      setVersions(sortModVersionsByMostRecent(seeded));
    } else {
      setVersions([]);
    }

    setLoadingVersions(true);
    apiService
      .getModVersions(mod.id)
      .then((res) => {
        if (cancelled) return;
        if (res && res.length > 0) {
          setVersions(sortModVersionsByMostRecent(res));
        }
      })
      .catch(() => {
        // keep seeded fallback
      })
      .finally(() => {
        if (!cancelled) setLoadingVersions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mod, initialVersions]);

  const bestRelease = useMemo(() => {
    if (versions.length === 0) return null;
    return findMatchingModVersion(versions, activeTargetSptVersion) || versions[0];
  }, [versions, activeTargetSptVersion]);

  const isBestCompatible = useMemo(() => {
    if (!bestRelease || !activeTargetSptVersion || activeTargetSptVersion === 'All') return false;
    return isSptVersionCompatible(bestRelease.spt_version_constraint, activeTargetSptVersion);
  }, [bestRelease, activeTargetSptVersion]);

  // Resolve dependencies for best release
  useEffect(() => {
    if (!mod || !bestRelease?.version) return;
    let cancelled = false;
    setLoadingDeps(true);
    apiService
      .resolveModDependencies(mod.id || mod.guid || mod.name, bestRelease.version, activeTargetSptVersion, installedMods)
      .then((deps) => {
        if (!cancelled) setDependencies(deps || []);
      })
      .catch(() => {
        if (!cancelled) setDependencies([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingDeps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mod?.id, bestRelease?.version, activeTargetSptVersion, installedMods]);

  if (!mod) return null;

  const authorName = mod.owner?.name || 'Community Author';
  const latestSizeMb = bestRelease?.content_length
    ? `${(bestRelease.content_length / (1024 * 1024)).toFixed(2)} MB`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${mod.name} details`}
    >
      <aside
        className="w-full max-w-[560px] h-full bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drawer Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] shrink-0">
          <div className="flex items-start gap-3.5">
            <ModThumbnail mod={mod} className="!w-16 !h-16 !rounded-lg shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[16px] font-bold text-[var(--text-primary)] tracking-tight leading-snug truncate">
                    {mod.name}
                  </h2>
                  <div className="flex items-center gap-1.5 mt-1 text-[12px] text-[var(--text-secondary)] flex-wrap">
                    <span>by {authorName}</span>
                    {mod.category?.title && (
                      <>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                        <span>{mod.category.title}</span>
                      </>
                    )}
                    {mod.fika_compatibility && (
                      <>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                        <span className="text-[var(--green-bright)] font-medium">Fika</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => onToggleFavorite(mod, e)}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isFavorite
                        ? 'text-[var(--danger-bright)] bg-[var(--danger-soft)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--danger-bright)] hover:bg-[var(--bg-elevated)]'
                    }`}
                    title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                  </button>

                  {mod.detail_url && (
                    <a
                      href={mod.detail_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                      title="Open on sp-mod.com"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    title="Close (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Compact Metrics Row */}
              <div className="flex items-center gap-3.5 mt-2.5 text-[11.5px] text-[var(--text-muted)] font-mono tabular-nums">
                <span className="flex items-center gap-1">
                  <Download className="w-3 h-3" />
                  {mod.downloads.toLocaleString()}
                </span>
                {mod.endorsements_count > 0 && (
                  <span className="flex items-center gap-1">
                    <ThumbsUp className="w-3 h-3" />
                    {mod.endorsements_count.toLocaleString()}
                  </span>
                )}
                {latestSizeMb && (
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3 h-3" />
                    {latestSizeMb}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Primary Install Action Strip */}
          <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              {bestRelease ? (
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    v{bestRelease.version.replace(/^v/i, '')}
                  </span>
                  {isBestCompatible ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--green-bright)]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Matches SPT {activeTargetSptVersion}
                    </span>
                  ) : bestRelease.spt_version_constraint ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-bright)]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Built for SPT {bestRelease.spt_version_constraint}
                    </span>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-[var(--text-muted)]">
                  {loadingVersions ? 'Checking releases...' : 'Latest release'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onInstallMod(mod, bestRelease?.version, activeTargetSptVersion)}
              className={`h-8 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                isInstalled
                  ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--green-bright)] border border-[var(--green-border)]'
                  : 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
              }`}
            >
              {isInstalled ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isInstalled ? 'Reinstall' : 'Install Mod'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="px-5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('overview')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeSubTab === 'overview'
                ? 'border-[var(--accent-bright)] text-[var(--accent-bright)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('releases')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeSubTab === 'releases'
                ? 'border-[var(--accent-bright)] text-[var(--accent-bright)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Releases ({versions.length})</span>
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeSubTab === 'overview' ? (
            <>
              {/* Summary Teaser */}
              {mod.teaser && (
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                    Summary
                  </h3>
                  <p className="text-[13px] text-[var(--text-primary)] leading-relaxed">
                    {mod.teaser}
                  </p>
                </div>
              )}

              {/* Dependencies Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-muted)] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                    <span>Dependencies</span>
                  </h3>
                  {loadingDeps && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
                </div>

                {dependencies.length > 0 ? (
                  <div className="space-y-1.5">
                    {dependencies.map((dep) => (
                      <div
                        key={dep.guid || dep.id}
                        className="px-3 py-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">{dep.name}</div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                            v{dep.version} · {dep.guid}
                          </div>
                        </div>
                        {dep.isInstalled ? (
                          <span className="text-[11px] font-medium text-[var(--green-bright)] shrink-0 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Installed
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-[var(--accent-bright)] shrink-0">
                            Will auto-resolve
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    {loadingDeps ? 'Checking dependency tree...' : 'No additional dependencies detected for this release.'}
                  </p>
                )}
              </div>

              {/* Latest Release Notes */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                  Release Notes {bestRelease ? `(v${bestRelease.version.replace(/^v/i, '')})` : ''}
                </h3>
                <div className="p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                  {loadingVersions && !bestRelease ? (
                    <div className="flex items-center gap-2 text-[var(--text-muted)] py-3">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-bright)]" />
                      <span>Fetching release notes...</span>
                    </div>
                  ) : bestRelease?.description ? (
                    <SafeHtmlContent html={bestRelease.description} />
                  ) : (
                    <p className="text-[var(--text-muted)]">No release notes provided for this version.</p>
                  )}
                </div>
              </div>

              {/* Technical Metadata */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                  Package Details
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]">
                    <span className="text-[10.5px] text-[var(--text-muted)] block">Forge ID</span>
                    <span className="font-mono text-[var(--text-primary)]">#{mod.id}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]">
                    <span className="text-[10.5px] text-[var(--text-muted)] block">Published</span>
                    <span className="font-mono text-[var(--text-primary)]">
                      {mod.published_at ? new Date(mod.published_at).toLocaleDateString() : '—'}
                    </span>
                  </div>
                  {mod.guid && (
                    <div className="col-span-2 p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]">
                      <span className="text-[10.5px] text-[var(--text-muted)] block">Package GUID</span>
                      <span className="font-mono text-[var(--text-primary)] break-all">{mod.guid}</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Releases Tab */
            <div className="space-y-3">
              {loadingVersions && versions.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-[var(--text-muted)]">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-bright)] mb-2" />
                  <p className="text-xs">Loading release history...</p>
                </div>
              ) : versions.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No version history returned from sp-mod.com.
                </div>
              ) : (
                versions.map((ver, idx) => {
                  const isMatch = Boolean(
                    activeTargetSptVersion &&
                      activeTargetSptVersion !== 'All' &&
                      isSptVersionCompatible(ver.spt_version_constraint, activeTargetSptVersion)
                  );
                  const sizeStr = ver.content_length
                    ? `${(ver.content_length / (1024 * 1024)).toFixed(2)} MB`
                    : null;

                  return (
                    <div
                      key={ver.id || ver.version}
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        isMatch
                          ? 'bg-[var(--bg-elevated)] border-[var(--accent-border)]'
                          : 'bg-[var(--bg-input)] border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold font-mono text-[var(--text-primary)]">
                            v{ver.version.replace(/^v/i, '')}
                          </span>
                          {idx === 0 && (
                            <span className="text-[10.5px] font-semibold text-[var(--accent-bright)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded">
                              Latest
                            </span>
                          )}
                          {ver.spt_version_constraint && (
                            <span
                              className={`text-[10.5px] font-mono px-1.5 py-0.5 rounded border ${
                                isMatch
                                  ? 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-bright)] font-semibold'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              SPT {ver.spt_version_constraint}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onInstallMod(mod, ver.version, activeTargetSptVersion)}
                          className={`h-7 px-3 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                            isMatch
                              ? 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
                              : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                          }`}
                        >
                          <Download className="w-3 h-3" />
                          <span>Install</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        {ver.published_at && (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(ver.published_at).toLocaleDateString()}
                          </span>
                        )}
                        {sizeStr && <span>{sizeStr}</span>}
                        {ver.downloads > 0 && <span>{ver.downloads.toLocaleString()} dl</span>}
                      </div>

                      {ver.description && (
                        <div className="text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)] max-h-32 overflow-y-auto">
                          <SafeHtmlContent html={ver.description} />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
