import React, { useRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';

interface InstalledSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
  totalCount: number;
  filteredCount: number;
  placeholder?: string;
  className?: string;
}

export const InstalledSearchBar: React.FC<InstalledSearchBarProps> = ({
  value,
  onChange,
  onClear,
  totalCount,
  filteredCount,
  placeholder = 'Search installed mods...',
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        onClear();
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClear]);

  const isFiltering = value.trim().length > 0;

  return (
    <div className={`relative flex items-center ${className}`}>
      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />

      <input
        ref={inputRef}
        data-global-search="true"
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Filter installed mods by name, author, or category"
        className="w-full h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg pl-9 pr-16 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-bright)] transition-colors"
      />

      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
        {isFiltering && (
          <span
            className={`text-[10.5px] font-mono tabular-nums ${
              filteredCount > 0 ? 'text-[var(--text-muted)]' : 'text-[var(--danger-bright)] font-semibold'
            }`}
            title={`${filteredCount} of ${totalCount} mods match`}
          >
            {filteredCount}/{totalCount}
          </span>
        )}

        {isFiltering ? (
          <button
            onClick={() => {
              onClear();
              inputRef.current?.focus();
            }}
            className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            title="Clear search (Esc)"
            aria-label="Clear search"
            type="button"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd
            onClick={() => inputRef.current?.focus()}
            className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded cursor-pointer"
            title="Press '/' to quickly search"
          >
            /
          </kbd>
        )}
      </div>
    </div>
  );
};
