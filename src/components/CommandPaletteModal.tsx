import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Compass,
  Puzzle,
  Package,
  Settings,
  Play,
  RefreshCw,
  Download,
  Folder,
  Sun,
  Moon,
  Sliders,
  Power,
  FileDown,
  CornerDownLeft,
  ArchiveRestore,
  FileUp,
  MonitorDown,
  Keyboard,
  History,
} from 'lucide-react';
import { InstalledMod } from '../types';
import { NavTabId } from './Sidebar';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  installedMods: InstalledMod[];
  theme: 'dark' | 'light';
  isServerRunning: boolean;
  onNavigateTab: (tab: NavTabId) => void;
  onLaunchSpt: () => void;
  onCheckUpdates: () => void;
  onRescanDirectory: () => void;
  onOpenQueue: () => void;
  onPickDirectory: () => void;
  onToggleTheme: () => void;
  onOpenExportMods: () => void;
  onOpenConfigBackup?: () => void;
  onOpenImportModlist?: () => void;
  onOpenDownloadModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onOpenActivityLog?: () => void;
  onEditModConfig: (mod: InstalledMod) => void;
  onToggleMod: (modId: string) => void;
}

interface CommandItem {
  id: string;
  section: 'Actions' | 'Navigation' | 'Installed Mods';
  label: string;
  subtitle?: string;
  badge?: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  installedMods,
  theme,
  isServerRunning,
  onNavigateTab,
  onLaunchSpt,
  onCheckUpdates,
  onRescanDirectory,
  onOpenQueue,
  onPickDirectory,
  onToggleTheme,
  onOpenExportMods,
  onOpenConfigBackup,
  onOpenImportModlist,
  onOpenDownloadModal,
  onOpenShortcutsModal,
  onOpenActivityLog,
  onEditModConfig,
  onToggleMod,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [isOpen]);

  const allCommands = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'act-launch',
        section: 'Actions',
        label: isServerRunning ? 'Open SPT Server Console' : 'Launch SPT Server & Client',
        subtitle: isServerRunning ? 'SPT.Server is running on 127.0.0.1:6969' : 'Start SPT.Server.exe and chain launcher',
        keywords: 'launch play start server spt console terminal',
        icon: Play,
        onSelect: onLaunchSpt,
      },
      {
        id: 'act-updates',
        section: 'Actions',
        label: 'Check for Mod Updates',
        subtitle: 'Compare installed mods against sp-mod.com',
        keywords: 'update check version outdated upgrade forge',
        icon: RefreshCw,
        onSelect: onCheckUpdates,
      },
      {
        id: 'act-rescan',
        section: 'Actions',
        label: 'Rescan SPT Directory on Disk',
        subtitle: 'Refresh installed mods and config files from disk',
        keywords: 'scan rescan disk folder refresh detect',
        icon: RefreshCw,
        onSelect: onRescanDirectory,
      },
      {
        id: 'act-queue',
        section: 'Actions',
        label: 'Open Installation Queue',
        subtitle: 'View active downloads, extractions, and history',
        keywords: 'queue download install progress jobs',
        icon: Download,
        onSelect: onOpenQueue,
      },
      {
        id: 'act-folder',
        section: 'Actions',
        label: 'Set SPT Root Directory',
        subtitle: 'Choose your Single Player Tarkov installation folder',
        keywords: 'directory path folder spt root pick browse',
        icon: Folder,
        onSelect: onPickDirectory,
      },
      {
        id: 'act-theme',
        section: 'Actions',
        label: theme === 'light' ? 'Switch to Obsidian Dark Theme' : 'Switch to Crisp Light Theme',
        subtitle: 'Toggle application appearance',
        keywords: 'theme dark light obsidian appearance color',
        icon: theme === 'light' ? Moon : Sun,
        onSelect: onToggleTheme,
      },
      {
        id: 'act-export',
        section: 'Actions',
        label: 'Export Installed Mods List',
        subtitle: 'Download loadout as JSON manifest or CSV',
        keywords: 'export json csv backup manifest share list',
        icon: FileDown,
        onSelect: onOpenExportMods,
      },
      ...(onOpenImportModlist
        ? [
            {
              id: 'act-import-modlist',
              section: 'Actions' as const,
              label: 'Import Modlist JSON',
              subtitle: 'Preview and reinstall missing mods from an exported list',
              keywords: 'import json modlist restore reinstall manifest',
              icon: FileUp,
              onSelect: onOpenImportModlist,
            },
          ]
        : []),
      ...(onOpenConfigBackup
        ? [
            {
              id: 'act-config-backup',
              section: 'Actions' as const,
              label: 'Backup & Restore Mod Configs',
              subtitle: 'Create timestamped snapshots or restore previous settings',
              keywords: 'backup restore snapshot config settings json',
              icon: ArchiveRestore,
              onSelect: onOpenConfigBackup,
            },
          ]
        : []),
      ...(onOpenDownloadModal
        ? [
            {
              id: 'act-app-update',
              section: 'Actions' as const,
              label: 'Desktop Builds & App Updates',
              subtitle: 'Download Rust / Tauri v2 builds and check GitHub Releases',
              keywords: 'desktop tauri rust download release update app',
              icon: MonitorDown,
              onSelect: onOpenDownloadModal,
            },
          ]
        : []),
      ...(onOpenActivityLog
        ? [
            {
              id: 'act-activity-log',
              section: 'Actions' as const,
              label: 'Mod Activity Log',
              subtitle: 'Review recent installs, updates, uninstalls, toggles, and pins',
              keywords: 'activity log history audit timeline installs updates uninstalls',
              icon: History,
              onSelect: onOpenActivityLog,
            },
          ]
        : []),
      ...(onOpenShortcutsModal
        ? [
            {
              id: 'act-shortcuts',
              section: 'Actions' as const,
              label: 'Keyboard Shortcuts',
              subtitle: 'View global, editor, and drag-and-drop hotkeys',
              keywords: 'keyboard shortcuts hotkeys help cheat sheet keys',
              icon: Keyboard,
              onSelect: onOpenShortcutsModal,
            },
          ]
        : []),
    ];

    const nav: CommandItem[] = [
      {
        id: 'nav-browse',
        section: 'Navigation',
        label: 'Go to Browse Mods',
        subtitle: 'Discover and install mods from sp-mod.com',
        keywords: 'browse catalog search mods forge',
        icon: Compass,
        onSelect: () => onNavigateTab('browse'),
      },
      {
        id: 'nav-addons',
        section: 'Navigation',
        label: 'Go to Addons',
        subtitle: 'Extensions and patches for installed parent mods',
        keywords: 'addons patches extensions plugins',
        icon: Puzzle,
        onSelect: () => onNavigateTab('addons'),
      },
      {
        id: 'nav-installed',
        section: 'Navigation',
        label: 'Go to Installed Mods',
        subtitle: `Manage ${installedMods.length} installed mods, configs, and load order`,
        keywords: 'installed loadout library manage load order',
        icon: Package,
        onSelect: () => onNavigateTab('installed'),
      },
      {
        id: 'nav-settings',
        section: 'Navigation',
        label: 'Go to Settings',
        subtitle: 'SPT paths, theme, CPU tuning, and diagnostics',
        keywords: 'settings preferences config cpu cache logs',
        icon: Settings,
        onSelect: () => onNavigateTab('settings'),
      },
    ];

    const modItems: CommandItem[] = installedMods.map((mod) => {
      const hasConfigs = mod.configFiles && mod.configFiles.length > 0;
      return {
        id: `mod-${mod.id}`,
        section: 'Installed Mods',
        label: mod.name,
        subtitle: `v${mod.version.replace(/^v/i, '')} · ${mod.author} · ${mod.isDisabled ? 'Disabled' : 'Active'}`,
        badge: hasConfigs ? 'Edit Config' : mod.isDisabled ? 'Enable' : 'Disable',
        keywords: `${mod.name} ${mod.author} ${mod.id} ${mod.kind} ${mod.categoryTitle || ''} ${(mod.tags || [])
          .map((t) => t.name)
          .join(' ')}`,
        icon: hasConfigs ? Sliders : Power,
        onSelect: () => {
          if (hasConfigs) {
            onEditModConfig(mod);
          } else {
            onToggleMod(mod.id);
          }
        },
      };
    });

    return [...actions, ...nav, ...modItems];
  }, [
    installedMods,
    theme,
    isServerRunning,
    onLaunchSpt,
    onCheckUpdates,
    onRescanDirectory,
    onOpenQueue,
    onPickDirectory,
    onToggleTheme,
    onOpenExportMods,
    onOpenConfigBackup,
    onOpenImportModlist,
    onOpenDownloadModal,
    onOpenActivityLog,
    onOpenShortcutsModal,
    onNavigateTab,
    onEditModConfig,
    onToggleMod,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show actions, navigation, and first 8 installed mods by default
      const base = allCommands.filter((c) => c.section !== 'Installed Mods');
      const mods = allCommands.filter((c) => c.section === 'Installed Mods').slice(0, 8);
      return [...base, ...mods];
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allCommands
      .filter((item) => {
        const haystack = `${item.label} ${item.subtitle || ''} ${item.keywords}`.toLowerCase();
        return tokens.every((t) => haystack.includes(t));
      })
      .slice(0, 24);
  }, [allCommands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keep active row scrolled into view
  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(`[data-cmd-index="${selectedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const target = filtered[selectedIndex];
        if (target) {
          onClose();
          target.onSelect();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, filtered, selectedIndex, onClose]);

  if (!isOpen) return null;

  // Group filtered items preserving order
  const sections: ('Actions' | 'Navigation' | 'Installed Mods')[] = ['Actions', 'Navigation', 'Installed Mods'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[68vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center gap-3 bg-[var(--bg-sidebar)]">
          <Search className="w-4 h-4 text-[var(--accent-bright)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search installed mods..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              No commands or installed mods matched &quot;{query}&quot;.
            </div>
          ) : (
            sections.map((sectionName) => {
              const items = filtered
                .map((item, idx) => ({ item, idx }))
                .filter(({ item }) => item.section === sectionName);

              if (items.length === 0) return null;

              return (
                <div key={sectionName} className="space-y-0.5">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    {sectionName}
                  </div>
                  {items.map(({ item, idx }) => {
                    const Icon = item.icon;
                    const isActive = idx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-cmd-index={idx}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => {
                          onClose();
                          item.onSelect();
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[var(--accent-bright)]' : 'text-[var(--text-muted)]'
                            }`}
                          />
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-semibold truncate ${
                                isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {item.label}
                            </div>
                            {item.subtitle && (
                              <div className="text-[11px] text-[var(--text-muted)] truncate">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.badge && (
                            <span className="text-[10.5px] font-medium px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              {item.badge}
                            </span>
                          )}
                          {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-[var(--accent-bright)]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono">
          <span>↑↓ Navigate · Enter Run</span>
          <span>Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
