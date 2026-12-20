import React, { useState, useRef, useEffect } from 'react';
import {
  Folder,
  Play,
  RefreshCw,
  ChevronDown,
  Settings,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { SettingsState } from '../types';
import { NavTabId } from './Sidebar';

interface HeaderProps {
  activeTab: NavTabId;
  settings: SettingsState;
  onUpdateSettings: (newSettings: Partial<SettingsState>) => void;
  onPickDirectory: () => void;
  onRescanMods?: (customPath?: string) => void;
  isScanningMods?: boolean;
  onLaunchSpt: () => void;
  onOpenSettingsTab?: () => void;
  onOpenCommandPalette?: () => void;
  isLaunching?: boolean;
  isServerRunning?: boolean;
}

const TAB_META: Record<NavTabId, { title: string; subtitle: string }> = {
  browse: {
    title: 'Browse Mods',
    subtitle: 'Discover and install mods from sp-mod.com',
  },
  addons: {
    title: 'Addons',
    subtitle: 'Extensions and patches for installed parent mods',
  },
  installed: {
    title: 'Installed Mods',
    subtitle: 'Manage load order, configs, tags, and updates',
  },
  settings: {
    title: 'Settings',
    subtitle: 'SPT directory paths, appearance, and extraction engine',
  },
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  settings,
  onUpdateSettings,
  onPickDirectory,
  onRescanMods,
  isScanningMods = false,
  onLaunchSpt,
  onOpenSettingsTab,
  onOpenCommandPalette,
  isLaunching = false,
  isServerRunning = false,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const hasDirectory = Boolean(settings.sptDirectory && settings.sptDirectory.trim().length > 0);
  const shortFolderName = hasDirectory
    ? settings.sptDirectory.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || settings.sptDirectory
    : 'Set SPT Folder';
  const meta = TAB_META[activeTab];

  useEffect(() => {
    if (!switcherOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitcherOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [switcherOpen]);

  return (
    <div className="h-[54px] bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] px-5 flex items-center justify-between gap-4 shrink-0">
      {/* Left: Active View Heading */}
      <div className="min-w-0 flex items-baseline gap-3">
        <h1 className="text-[16px] font-bold text-[var(--text-primary)] tracking-tight whitespace-nowrap">
          {meta.title}
        </h1>
        <span className="hidden lg:inline text-[12px] text-[var(--text-muted)] truncate">
          {meta.subtitle}
        </span>
      </div>

      {/* Right: Command Palette Trigger + Compact SPT Switcher + Primary Launch CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden md:flex h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] items-center gap-2 transition-colors cursor-pointer"
            title="Open Command Palette (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Commands</span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Ctrl K
            </kbd>
          </button>
        )}

        {/* Compact Switcher Popover Trigger */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className={`h-8 px-3 rounded-lg border text-[12.5px] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              switcherOpen
                ? 'bg-[var(--bg-elevated)] border-[var(--accent-border)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'
            }`}
            title="Configure SPT version or installation folder"
          >
            {!hasDirectory ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-bright)] shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-[var(--accent-bright)] shrink-0" />
            )}
            <span className="font-mono tabular-nums font-medium text-[12px]">
              SPT {settings.sptVersion || '4.0'}
            </span>
            <span className="text-[var(--text-muted)]" aria-hidden="true">
              ·
            </span>
            <span className="text-[12px] text-[var(--text-secondary)] max-w-[130px] truncate">
              {shortFolderName}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                switcherOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Compact Popover Panel */}
          {switcherOpen && (
            <div className="absolute right-0 mt-2 w-[310px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl z-50 overflow-hidden animate-fade-in">
              {/* SPT Version & Quick Rescan */}
              <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12px] text-[var(--text-secondary)] font-medium">
                    SPT Version
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={settings.sptVersion}
                      onChange={(e) => onUpdateSettings({ sptVersion: e.target.value })}
                      className="w-[88px] h-7 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-md px-2 text-[12px] font-mono tabular-nums text-[var(--text-primary)] focus:outline-none"
                      title="Installed SPT version (e.g. 4.0.12)"
                    />
                    {onRescanMods && (
                      <button
                        type="button"
                        disabled={isScanningMods}
                        onClick={() => onRescanMods(settings.sptDirectory)}
                        className="h-7 px-2 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        title="Rescan SPT directory on disk"
                      >
                        <RefreshCw
                          className={`w-3 h-3 text-[var(--accent-bright)] ${
                            isScanningMods ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Scan</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Directory summary */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-muted)]">SPT Directory</span>
                    {!hasDirectory && (
                      <span className="text-[var(--accent-bright)] font-medium">Not set</span>
                    )}
                  </div>
                  <div
                    className="px-2.5 py-1.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11.5px] font-mono text-[var(--text-secondary)] truncate"
                    title={settings.sptDirectory || 'No SPT folder selected'}
                  >
                    {settings.sptDirectory || 'No folder configured'}
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-3 py-2.5 bg-[var(--bg-sidebar)] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onPickDirectory();
                  }}
                  className="h-7 px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-[11.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Folder className="w-3.5 h-3.5" />
                  <span>Set Folder</span>
                </button>

                {onOpenSettingsTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onOpenSettingsTab();
                    }}
                    className="h-7 px-2.5 rounded-md text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Full Path Settings</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Primary Action: Launch SPT */}
        <button
          onClick={onLaunchSpt}
          className={`h-8 px-3.5 rounded-lg text-[12.5px] font-semibold text-white flex items-center gap-2 transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
            isServerRunning
              ? 'bg-[#15803D] hover:bg-[#16A34A] ring-1 ring-[#22C55E]/40'
              : 'bg-[#16A34A] hover:bg-[#15803D]'
          }`}
          title={
            isServerRunning
              ? 'SPT.Server is actively running on 127.0.0.1:6969. Click to view console or stop.'
              : 'Start SPT.Server.exe, watch console until ready, then chain SPT.Launcher.exe'
          }
          type="button"
        >
          {isServerRunning ? (
            <>
              <span className="w-2 h-2 rounded-full bg-[#4ADE80]" />
              <span>SPT Running</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isLaunching ? 'Launching...' : 'Launch SPT'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
