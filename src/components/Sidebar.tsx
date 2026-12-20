import React from 'react';
import {
  Compass,
  Puzzle,
  Package,
  Settings,
  Download,
  RefreshCw,
  ArrowUpRight,
  MonitorDown,
} from 'lucide-react';
import { QueueItem } from '../types';
import { useAppEmblem } from '../hooks/useAppEmblem';
import { isDesktopEnvironment } from '../services/desktopBridgeService';
import { APP_VERSION_TAG } from '../constants/appVersion';

export type NavTabId = 'browse' | 'addons' | 'installed' | 'settings';

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  installedCount: number;
  updatesCount: number;
  queue: QueueItem[];
  statusText: string;
  isScanningMods?: boolean;
  onOpenQueue: () => void;
  onRescanMods?: () => void;
  onOpenDownloadModal?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  installedCount,
  updatesCount,
  queue,
  statusText,
  isScanningMods = false,
  onOpenQueue,
  onRescanMods,
  onOpenDownloadModal,
}) => {
  const { emblemSrc, setCustomEmblem, defaultEmblem, fallbackEmblem } = useAppEmblem();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleEmblemFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (dataUrl) {
        setCustomEmblem(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const activeJobs = queue.filter(
    (q) => q.status === 'downloading' || q.status === 'extracting' || q.status === 'routing' || q.status === 'queued'
  );
  const failedJobs = queue.filter((q) => q.status === 'failed');
  const activeProgress =
    activeJobs.length > 0
      ? Math.round(activeJobs.reduce((acc, j) => acc + (j.progressPercent || 0), 0) / activeJobs.length)
      : 0;

  const navItems: {
    id: NavTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    badgeTone?: 'neutral' | 'amber' | 'danger';
  }[] = [
    { id: 'browse', label: 'Browse Mods', icon: Compass },
    { id: 'addons', label: 'Addons', icon: Puzzle },
    {
      id: 'installed',
      label: 'Installed',
      icon: Package,
      count: installedCount,
      badgeTone: updatesCount > 0 ? 'amber' : 'neutral',
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="w-[224px] shrink-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col justify-between select-none">
      {/* Brand Header + Navigation */}
      <div className="flex flex-col min-h-0">
        {/* Brand Block */}
        <div className="px-4 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleEmblemFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="relative group cursor-pointer shrink-0 rounded-lg p-1 bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-colors"
              title="Click to apply custom emblem image (.png)"
            >
              <img
                src={emblemSrc}
                onError={(e) => {
                  if (e.currentTarget.src !== defaultEmblem) {
                    e.currentTarget.src = defaultEmblem;
                  } else if (e.currentTarget.src !== fallbackEmblem) {
                    e.currentTarget.src = fallbackEmblem;
                  }
                }}
                alt="Blacksite Emblem"
                className="w-7 h-7 object-contain rounded-sm transition-transform group-hover:scale-105"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-bold text-[var(--text-primary)] tracking-tight truncate">
                  Blacksite
                </span>
                <span className="text-[10px] font-mono font-semibold text-[var(--accent-bright)]">
                  {APP_VERSION_TAG}
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] block truncate">
                SPT Mod Manager
              </span>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="px-2.5 py-3.5 space-y-0.5" aria-label="Primary navigation">
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Workspace
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[var(--accent-bright)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>

                {item.count !== undefined && (
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      item.badgeTone === 'danger'
                        ? 'text-[var(--danger-bright)] font-semibold'
                        : item.badgeTone === 'amber'
                        ? 'text-[var(--accent-bright)] font-semibold'
                        : isActive
                        ? 'text-[var(--accent-bright)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility Area */}
      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
        {/* Install Queue Trigger */}
        <button
          type="button"
          onClick={onOpenQueue}
          className="w-full text-left px-3 py-2.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] transition-colors cursor-pointer group"
          title="Open Installation Queue"
        >
          <div className="flex items-center justify-between text-[12px]">
            <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
              <Download
                className={`w-3.5 h-3.5 ${
                  activeJobs.length > 0
                    ? 'text-[var(--accent-bright)]'
                    : failedJobs.length > 0
                    ? 'text-[var(--danger-bright)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <span>Install Queue</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
              {activeJobs.length > 0 ? (
                <span className="text-[var(--accent-bright)] font-semibold">{activeProgress}%</span>
              ) : failedJobs.length > 0 ? (
                <span className="text-[var(--danger-bright)] font-semibold">
                  {failedJobs.length} failed
                </span>
              ) : (
                <span>{queue.length > 0 ? queue.length : 'Idle'}</span>
              )}
              <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" />
            </span>
          </div>

          {activeJobs.length > 0 && (
            <div className="mt-2 h-1 w-full rounded-full bg-[var(--bg-input)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-bright)] transition-all duration-300"
                style={{ width: `${Math.max(6, activeProgress)}%` }}
              />
            </div>
          )}
        </button>

        {/* Web Preview: Windows Desktop App Link */}
        {onOpenDownloadModal && !isDesktopEnvironment() && (
          <button
            type="button"
            onClick={onOpenDownloadModal}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
            title="Download Blacksite Windows Desktop Standalone (.exe)"
          >
            <span className="flex items-center gap-2">
              <MonitorDown className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
              <span>Desktop App (.exe)</span>
            </span>
            <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)]" />
          </button>
        )}

        {/* Quiet Status & Disk Rescan Line */}
        <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-[11px] text-[var(--text-muted)]">
          <span className="truncate" title={statusText}>
            {isScanningMods ? 'Scanning disk...' : statusText || 'Ready'}
          </span>
          {onRescanMods && (
            <button
              type="button"
              onClick={onRescanMods}
              disabled={isScanningMods}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              title="Rescan SPT directory on disk"
              aria-label="Rescan SPT directory on disk"
            >
              <RefreshCw className={`w-3 h-3 ${isScanningMods ? 'animate-spin text-[var(--accent-bright)]' : ''}`} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
