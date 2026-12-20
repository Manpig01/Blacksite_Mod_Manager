import React, { useEffect } from 'react';
import { AlertTriangle, FolderOpen, Folder, RotateCcw, X, ExternalLink } from 'lucide-react';
import { Mod } from '../types';
import { getDesktopBridge } from '../services/desktopBridgeService';

export interface ManualExtractInfo {
  modName: string;
  version: string;
  archivePath?: string | null;
  format?: string | null;
  errorMessage: string;
  sourceMod?: Mod;
}

interface ManualExtractModalProps {
  isOpen: boolean;
  onClose: () => void;
  info: ManualExtractInfo | null;
  sptDirectory: string;
  onRetry?: () => void;
}

export const ManualExtractModal: React.FC<ManualExtractModalProps> = ({
  isOpen,
  onClose,
  info,
  sptDirectory,
  onRetry,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !info) return null;

  const bridge = getDesktopBridge();

  const handleOpenArchiveLocation = () => {
    if (!bridge) return;
    if (info.archivePath && bridge.showItemInFolder) {
      bridge.showItemInFolder(info.archivePath);
    } else if (info.archivePath && bridge.openFolder) {
      bridge.openFolder(info.archivePath);
    } else if (bridge.openFolder) {
      bridge.openFolder(sptDirectory);
    }
  };

  const handleOpenSptFolder = () => {
    if (bridge?.openFolder) {
      bridge.openFolder(sptDirectory);
    }
  };

  const formatBadge = (info.format || '7Z / RAR / ZIP').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-[var(--bg-surface)] border border-[var(--accent-border)] rounded-xl shadow-2xl overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-4 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-[var(--text-primary)]">
                Decompression Recovery
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Manual Archive Extraction Available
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

        {/* Content Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Mod Info Header */}
          <div className="p-3.5 bg-[var(--bg-input)] rounded-xl border border-[var(--border-subtle)] flex items-start justify-between gap-4">
            <div>
              <div className="font-semibold text-[var(--text-primary)] text-sm">{info.modName}</div>
              <div className="text-xs text-[var(--text-muted)] font-mono mt-0.5">v{info.version}</div>
            </div>
            <div className="flex items-center gap-2">
              {bridge?.openExternal && (
                <button
                  type="button"
                  onClick={() => bridge.openExternal?.('https://www.7-zip.org/')}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-md transition-colors cursor-pointer"
                  title="Download 7-Zip for Windows"
                >
                  <ExternalLink className="w-3 h-3" />
                  Get 7-Zip
                </button>
              )}
              <div className="px-2 py-1 text-[10.5px] font-mono font-semibold uppercase rounded-md bg-[var(--accent-soft)] text-[var(--accent-bright)] border border-[var(--accent-border)]">
                {formatBadge}
              </div>
            </div>
          </div>

          {/* Issue Explanation */}
          <div className="space-y-2 text-[var(--text-secondary)]">
            <p className="leading-relaxed">
              Blacksite downloaded the full archive, but the decompression engine could not unpack it automatically.
              This typically happens with password-protected or custom-compressed archive volumes.
            </p>
            <div className="p-3 bg-[var(--danger-soft)] border border-[var(--danger-border)] rounded-lg font-mono text-xs text-[var(--danger-bright)] break-words">
              {info.errorMessage}
            </div>
          </div>

          {/* Archive Path Saved Notice */}
          {info.archivePath && (
            <div className="p-3 bg-[var(--bg-input)] rounded-xl border border-[var(--border-subtle)] space-y-1">
              <div className="text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wide">
                Preserved Archive Location
              </div>
              <div className="text-xs font-mono text-[var(--green-bright)] break-all select-all">
                {info.archivePath}
              </div>
            </div>
          )}

          {/* Step by Step Manual Instructions */}
          <div className="p-3 bg-[var(--bg-input)] rounded-xl border border-[var(--border-subtle)] space-y-1.5 text-xs text-[var(--text-secondary)]">
            <div className="font-semibold text-[var(--text-primary)]">To complete installation manually:</div>
            <ol className="list-decimal list-inside space-y-1 pl-1">
              <li>Open the archive location using the button below.</li>
              <li>Extract its contents with 7-Zip, WinRAR, or Windows Explorer.</li>
              <li>
                Move <span className="font-mono text-[var(--text-primary)]">BepInEx/plugins</span> or{' '}
                <span className="font-mono text-[var(--text-primary)]">user/mods</span> into your SPT folder.
              </li>
            </ol>
          </div>
        </div>

        {/* Action Buttons Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            {onRetry && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRetry();
                }}
                className="h-8 flex items-center gap-1.5 px-3 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Download
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenSptFolder}
              className="h-8 flex items-center gap-1.5 px-3 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-lg transition-colors cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5" />
              Open SPT Folder
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenArchiveLocation}
            className="h-8 flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-bright)] rounded-lg transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Download Folder
          </button>
        </div>
      </div>
    </div>
  );
};
