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
} from 'lucide-react';
import { EmblemUploader } from './EmblemUploader';
import { APP_VERSION } from '../constants/appVersion';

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
  const [repoSlug, setRepoSlug] = useState('Manpig01/Blacksite_Mod_Manager');
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const { emblemSrc, defaultEmblem, fallbackEmblem } = useAppEmblem();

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

  const DEFAULT_REPO = 'Manpig01/Blacksite_Mod_Manager';
  const rawRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const isValidRepoSlug = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(rawRepo);
  const safeRepo = isValidRepoSlug ? rawRepo : DEFAULT_REPO;

  const releaseBaseUrl = `https://github.com/${safeRepo}/releases`;
  const setupExeUrl = `${releaseBaseUrl}/download/v${appVersion}/Blacksite-Mod-Manager-Setup-${appVersion}.exe`;
  const portableExeUrl = `${releaseBaseUrl}/download/v${appVersion}/Blacksite-Mod-Manager-Portable-${appVersion}.exe`;
  const actionsUrl = `https://github.com/${safeRepo}/actions`;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedLink(label);
    setTimeout(() => setCopiedLink(null), 2500);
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
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-3">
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
              className="w-9 h-9 object-contain rounded"
            />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                  Windows Desktop Application
                </h3>
                <span className="text-[11px] font-mono text-[var(--accent-bright)] bg-[var(--accent-soft)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded">
                  v{appVersion} .EXE
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Standalone desktop client with automated GitHub Releases
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Controls */}
        <div className="px-5 pt-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2">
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
            <span>Download Binaries</span>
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
            <span>GitHub Actions CI/CD</span>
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
            <span>Setup & SPT Guide</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {activeTab === 'downloads' && (
            <div className="space-y-4">
              {/* Repository Selector */}
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] shrink-0">
                  <FolderGit2 className="w-4 h-4 text-[var(--accent-bright)]" />
                  <span>GitHub Repository:</span>
                </div>
                <div className="flex-1 space-y-1">
                  <input
                    type="text"
                    value={repoSlug}
                    onChange={(e) => setRepoSlug(e.target.value)}
                    placeholder="owner/repository"
                    className={`w-full bg-[var(--bg-surface)] border rounded-md px-2.5 py-1 text-xs text-[var(--text-primary)] font-mono focus:outline-none ${
                      isValidRepoSlug
                        ? 'border-[var(--border-subtle)] focus:border-[var(--accent-bright)]'
                        : 'border-[var(--danger-border)] focus:border-[var(--danger-bright)]'
                    }`}
                  />
                  {!isValidRepoSlug && (
                    <p className="text-[10.5px] text-[var(--accent-bright)]">
                      Expected format: owner/repo (using {DEFAULT_REPO} until valid)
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

              {/* Dual Download Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] rounded-xl p-4 flex flex-col justify-between transition-colors">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10.5px] font-semibold text-[var(--green-bright)] bg-[var(--green-soft)] border border-[var(--green-border)] px-2 py-0.5 rounded">
                        RECOMMENDED
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-mono">Windows x64</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                      Windows Setup Installer
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3">
                      Standard NSIS installer with Start Menu shortcuts and clean uninstallation.
                    </p>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mb-4 break-all bg-[var(--bg-surface)] p-1.5 rounded-md border border-[var(--border-subtle)]">
                      Blacksite-Mod-Manager-Setup-{appVersion}.exe
                    </div>
                  </div>

                  <div className="space-y-2">
                    <a
                      href={setupExeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-8 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-xs font-semibold px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Installer (.exe)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(setupExeUrl, 'setup')}
                      className="w-full h-7 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] px-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedLink === 'setup' ? (
                        <>
                          <Check className="w-3 h-3 text-[var(--green-bright)]" />
                          <span className="text-[var(--green-bright)]">Copied direct URL</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Direct Download Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-xl p-4 flex flex-col justify-between transition-colors">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10.5px] font-semibold text-[var(--info-bright)] bg-[var(--info-soft)] border border-[var(--border-subtle)] px-2 py-0.5 rounded">
                        ZERO-INSTALL
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-mono">Windows x64</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                      Portable Standalone .EXE
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3">
                      Single-file executable with zero setup. Run directly from your desktop or SPT folder.
                    </p>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mb-4 break-all bg-[var(--bg-surface)] p-1.5 rounded-md border border-[var(--border-subtle)]">
                      Blacksite-Mod-Manager-Portable-{appVersion}.exe
                    </div>
                  </div>

                  <div className="space-y-2">
                    <a
                      href={portableExeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                      <span>Download Portable (.exe)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(portableExeUrl, 'portable')}
                      className="w-full h-7 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] px-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedLink === 'portable' ? (
                        <>
                          <Check className="w-3 h-3 text-[var(--green-bright)]" />
                          <span className="text-[var(--green-bright)]">Copied direct URL</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Direct Download Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Advantages Checklist */}
              <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-2 text-xs">
                <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  Windows Desktop Capabilities
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Direct SPT filesystem writes & hardlinks</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Live SPT server log monitor & chaining</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Multi-threaded 7-Zip archive extraction</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green-bright)] shrink-0" />
                    <span>Automatic disk scanning & config backups</span>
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
                    Automated GitHub Actions Release Pipeline
                  </h4>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  CI/CD workflows at{' '}
                  <code className="bg-[var(--bg-surface)] text-[var(--accent-bright)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono">
                    .github/workflows/build.yml
                  </code>{' '}
                  and{' '}
                  <code className="bg-[var(--bg-surface)] text-[var(--accent-bright)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono">
                    .github/workflows/release.yml
                  </code>{' '}
                  automatically build and attach signed Windows binaries on release tags.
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
                        Launch the installer or portable executable directly without extra dependencies.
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
                        Search and install mods in one click. Blacksite automatically routes client and server files.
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
            <span>Target Platform: Windows 10 / 11 (x64)</span>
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
