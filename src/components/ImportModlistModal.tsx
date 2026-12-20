import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Download,
  Loader2,
  Package,
  ClipboardPaste,
} from 'lucide-react';
import { InstalledMod, Mod } from '../types';
import { apiService } from '../services/apiService';
import { ShowToastFn } from '../hooks/useToastQueue';

interface ParsedModEntry {
  key: string;
  id?: string;
  numericModId?: number;
  name: string;
  version?: string;
  author?: string;
  kind?: string;
}

interface ImportModlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  installedMods: InstalledMod[];
  sptVersion: string;
  onInstallMod: (mod: Mod, version?: string, targetSptVersion?: string) => void;
  onShowToast: ShowToastFn;
}

const MAX_MODLIST_BYTES = 2 * 1024 * 1024; // 2 MB

function normalizeName(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function parseModlistJson(raw: string): { entries: ParsedModEntry[]; exportedAt?: string; sourceVersion?: string } {
  if (!raw.trim()) {
    throw new Error('Paste a Blacksite modlist JSON or choose a .json file.');
  }
  if (raw.length > MAX_MODLIST_BYTES) {
    throw new Error('Modlist file exceeds the 2 MB limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON syntax. Please check the exported modlist file.');
  }

  let rawList: unknown[] = [];
  let exportedAt: string | undefined;
  let sourceVersion: string | undefined;

  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.mods)) {
      rawList = obj.mods;
    } else {
      throw new Error('JSON object must contain a "mods" array.');
    }
    if (typeof obj.exportedAt === 'string') exportedAt = obj.exportedAt;
    if (typeof obj.appVersion === 'string') sourceVersion = obj.appVersion;
  } else {
    throw new Error('Unsupported modlist JSON structure.');
  }

  const seen = new Set<string>();
  const entries: ParsedModEntry[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const idStr = typeof rec.id === 'string' ? rec.id.trim() : typeof rec.id === 'number' ? String(rec.id) : '';
    const numericModId =
      typeof rec.modId === 'number' && Number.isFinite(rec.modId) && rec.modId > 0
        ? rec.modId
        : typeof rec.id === 'number' && Number.isFinite(rec.id) && rec.id > 0
        ? rec.id
        : undefined;

    if (!name && !idStr) continue;
    const key = (idStr || normalizeName(name) || `row-${i}`).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    entries.push({
      key,
      id: idStr || undefined,
      numericModId,
      name: name || idStr,
      version: typeof rec.version === 'string' ? rec.version.trim() : undefined,
      author: typeof rec.author === 'string' ? rec.author.trim() : undefined,
      kind: typeof rec.kind === 'string' ? rec.kind.trim() : undefined,
    });
  }

  if (entries.length === 0) {
    throw new Error('No valid mod entries were found in the provided JSON.');
  }

  return { entries, exportedAt, sourceVersion };
}

