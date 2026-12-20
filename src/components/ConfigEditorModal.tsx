import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Save,
  History,
  RotateCcw,
  AlertTriangle,
  FileCode,
  Search,
  Wand2,
  ChevronUp,
  ChevronDown,
  Replace,
  GitCompareArrows,
} from 'lucide-react';
import { InstalledMod, ConfigFile } from '../types';

interface DiffLine {
  type: 'same' | 'add' | 'remove';
  oldLine?: number;
  newLine?: number;
  text: string;
}

function computeSimpleLineDiff(baseText: string, nextText: string): { lines: DiffLine[]; added: number; removed: number } {
  const a = baseText.split('\n');
  const b = nextText.split('\n');
  const maxLines = 1500;
  if (a.length > maxLines || b.length > maxLines) {
    // Fallback index-based diff for very large files to keep UI snappy
    const lines: DiffLine[] = [];
    let added = 0;
    let removed = 0;
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
      if (a[i] === b[i]) {
        lines.push({ type: 'same', oldLine: i + 1, newLine: i + 1, text: a[i] ?? '' });
      } else {
        if (i < a.length) {
          lines.push({ type: 'remove', oldLine: i + 1, text: a[i] });
          removed++;
        }
        if (i < b.length) {
          lines.push({ type: 'add', newLine: i + 1, text: b[i] });
          added++;
        }
      }
    }
    return { lines, added, removed };
  }

  // Standard LCS dynamic programming diff
  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'same', oldLine: i + 1, newLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'remove', oldLine: i + 1, text: a[i] });
      removed++;
      i++;
    } else {
      lines.push({ type: 'add', newLine: j + 1, text: b[j] });
      added++;
      j++;
    }
  }
  while (i < m) {
    lines.push({ type: 'remove', oldLine: i + 1, text: a[i] });
    removed++;
    i++;
  }
  while (j < n) {
    lines.push({ type: 'add', newLine: j + 1, text: b[j] });
    added++;
    j++;
  }
  return { lines, added, removed };
}

