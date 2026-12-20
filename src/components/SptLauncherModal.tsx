import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Play,
  Square,
  Terminal,
  RotateCw,
  Copy,
  Trash2,
  Search,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';
import { useSptProcessMonitor } from '../hooks/useSptProcessMonitor';
import { ShowToastFn } from '../hooks/useToastQueue';
import { HighlightText } from './HighlightText';

interface SptLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  sptDirectory: string;
  sptVersion: string;
  onShowToast: ShowToastFn;
  onServerStatusChange?: (running: boolean) => void;
}

type LogFilterLevel = 'all' | 'issues' | 'errors';

export const SptLauncherModal: React.FC<SptLauncherModalProps> = ({
  isOpen,
  onClose,
  sptDirectory,
  sptVersion,
  onShowToast,
  onServerStatusChange,
}) => {
  const {
    isRunning,
    logs,
    serverStatus,
    clientStatus,
    launcherName,
    startSequence,
    stopServer,
    restartServer,
    clearLogs,
  } = useSptProcessMonitor(sptDirectory, sptVersion, onShowToast, onServerStatusChange);

  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [logSearch, setLogSearch] = useState<string>('');
  const [levelFilter, setLevelFilter] = useState<LogFilterLevel>('all');
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  const classifyLog = (log: { text: string; level: string }) => {
    const lower = log.text.toLowerCase();
    const isError = log.level === 'error' || lower.includes('error') || lower.includes('exception');
    const isWarn = !isError && (log.level === 'warn' || lower.includes('warn') || lower.includes('stopped'));
    const isReady = lower.includes('ready') || lower.includes('happy hunting') || lower.includes('started successfully');
    const isHighlight = lower.includes('spawning') || lower.includes('initializing') || lower.includes('starting');
    return { isError, isWarn, isReady, isHighlight };
  };

  const { errorCount, warnCount, filteredLogs } = useMemo(() => {
    let errors = 0;
    let warns = 0;
    const q = logSearch.trim().toLowerCase();
    const filtered = logs.filter((log) => {
      const { isError, isWarn } = classifyLog(log);
      if (isError) errors++;
      else if (isWarn) warns++;

      if (levelFilter === 'errors' && !isError) return false;
      if (levelFilter === 'issues' && !isError && !isWarn) return false;
      if (q && !log.text.toLowerCase().includes(q) && !log.timestamp.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return { errorCount: errors, warnCount: warns, filteredLogs: filtered };
  }, [logs, logSearch, levelFilter]);

  useEffect(() => {
    if (autoScroll && consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filteredLogs.length, autoScroll]);

  useEffect(() => {
    if (isOpen && serverStatus === 'idle') {
      startSequence();
    }
  }, [isOpen, serverStatus, startSequence]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleCopyLogs = () => {
    const source = filteredLogs.length > 0 ? filteredLogs : logs;
    const text = source.map((l) => `[${l.timestamp}] ${l.text}`).join('\n');
    navigator.clipboard.writeText(text);
    onShowToast(
      'Logs Copied',
      `Copied ${source.length} console line${source.length === 1 ? '' : 's'} to clipboard.`,
      'info'
    );
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-4xl h-[78vh] flex flex-col shadow-2xl animate-fade-in overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--green-soft)] border border-[var(--green-border)] flex items-center justify-center text-[var(--green-bright)] shrink-0">
              <Terminal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">SPT Process Launcher</h2>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">v{sptVersion}</span>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-[var(--text-secondary)] flex-wrap">
                <span>Server:</span>
                {serverStatus === 'starting' && (
                  <span className="text-[var(--warn-bright)] font-medium flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--warn-bright)]" />
                    Booting SPT.Server.exe...
                  </span>
                )}
                {serverStatus === 'ready' && (
                  <span className="text-[var(--green-bright)] font-medium flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--green-bright)]" />
                    Ready (127.0.0.1:6969)
                  </span>
                )}
                {serverStatus === 'stopped' && (
                  <span className="text-[var(--text-secondary)]">Stopped</span>
                )}
                {serverStatus === 'error' && (
                  <span className="text-[var(--danger-bright)] font-medium">Launch Error</span>
                )}
                <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                <span>Client:</span>
                <span
                  className={
                    clientStatus === 'launched'
                      ? 'text-[var(--green-bright)] font-medium'
                      : clientStatus === 'waiting'
                      ? 'text-[var(--accent-bright)] font-medium'
                      : 'text-[var(--text-muted)]'
                  }
                >
                  {clientStatus === 'launched'
                    ? `Launched (${launcherName})`
                    : clientStatus === 'waiting'
                    ? 'Waiting for Server Ready...'
                    : 'Idle'}
                </span>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCopyLogs}
              disabled={logs.length === 0}
              className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-primary)] text-xs px-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Copy visible terminal logs"
              type="button"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>

            <button
              onClick={clearLogs}
              disabled={logs.length === 0}
              className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs px-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Clear terminal output"
              type="button"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>

            {isRunning ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={restartServer}
                  className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--warn-bright)] text-xs font-medium px-3 rounded-lg border border-[var(--warn-border)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Restart server process"
                  type="button"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Restart</span>
                </button>
                <button
                  onClick={stopServer}
                  className="h-8 bg-[var(--danger)] hover:bg-[var(--danger-bright)] text-white text-xs font-semibold px-3 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Terminate SPT.Server.exe process tree"
                  type="button"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop Server</span>
                </button>
              </div>
            ) : (
              <button
                onClick={startSequence}
                className="h-8 bg-[var(--green)] hover:bg-[var(--green-bright)] text-white text-xs font-semibold px-3.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Launch SPT.Server.exe then chain SPT.Launcher.exe"
                type="button"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Launch SPT</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer ml-0.5"
              type="button"
              title="Close modal (Server stays running in background)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Console Search & Level Filter Strip */}
        <div className="px-4 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter console output..."
              className="w-full h-7 pl-8 pr-7 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-md text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />
            {logSearch && (
              <button
                type="button"
                onClick={() => setLogSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setLevelFilter('all')}
              className={`h-7 px-2.5 rounded-md border font-medium transition-colors cursor-pointer ${
                levelFilter === 'all'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              All ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter('issues')}
              className={`h-7 px-2.5 rounded-md border font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                levelFilter === 'issues'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AlertTriangle className="w-3 h-3 text-[var(--warn-bright)]" />
              <span>Warnings & Errors ({warnCount + errorCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter('errors')}
              className={`h-7 px-2.5 rounded-md border font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                levelFilter === 'errors'
                  ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-bright)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AlertCircle className="w-3 h-3 text-[var(--danger-bright)]" />
              <span>Errors ({errorCount})</span>
            </button>
          </div>
        </div>

        {/* Terminal Live Stream View */}
        <div className="flex-1 bg-[#080A0D] p-4 font-mono text-xs overflow-y-auto space-y-1 select-text">
          {logs.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center text-[#6B7480]">
              <Terminal className="w-8 h-8 opacity-40 mb-2" />
              <p className="text-sm font-medium text-[#9AA3AF]">Terminal ready</p>
              <p className="text-xs">Click &quot;Launch SPT&quot; to spawn SPT.Server.exe and chain SPT.Launcher.exe.</p>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#6B7480]">
              <p className="text-xs text-[#9AA3AF]">No console lines matched the active filter.</p>
              <button
                type="button"
                onClick={() => {
                  setLogSearch('');
                  setLevelFilter('all');
                }}
                className="mt-2 px-3 py-1 rounded bg-[#151922] border border-[#232936] text-[11px] text-[#F59E0B] cursor-pointer"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const { isReady, isError, isWarn, isHighlight } = classifyLog(log);

              return (
                <div
                  key={log.id}
                  className={`leading-relaxed break-all ${
                    isReady
                      ? 'text-[#22C55E] font-medium'
                      : isError
                      ? 'text-[#EF4444]'
                      : isWarn
                      ? 'text-[#F59E0B]'
                      : isHighlight
                      ? 'text-[#38BDF8]'
                      : 'text-[#D1D5DB]'
                  }`}
                >
                  <span className="text-[#6B7480] select-none mr-2">[{log.timestamp}]</span>
                  <span>
                    <HighlightText text={log.text} query={logSearch} />
                  </span>
                </div>
              );
            })
          )}
          <div ref={consoleEndRef} />
        </div>

        {/* Footer Info Bar */}
        <div className="px-5 py-2.5 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="truncate">
              Target Path: <code className="text-[var(--text-primary)] font-mono">{sptDirectory}</code>
            </span>
            {(logSearch.trim() || levelFilter !== 'all') && (
              <span className="font-mono text-[var(--accent-bright)] shrink-0">
                Showing {filteredLogs.length} / {logs.length} lines
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="accent-[var(--accent)] cursor-pointer"
              />
              <span>Auto-scroll terminal</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
