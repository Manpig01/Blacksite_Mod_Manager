import React from 'react';
import { RefreshCw, CheckCircle2, FolderOpen } from 'lucide-react';
import { SettingsState } from '../../types';
import { getDesktopBridge } from '../../services/desktopBridgeService';

interface SptDirectorySectionProps {
  settings: SettingsState;
  installedModCount: number;
  isScanningMods: boolean;
  onUpdateSettings: (newSettings: Partial<SettingsState>) => void;
  onPickDirectory?: () => void;
  onRescanMods?: (customPath?: string) => void;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
}

export const SptDirectorySection: React.FC<SptDirectorySectionProps> = React.memo(({
  settings,
  installedModCount,
  isScanningMods,
  onUpdateSettings,
  onPickDirectory,
  onRescanMods,
  onShowToast,
}) => {
  const previewClientPath = `${settings.sptDirectory}\\${settings.clientModPath.replace(/\//g, '\\')}`;
  const previewServerPath = `${settings.sptDirectory}\\${settings.serverModPath.replace(/\//g, '\\')}`;

  return (
    <div className="space-y-6">
      {/* SPT Folder Configuration */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">SPT Installation Directory</h2>
          <div className="inline-flex items-center gap-1.5 text-xs text-[var(--green-bright)] font-medium tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              SPT {settings.sptVersion} · {installedModCount} mods on disk
            </span>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Root folder containing BepInEx, user, and EscapeFromTarkov.exe. Version is auto-detected from{' '}
            <code className="font-mono text-[var(--text-primary)]">{settings.detectedServerBinary || 'SPT.Server.exe'}</code>.
          </p>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={settings.sptDirectory}
              onChange={(e) => onUpdateSettings({ sptDirectory: e.target.value })}
              onBlur={() => {
                if (onRescanMods) onRescanMods(settings.sptDirectory);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && onRescanMods) {
                  e.currentTarget.blur();
                }
              }}
              className="flex-1 min-w-[220px] h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg px-3 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)] transition-colors"
            />
            <button
              onClick={async () => {
                if (onPickDirectory) {
                  onPickDirectory();
                  return;
                }
                const bridge = getDesktopBridge();
                if (bridge?.selectDirectory) {
                  try {
                    const selected = await bridge.selectDirectory(settings.sptDirectory);
                    if (selected && typeof selected === 'string') {
                      onUpdateSettings({ sptDirectory: selected });
                      if (onRescanMods) onRescanMods(selected);
                      onShowToast('Directory Selected', `Updated SPT root folder to: ${selected}`, 'success');
                    }
                    return;
                  } catch (err) {
                    console.error('Folder picker error:', err);
                  }
                }
                onShowToast(
                  'Edit SPT Directory',
                  'Type or paste your SPT root folder path directly into the input box.',
                  'info'
                );
              }}
              className="h-9 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-xs font-semibold px-3.5 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
              type="button"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Browse…</span>
            </button>
            {onRescanMods && (
              <button
                onClick={() => onRescanMods(settings.sptDirectory)}
                disabled={isScanningMods}
                className="h-9 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-medium px-3.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                type="button"
                title="Inspect SPT directory on disk, auto-detect SPT version, and rescan all installed mods"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-bright)] ${isScanningMods ? 'animate-spin' : ''}`} />
                <span>{isScanningMods ? 'Scanning…' : 'Rescan Disk'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Mod Paths & SPT Layout */}
      <section>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Mod Routing & SPT Layout</h2>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                Client mods subpath
              </label>
              <input
                type="text"
                value={settings.clientModPath}
                onChange={(e) => onUpdateSettings({ clientModPath: e.target.value })}
                className="w-full h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg px-3 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                Server mods subpath
              </label>
              <input
                type="text"
                value={settings.serverModPath}
                onChange={(e) => onUpdateSettings({ serverModPath: e.target.value })}
                className="w-full h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg px-3 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
            </div>
          </div>

          {/* Quick Layout Presets */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-[var(--text-muted)] font-medium">Layout Presets:</span>
            {[
              {
                label: 'SPT 4.1+ (SPT_Runtime)',
                serverModPath: 'SPT_Runtime/user/mods',
                toast: 'Configured for SPT 4.1+ (SPT_Runtime/user/mods).',
                type: 'success' as const,
              },
              {
                label: 'SPT 4.0 (SPT/user/mods)',
                serverModPath: 'SPT/user/mods',
                toast: 'Configured for SPT 4.0 (SPT/user/mods).',
                type: 'success' as const,
              },
              {
                label: 'SPT 3.x (Legacy)',
                serverModPath: 'user/mods',
                toast: 'Configured for Legacy SPT 3.x (user/mods).',
                type: 'info' as const,
              },
            ].map((preset) => {
              const isSelected = settings.serverModPath === preset.serverModPath;
              return (
                <button
                  key={preset.serverModPath}
                  type="button"
                  onClick={() => {
                    onUpdateSettings({
                      serverModPath: preset.serverModPath,
                      clientModPath: 'BepInEx/plugins',
                    });
                    onShowToast('Preset Applied', preset.toast, preset.type);
                  }}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer font-mono ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)] border-[var(--accent-border)] font-semibold'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Resolved Destination Preview */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)] w-14 shrink-0">Client</span>
              <span className="font-mono text-[var(--green-bright)] truncate">{previewClientPath}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)] w-14 shrink-0">Server</span>
              <span className="font-mono text-[var(--green-bright)] truncate">{previewServerPath}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
});

SptDirectorySection.displayName = 'SptDirectorySection';
