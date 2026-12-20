import React from 'react';
import {
  Check,
  ChevronUp,
  ChevronDown,
  GripVertical,
  AlertCircle,
  Plus,
  ArrowUpCircle,
  Tag,
  Sliders,
  Folder,
  Trash2,
  Download,
  Loader2,
  Pin,
} from 'lucide-react';
import { InstalledMod } from '../../types';
import { InstalledModThumbnail } from '../InstalledModThumbnail';
import { HighlightText } from '../HighlightText';

export interface ModDependencyStatus {
  hasMissing: boolean;
  missingUninstalled: string[];
  missingDisabled: { id: string; name: string }[];
  allMissing: string[];
}

interface InstalledModRowCardProps {
  mod: InstalledMod;
  depStatus: ModDependencyStatus;
  searchText: string;
  isMultiSelectMode: boolean;
  isSelected: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onToggleSelect: (modId: string, enableMultiSelect?: boolean) => void;
  onDragStart: (modId: string, e: React.DragEvent) => void;
  onDragOver: (modId: string, e: React.DragEvent) => void;
  onDragLeave: (modId: string) => void;
  onDrop: (modId: string, e: React.DragEvent) => void;
  onDragEnd: () => void;
  onMoveStep: (modId: string, direction: 'up' | 'down') => void;
  onToggleMod: (modId: string) => void;
  onTogglePin?: (modId: string) => void;
  onUpdateMod: (mod: InstalledMod) => void;
  onEditConfigs: (mod: InstalledMod) => void;
  onOpenTagModal: (mod: InstalledMod) => void;
  onFilterByTag: (tagName: string) => void;
  onOpenFolder: (target: 'client' | 'server' | string | string[]) => void;
  onUninstallMod: (modId: string) => void;
  onInstallMissingDependency?: (dependencyId: string) => void;
  installingDepId?: string | null;
  serverModPath?: string;
  clientModPath?: string;
}

const getModFolderPaths = (
  mod: InstalledMod,
  serverModPath = 'SPT/user/mods',
  clientModPath = 'BepInEx/plugins'
): string[] => {
  const paths: string[] = [];

  if (mod.serverPath || mod.clientPath) {
    if (mod.serverPath) {
      paths.push(mod.serverPath);
    }
    if (mod.clientPath) {
      const cleanDir = /\.[a-zA-Z0-9]+$/.test(mod.clientPath)
        ? mod.clientPath.replace(/[\\/][^\\/]+$/, '')
        : mod.clientPath;
      paths.push(cleanDir || mod.clientPath);
    }
    return Array.from(new Set(paths));
  }

  if (mod.kind === 'Server') {
    paths.push(serverModPath);
  } else if (mod.kind === 'Both') {
    paths.push(serverModPath);
    paths.push(clientModPath);
  } else {
    paths.push(clientModPath);
  }

  return Array.from(new Set(paths));
};

const getTagDotColor = (color: string) => {
  switch (color) {
    case 'emerald':
      return 'bg-[#22C55E]';
    case 'amber':
      return 'bg-[#F59E0B]';
    case 'crimson':
      return 'bg-[#EF4444]';
    case 'purple':
      return 'bg-[#A855F7]';
    case 'cyan':
      return 'bg-[#06B6D4]';
    case 'indigo':
      return 'bg-[#6366F1]';
    case 'pink':
      return 'bg-[#EC4899]';
    case 'lime':
      return 'bg-[#84CC16]';
    case 'slate':
      return 'bg-[#94A3B8]';
    case 'orange':
    default:
      return 'bg-[#F59E0B]';
  }
};