interface ConfigEditorModalProps {
  mod: InstalledMod | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveConfigFile: (modId: string, fileId: string, newContent: string) => Promise<boolean> | boolean | void;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ConfigEditorModal: React.FC<ConfigEditorModalProps> = ({
  mod,
  isOpen,
  onClose,
  onSaveConfigFile,
  onShowToast,
}) => {
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [hasDirtyState, setHasDirtyState] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showBackups, setShowBackups] = useState<boolean>(false);
  const [pendingSwitchFile, setPendingSwitchFile] = useState<ConfigFile | null>(null);
  const [confirmCloseDirty, setConfirmCloseDirty] = useState<boolean>(false);
  const [confirmForceSave, setConfirmForceSave] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Find & Replace state
  const [showFindBar, setShowFindBar] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);

  // Diff view state
  const [viewMode, setViewMode] = useState<'edit' | 'diff'>('edit');
  const [diffTarget, setDiffTarget] = useState<string>('saved');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (mod && mod.configFiles.length > 0) {
      const first = mod.configFiles[0];
      setSelectedFileId(first.id);
      setContent(first.content);
      setHasDirtyState(false);
      setValidationError(null);
      setPendingSwitchFile(null);
      setConfirmCloseDirty(false);
      setConfirmForceSave(false);
      setShowFindBar(false);
      setFindQuery('');
      setReplaceQuery('');
      setActiveMatchIdx(0);
      setViewMode('edit');
      setDiffTarget('saved');
    }
  }, [mod]);

  const activeFile = mod ? mod.configFiles.find((f) => f.id === selectedFileId) || mod.configFiles[0] : undefined;

  // Find match indices
  const matchPositions = useMemo(() => {
    const q = findQuery.trim();
    if (!q) return [] as number[];
    const lowerContent = content.toLowerCase();
    const lowerQ = q.toLowerCase();
    const positions: number[] = [];
    let idx = 0;
    while (idx < lowerContent.length) {
      const found = lowerContent.indexOf(lowerQ, idx);
      if (found === -1) break;
      positions.push(found);
      idx = found + Math.max(1, lowerQ.length);
    }
    return positions;
  }, [content, findQuery]);

  const jumpToMatch = useCallback(
    (index: number) => {
      if (matchPositions.length === 0 || !textareaRef.current) return;
      const wrapped = ((index % matchPositions.length) + matchPositions.length) % matchPositions.length;
      setActiveMatchIdx(wrapped);
      const start = matchPositions[wrapped];
      const end = start + findQuery.trim().length;
      const ta = textareaRef.current;
      ta.focus();
      ta.setSelectionRange(start, end);
      // Approximate scroll position based on line number
      const lineBefore = content.slice(0, start).split('\n').length - 1;
      const lineHeight = 20;
      ta.scrollTop = Math.max(0, lineBefore * lineHeight - ta.clientHeight / 3);
    },
    [matchPositions, findQuery, content]
  );

  const commitSave = useCallback(async () => {
    if (!mod || !activeFile || isSaving) return;
    setIsSaving(true);
    try {
      const result = await onSaveConfigFile(mod.id, activeFile.id, content);
      if (result !== false) {
        setHasDirtyState(false);
        setConfirmForceSave(false);
        setConfirmCloseDirty(false);
        onShowToast(
          'Config Saved',
          `Successfully updated ${activeFile.fileName} with automatic backup created.`,
          'success'
        );
      }
    } finally {
      setIsSaving(false);
    }
  }, [mod, activeFile, isSaving, onSaveConfigFile, content, onShowToast]);

  const handleSave = useCallback(() => {
    if (!activeFile || isSaving || !hasDirtyState) return;
    if (validationError && !confirmForceSave) {
      setConfirmForceSave(true);
      return;
    }
    commitSave();
  }, [activeFile, isSaving, hasDirtyState, validationError, confirmForceSave, commitSave]);

  const handleRequestClose = useCallback(() => {
    if (hasDirtyState) {
      setConfirmCloseDirty(true);
      return;
    }
    onClose();
  }, [hasDirtyState, onClose]);

  // Global keyboard shortcuts inside modal: Ctrl+S, Ctrl+F, Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindBar(true);
        setTimeout(() => findInputRef.current?.focus(), 0);
        return;
      }
      if (e.key === 'Escape') {
        if (showFindBar) {
          setShowFindBar(false);
        } else {
          handleRequestClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showFindBar, handleSave, handleRequestClose]);

  if (!isOpen || !mod) return null;

  const switchToFile = (file: ConfigFile) => {
    setSelectedFileId(file.id);
    setContent(file.content);
    setHasDirtyState(false);
    setValidationError(null);
    setShowBackups(false);
    setPendingSwitchFile(null);
    setConfirmForceSave(false);
    setConfirmCloseDirty(false);
  };

  const handleSelectFile = (file: ConfigFile) => {
    if (file.id === activeFile?.id) return;
    if (hasDirtyState) {
      setPendingSwitchFile(file);
      return;
    }
    switchToFile(file);
  };

  const handleContentChange = (newText: string) => {
    setContent(newText);
    setHasDirtyState(newText !== (activeFile?.content || ''));
    setConfirmForceSave(false);
    setConfirmCloseDirty(false);

    if (activeFile?.fileType === 'json') {
      try {
        JSON.parse(newText);
        setValidationError(null);
      } catch (err: any) {
        setValidationError(err.message);
      }
    } else {
      setValidationError(null);
    }
  };

  const handleFormatJson = () => {
    if (!activeFile) return;
    try {
      const parsed = JSON.parse(content);
      const formatted = JSON.stringify(parsed, null, 2);
      handleContentChange(formatted);
      onShowToast('JSON Formatted', `Pretty-printed ${activeFile.fileName}.`, 'info');
    } catch (err: any) {
      setValidationError(err?.message || 'Invalid JSON syntax');
      onShowToast('Cannot Format JSON', 'Fix JSON syntax errors before formatting.', 'warning');
    }
  };

  const handleRestoreBackup = (backupContent: string) => {
    handleContentChange(backupContent);
    setShowBackups(false);
    onShowToast('Backup Restored', 'Restored snapshot into editor. Press Ctrl+S or Save to commit.', 'info');
  };

  const handleReplaceCurrent = () => {
    const q = findQuery;
    if (!q || matchPositions.length === 0) return;
    const wrappedIdx = ((activeMatchIdx % matchPositions.length) + matchPositions.length) % matchPositions.length;
    const pos = matchPositions[wrappedIdx];
    const next = content.slice(0, pos) + replaceQuery + content.slice(pos + q.length);
    handleContentChange(next);
  };

  const handleReplaceAll = () => {
    const q = findQuery;
    if (!q || matchPositions.length === 0) return;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    const count = matchPositions.length;
    const next = content.replace(regex, () => replaceQuery);
    handleContentChange(next);
    setActiveMatchIdx(0);
    onShowToast('Replaced All', `Replaced ${count} occurrence${count === 1 ? '' : 's'} of "${q}".`, 'info');
  };

  const diffBaseContent = useMemo(() => {
    if (!activeFile) return '';
    if (diffTarget === 'saved') return activeFile.content || '';
    if (diffTarget === 'original') return activeFile.originalContent ?? activeFile.content ?? '';
    if (diffTarget.startsWith('backup:')) {
      const idx = Number(diffTarget.slice(7));
      return activeFile.backups?.[idx]?.content ?? activeFile.content ?? '';
    }
    return activeFile.content || '';
  }, [activeFile, diffTarget]);

  const diffResult = useMemo(() => {
    if (viewMode !== 'diff') return { lines: [] as DiffLine[], added: 0, removed: 0 };
    return computeSimpleLineDiff(diffBaseContent, content);
  }, [viewMode, diffBaseContent, content]);

  const isJsonFile = activeFile?.fileType === 'json';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={handleRequestClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl animate-fade-in overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)] shrink-0">
              <FileCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  Config Editor · {mod.name}
                </h2>
                {hasDirtyState && (
                  <span className="text-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-bright)] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0">
                    Unsaved
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)] font-mono truncate">
                {activeFile?.relativePath}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => {
                setShowFindBar((prev) => !prev);
                setTimeout(() => findInputRef.current?.focus(), 0);
              }}
              className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                showFindBar
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Find in file (Ctrl+F)"
              type="button"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Find</span>
            </button>

            <button
              onClick={() => setViewMode((m) => (m === 'diff' ? 'edit' : 'diff'))}
              className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'diff'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Toggle Diff View against saved, original, or backup snapshot"
              type="button"
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{viewMode === 'diff' ? 'Edit' : 'Diff'}</span>
            </button>

            {isJsonFile && (
              <button
                onClick={handleFormatJson}
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Pretty-print JSON (2 spaces)"
                type="button"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
                <span className="hidden sm:inline">Format JSON</span>
              </button>
            )}

            <button
              onClick={() => setShowBackups(!showBackups)}
              className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                showBackups
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="View and restore timestamped backups"
              type="button"
            >
              <History className="w-3.5 h-3.5" />
              <span>Backups ({activeFile?.backups?.length || 0})</span>
            </button>

            <button
              onClick={handleSave}
              disabled={!hasDirtyState || isSaving}
              className="h-8 bg-[var(--green)] hover:bg-[var(--green-bright)] disabled:opacity-40 text-white text-xs font-semibold px-3.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              title="Save changes (Ctrl+S)"
              type="button"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </button>

            <button
              onClick={handleRequestClose}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer ml-0.5"
              type="button"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* File tabs row */}
        <div className="bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] px-4 py-1 flex items-center gap-1.5 overflow-x-auto">
          {mod.configFiles.map((file) => (
            <button
              key={file.id}
              onClick={() => handleSelectFile(file)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                file.id === activeFile?.id
                  ? 'bg-[var(--bg-surface)] text-[var(--accent-bright)] font-semibold border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
              type="button"
            >
              <span>{file.fileName}</span>
            </button>
          ))}
        </div>

        {/* Find & Replace Bar */}
        {showFindBar && (
          <div className="px-4 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] space-y-1.5 text-xs">
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <input
                ref={findInputRef}
                type="text"
                value={findQuery}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setActiveMatchIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    jumpToMatch(e.shiftKey ? activeMatchIdx - 1 : activeMatchIdx + 1);
                  }
                }}
                placeholder="Find in file... (Enter for next, Shift+Enter for previous)"
                className="flex-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-md px-2.5 py-1 text-xs font-mono text-[var(--text-primary)] focus:outline-none"
              />
              <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] min-w-[70px] text-right">
                {findQuery.trim()
                  ? matchPositions.length > 0
                    ? `${Math.min(activeMatchIdx + 1, matchPositions.length)} / ${matchPositions.length}`
                    : '0 matches'
                  : 'Type to find'}
              </span>
              <button
                type="button"
                disabled={matchPositions.length === 0}
                onClick={() => jumpToMatch(activeMatchIdx - 1)}
                className="p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer disabled:cursor-not-allowed"
                title="Previous match (Shift+Enter)"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={matchPositions.length === 0}
                onClick={() => jumpToMatch(activeMatchIdx + 1)}
                className="p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer disabled:cursor-not-allowed"
                title="Next match (Enter)"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowFindBar(false)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Close Find & Replace"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Replace className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleReplaceCurrent();
                  }
                }}
                placeholder="Replace with..."
                className="flex-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-md px-2.5 py-1 text-xs font-mono text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!findQuery || matchPositions.length === 0}
                onClick={handleReplaceCurrent}
                className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] disabled:opacity-35 border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
              >
                Replace
              </button>
              <button
                type="button"
                disabled={!findQuery || matchPositions.length === 0}
                onClick={handleReplaceAll}
                className="h-7 px-2.5 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent)] disabled:opacity-35 border border-[var(--accent-border)] text-[11px] font-semibold text-[var(--accent-bright)] hover:text-white cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                Replace All
              </button>
            </div>
          </div>
        )}

        {/* Unsaved Close Confirmation Banner */}
        {confirmCloseDirty && (
          <div className="bg-[var(--accent-soft)] border-b border-[var(--accent-border)] px-4 py-2 flex items-center justify-between gap-3 text-xs text-[var(--accent-bright)]">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="truncate">
                You have unsaved changes in <strong>{activeFile?.fileName}</strong>. Discard them?
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmCloseDirty(false)}
                className="px-2.5 py-1 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-md bg-[var(--danger)] text-white font-semibold cursor-pointer"
              >
                Discard & Close
              </button>
            </div>
          </div>
        )}

        {/* Inline Unsaved Switch Warning Banner */}
        {pendingSwitchFile && (
          <div className="bg-[var(--accent-soft)] border-b border-[var(--accent-border)] px-4 py-2 flex items-center justify-between gap-3 text-xs text-[var(--accent-bright)]">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Discard unsaved changes in <strong>{activeFile?.fileName}</strong> and switch to{' '}
                <strong>{pendingSwitchFile.fileName}</strong>?
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingSwitchFile(null)}
                className="px-2.5 py-1 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => switchToFile(pendingSwitchFile)}
                className="px-2.5 py-1 rounded-md bg-[var(--accent)] text-white font-semibold cursor-pointer"
              >
                Discard & Switch
              </button>
            </div>
          </div>
        )}

        {/* Validation warning banner */}
        {validationError && (
          <div className="bg-[var(--danger-soft)] border-b border-[var(--danger-border)] px-4 py-2 flex items-center justify-between gap-3 text-xs text-[var(--danger-bright)]">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="font-mono truncate">{validationError}</span>
            </div>
            {confirmForceSave && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmForceSave(false)}
                  className="px-2.5 py-1 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={commitSave}
                  className="px-2.5 py-1 rounded-md bg-[var(--danger)] text-white font-semibold cursor-pointer"
                >
                  Force Save Anyway
                </button>
              </div>
            )}
          </div>
        )}

        {/* Backups drawer */}
        {showBackups && (
          <div className="bg-[var(--bg-input)] border-b border-[var(--border-subtle)] p-3 max-h-48 overflow-y-auto space-y-2">
            <span className="text-xs font-semibold text-[var(--text-primary)] block">
              Historical Backups for {activeFile?.fileName}
            </span>
            {activeFile?.backups && activeFile.backups.length > 0 ? (
              activeFile.backups.map((b, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between bg-[var(--bg-surface)] px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs"
                >
                  <span className="font-mono text-[var(--text-secondary)]">
                    {new Date(b.timestamp).toLocaleString()} ({b.content.length.toLocaleString()} chars)
                  </span>
                  <button
                    onClick={() => handleRestoreBackup(b.content)}
                    className="bg-[var(--bg-elevated)] hover:bg-[var(--green)] text-[var(--text-primary)] hover:text-white px-2.5 py-1 rounded-md text-xs flex items-center gap-1 transition-colors cursor-pointer"
                    type="button"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore</span>
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-[var(--text-muted)]">No previous backups recorded for this file.</p>
            )}
          </div>
        )}

        {/* Editor or Diff Body */}
        {viewMode === 'diff' ? (
          <div className="flex-1 flex flex-col bg-[var(--bg-input)] overflow-hidden">
            <div className="px-4 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-secondary)] font-medium">Compare against:</span>
                <select
                  value={diffTarget}
                  onChange={(e) => setDiffTarget(e.target.value)}
                  className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none cursor-pointer"
                >
                  <option value="saved">Last Saved Version</option>
                  <option value="original">Original (On Scan)</option>
                  {(activeFile?.backups || []).map((b, idx) => (
                    <option key={idx} value={`backup:${idx}`}>
                      Backup: {new Date(b.timestamp).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                <span className="text-[var(--green-bright)]">+{diffResult.added} added</span>
                <span className="text-[var(--danger-bright)]">-{diffResult.removed} removed</span>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-3 font-mono text-[12px] leading-relaxed">
              {diffResult.added === 0 && diffResult.removed === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  No differences between the current buffer and the selected reference.
                </div>
              ) : (
                diffResult.lines.map((line, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 px-2 whitespace-pre-wrap break-all rounded-xs ${
                      line.type === 'add'
                        ? 'bg-[var(--green-soft)] text-[var(--green-bright)]'
                        : line.type === 'remove'
                        ? 'bg-[var(--danger-soft)] text-[var(--danger-bright)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="w-8 shrink-0 text-right opacity-50 select-none">
                      {line.oldLine ?? ''}
                    </span>
                    <span className="w-8 shrink-0 text-right opacity-50 select-none">
                      {line.newLine ?? ''}
                    </span>
                    <span className="w-3 shrink-0 select-none font-bold">
                      {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                    </span>
                    <span className="flex-1">{line.text || ' '}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 bg-[var(--bg-input)] p-4 font-mono text-[13px] overflow-hidden flex flex-col">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => handleContentChange(e.target.value)}
              spellCheck={false}
              className="w-full flex-1 bg-transparent text-[var(--text-primary)] font-mono leading-relaxed resize-none focus:outline-none focus:ring-0 select-text"
            />
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-3 font-mono">
            <span>{activeFile?.fileType.toUpperCase()}</span>
            <span>·</span>
            <span>Ctrl+S Save</span>
            <span>·</span>
            <span>Ctrl+F Find</span>
          </div>
          <span className="font-mono tabular-nums">
            {content.split('\n').length} lines · {content.length.toLocaleString()} chars
          </span>
        </div>
      </div>
    </div>
  );
};