export const ImportModlistModal: React.FC<ImportModlistModalProps> = ({
  isOpen,
  onClose,
  installedMods,
  sptVersion,
  onInstallMod,
  onShowToast,
}) => {
  const [rawJson, setRawJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsed, setParsed] = useState<{
    entries: ParsedModEntry[];
    exportedAt?: string;
    sourceVersion?: string;
  } | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [isQueuing, setIsQueuing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const { installedByKey, installedByName } = useMemo(() => {
    const byKey = new Set<string>();
    const byName = new Set<string>();
    for (const m of installedMods) {
      byKey.add(m.id.toLowerCase());
      if (m.inferredGuid) byKey.add(m.inferredGuid.toLowerCase());
      if (m.modId) byKey.add(String(m.modId));
      const norm = normalizeName(m.name);
      if (norm) byName.add(norm);
    }
    return { installedByKey: byKey, installedByName: byName };
  }, [installedMods]);

  const evaluatedEntries = useMemo(() => {
    if (!parsed) return [];
    return parsed.entries.map((entry) => {
      const matched =
        (entry.id && installedByKey.has(entry.id.toLowerCase())) ||
        (entry.numericModId && installedByKey.has(String(entry.numericModId))) ||
        installedByName.has(normalizeName(entry.name));
      return { ...entry, isInstalled: Boolean(matched) };
    });
  }, [parsed, installedByKey, installedByName]);

  const missingEntries = useMemo(
    () => evaluatedEntries.filter((e) => !e.isInstalled),
    [evaluatedEntries]
  );

  if (!isOpen) return null;

  const analyzeJsonText = (text: string) => {
    setErrorMsg(null);
    try {
      const result = parseModlistJson(text);
      setParsed(result);
      // Pre-select all missing entries
      const nextSelected = new Set<string>();
      for (const entry of result.entries) {
        const matched =
          (entry.id && installedByKey.has(entry.id.toLowerCase())) ||
          (entry.numericModId && installedByKey.has(String(entry.numericModId))) ||
          installedByName.has(normalizeName(entry.name));
        if (!matched) nextSelected.add(entry.key);
      }
      setSelectedKeys(nextSelected);
    } catch (err) {
      setParsed(null);
      setSelectedKeys(new Set());
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse modlist JSON.');
    }
  };

  const handleFilePick = async (file: File) => {
    try {
      const text = await file.text();
      setRawJson(text);
      analyzeJsonText(text);
    } catch {
      setErrorMsg('Could not read the selected file.');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setErrorMsg('Please drop a valid .json modlist file.');
      return;
    }
    handleFilePick(file);
  };

  const handleToggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleQueueSelected = async () => {
    const toInstall = missingEntries.filter((e) => selectedKeys.has(e.key));
    if (toInstall.length === 0) return;

    setIsQueuing(true);
    let queued = 0;
    const unmatched: string[] = [];

    for (const entry of toInstall) {
      try {
        let found: Mod | null = null;
        if (entry.numericModId) {
          found = await apiService.getMod(entry.numericModId);
        }
        if (!found) {
          const searchRes = await apiService.searchMods({
            query: entry.name,
            sptVersion: sptVersion && sptVersion !== 'All' ? sptVersion : undefined,
            perPage: 6,
          });
          const targetNorm = normalizeName(entry.name);
          const targetIdLower = entry.id?.toLowerCase();
          found =
            searchRes.mods.find(
              (m) =>
                (targetIdLower && m.guid?.toLowerCase() === targetIdLower) ||
                normalizeName(m.name) === targetNorm
            ) ||
            searchRes.mods[0] ||
            null;
        }

        if (found) {
          onInstallMod(found, entry.version, sptVersion);
          queued++;
        } else {
          unmatched.push(entry.name);
        }
      } catch {
        unmatched.push(entry.name);
      }
    }

    setIsQueuing(false);

    if (queued > 0 && unmatched.length === 0) {
      onShowToast(
        'Modlist Queued',
        `Queued ${queued} mod${queued === 1 ? '' : 's'} for installation.`,
        'success'
      );
      onClose();
    } else if (queued > 0) {
      onShowToast(
        'Partially Queued',
        `Queued ${queued} mod${queued === 1 ? '' : 's'}. Could not match: ${unmatched.slice(0, 3).join(', ')}${unmatched.length > 3 ? '…' : ''}.`,
        'warning'
      );
    } else {
      onShowToast(
        'No Matches Found',
        'Could not locate the selected mods on the catalog API.',
        'warning'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)] shrink-0">
              <FileUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Import Modlist JSON</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Restore missing mods from an exported Blacksite modlist manifest
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* File Drop / Paste Input */}
          {!parsed ? (
            <div className="space-y-3">
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-[var(--accent-bright)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-input)] hover:border-[var(--accent-border)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleFilePick(f);
                  }}
                  className="hidden"
                />
                <FileUp className="w-7 h-7 text-[var(--accent-bright)] mx-auto mb-2" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Drop an exported modlist .json file here, or click to browse
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Compatible with Blacksite Export Mod List JSON manifests
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                  <span>Or paste modlist JSON directly</span>
                </label>
                <textarea
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                  rows={6}
                  placeholder='{ "manifestVersion": 1, "mods": [ { "name": "SAIN", "version": "3.1.0" } ] }'
                  className="w-full rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] p-3 text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger-border)] px-3 py-2 text-xs text-[var(--danger-bright)]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => analyzeJsonText(rawJson)}
                  disabled={!rawJson.trim()}
                  className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  Preview Modlist
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Summary Strip */}
              <div className="flex items-center justify-between flex-wrap gap-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-3 font-mono tabular-nums flex-wrap">
                  <span className="text-[var(--text-primary)] font-semibold">
                    {evaluatedEntries.length} total
                  </span>
                  <span className="text-[var(--green-bright)]">
                    {evaluatedEntries.length - missingEntries.length} installed
                  </span>
                  <span className="text-[var(--accent-bright)]">
                    {missingEntries.length} missing
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {missingEntries.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedKeys(new Set(missingEntries.map((m) => m.key)))}
                        className="text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Select all
                      </button>
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedKeys(new Set())}
                        className="text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        None
                      </button>
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setParsed(null);
                      setErrorMsg(null);
                    }}
                    className="text-[11.5px] text-[var(--accent-bright)] hover:underline cursor-pointer"
                  >
                    Load different file
                  </button>
                </div>
              </div>

              {/* Mod List Preview */}
              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {evaluatedEntries.map((entry) => {
                  const checked = selectedKeys.has(entry.key);
                  return (
                    <label
                      key={entry.key}
                      className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-xs transition-colors ${
                        entry.isInstalled
                          ? 'bg-[var(--bg-input)] border-[var(--border-subtle)] opacity-70'
                          : checked
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] cursor-pointer'
                          : 'bg-[var(--bg-input)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {entry.isInstalled ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--green-bright)] shrink-0" />
                        ) : (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleKey(entry.key)}
                            className="accent-[#D97706] cursor-pointer shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">
                            {entry.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                            {entry.version ? `v${entry.version.replace(/^v/i, '')}` : 'Latest'}
                            {entry.author ? ` · ${entry.author}` : ''}
                            {entry.kind ? ` · ${entry.kind}` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10.5px] font-medium px-2 py-0.5 rounded shrink-0 ${
                          entry.isInstalled
                            ? 'bg-[var(--green-soft)] text-[var(--green-bright)] border border-[var(--green-border)]'
                            : 'bg-[var(--bg-surface)] text-[var(--accent-bright)] border border-[var(--border-subtle)]'
                        }`}
                      >
                        {entry.isInstalled ? 'Installed' : 'Missing'}
                      </span>
                    </label>
                  );
                })}
              </div>

              {missingEntries.length === 0 && (
                <div className="flex items-center gap-2 rounded-lg bg-[var(--green-soft)] border border-[var(--green-border)] px-3 py-2 text-xs text-[var(--green-bright)]">
                  <Package className="w-4 h-4 shrink-0" />
                  <span>Every mod in this modlist is already installed.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--text-muted)]">
            {parsed?.sourceVersion ? `Exported from Blacksite v${parsed.sourceVersion}` : 'Matches by mod ID, GUID, or name'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium transition-colors cursor-pointer"
            >
              Close
            </button>
            {parsed && missingEntries.length > 0 && (
              <button
                type="button"
                onClick={handleQueueSelected}
                disabled={selectedKeys.size === 0 || isQueuing}
                className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] disabled:opacity-40 text-white font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isQueuing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Resolving Mods…</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Install Selected ({selectedKeys.size})</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
