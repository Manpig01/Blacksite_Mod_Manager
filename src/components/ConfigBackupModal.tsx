import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ArchiveRestore,
  Plus,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  FileJson,
  Clock,
} from 'lucide-react';
import { InstalledMod } from '../types';
import {
  ConfigBackupEntry,
  ConfigBackupSnapshot,
  createConfigBackup,
  deleteConfigBackup,
  downloadBackupFile,
  listConfigBackups,
  parseBackupJson,
  saveImportedBackup,
} from '../services/configBackupService';
import { ShowToastFn } from '../hooks/useToastQueue';

interface ConfigBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  installedMods: InstalledMod[];
  sptVersion: string;
  onRestoreEntry: (entry: ConfigBackupEntry) => Promise<boolean>;
  onShowToast: ShowToastFn;
}

export const ConfigBackupModal: React.FC<ConfigBackupModalProps> = ({
  isOpen,
  onClose,
  installedMods,
  sptVersion,
  onRestoreEntry,
  onShowToast,
}) => {
  const [snapshots, setSnapshots] = useState<ConfigBackupSnapshot[]>([]);
  const [label, setLabel] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalLiveConfigFiles = installedMods.reduce(
    (sum, mod) => sum + (Array.isArray(mod.configFiles) ? mod.configFiles.length : 0),
    0
  );

  useEffect(() => {
    if (isOpen) {
      setSnapshots(listConfigBackups());
      setConfirmRestoreId(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateSnapshot = () => {
    setErrorMsg(null);
    try {
      const { snapshot, snapshots: next } = createConfigBackup(installedMods, sptVersion, label);
      setSnapshots(next);
      setLabel('');
      onShowToast(
        'Config Backup Created',
        `Saved ${snapshot.fileCount} config file${snapshot.fileCount === 1 ? '' : 's'} across ${snapshot.modCount} mod${snapshot.modCount === 1 ? '' : 's'}.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create config backup.';
      setErrorMsg(msg);
      onShowToast('Backup Failed', msg, 'warning');
    }
  };

  const handleDeleteSnapshot = (id: string) => {
    const next = deleteConfigBackup(id);
    setSnapshots(next);
    if (confirmRestoreId === id) setConfirmRestoreId(null);
    onShowToast('Backup Deleted', 'Removed config snapshot from local storage.', 'info');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const imported = parseBackupJson(text);
      const next = saveImportedBackup(imported);
      setSnapshots(next);
      onShowToast(
        'Backup Imported',
        `Loaded "${imported.label}" (${imported.fileCount} config files).`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import backup JSON.';
      setErrorMsg(msg);
      onShowToast('Import Failed', msg, 'error');
    }
  };

  const handleRestoreSnapshot = async (snapshot: ConfigBackupSnapshot) => {
    setRestoringId(snapshot.id);
    setErrorMsg(null);
    let restored = 0;
    let failed = 0;
    for (const entry of snapshot.entries) {
      try {
        const ok = await onRestoreEntry(entry);
        if (ok) restored++;
        else failed++;
      } catch {
        failed++;
      }
    }
    setRestoringId(null);
    setConfirmRestoreId(null);
    if (failed === 0) {
      onShowToast(
        'Configs Restored',
        `Restored ${restored} config file${restored === 1 ? '' : 's'} from "${snapshot.label}".`,
        'success'
      );
    } else {
      onShowToast(
        'Partial Restore',
        `Restored ${restored} file${restored === 1 ? '' : 's'}, ${failed} skipped or failed.`,
        'warning'
      );
    }
  };

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)] shrink-0">
              <ArchiveRestore className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Mod Config Backups
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Save and restore snapshots of your installed mod configurations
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
          {/* Create Backup Row */}
          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">Create New Snapshot</span>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {totalLiveConfigFiles} config file{totalLiveConfigFiles === 1 ? '' : 's'} detected
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && totalLiveConfigFiles > 0) handleCreateSnapshot();
                }}
                placeholder="Optional label (e.g. Before updating SAIN)"
                maxLength={80}
                className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateSnapshot}
                disabled={totalLiveConfigFiles === 0}
                className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Backup Now</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger-border)] px-3 py-2 text-xs text-[var(--danger-bright)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Saved Snapshots Header */}
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Saved Snapshots ({snapshots.length}/10)
            </h4>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                <span>Import Backup JSON</span>
              </button>
            </div>
          </div>

          {/* Snapshot List */}
          {snapshots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] py-10 px-4 text-center">
              <FileJson className="w-8 h-8 text-[var(--text-muted)] opacity-45 mx-auto mb-2" />
              <p className="text-xs font-medium text-[var(--text-primary)]">No config backups yet</p>
              <p className="text-[11.5px] text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
                Click &quot;Backup Now&quot; to save a snapshot of all current mod configs, or import a previously exported backup JSON file.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {snapshots.map((snap) => {
                const isConfirming = confirmRestoreId === snap.id;
                const isRestoring = restoringId === snap.id;
                return (
                  <div
                    key={snap.id}
                    className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3.5 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {snap.label}
                          </span>
                          <span className="text-[10.5px] font-mono text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded">
                            SPT {snap.sptVersion}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-[11.5px] text-[var(--text-secondary)] flex-wrap font-mono tabular-nums">
                          <span className="flex items-center gap-1 text-[var(--text-muted)]">
                            <Clock className="w-3 h-3" />
                            {formatTimestamp(snap.createdAt)}
                          </span>
                          <span>{snap.modCount} mods</span>
                          <span>{snap.fileCount} files</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadBackupFile(snap)}
                          className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)] flex items-center gap-1 transition-colors cursor-pointer"
                          title="Export snapshot as JSON file"
                        >
                          <Download className="w-3 h-3 text-[var(--accent-bright)]" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(isConfirming ? null : snap.id)}
                          disabled={isRestoring}
                          className="h-7 px-2.5 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent)] border border-[var(--accent-border)] text-[11.5px] font-semibold text-[var(--accent-bright)] hover:text-white flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          title="Restore this config snapshot"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isRestoring ? 'Restoring…' : 'Restore'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snap.id)}
                          className="h-7 w-7 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--danger-soft)] border border-[var(--border-subtle)] hover:border-[var(--danger-border)] text-[var(--text-muted)] hover:text-[var(--danger-bright)] flex items-center justify-center transition-colors cursor-pointer"
                          title="Delete snapshot"
                          aria-label="Delete snapshot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-[11.5px]">
                        <span className="text-[var(--warn-bright)] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          Overwrite {snap.fileCount} config file{snap.fileCount === 1 ? '' : 's'} with this snapshot?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(null)}
                            className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRestoreSnapshot(snap)}
                            disabled={isRestoring}
                            className="h-7 px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{isRestoring ? 'Restoring…' : 'Confirm Restore'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between text-xs">
          <span className="text-[var(--text-muted)]">
            Snapshots are stored locally and export cleanly as portable JSON.
          </span>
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
