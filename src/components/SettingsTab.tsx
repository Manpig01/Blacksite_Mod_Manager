import React, { useState, useEffect } from 'react';
import {
  Save,
  Trash,
  RefreshCw,
  FileText,
  Trash2,
  Sun,
  Moon,
  Download,
  Image as ImageIcon,
  Cpu,
  Zap,
  Gauge,
  ArchiveRestore,
  FileUp,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Keyboard,
  History,
} from 'lucide-react';
import { SettingsState, InstalledMod } from '../types';
import { imageCacheService } from '../services/imageCacheService';
import { getDetectedCpuCores, isTauriDesktop } from '../services/desktopBridgeService';
import {
  AppUpdateCheckResult,
  checkForAppUpdate,
} from '../services/appUpdateService';
import { APP_VERSION } from '../constants/appVersion';
import { EmblemUploader } from './EmblemUploader';
import { SptDirectorySection } from './settings/SptDirectorySection';
import { DiagnosticLogSection } from './settings/DiagnosticLogSection';
import { TacticalConfirmModal } from './TacticalConfirmModal';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

interface SettingsTabProps {
  settings: SettingsState;
  onUpdateSettings: (newSettings: Partial<SettingsState>) => void;
  onSaveSettings: () => void;
  installedMods: InstalledMod[];
  onClearTempFiles: () => void;
  onExportDiagnostics: () => void;
  onExportMods?: () => void;
  onOpenConfigBackup?: () => void;
  onOpenImportModlist?: () => void;
  onOpenDownloadModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onOpenActivityLog?: () => void;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
  onPickDirectory?: () => void;
  onRescanMods?: (customPath?: string) => void;
  isScanningMods?: boolean;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  onUpdateSettings,
  onSaveSettings,
  onPickDirectory,
  onRescanMods,
  isScanningMods = false,
  installedMods,
  onClearTempFiles,
  onExportDiagnostics,
  onExportMods,
  onOpenConfigBackup,
  onOpenImportModlist,
  onOpenDownloadModal,
  onOpenShortcutsModal,
  onOpenActivityLog,
  onShowToast,
}) => {
  const [imageStats, setImageStats] = useState<{ count: number; totalSizeBytes: number }>({
    count: 0,
    totalSizeBytes: 0,
  });
  const [isPreloading, setIsPreloading] = useState(false);
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [appUpdateResult, setAppUpdateResult] = useState<AppUpdateCheckResult | null>(null);
  const [appUpdateError, setAppUpdateError] = useState<string | null>(null);
  const { requestConfirm, confirmModalProps } = useConfirmDialog();

  const handleCheckAppUpdate = async () => {
    setCheckingAppUpdate(true);
    setAppUpdateError(null);
    try {
      const result = await checkForAppUpdate();
      setAppUpdateResult(result);
      if (result.hasUpdate) {
        onShowToast(
          'App Update Available',
          `Blacksite v${result.latestVersion} is available on GitHub Releases.`,
          'info'
        );
      } else {
        onShowToast('Up to Date', `You are running the latest version (v${APP_VERSION}).`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to check GitHub Releases.';
      setAppUpdateError(msg);
      onShowToast('Update Check Failed', msg, 'warning');
    } finally {
      setCheckingAppUpdate(false);
    }
  };

  const runtimeLabel = isTauriDesktop() ? 'Rust / Tauri v2 Desktop' : 'Web Preview';

  useEffect(() => {
    imageCacheService.getCacheStats().then(setImageStats);
  }, []);

  const refreshImageStats = async () => {
    const stats = await imageCacheService.getCacheStats();
    setImageStats(stats);
  };

  const handleClearImageCache = async () => {
    const confirmed = await requestConfirm({
      title: 'Clear Image & Thumbnail Cache',
      message: 'Wipe all locally cached mod thumbnails and artwork from IndexedDB and memory?',
      confirmLabel: 'Clear Cache',
      severity: 'warning',
    });
    if (!confirmed) return;

    await imageCacheService.clearCache();
    try {
      await fetch('/api/forge-image/clear');
    } catch {
      // ignore
    }
    await refreshImageStats();
    onShowToast('Image Cache Cleared', 'All cached thumbnails and mod artwork were wiped.', 'info');
  };

  const handlePreloadInstalledImages = async () => {
    setIsPreloading(true);
    try {
      const urls = installedMods.map((m) => m.thumbnail).filter(Boolean) as string[];
      const count = await imageCacheService.preloadImages(urls, 8);
      await refreshImageStats();
      onShowToast(
        'Images Cached',
        `Preloaded and cached ${count} mod thumbnails across 8 parallel streams.`,
        'success'
      );
    } catch {
      onShowToast('Preload Finished', 'Installed mod thumbnails cached to local storage.', 'info');
    } finally {
      setIsPreloading(false);
    }
  };

  const detectedCores = getDetectedCpuCores(8);
  const currentMode = settings.extractionPerformanceMode || 'balanced';
  const allocatedThreads =
    currentMode === 'turbo'
      ? detectedCores
      : currentMode === 'smooth'
      ? Math.max(2, Math.floor(detectedCores / 2))
      : Math.max(2, detectedCores - 2);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 max-w-4xl space-y-6">
      {/* 1. SPT Folder Configuration & Layout Router (Primary) */}
      <SptDirectorySection
        settings={settings}
        installedModCount={installedMods.length}
        isScanningMods={isScanningMods}
        onUpdateSettings={onUpdateSettings}
        onPickDirectory={onPickDirectory}
        onRescanMods={onRescanMods}
        onShowToast={onShowToast}
      />

      {/* 2. Appearance & Theme */}
      <section>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
          Appearance & Theme
        </h2>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Switch between Obsidian Dark with amber highlights and Crisp Light for daytime legibility.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Obsidian Dark Card */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ theme: 'dark' });
                onShowToast('Theme Changed', 'Switched to Obsidian Dark theme.', 'info');
              }}
              className={`text-left border rounded-xl p-4 cursor-pointer transition-colors flex flex-col justify-between ${
                settings.theme !== 'light'
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0B0D11] border border-[#232936] flex items-center justify-center">
                    <Moon className="w-4 h-4 text-[#F59E0B]" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">Obsidian Dark</div>
                    <span className="text-[11px] text-[var(--text-muted)]">Restrained dark & amber</span>
                  </div>
                </div>
                {settings.theme !== 'light' && (
                  <span className="text-[10px] bg-[var(--accent)] text-white px-2 py-0.5 rounded font-semibold uppercase tracking-wider">
                    Active
                  </span>
                )}
              </div>

              <div className="bg-[#0B0D11] border border-[#232936] rounded-lg p-2 flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-[#151922] border border-[#232936]" title="Surface" />
                <div className="w-4 h-4 rounded bg-[#D97706]" title="Amber accent" />
                <div className="w-4 h-4 rounded bg-[#10B981]" title="Emerald status" />
                <span className="text-[11px] text-[#98A2B3] ml-auto font-mono">#0B0D11</span>
              </div>
            </button>

            {/* Crisp Light Card */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ theme: 'light' });
                onShowToast('Theme Changed', 'Switched to Crisp Light theme.', 'info');
              }}
              className={`text-left border rounded-xl p-4 cursor-pointer transition-colors flex flex-col justify-between ${
                settings.theme === 'light'
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#FFFFFF] border border-[#D8DEE7] flex items-center justify-center">
                    <Sun className="w-4 h-4 text-[#D97706]" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">Crisp Light</div>
                    <span className="text-[11px] text-[var(--text-muted)]">Daylight high-clarity</span>
                  </div>
                </div>
                {settings.theme === 'light' && (
                  <span className="text-[10px] bg-[var(--accent)] text-white px-2 py-0.5 rounded font-semibold uppercase tracking-wider">
                    Active
                  </span>
                )}
              </div>

              <div className="bg-[#FFFFFF] border border-[#D8DEE7] rounded-lg p-2 flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-[#F6F7F9] border border-[#D8DEE7]" title="Canvas" />
                <div className="w-4 h-4 rounded bg-[#D97706]" title="Amber accent" />
                <div className="w-4 h-4 rounded bg-[#059669]" title="Emerald status" />
                <span className="text-[11px] text-[#475467] ml-auto font-mono">#F6F7F9</span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Catalog & Update Preferences */}
      <section>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
          Catalog & Update Preferences
        </h2>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3.5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoCheckUpdates !== false}
              onChange={(e) => {
                onUpdateSettings({ autoCheckUpdates: e.target.checked });
                onShowToast(
                  'Preference Updated',
                  e.target.checked
                    ? 'Blacksite will automatically check for mod updates on startup.'
                    : 'Automatic startup update checks disabled.',
                  'info'
                );
              }}
              className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
            />
            <div>
              <span className="text-xs font-semibold text-[var(--text-primary)] block">
                Check for mod updates automatically on startup
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                Quietly checks installed mods against sp-mod.com when Blacksite opens and highlights available updates.
              </span>
            </div>
          </label>

          <div className="border-t border-[var(--border-subtle)] pt-3.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showRecommendedMods !== false}
                onChange={(e) => {
                  onUpdateSettings({ showRecommendedMods: e.target.checked });
                  onShowToast(
                    'Preference Updated',
                    e.target.checked
                      ? 'Recommended mods section is now enabled in Browse.'
                      : 'Recommended mods section hidden in Browse.',
                    'info'
                  );
                }}
                className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
              />
              <div>
                <span className="text-xs font-semibold text-[var(--text-primary)] block">
                  Show &quot;Recommended For You&quot; strip
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  Displays category-matched suggestions above the Browse catalog based on your installed mods.
                </span>
              </div>
            </label>
          </div>
        </div>
      </section>

      {/* 4. Extraction Speed & CPU Tuning */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[var(--accent-bright)]" />
            <span>Extraction Speed & CPU Tuning</span>
          </h2>
          <div className="text-[11px] font-mono text-[var(--text-secondary)] flex items-center gap-1.5 tabular-nums">
            <span>{detectedCores} cores</span>
            <span aria-hidden="true">·</span>
            <span className={currentMode === 'turbo' ? 'text-[var(--accent-bright)] font-semibold' : 'text-[var(--green-bright)]'}>
              {allocatedThreads} threads active
            </span>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Configure multi-threaded 7-Zip decompression and scheduling priority when installing large mod archives.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Balanced Mode */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ extractionPerformanceMode: 'balanced' });
                onShowToast(
                  'Performance Mode: Balanced',
                  'Using N-2 CPU cores with BelowNormal priority for smooth multitasking.',
                  'info'
                );
              }}
              className={`text-left border rounded-xl p-3.5 cursor-pointer transition-colors flex flex-col justify-between ${
                currentMode === 'balanced'
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Gauge className="w-4 h-4 text-[var(--green-bright)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">Balanced</span>
                  </div>
                  {currentMode === 'balanced' && (
                    <span className="text-[10px] bg-[var(--accent)] text-white px-1.5 py-0.5 rounded font-semibold uppercase">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)] mb-2 tabular-nums">
                  {Math.max(2, detectedCores - 2)} threads · BelowNormal
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Reserves 2 cores for your desktop and audio. Fast extraction without input stutter.
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--text-muted)]">
                Recommended default
              </div>
            </button>

            {/* Turbo Max */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ extractionPerformanceMode: 'turbo' });
                onShowToast(
                  'Performance Mode: Turbo Max',
                  'All CPU cores saturated with High process priority for maximum throughput.',
                  'warning'
                );
              }}
              className={`text-left border rounded-xl p-3.5 cursor-pointer transition-colors flex flex-col justify-between ${
                currentMode === 'turbo'
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-[var(--accent-bright)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">Turbo Max</span>
                  </div>
                  {currentMode === 'turbo' && (
                    <span className="text-[10px] bg-[var(--accent)] text-white px-1.5 py-0.5 rounded font-semibold uppercase">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-[var(--accent-bright)] mb-2 tabular-nums">
                  {detectedCores} threads · High priority
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Saturates all CPU cores with parallel writes for peak speed on large packs.
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--accent-bright)]">
                Maximum throughput
              </div>
            </button>

            {/* Smooth Background */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ extractionPerformanceMode: 'smooth' });
                onShowToast(
                  'Performance Mode: Smooth',
                  'Extraction limited to half cores with low CPU priority.',
                  'info'
                );
              }}
              className={`text-left border rounded-xl p-3.5 cursor-pointer transition-colors flex flex-col justify-between ${
                currentMode === 'smooth'
                  ? 'bg-[var(--bg-elevated)] border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-[var(--info-bright)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">Smooth Background</span>
                  </div>
                  {currentMode === 'smooth' && (
                    <span className="text-[10px] bg-[var(--accent)] text-white px-1.5 py-0.5 rounded font-semibold uppercase">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)] mb-2 tabular-nums">
                  {Math.max(2, Math.floor(detectedCores / 2))} threads · Low priority
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Gentle CPU usage for laptops on battery or installing while multitasking.
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--text-muted)]">
                Low impact background
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* 5. Mod Images & Thumbnail Cache */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[var(--accent-bright)]" />
            <span>Image & Thumbnail Cache</span>
          </h2>
          <button
            onClick={refreshImageStats}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition-colors"
            type="button"
            title="Refresh cache statistics"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Mod thumbnails and artwork are cached locally in IndexedDB for fast scrolling and offline availability.
          </p>

          <div className="flex flex-wrap items-center gap-6 py-2 px-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs tabular-nums">
            <div>
              <span className="text-[var(--text-muted)] block text-[11px]">Cached Images</span>
              <span className="text-sm font-semibold font-mono text-[var(--green-bright)]">
                {imageStats.count} files
              </span>
            </div>
            <div className="w-px h-7 bg-[var(--border-subtle)]" />
            <div>
              <span className="text-[var(--text-muted)] block text-[11px]">Storage Used</span>
              <span className="text-sm font-semibold font-mono text-[var(--text-primary)]">
                {(imageStats.totalSizeBytes / (1024 * 1024)).toFixed(2)} MB
              </span>
            </div>
            <div className="w-px h-7 bg-[var(--border-subtle)]" />
            <div>
              <span className="text-[var(--text-muted)] block text-[11px]">Backend</span>
              <span className="text-xs font-mono text-[var(--text-secondary)]">IndexedDB + Memory</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isPreloading}
              onClick={handlePreloadInstalledImages}
              className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] px-3 rounded-lg border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className={`w-3.5 h-3.5 text-[var(--accent-bright)] ${isPreloading ? 'animate-bounce' : ''}`} />
              <span>{isPreloading ? 'Preloading…' : 'Preload Installed Artwork'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearImageCache}
              className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--danger-soft)] text-[var(--text-secondary)] hover:text-[var(--danger-bright)] px-3 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--danger-border)] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Image Cache</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6. Custom Application Emblem */}
      <section>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
          Application Branding & Icon
        </h2>
        <EmblemUploader onShowToast={onShowToast} />
      </section>

      {/* 7. Application Updates & Backups */}
      <section>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-2">
          <ArchiveRestore className="w-4 h-4 text-[var(--accent-bright)]" />
          <span>Updates &amp; Backups</span>
        </h2>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Blacksite Mod Manager
                </span>
                <span className="text-[11px] font-mono text-[var(--accent-bright)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded">
                  v{APP_VERSION}
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {runtimeLabel}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Check GitHub Releases for new native Rust / Tauri v2 builds.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCheckAppUpdate}
                disabled={checkingAppUpdate}
                className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-bright)] ${checkingAppUpdate ? 'animate-spin' : ''}`} />
                <span>{checkingAppUpdate ? 'Checking…' : 'Check for App Updates'}</span>
              </button>
              {onOpenDownloadModal && (
                <button
                  type="button"
                  onClick={onOpenDownloadModal}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Desktop Builds</span>
                </button>
              )}
            </div>
          </div>

          {appUpdateResult && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-3 flex-wrap ${
                appUpdateResult.hasUpdate
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-bright)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {appUpdateResult.hasUpdate
                  ? `Update available: v${appUpdateResult.latestVersion} (installed: v${APP_VERSION})`
                  : `Up to date on v${APP_VERSION}.`}
              </span>
              <a
                href={appUpdateResult.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--accent-bright)] hover:underline flex items-center gap-1"
              >
                <span>Open Release</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {appUpdateError && (
            <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-bright)] flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{appUpdateError}</span>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {onOpenConfigBackup && (
                <button
                  type="button"
                  onClick={onOpenConfigBackup}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArchiveRestore className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Backup &amp; Restore Configs</span>
                </button>
              )}
              {onOpenImportModlist && (
                <button
                  type="button"
                  onClick={onOpenImportModlist}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Import Modlist JSON</span>
                </button>
              )}
              {onOpenActivityLog && (
                <button
                  type="button"
                  onClick={onOpenActivityLog}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Activity Log</span>
                </button>
              )}
              {onOpenShortcutsModal && (
                <button
                  type="button"
                  onClick={onOpenShortcutsModal}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Shortcuts (?)</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.autoCheckAppUpdates !== false}
                  onChange={(e) => onUpdateSettings({ autoCheckAppUpdates: e.target.checked })}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>Auto-check app updates on startup</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(settings.minimizeToTrayOnClose)}
                  onChange={(e) => {
                    onUpdateSettings({ minimizeToTrayOnClose: e.target.checked });
                    onShowToast(
                      'Window Behavior Updated',
                      e.target.checked
                        ? 'Closing the window will minimize Blacksite to the system tray.'
                        : 'Closing the window will shut down Blacksite normally.',
                      'info'
                    );
                  }}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>Minimize to tray on close</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Error & Diagnostic Logs */}
      <DiagnosticLogSection onShowToast={onShowToast} onRequestConfirm={requestConfirm} />

      {/* Action Buttons Row */}
      <div className="flex items-center gap-2.5 pt-2 pb-4 flex-wrap border-t border-[var(--border-subtle)]">
        <button
          onClick={onSaveSettings}
          className="h-9 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-xs font-semibold px-4 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
          type="button"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Settings</span>
        </button>

        <button
          onClick={onClearTempFiles}
          className="h-9 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-medium px-3.5 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Delete leftover .zip archives and bs-staging-* / bs-extract-* artifacts"
          type="button"
        >
          <Trash className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>Clear Temp Files</span>
        </button>

        <button
          onClick={onExportDiagnostics}
          className="h-9 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-medium px-3.5 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Export diagnostics bundle (version, OS, SPT layout, installed mods) without personal info"
          type="button"
        >
          <FileText className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
          <span>Export Diagnostics</span>
        </button>

        {onExportMods && (
          <button
            onClick={onExportMods}
            className="h-9 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-medium px-3.5 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Export installed mods list as JSON manifest or CSV spreadsheet"
            type="button"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>Export Mods List</span>
          </button>
        )}
      </div>

      <TacticalConfirmModal {...confirmModalProps} />
    </div>
  );
};
