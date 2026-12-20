import React from 'react';
import {
  Download,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Check,
  Info,
} from 'lucide-react';
import { Addon } from '../../types';
import { AddonThumbnail } from '../AddonThumbnail';

interface AddonCardProps {
  addon: Addon;
  parentInstalled: boolean;
  alreadyInstalled: boolean;
  onInspect: (addon: Addon) => void;
  onInstall: (addon: Addon) => void;
  onFilterByParentMod: (modId: number, modName: string) => void;
}

export const AddonCard: React.FC<AddonCardProps> = React.memo(
  ({
    addon,
    parentInstalled,
    alreadyInstalled,
    onInspect,
    onInstall,
    onFilterByParentMod,
  }) => {
    const latestVer = addon.versions && addon.versions.length > 0 ? addon.versions[0] : null;

    return (
      <article className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-xl overflow-hidden flex flex-col transition-colors group">
        {/* Clean Banner Thumbnail */}
        <div
          onClick={() => onInspect(addon)}
          className="h-32 bg-[var(--bg-input)] relative overflow-hidden flex items-center justify-center border-b border-[var(--border-subtle)] cursor-pointer"
        >
          <AddonThumbnail
            addon={addon}
            className="group-hover:scale-105 transition-transform duration-300"
          />

          {latestVer && (
            <span className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-[var(--bg-canvas)]/85 backdrop-blur-xs border border-[var(--border-subtle)] text-[10.5px] font-mono tabular-nums rounded-md text-[var(--text-secondary)]">
              v{latestVer.version}
            </span>
          )}

          {alreadyInstalled && (
            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[var(--bg-canvas)]/85 backdrop-blur-xs border border-[var(--green-border)] text-[var(--green-bright)] text-[10.5px] font-semibold rounded-md flex items-center gap-1">
              <Check className="w-3 h-3" />
              <span>Installed</span>
            </span>
          )}
        </div>

        {/* Body */}
        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div>
            <h3
              onClick={() => onInspect(addon)}
              className="text-[14.5px] font-semibold text-[var(--text-primary)] line-clamp-1 group-hover:text-[var(--accent-bright)] transition-colors cursor-pointer"
              title={addon.name}
            >
              {addon.name}
            </h3>

            <div className="text-[12px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5">
              <span className="truncate">by {addon.authors?.[0]?.name || 'Community'}</span>
              {addon.downloads !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{addon.downloads.toLocaleString()} dl</span>
                </>
              )}
            </div>

            <p className="text-[12.5px] text-[var(--text-secondary)] mt-2 line-clamp-2 leading-[1.45]">
              {addon.teaser ||
                (addon.description ? addon.description.replace(/<[^>]*>/g, '') : '') ||
                'Modular preset or extension for SPT.'}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
            {/* Clean Inline Parent Mod Relationship */}
            {addon.mod ? (
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  {parentInstalled ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--green-bright)]" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[var(--accent-bright)]" />
                  )}
                  <span
                    className={`truncate ${
                      parentInstalled ? 'text-[var(--text-secondary)]' : 'text-[var(--accent-bright)]'
                    }`}
                    title={`Requires parent mod: ${addon.mod.name}`}
                  >
                    {addon.mod.name}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFilterByParentMod(addon.mod!.id, addon.mod!.name);
                  }}
                  className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  title="Filter all addons for this parent mod"
                >
                  Filter
                </button>
              </div>
            ) : (
              <div className="text-[11.5px] text-[var(--text-muted)]">Standalone component</div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onInstall(addon)}
                className={`flex-1 h-8 px-3 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  alreadyInstalled
                    ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--green-bright)] border border-[var(--green-border)]'
                    : parentInstalled
                    ? 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
                    : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                }`}
              >
                {alreadyInstalled ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                <span>{alreadyInstalled ? 'Reinstall' : 'Install'}</span>
              </button>

              <button
                type="button"
                onClick={() => onInspect(addon)}
                className="h-8 w-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg flex items-center justify-center transition-colors cursor-pointer"
                title="Inspect details and versions"
                aria-label={`Inspect ${addon.name}`}
              >
                <Info className="w-3.5 h-3.5" />
              </button>

              <a
                href={`https://sp-mod.com/addon/${addon.id}/${addon.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 w-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg flex items-center justify-center transition-colors"
                title="View on sp-mod.com"
                aria-label={`Open ${addon.name} on sp-mod.com`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </article>
    );
  }
);

AddonCard.displayName = 'AddonCard';
