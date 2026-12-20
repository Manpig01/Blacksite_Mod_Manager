import React, { useEffect } from 'react';
import { X, Keyboard } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Global Navigation',
    items: [
      { keys: ['Ctrl', 'K'], label: 'Open Command Palette' },
      { keys: ['?'], label: 'Show Keyboard Shortcuts' },
      { keys: ['/'], label: 'Focus active search bar' },
      { keys: ['Alt', '1'], label: 'Switch to Browse Mods' },
      { keys: ['Alt', '2'], label: 'Switch to Addons' },
      { keys: ['Alt', '3'], label: 'Switch to Installed Mods' },
      { keys: ['Alt', '4'], label: 'Switch to Settings' },
      { keys: ['Esc'], label: 'Close modal, drawer, or blur input' },
    ],
  },
  {
    title: 'Config Editor',
    items: [
      { keys: ['Ctrl', 'S'], label: 'Save configuration changes' },
      { keys: ['Ctrl', 'F'], label: 'Open Find & Replace bar' },
      { keys: ['Enter'], label: 'Jump to next search match' },
      { keys: ['Shift', 'Enter'], label: 'Jump to previous search match' },
    ],
  },
  {
    title: 'Mod Archives & Drag-and-Drop',
    items: [
      { keys: ['Drop'], label: 'Drop .zip, .7z, or .rar anywhere to install' },
      { keys: ['Drag'], label: 'Reorder active mods in Installed Mods' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-bright)]">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Keyboard Shortcuts</h3>
              <p className="text-xs text-[var(--text-secondary)]">Quick keys across Blacksite Mod Manager</p>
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

        <div className="p-5 overflow-y-auto space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {group.title}
              </h4>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <span className="text-[var(--text-secondary)]">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((key, idx) => (
                        <React.Fragment key={key}>
                          {idx > 0 && <span className="text-[var(--text-muted)] text-[10px]">+</span>}
                          <kbd className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                            {key}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between text-xs">
          <span className="text-[var(--text-muted)]">Press ? anytime to toggle this reference.</span>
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
