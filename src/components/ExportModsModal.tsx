import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  FileJson,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { InstalledMod } from '../types';
import { APP_FULL_TITLE, APP_VERSION } from '../constants/appVersion';

export type ExportFormat = 'json' | 'csv';
export type ExportScope = 'all' | 'selected' | 'enabled';

export interface ExportModsModalProps {
  isOpen: boolean;
  onClose: () => void;
  installedMods: InstalledMod[];
  selectedModIds?: Set<string>;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ExportModsModal: React.FC<ExportModsModalProps> = ({
  isOpen,
  onClose,
  installedMods,
  selectedModIds = new Set(),
  onShowToast,
}) => {
  const hasSelection = selectedModIds.size > 0;
  const [format, setFormat] = useState<ExportFormat>('json');
  const [scope, setScope] = useState<ExportScope>(hasSelection ? 'selected' : 'all');
  const [includePaths, setIncludePaths] = useState(true);
  const [includeTags, setIncludeTags] = useState(true);
  const [includeConfigs, setIncludeConfigs] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const targetMods = useMemo(() => {
    let list: InstalledMod[] = [];
    if (scope === 'selected' && hasSelection) {
      list = installedMods.filter((m) => selectedModIds.has(m.id));
    } else if (scope === 'enabled') {
      list = installedMods.filter((m) => !m.isDisabled);
    } else {
      list = installedMods;
    }

    return [...list].sort((a, b) => {
      const orderA = a.loadOrder ?? 9999;
      const orderB = b.loadOrder ?? 9999;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [installedMods, scope, selectedModIds, hasSelection]);

  const jsonPayload = useMemo(() => {
    const data = {
      manifestVersion: '1.0.0',
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      generator: APP_FULL_TITLE,
      exportScope: scope,
      summary: {
        totalExported: targetMods.length,
        activeMods: targetMods.filter((m) => !m.isDisabled).length,
        disabledMods: targetMods.filter((m) => m.isDisabled).length,
      },
      mods: targetMods.map((m) => {
        const item: Record<string, any> = {
          loadOrder: m.loadOrder ?? null,
          id: m.id,
          name: m.name,
          version: m.version,
          author: m.author,
          kind: m.kind,
          status: m.isDisabled ? 'disabled' : 'enabled',
          installDate: m.installDate,
        };

        if (includePaths) {
          item.serverPath = m.serverPath || null;
          item.clientPath = m.clientPath || null;
        }

        if (includeTags) {
          item.tags = m.tags?.map((t) => t.name) || [];
        }

        item.dependencies = m.dependencies || [];

        if (includeConfigs) {
          item.configFiles =
            m.configFiles?.map((c) => ({
              fileName: c.fileName,
              relativePath: c.relativePath,
            })) || [];
        }

        return item;
      }),
    };

    return JSON.stringify(data, null, 2);
  }, [targetMods, scope, includePaths, includeTags, includeConfigs]);

  const csvPayload = useMemo(() => {
    const escapeCsv = (val: string | number | undefined | null) => {
      if (val === undefined || val === null) return '""';
      const s = String(val);
      if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return `"${s}"`;
    };

    const headers = [
      'Load Order',
      'Name',
      'Package ID',
      'Version',
      'Type',
      'Status',
      'Author',
      'Install Date',
      'Dependencies',
    ];

    if (includeTags) headers.push('Tags');
    if (includePaths) {
      headers.push('Server Path');
      headers.push('Client Path');
    }
    if (includeConfigs) headers.push('Config Files');

    const rows = targetMods.map((m) => {
      const row = [
        escapeCsv(m.loadOrder ?? ''),
        escapeCsv(m.name),
        escapeCsv(m.id),
        escapeCsv(m.version),
        escapeCsv(m.kind),
        escapeCsv(m.isDisabled ? 'Disabled' : 'Enabled'),
        escapeCsv(m.author),
        escapeCsv(m.installDate),
        escapeCsv((m.dependencies || []).join('; ')),
      ];

      if (includeTags) {
        row.push(escapeCsv((m.tags || []).map((t) => t.name).join('; ')));
      }
      if (includePaths) {
        row.push(escapeCsv(m.serverPath || ''));
        row.push(escapeCsv(m.clientPath || ''));
      }
      if (includeConfigs) {
        row.push(escapeCsv((m.configFiles || []).map((c) => c.relativePath || c.fileName).join('; ')));
      }

      return row.join(',');
    });

    return [headers.map((h) => `"${h}"`).join(','), ...rows].join('\r\n');
  }, [targetMods, includeTags, includePaths, includeConfigs]);

  const activePayload = format === 'json' ? jsonPayload : csvPayload;
  const payloadLines = useMemo(() => activePayload.split('\n').length, [activePayload]);
  const payloadBytes = useMemo(() => new Blob([activePayload]).size, [activePayload]);
  const formattedSize = useMemo(() => {
    if (payloadBytes < 1024) return `${payloadBytes} B`;
    return `${(payloadBytes / 1024).toFixed(1)} KB`;
  }, [payloadBytes]);

  if (!isOpen) return null;

  const handleDownload = () => {
    try {
      const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8;';
      const ext = format === 'json' ? 'json' : 'csv';
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `blacksite-mods-manifest-${timestamp}.${ext}`;

      const blob = new Blob([activePayload], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onShowToast('Export Successful', `Saved ${targetMods.length} mod records to ${filename}.`, 'success');
      onClose();
    } catch (err: any) {
      onShowToast('Export Failed', err?.message || 'Could not trigger file download.', 'error');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activePayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onShowToast(
        'Copied to Clipboard',
        `Copied ${targetMods.length} mod records in ${format.toUpperCase()} format.`,
        'info'
      );
    } catch {
      onShowToast('Copy Failed', 'Clipboard access denied or unavailable.', 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-3xl flex flex-col shadow-2xl max-h-[90vh] overflow-hidden text-[var(--text-primary)]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] flex items-center justify-center">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 id="export-modal-title" className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                Export Installed Mods
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Generate a structured JSON manifest or CSV spreadsheet of your loadout
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Close (Esc)"
            type="button"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Top Options Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Format Selector */}
            <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5">
              <label className="block text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
                Export Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormat('json')}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                    format === 'json'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FileJson className={`w-4 h-4 ${format === 'json' ? 'text-[var(--accent-bright)]' : 'text-[var(--text-muted)]'}`} />
                  <div>
                    <div className="text-xs font-semibold leading-tight">JSON Manifest</div>
                    <div className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">Full backup</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFormat('csv')}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                    format === 'csv'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FileSpreadsheet className={`w-4 h-4 ${format === 'csv' ? 'text-[var(--accent-bright)]' : 'text-[var(--text-muted)]'}`} />
                  <div>
                    <div className="text-xs font-semibold leading-tight">CSV Sheet</div>
                    <div className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">Excel & sharing</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Scope Selector */}
            <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5">
              <label className="block text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
                Export Scope
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {hasSelection && (
                  <button
                    type="button"
                    onClick={() => setScope('selected')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      scope === 'selected'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Selected ({selectedModIds.size})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    scope === 'all'
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  All ({installedMods.length})
                </button>

                <button
                  type="button"
                  onClick={() => setScope('enabled')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    scope === 'enabled'
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Active ({installedMods.filter((m) => !m.isDisabled).length})
                </button>
              </div>
            </div>
          </div>

          {/* Granular Field Inclusions */}
          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5 flex items-center justify-between flex-wrap gap-4 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Include in Export:</span>
            <div className="flex items-center gap-5 flex-wrap">
              <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={includePaths}
                  onChange={(e) => setIncludePaths(e.target.checked)}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>Local File Paths</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={includeTags}
                  onChange={(e) => setIncludeTags(e.target.checked)}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>Custom Tags</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={includeConfigs}
                  onChange={(e) => setIncludeConfigs(e.target.checked)}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>Config Files</span>
              </label>
            </div>
          </div>

          {/* Live Code Preview Section */}
          <div className="border border-[var(--border-subtle)] rounded-xl overflow-hidden bg-[var(--bg-input)]">
            <div className="flex items-center justify-between px-4 py-2 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] text-xs">
              <div className="flex items-center gap-2 text-[var(--text-muted)]">
                <FileText className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                <span className="font-semibold text-[var(--text-primary)]">Live Preview</span>
                <span>·</span>
                <span className="font-mono tabular-nums">{targetMods.length} mods</span>
                <span>·</span>
                <span className="font-mono tabular-nums">{payloadLines} lines</span>
                <span>·</span>
                <span className="font-mono tabular-nums">{formattedSize}</span>
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors cursor-pointer text-[11px] font-medium"
                title="Copy raw payload to clipboard"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--green-bright)]" />
                    <span className="text-[var(--green-bright)]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3.5 font-mono text-[11px] text-[var(--text-secondary)] overflow-x-auto max-h-[220px] overflow-y-auto leading-relaxed select-text">
              <pre className="whitespace-pre">{activePayload}</pre>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] gap-3 flex-wrap">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--green-bright)] shrink-0" />
            <span>Generated locally. Zero external network transfer.</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer border border-[var(--border-subtle)]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--green-bright)]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="h-8 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download {format.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
