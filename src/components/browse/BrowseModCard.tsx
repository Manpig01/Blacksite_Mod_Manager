import React from 'react';
import { History, ExternalLink, Download, Heart, ThumbsUp, Check } from 'lucide-react';
import { Mod } from '../../types';
import { ModThumbnail } from '../ModThumbnail';

export function formatForgeDate(dateString?: string | null): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);

  if (diffHours < 24 && date.getDate() === now.getDate()) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth()) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

interface BrowseModCardProps {
  mod: Mod;
  isInstalled: boolean;
  isFavorite: boolean;
  displayVersion: string;
  matchingVersion?: string;
  activeTargetSptVersion: string;
  onToggleFavorite: (mod: Mod, e?: React.MouseEvent) => void;
  onOpenVersions: (mod: Mod) => void;
  onInstallMod: (mod: Mod, version?: string, targetSptVersion?: string) => void;
  onSelectMod?: (mod: Mod) => void;
}

export const BrowseModCard: React.FC<BrowseModCardProps> = React.memo(
  ({
    mod,
    isInstalled,
    isFavorite,
    displayVersion,
    matchingVersion,
    activeTargetSptVersion,
    onToggleFavorite,
    onOpenVersions,
    onInstallMod,
    onSelectMod,
  }) => {
    const authorName = mod.owner?.name || 'Unknown';
    const formattedDate = formatForgeDate(mod.published_at);

    return (
      <article
        onClick={() => onSelectMod?.(mod)}
        className="min-h-[184px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] rounded-xl p-4 transition-colors flex gap-4 relative group cursor-pointer"
      >
        {/* Thumbnail */}
        <ModThumbnail mod={mod} className="!w-[112px] !h-[112px] !rounded-lg self-start mt-0.5" />

        {/* Content Column */}
        <div className="flex-1 flex flex-col justify-between min-w-0">
          <div>
            {/* Top Line: Title + Version + Favorite */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex items-baseline gap-2">
                <h3
                  className="text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-bright)] transition-colors tracking-tight truncate"
                  title={mod.name}
                >
                  {mod.name}
                </h3>
                {displayVersion && (
                  <span
                    className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0"
                    title={`Release version: ${displayVersion}`}
                  >
                    {displayVersion}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(mod, e);
                }}
                className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                  isFavorite
                    ? 'text-[var(--danger-bright)] bg-[var(--danger-soft)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--danger-bright)] hover:bg-[var(--bg-elevated)] opacity-70 group-hover:opacity-100'
                }`}
                title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-label={isFavorite ? `Remove ${mod.name} from favorites` : `Add ${mod.name} to favorites`}
              >
                <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Clean Inline Metadata (Zero Pill Soup) */}
            <div className="flex items-center gap-1.5 mt-1 text-[12px] text-[var(--text-secondary)] flex-wrap">
              <span className="truncate max-w-[140px]">by {authorName}</span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11.5px] text-[var(--accent-bright)] font-medium">
                SPT {activeTargetSptVersion}
              </span>
              {mod.category?.title && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                  <span className="truncate">{mod.category.title}</span>
                </>
              )}
              {mod.fika_compatibility && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                  <span className="text-[var(--green-bright)] font-medium">Fika</span>
                </>
              )}
              {mod.featured && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                  <span className="text-[var(--accent-bright)] font-medium">Featured</span>
                </>
              )}
            </div>

            {/* 2-Line Teaser */}
            <p
              className="text-[12.5px] text-[var(--text-secondary)] mt-2.5 line-clamp-2 leading-[1.45]"
              title={mod.teaser || ''}
            >
              {mod.teaser || 'No description provided.'}
            </p>
          </div>

          {/* Bottom Metrics & Actions */}
          <div className="flex items-center justify-between pt-3 mt-3 border-t border-[var(--border-subtle)] gap-2">
            <div className="flex items-center gap-3 text-[11.5px] text-[var(--text-muted)] min-w-0">
              <span
                className="flex items-center gap-1 font-mono tabular-nums"
                title={`${mod.downloads.toLocaleString()} downloads`}
              >
                <Download className="w-3 h-3" />
                <span>{mod.downloads.toLocaleString()}</span>
              </span>

              {mod.endorsements_count > 0 && (
                <span
                  className="hidden sm:flex items-center gap-1 font-mono tabular-nums"
                  title={`${mod.endorsements_count} endorsements`}
                >
                  <ThumbsUp className="w-3 h-3" />
                  <span>{mod.endorsements_count}</span>
                </span>
              )}

              {formattedDate && (
                <span className="truncate hidden sm:inline" title={mod.published_at || ''}>
                  {formattedDate}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenVersions(mod);
                }}
                className="h-7 px-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-md text-[11.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                title="Pick a specific release"
                type="button"
              >
                <History className="w-3 h-3" />
                <span>Versions</span>
              </button>

              {mod.detail_url && (
                <a
                  href={mod.detail_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="h-7 w-7 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md flex items-center justify-center transition-colors"
                  title="Open on sp-mod.com"
                  aria-label={`Open ${mod.name} on sp-mod.com`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const ver = matchingVersion || (displayVersion ? displayVersion.replace(/^v/i, '') : undefined);
                  onInstallMod(mod, ver, activeTargetSptVersion);
                }}
                className={`h-7 px-3 rounded-md text-[11.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isInstalled
                    ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--green-bright)] border border-[var(--green-border)]'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
                }`}
                title={`Download and install ${mod.name} ${displayVersion} for SPT ${activeTargetSptVersion}`}
                type="button"
              >
                {isInstalled ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                <span>{isInstalled ? 'Reinstall' : 'Install'}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }
);

BrowseModCard.displayName = 'BrowseModCard';