export const InstalledModRowCard: React.FC<InstalledModRowCardProps> = React.memo(
  ({
    mod,
    depStatus,
    searchText,
    isMultiSelectMode,
    isSelected,
    isDragging,
    isDragOver,
    onToggleSelect,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd,
    onMoveStep,
    onToggleMod,
    onTogglePin,
    onUpdateMod,
    onEditConfigs,
    onOpenTagModal,
    onFilterByTag,
    onOpenFolder,
    onUninstallMod,
    onInstallMissingDependency,
    installingDepId = null,
    serverModPath = 'SPT/user/mods',
    clientModPath = 'BepInEx/plugins',
  }) => {
    const hasMissingDeps = depStatus.hasMissing;
    const paths = getModFolderPaths(mod, serverModPath, clientModPath);
    const hasBothFolders = Boolean(mod.serverPath && mod.clientPath && paths.length > 1);

    const kindLabel = mod.kind === 'Both' ? 'Hybrid' : mod.kind === 'Server' ? 'Server' : 'Client';
    const layoutLabel = mod.serverPath?.includes('SPT_Runtime')
      ? 'SPT 4.1+'
      : mod.serverPath?.includes('SPT/user/mods') || (mod.kind === 'Server' && serverModPath.startsWith('SPT/'))
      ? 'SPT 4.0'
      : mod.serverPath
      ? 'SPT 3.x'
      : mod.clientPath
      ? 'BepInEx'
      : '';

    return (
      <div
        draggable={!mod.isDisabled && !isMultiSelectMode}
        onDragStart={(e) => onDragStart(mod.id, e)}
        onDragOver={(e) => onDragOver(mod.id, e)}
        onDragLeave={() => onDragLeave(mod.id)}
        onDrop={(e) => onDrop(mod.id, e)}
        onDragEnd={onDragEnd}
        onClick={() => {
          if (isMultiSelectMode) {
            onToggleSelect(mod.id);
          }
        }}
        className={`rounded-xl border transition-colors group ${
          isSelected
            ? 'bg-[var(--accent-soft)] border-[var(--accent-bright)]'
            : isDragging
            ? 'opacity-40 border-dashed border-[var(--accent-bright)]'
            : isDragOver
            ? 'bg-[var(--accent-soft)] border-[var(--accent-bright)]'
            : hasMissingDeps
            ? 'bg-[var(--bg-surface)] border-[var(--danger-border)]'
            : mod.isDisabled
            ? 'bg-[var(--bg-sidebar)] border-[var(--border-subtle)] opacity-70 hover:opacity-90'
            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
        }`}
      >
        {/* Main Scannable Row */}
        <div className="px-3.5 py-2.5 flex items-center gap-3 min-h-[66px]">
          {/* Select Checkbox */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(mod.id, true);
            }}
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              isSelected
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white opacity-100'
                : isMultiSelectMode
                ? 'bg-[var(--bg-input)] border-[var(--border-strong)] hover:border-[var(--accent-bright)] opacity-100'
                : 'bg-[var(--bg-input)] border-[var(--border-strong)] opacity-0 group-hover:opacity-100'
            }`}
            title={isSelected ? 'Deselect mod' : 'Select mod for bulk actions'}
            aria-label={isSelected ? `Deselect ${mod.name}` : `Select ${mod.name}`}
          >
            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
          </button>

          {/* Drag Grip + Compact Up/Down Order Step */}
          <div
            className={`flex items-center gap-0.5 shrink-0 select-none ${
              mod.isDisabled || isMultiSelectMode
                ? 'opacity-25 cursor-not-allowed'
                : 'text-[var(--text-muted)] cursor-grab active:cursor-grabbing'
            }`}
            title={
              isMultiSelectMode
                ? 'Drag reorder disabled in multi-select mode'
                : mod.isDisabled
                ? 'Disabled mods cannot be reordered'
                : `Drag to reorder (Load Order #${mod.loadOrder ?? '?'})`
            }
          >
            <GripVertical className="w-3.5 h-3.5" />
            <div className="flex flex-col -space-y-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                disabled={mod.isDisabled || isMultiSelectMode}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveStep(mod.id, 'up');
                }}
                className="p-0.5 hover:text-[var(--accent-bright)] disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                title="Move up in load order"
                aria-label={`Move ${mod.name} up`}
              >
                <ChevronUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={mod.isDisabled || isMultiSelectMode}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveStep(mod.id, 'down');
                }}
                className="p-0.5 hover:text-[var(--accent-bright)] disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                title="Move down in load order"
                aria-label={`Move ${mod.name} down`}
              >
                <ChevronDown className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Load Order Index */}
          <div className="w-9 text-right shrink-0 font-mono tabular-nums text-[11.5px]">
            {!mod.isDisabled && typeof mod.loadOrder === 'number' ? (
              <span className="text-[var(--text-secondary)] font-medium" title={`Load order #${mod.loadOrder}`}>
                #{String(mod.loadOrder).padStart(2, '0')}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]" title="Disabled">
                —
              </span>
            )}
          </div>

          {/* Compact Square Thumbnail */}
          <InstalledModThumbnail mod={mod} compact />

          {/* Center: Mod Identity + Inline Metadata */}
          <div className="flex-1 min-w-0">
            {/* Line 1: Name + Version + Warnings */}
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className={`text-[14px] font-semibold truncate tracking-tight ${
                  hasMissingDeps ? 'text-[var(--danger-bright)]' : 'text-[var(--text-primary)]'
                }`}
                title={mod.name}
              >
                <HighlightText text={mod.name} query={searchText} />
              </h3>

              {mod.hasUpdate ? (
                <span
                  className="font-mono tabular-nums text-[11px] font-semibold text-[var(--accent-bright)] shrink-0 flex items-center gap-1"
                  title={`Installed: v${mod.version} · Latest: v${mod.latestVersion}`}
                >
                  <ArrowUpCircle className="w-3 h-3" />
                  <span>
                    v{mod.version.replace(/^v/i, '')} → v{mod.latestVersion?.replace(/^v/i, '')}
                  </span>
                </span>
              ) : (
                <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0">
                  v{mod.version.replace(/^v/i, '')}
                </span>
              )}

              {hasMissingDeps && (
                <span className="text-[11px] font-medium text-[var(--danger-bright)] flex items-center gap-1 shrink-0">
                  <AlertCircle className="w-3 h-3" />
                  <span>Missing dependency</span>
                </span>
              )}

              {mod.isPinned && (
                <span
                  className="text-[10.5px] font-medium text-[var(--info-bright)] bg-[var(--info-soft)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded inline-flex items-center gap-1 shrink-0"
                  title="Pinned: skipped during auto-update checks and bulk actions"
                >
                  <Pin className="w-2.5 h-2.5 fill-current" />
                  <span>Pinned</span>
                </span>
              )}
            </div>

            {/* Line 2: Quiet Inline Metadata & Custom Tags */}
            <div className="flex items-center gap-1.5 mt-0.5 text-[12px] text-[var(--text-secondary)] min-w-0 flex-wrap">
              <span className="truncate max-w-[140px]">
                <HighlightText text={mod.author} query={searchText} />
              </span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span>
                <HighlightText text={kindLabel} query={searchText} />
              </span>
              {layoutLabel && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">{layoutLabel}</span>
                </>
              )}
              {mod.categoryTitle && (
                <>
                  <span className="text-[var(--text-muted)] hidden md:inline" aria-hidden="true">·</span>
                  <span className="text-[var(--text-muted)] truncate hidden md:inline">
                    <HighlightText text={mod.categoryTitle} query={searchText} />
                  </span>
                </>
              )}

              {/* Custom Tags Inline */}
              {mod.tags && mod.tags.length > 0 && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {mod.tags.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFilterByTag(t.name);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        title={`Filter by tag "${t.name}"`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${getTagDotColor(t.color)}`} />
                        <span>
                          <HighlightText text={t.name} query={searchText} />
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenTagModal(mod);
                }}
                className="opacity-0 group-hover:opacity-100 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-bright)] inline-flex items-center gap-0.5 ml-1 transition-opacity cursor-pointer"
                title="Add or edit tags"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Tag</span>
              </button>
            </div>
          </div>

          {/* Right: Status Switch & Compact Row Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            {mod.hasUpdate && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateMod(mod);
                }}
                className="h-7 px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer mr-1"
                title={`Update to v${mod.latestVersion}`}
                type="button"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>Update</span>
              </button>
            )}

            {/* Clean Enable / Disable Toggle */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleMod(mod.id);
              }}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer border ${
                mod.isDisabled
                  ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                  : 'bg-[var(--green-soft)] hover:bg-[var(--green-soft)] text-[var(--green-bright)] border-[var(--green-border)]'
              }`}
              title={mod.isDisabled ? 'Enable mod' : 'Disable mod (.disabled suffix)'}
              type="button"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  mod.isDisabled ? 'bg-[var(--text-muted)]' : 'bg-[var(--green-bright)]'
                }`}
              />
              <span>{mod.isDisabled ? 'Disabled' : 'Active'}</span>
            </button>

            {/* Config Editor */}
            {mod.configFiles && mod.configFiles.length > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onEditConfigs(mod);
                }}
                className="h-7 w-7 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
                title={`Edit config (${mod.configFiles.length} file${mod.configFiles.length > 1 ? 's' : ''})`}
                aria-label={`Edit configuration for ${mod.name}`}
                type="button"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Manage Tags */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenTagModal(mod);
              }}
              className="h-7 w-7 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
              title="Manage tags"
              aria-label={`Manage tags for ${mod.name}`}
              type="button"
            >
              <Tag className="w-3.5 h-3.5" />
            </button>

            {/* Pin / Lock Mod */}
            {onTogglePin && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin(mod.id);
                }}
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  mod.isPinned
                    ? 'bg-[var(--info-soft)] text-[var(--info-bright)] hover:bg-[var(--bg-hover)]'
                    : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title={
                  mod.isPinned
                    ? 'Unpin mod (include in auto-updates and bulk actions)'
                    : 'Pin mod (skip auto-updates and bulk actions)'
                }
                aria-label={mod.isPinned ? `Unpin ${mod.name}` : `Pin ${mod.name}`}
                type="button"
              >
                <Pin className={`w-3.5 h-3.5 ${mod.isPinned ? 'fill-current' : ''}`} />
              </button>
            )}

            {/* Show in Folder (preserves dual-folder hybrid behavior) */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (hasBothFolders) {
                  onOpenFolder(paths);
                } else {
                  onOpenFolder(paths[0] || clientModPath);
                }
              }}
              className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer relative ${
                hasBothFolders
                  ? 'bg-[var(--info-soft)] text-[var(--info-bright)] hover:bg-[var(--bg-hover)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title={
                hasBothFolders
                  ? `Open both client & server folders (${paths.join(' + ')})`
                  : `Open folder (${paths[0] || 'mod folder'})`
              }
              aria-label={hasBothFolders ? 'Open both client and server mod folders' : 'Open mod folder'}
              type="button"
            >
              <Folder className="w-3.5 h-3.5" />
              {hasBothFolders && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#0284C7] text-white text-[8.5px] font-mono font-bold flex items-center justify-center">
                  2
                </span>
              )}
            </button>

            {/* Uninstall */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUninstallMod(mod.id);
              }}
              className="h-7 w-7 rounded-md bg-[var(--bg-elevated)] hover:bg-[#DC2626] text-[var(--text-muted)] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Uninstall mod"
              aria-label={`Uninstall ${mod.name}`}
              type="button"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Missing Dependencies Strip (only rendered when needed) */}
        {hasMissingDeps && (
          <div className="px-4 py-2 bg-[var(--danger-soft)] border-t border-[var(--danger-border)] rounded-b-xl flex items-center justify-between gap-3 flex-wrap text-[11.5px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[var(--danger-bright)]">Required:</span>
              {depStatus.missingUninstalled.map((missingId) => {
                const isInstallingThis = installingDepId === missingId;
                return (
                  <span
                    key={missingId}
                    className="inline-flex items-center gap-1.5 font-mono text-[var(--text-primary)]"
                  >
                    <HighlightText text={missingId} query={searchText} />
                    <span className="font-sans text-[var(--danger-bright)]">(not installed)</span>
                    {onInstallMissingDependency && (
                      <button
                        type="button"
                        disabled={Boolean(installingDepId)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onInstallMissingDependency(missingId);
                        }}
                        className="font-sans text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-bright)] disabled:opacity-50 text-white inline-flex items-center gap-1 cursor-pointer disabled:cursor-wait transition-colors"
                        title={`Find and install ${missingId} from sp-mod.com`}
                      >
                        {isInstallingThis ? (
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        ) : (
                          <Download className="w-2.5 h-2.5" />
                        )}
                        <span>{isInstallingThis ? 'Finding...' : 'Install'}</span>
                      </button>
                    )}
                  </span>
                );
              })}
              {depStatus.missingDisabled.map((dis) => (
                <span key={dis.id} className="inline-flex items-center gap-1.5 font-mono text-[var(--text-primary)]">
                  <span>
                    <HighlightText text={dis.name} query={searchText} />
                  </span>
                  <span className="font-sans text-[var(--accent-bright)]">(disabled)</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMod(dis.id);
                    }}
                    className="font-sans text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white cursor-pointer transition-colors"
                  >
                    Enable Now
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);

InstalledModRowCard.displayName = 'InstalledModRowCard';
