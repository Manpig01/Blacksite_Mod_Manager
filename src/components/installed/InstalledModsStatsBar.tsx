import React, { useState, useRef, useEffect } from 'react';
import {
  CheckSquare,
  CheckCircle,
  XCircle,
  Folder,
  Trash2,
  RefreshCw,
  ArrowUpCircle,
  Download,
  AlertCircle,
  MoreHorizontal,
  ArchiveRestore,
  FileUp,
  History,
} from 'lucide-react';

interface InstalledModsStatsBarProps {
  totalInstalledCount: number;
  activeCount: number;
  disabledCount: number;
  updateCount: number;
  modsWithMissingDepsCount: number;
  filterMissingOnly: boolean;
  onToggleFilterMissing: () => void;
  isMultiSelectMode: boolean;
  selectedCount: number;
  onToggleMultiSelect: () => void;
  onEnableAll: () => void;
  onDisableAll: () => void;
  onOpenFolder: (target: 'client' | 'server') => void;
  onUninstallAll: () => void;
  onCheckUpdates: () => void;
  onOpenBatchUpdate: () => void;
  onOpenExportModal: () => void;
  onOpenConfigBackup?: () => void;
  onOpenImportModlist?: () => void;
  onOpenActivityLog?: () => void;
  clientModPath?: string;
  serverModPath?: string;
}

export const InstalledModsStatsBar: React.FC<InstalledModsStatsBarProps> = React.memo(
  ({
    totalInstalledCount,
    activeCount,
    disabledCount,
    updateCount,
    modsWithMissingDepsCount,
    filterMissingOnly,
    onToggleFilterMissing,
    isMultiSelectMode,
    selectedCount,
    onToggleMultiSelect,
    onEnableAll,
    onDisableAll,
    onOpenFolder,
    onUninstallAll,
    onCheckUpdates,
    onOpenBatchUpdate,
    onOpenExportModal,
    onOpenConfigBackup,
    onOpenImportModlist,
    onOpenActivityLog,
    clientModPath = 'BepInEx/plugins',
    serverModPath = 'SPT/user/mods',
  }) => {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!menuOpen) return;
      const handleOutside = (e: MouseEvent) => {
        if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
          setMenuOpen(false);
        }
      };
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setMenuOpen(false);
      };
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEsc);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        document.removeEventListener('keydown', handleEsc);
      };
    }, [menuOpen]);

    return (
      <div className="flex items-center justify-between flex-wrap gap-2.5 mb-3 shrink-0">
        {/* Left: Calm Inline Summary & Missing Dependency Filter */}
        <div className="flex items-center gap-3 flex-wrap text-[12.5px]">
          <div className="flex items-center gap-2 font-mono tabular-nums text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">{totalInstalledCount}</span>
            <span>installed</span>
            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
            <span className="text-[var(--green-bright)] font-medium">{activeCount} active</span>
            {disabledCount > 0 && (
              <>
                <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--text-muted)]">{disabledCount} disabled</span>
              </>
            )}
            {updateCount > 0 && (
              <>
                <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--accent-bright)] font-medium">
                  {updateCount} update{updateCount > 1 ? 's' : ''}
                </span>
              </>
            )}
          </div>

          {modsWithMissingDepsCount > 0 && (
            <button
              onClick={onToggleFilterMissing}
              className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 font-medium text-[11.5px] border transition-colors cursor-pointer ${
                filterMissingOnly
                  ? 'bg-[#DC2626] text-white border-[#DC2626]'
                  : 'bg-[var(--danger-soft)] text-[var(--danger-bright)] border-[var(--danger-border)] hover:opacity-90'
              }`}
              title="Filter mods with missing or disabled dependencies"
              type="button"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span className="tabular-nums">{modsWithMissingDepsCount} missing deps</span>
            </button>
          )}
        </div>

        {/* Right: Primary Actions + Overflow Menu */}
        <div className="flex items-center gap-2 flex-wrap">
          {updateCount > 0 && (
            <button
              onClick={onOpenBatchUpdate}
              className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Update all outdated mods in one batch"
              type="button"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              <span className="tabular-nums">Update All ({updateCount})</span>
            </button>
          )}

          <button
            onClick={onCheckUpdates}
            className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Check installed mods against sp-mod.com for updates"
            type="button"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>Check Updates</span>
          </button>

          {onOpenConfigBackup && (
            <button
              onClick={onOpenConfigBackup}
              className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Backup or restore mod configuration snapshots"
              type="button"
            >
              <ArchiveRestore className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
              <span>Backup</span>
            </button>
          )}

          <button
            onClick={onToggleMultiSelect}
            className={`h-8 px-3 rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer text-[12px] font-medium ${
              isMultiSelectMode || selectedCount > 0
                ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)] border-[var(--accent-border)]'
                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
            }`}
            title="Select multiple mods for bulk actions"
            type="button"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{isMultiSelectMode ? 'Done' : 'Select'}</span>
            {selectedCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold">({selectedCount})</span>
            )}
          </button>

          {/* Compact Overflow Actions Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                menuOpen
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="More mod actions (Folders, Enable/Disable All, Export, Uninstall All)"
              aria-label="More mod actions"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl z-40 py-1.5 text-[12.5px] animate-fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEnableAll();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <CheckCircle className="w-3.5 h-3.5 text-[var(--green-bright)]" />
                  <span>Enable All Mods</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDisableAll();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Disable All Mods</span>
                </button>

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFolder('client');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                  title={clientModPath}
                >
                  <Folder className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Open Plugins Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFolder('server');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                  title={serverModPath}
                >
                  <Folder className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Open Server Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenExportModal();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>{selectedCount > 0 ? `Export Selected (${selectedCount})` : 'Export Mod List'}</span>
                </button>
                {onOpenImportModlist && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenImportModlist();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                    <span>Import Modlist JSON</span>
                  </button>
                )}
                {onOpenActivityLog && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenActivityLog();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2.5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                    <span>Activity Log</span>
                  </button>
                )}

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onUninstallAll();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--danger-soft)] text-[var(--danger-bright)] flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Uninstall All Mods</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);

InstalledModsStatsBar.displayName = 'InstalledModsStatsBar';
