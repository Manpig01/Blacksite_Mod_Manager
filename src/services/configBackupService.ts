import { InstalledMod } from '../types';

export const CONFIG_BACKUP_STORAGE_KEY = 'blacksite_config_backups_v1';
const MAX_SNAPSHOTS = 10;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

export interface ConfigBackupEntry {
  modId: string;
  modName: string;
  fileId: string;
  fileName: string;
  relativePath: string;
  fileType: 'json' | 'jsonc' | 'cfg' | 'yaml';
  content: string;
}

export interface ConfigBackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  sptVersion: string;
  modCount: number;
  fileCount: number;
  entries: ConfigBackupEntry[];
}

function isSafeRelativePath(relPath: string): boolean {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.length > 512) return false;
  if (relPath.includes('\0')) return false;
  // Reject absolute Windows/POSIX paths and traversal segments
  if (/^([a-zA-Z]:[\\/]|\/|\\\\)/.test(relPath)) return false;
  const segments = relPath.replace(/\\/g, '/').split('/');
  if (segments.some((s) => s === '..')) return false;
  return true;
}

function normalizeFileType(raw: unknown): 'json' | 'jsonc' | 'cfg' | 'yaml' {
  if (raw === 'jsonc' || raw === 'cfg' || raw === 'yaml') return raw;
  return 'json';
}

export function listConfigBackups(): ConfigBackupSnapshot[] {
  try {
    const raw = localStorage.getItem(CONFIG_BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ConfigBackupSnapshot =>
          Boolean(s) &&
          typeof s === 'object' &&
          typeof s.id === 'string' &&
          typeof s.createdAt === 'string' &&
          Array.isArray(s.entries)
      )
      .slice(0, MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

function persistSnapshots(snapshots: ConfigBackupSnapshot[]): void {
  const trimmed = snapshots.slice(0, MAX_SNAPSHOTS);
  localStorage.setItem(CONFIG_BACKUP_STORAGE_KEY, JSON.stringify(trimmed));
}

export function collectConfigEntries(installedMods: InstalledMod[]): ConfigBackupEntry[] {
  const entries: ConfigBackupEntry[] = [];
  for (const mod of installedMods) {
    if (!Array.isArray(mod.configFiles)) continue;
    for (const file of mod.configFiles) {
      const legacyName = (file as { name?: string }).name;
      const fileName = file.fileName || legacyName || 'config.json';
      const relPath = file.relativePath || '';
      if (!isSafeRelativePath(relPath)) continue;
      if (typeof file.content !== 'string') continue;

      entries.push({
        modId: mod.id,
        modName: mod.name,
        fileId: file.id || `${mod.id}:${fileName}`,
        fileName,
        relativePath: relPath,
        fileType: normalizeFileType(file.fileType),
        content: file.content,
      });
    }
  }
  return entries;
}

export function createConfigBackup(
  installedMods: InstalledMod[],
  sptVersion: string,
  customLabel?: string
): { snapshot: ConfigBackupSnapshot; snapshots: ConfigBackupSnapshot[] } {
  const entries = collectConfigEntries(installedMods);
  if (entries.length === 0) {
    throw new Error('No mod configuration files were found to back up.');
  }

  const modIds = new Set(entries.map((e) => e.modId));
  const now = new Date();
  const defaultLabel = `Snapshot ${now.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })} ${now.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  const snapshot: ConfigBackupSnapshot = {
    id: `cfgbak-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now.toISOString(),
    label: (customLabel || '').trim().slice(0, 80) || defaultLabel,
    sptVersion: sptVersion || 'Unknown',
    modCount: modIds.size,
    fileCount: entries.length,
    entries,
  };

  const existing = listConfigBackups();
  const next = [snapshot, ...existing].slice(0, MAX_SNAPSHOTS);
  persistSnapshots(next);

  return { snapshot, snapshots: next };
}

export function deleteConfigBackup(id: string): ConfigBackupSnapshot[] {
  const next = listConfigBackups().filter((s) => s.id !== id);
  persistSnapshots(next);
  return next;
}

export function saveImportedBackup(snapshot: ConfigBackupSnapshot): ConfigBackupSnapshot[] {
  const existing = listConfigBackups().filter((s) => s.id !== snapshot.id);
  const next = [snapshot, ...existing].slice(0, MAX_SNAPSHOTS);
  persistSnapshots(next);
  return next;
}

export function exportBackupAsJson(snapshot: ConfigBackupSnapshot): string {
  const payload = {
    manifestType: 'blacksite-config-backup',
    manifestVersion: 1,
    snapshot,
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadBackupFile(snapshot: ConfigBackupSnapshot): void {
  const json = exportBackupAsJson(snapshot);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = snapshot.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `blacksite-config-backup-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(raw: string): ConfigBackupSnapshot {
  if (!raw || raw.length > MAX_IMPORT_BYTES) {
    throw new Error('Backup JSON is empty or exceeds the 10 MB limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON syntax. Please select a valid Blacksite config backup file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup JSON must be an object.');
  }

  const root = parsed as Record<string, unknown>;
  const candidate = (root.snapshot && typeof root.snapshot === 'object'
    ? root.snapshot
    : root) as Record<string, unknown>;

  if (!Array.isArray(candidate.entries) || candidate.entries.length === 0) {
    throw new Error('Backup JSON does not contain any config file entries.');
  }

  const safeEntries: ConfigBackupEntry[] = [];
  for (const item of candidate.entries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const relativePath = typeof rec.relativePath === 'string' ? rec.relativePath : '';
    const content = typeof rec.content === 'string' ? rec.content : null;
    if (!isSafeRelativePath(relativePath) || content === null) continue;

    safeEntries.push({
      modId: typeof rec.modId === 'string' ? rec.modId : 'unknown',
      modName: typeof rec.modName === 'string' ? rec.modName : 'Unknown Mod',
      fileId: typeof rec.fileId === 'string' ? rec.fileId : `${relativePath}`,
      fileName: typeof rec.fileName === 'string' ? rec.fileName : relativePath.split(/[\\/]/).pop() || 'config.json',
      relativePath,
      fileType: normalizeFileType(rec.fileType),
      content,
    });
  }

  if (safeEntries.length === 0) {
    throw new Error('No safe, restorable config file paths were found in this backup.');
  }

  const uniqueMods = new Set(safeEntries.map((e) => e.modId));
  const nowIso = new Date().toISOString();

  return {
    id: `cfgbak-import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : nowIso,
    label:
      typeof candidate.label === 'string' && candidate.label.trim()
        ? `${candidate.label.trim().slice(0, 64)} (Imported)`
        : 'Imported Config Backup',
    sptVersion: typeof candidate.sptVersion === 'string' ? candidate.sptVersion : 'Unknown',
    modCount: uniqueMods.size,
    fileCount: safeEntries.length,
    entries: safeEntries,
  };
}
