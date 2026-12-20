import React, { useState, useEffect } from 'react';
import { useAppEmblem } from '../hooks/useAppEmblem';
import {
  X,
  Download,
  CheckCircle2,
  HardDrive,
  ExternalLink,
  ShieldCheck,
  Copy,
  Check,
  FolderGit2,
  Sparkles,
  RefreshCw,
  Cpu,
  AlertCircle,
} from 'lucide-react';
import { EmblemUploader } from './EmblemUploader';
import { APP_VERSION } from '../constants/appVersion';
import { isTauriDesktop } from '../services/desktopBridgeService';
import {
  AppUpdateCheckResult,
  DEFAULT_GITHUB_REPO,
  checkForAppUpdate,
  isValidRepoSlug,
  sanitizeRepoSlug,
} from '../services/appUpdateService';

interface WindowsDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  appVersion?: string;
  onShowToast?: (title: string, message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

export const WindowsDownloadModal: React.FC<WindowsDownloadModalProps> = ({
  isOpen,
  onClose,
  appVersion = APP_VERSION,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'downloads' | 'pipeline' | 'guide'>('downloads');
  const [repoSlug, setRepoSlug] = useState(DEFAULT_GITHUB_REPO);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const { emblemSrc, defaultEmblem, fallbackEmblem } = useAppEmblem();

  const runningTauri = isTauriDesktop();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const repoValid = isValidRepoSlug(repoSlug);
  const safeRepo = sanitizeRepoSlug(repoSlug);

  const releaseBaseUrl = `https://github.com/${safeRepo}/releases`;
  const actionsUrl = `https://github.com/${safeRepo}/actions`;

  const tauriSetupUrl =
    updateResult?.tauriSetupUrl ||
    `${releaseBaseUrl}/download/v${appVersion}-rust/Blacksite-Mod-Manager-Tauri-Setup-${appVersion}.exe`;
  const tauriPortableUrl =
    updateResult?.tauriPortableUrl ||
    `${releaseBaseUrl}/download/v${appVersion}-rust/Blacksite-Mod-Manager-Tauri-Portable-${appVersion}.exe`;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedLink(label);
    setTimeout(() => setCopiedLink(null), 2500);
  };

  const handleCheckForUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const result = await checkForAppUpdate(safeRepo, appVersion);
      setUpdateResult(result);
      if (result.hasUpdate) {
        onShowToast?.(
          'App Update Available',
          `Blacksite v${result.latestVersion} is available on GitHub Releases (current: v${appVersion}).`,
          'info'
        );
      } else {
        onShowToast?.('Up to Date', `You are running the latest version (v${appVersion}).`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to check GitHub Releases.';
      setUpdateError(msg);
      onShowToast?.('Update Check Failed', msg, 'warning');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)] gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={emblemSrc}
              onError={(e) => {
                if (e.currentTarget.src !== defaultEmblem) {
                  e.currentTarget.src = defaultEmblem;
                } else if (e.currentTarget.src !== fallbackEmblem) {
                  e.currentTarget.src = fallbackEmblem;
                }
              }}
              alt="Blacksite Shield"
              className="w-9 h-9 object-contain rounded shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                  Blacksite Desktop (Rust / Tauri v2)
                </h3>
                <span className="text-[11px] font-mono text-[var(--accent-bright)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded">
                  v{appVersion}
                </span>
                <span className="text-[10.5px] font-mono text-[var(--text-secondary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-[var(--green-bright)]" />
                  {runningTauri ? 'Running: Tauri v2 Native' : 'Running: Web Preview'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Native Rust Windows desktop builds with WebView2 and multi-threaded extraction
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Controls */}
        <div className="px-5 pt-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('downloads')}
              className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'downloads'
                  ? 'text-[var(--accent-bright)] border-[var(--accent-bright)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Downloads</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pipeline')}
              className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'pipeline'
                  ? 'text-[var(--accent-bright)] border-[var(--accent-bright)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Rust CI/CD</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'guide'
                  ? 'text-[var(--accent-bright)] border-[var(--accent-bright)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Quick Start</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCheckForUpdate}
            disabled={checkingUpdate}
            className="mb-2 h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 text-[var(--accent-bright)] ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{checkingUpdate ? 'Checking…' : 'Check for Update'}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Update Status Banner */}
          {updateResult && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 flex-wrap ${
                updateResult.hasUpdate
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-bright)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--accent-bright)]" />
                <span>
                  {updateResult.hasUpdate ? (
                    <>
                      New release <strong>v{updateResult.latestVersion}</strong> is available (current: v{appVersion}).
                    </>
                  ) : (
                    <>You are running the latest version (v{appVersion}).</>
                  )}
                </span>
              </div>
              <a
                href={updateResult.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[var(--accent-bright)] hover:underline flex items-center gap-1 shrink-0"
              >
                <span>View Release</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {updateError && (
            <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger-bright)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{updateError}</span>
            </div>
          )}

          {activeTab === 'downloads' && (
            <div className="space-y-4">
              {/* Repository Selector */}
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-xs flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] shrink-0">
                  <FolderGit2 className="w-4 h-4 text-[var(--accent-bright)]" />
                  <span>GitHub Repository:</span>
                </div>
                <div className="flex-1 min-w-[180px] space-y-1">
                  <input
                    type="text"
                    value={repoSlug}
                    onChange={(e) => setRepoSlug(e.target.value)}
                    placeholder="owner/repository"
                    className={`w-full bg-[var(--bg-surface)] border rounded-md px-2.5 py-1 text-xs text-[var(--text-primary)] font-mono focus:outline-none ${
                      repoValid
                        ? 'border-[var(--border-subtle)] focus:border-[var(--accent-bright)]'
                        : 'border-[var(--danger-border)] focus:border-[var(--danger-bright)]'
                    }`}
                  />
                  {!repoValid && (
                    <p className="text-[10.5px] text-[var(--accent-bright)]">
                      Expected format: owner/repo (using {DEFAULT_GITHUB_REPO} until valid)
                    </p>
                  )}
                </div>
                <a
                  href={releaseBaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[var(--accent-bright)] hover:underline flex items-center gap-1 shrink-0 font-medium"
                >
                  <span>Releases</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Native Rust / Tauri v2 Builds */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-[var(--bg-input)] border border-[var(--accent-border)] rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10.5px] font-semibold text-[var(--green-bright)] bg-[var(--green-soft)] border border-[var(--green-border)] px-2 py-0.5 rounded">
                        RECOMMENDED
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-mono">Win x64</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                      Tauri v2 Setup Installer
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3">
                      Lightweight NSIS installer powered by native Rust and Windows WebView2.
                    </p>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mb-3 break-all bg-[var(--bg-surface)] p-1.5 rounded-md border border-[var(--border-subtle)]">
                      Blacksite-Mod-Manager-Tauri-Setup-{appVersion}.exe
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <a
                      href={tauriSetupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-8 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-xs font-semibold px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Installer (.exe)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(tauriSetupUrl, 'tauri-setup')}
                      className="w-full h-7 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] px-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedLink === 'tauri-setup' ? (
                        <>
                          <Check className="w-3 h-3 text-[var(--green-bright)]" />
                          <span className="text-[var(--green-bright)]">Copied direct link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Direct Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] rounded-xl p-4 flex flex-col justify-between transition-colors">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10.5px] font-semibold text-[var(--info-bright)] bg-[var(--info-soft)] border border-[var(--border-subtle)] px-2 py-0.5 rounded">
                        PORTABLE
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-mono">Win x64</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                      Tauri v2 Portable .EXE
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3">
                      Single-file Rust desktop executable with zero install. Run straight from your SPT folder.
                    </p>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mb-3 break-all bg-[var(--bg-surface)] p-1.5 rounded-md border border-[var(--border-subtle)]">
                      Blacksite-Mod-Manager-Tauri-Portable-{appVersion}.exe
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <a
                      href={tauriPortableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                      <span>Download Portable (.exe)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(tauriPortableUrl, 'tauri-portable')}
                      className="w-full h-7 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] px-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedLink === 'tauri-portable' ? (
                        <>
                          <Check className="w-3 h-3 text-[var(--green-bright)]" />
                          <span className="text-[var(--green-bright)]">Copied direct link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Direct Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Advantages Checklist */}
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-2 text-xs">
                <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  Native Rust Backend Capabilities
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Direct SPT filesystem writes & hardlink safety</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Live SPT server log monitor & mod flagging</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Multi-threaded archive extraction (.zip, .7z, .rar)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Ultra-small binary with Windows WebView2</span>
                  </div>
                </div>
              </div>

              <EmblemUploader onShowToast={onShowToast} />
            </div>
          )}

          {activeTab === 'pipeline' && (
            <div className="space-y-3 text-xs">
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[var(--accent-bright)]">
                  <FolderGit2 className="w-4 h-4" />
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    Rust / Tauri v2 Release Pipeline
                  </h4>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Native Rust builds run clippy, unit tests, and contract verification via{' '}
                  <code className="bg-[var(--bg-surface)] text-[var(--accent-bright)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono">
                    .github/workflows/tauri-ci.yml
                  </code>{' '}
                  and publish Windows installers on tag push via{' '}
                  <code className="bg-[var(--bg-surface)] text-[var(--accent-bright)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono">
                    .github/workflows/tauri-release.yml
                  </code>
                  .
                </p>

                <div className="pt-2 flex items-center justify-between border-t border-[var(--border-subtle)]">
                  <span className="text-[var(--text-muted)]">Check running build jobs on GitHub:</span>
                  <a
                    href={actionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--accent-bright)] px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors font-medium"
                  >
                    <span>View GitHub Actions</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'guide' && (
            <div className="space-y-3 text-xs text-[var(--text-secondary)]">
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--green-bright)]" />
                  <span>3-Step Quick Start</span>
                </h4>

                <div className="space-y-3">
                  <div className="flex gap-3">
                    <span className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] text-[var(--accent-bright)] font-mono font-bold flex items-center justify-center shrink-0">1</span>
                    <div>
                      <div className="text-[var(--text-primary)] font-medium">Run Blacksite on Windows</div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                        Launch the native Rust / Tauri v2 installer or portable executable (Windows 10/11 includes WebView2).
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <span className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] text-[var(--accent-bright)] font-mono font-bold flex items-center justify-center shrink-0">2</span>
                    <div>
                      <div className="text-[var(--text-primary)] font-medium">Link your SPT Directory</div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                        Open the SPT switcher in the top bar and select your Tarkov installation folder.
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <span className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] text-[var(--accent-bright)] font-mono font-bold flex items-center justify-center shrink-0">3</span>
                    <div>
                      <div className="text-[var(--text-primary)] font-medium">Browse, Install & Launch</div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                        Drag and drop mod archives anywhere in the window or install directly from the catalog.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>Target Platform: Windows 10 / 11 (x64) · Tauri v2</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
