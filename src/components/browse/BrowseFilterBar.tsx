import React, { useRef, useState, useEffect } from 'react';
import {
  Search,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Upload,
  Heart,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import { ModCategory, SptVersionInfo, CatalogSortOption } from '../../types';

interface BrowseFilterBarProps {
  searchText: string;
  onSearchChange: (val: string) => void;
  selectedSptVersion: string;
  onSptVersionChange: (val: string) => void;
  sortedSptVersions: SptVersionInfo[];
  selectedCategory: number | null;
  onCategoryChange: (val: number | null) => void;
  categories: ModCategory[];
  selectedSort: CatalogSortOption;
  onSortChange: (val: CatalogSortOption) => void;
  perPage: number;
  onPerPageChange: (val: number) => void;
  hideFeatured: boolean;
  onToggleHideFeatured: (val: boolean) => void;
  hideContainsAds: boolean;
  onToggleHideContainsAds: (val: boolean) => void;
  hideContainsAi: boolean;
  onToggleHideContainsAi: (val: boolean) => void;
  hideInstalled: boolean;
  onToggleHideInstalled: (val: boolean) => void;
  fikaOnly: boolean;
  onToggleFikaOnly: (val: boolean) => void;
  favoritesOnly: boolean;
  onToggleFavoritesOnly: (val: boolean) => void;
  favoritesCount: number;
  showRecommendedMods: boolean;
  onToggleShowRecommended?: (show: boolean) => void;
  currentPage: number;
  lastPage: number;
  totalMods: number;
  visibleModsCount: number;
  isOfflineFallback: boolean;
  loading: boolean;
  onPrevPage: () => void;
  onNextPage: () => void;
  onClearFilters: () => void;
  onRefresh: () => void;
  onFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const BrowseFilterBar: React.FC<BrowseFilterBarProps> = ({
  searchText,
  onSearchChange,
  selectedSptVersion,
  onSptVersionChange,
  sortedSptVersions,
  selectedCategory,
  onCategoryChange,
  categories,
  selectedSort,
  onSortChange,
  perPage,
  onPerPageChange,
  hideFeatured,
  onToggleHideFeatured,
  hideContainsAds,
  onToggleHideContainsAds,
  hideContainsAi,
  onToggleHideContainsAi,
  hideInstalled,
  onToggleHideInstalled,
  fikaOnly,
  onToggleFikaOnly,
  favoritesOnly,
  onToggleFavoritesOnly,
  favoritesCount,
  showRecommendedMods,
  onToggleShowRecommended,
  currentPage,
  lastPage,
  totalMods,
  visibleModsCount,
  isOfflineFallback,
  loading,
  onPrevPage,
  onNextPage,
  onClearFilters,
  onRefresh,
  onFileInput,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeAdvancedCount = [
    hideFeatured,
    hideContainsAds,
    hideContainsAi,
    hideInstalled,
    fikaOnly,
    favoritesOnly,
  ].filter(Boolean).length;

  const hasAnyFilter =
    Boolean(searchText.trim()) ||
    selectedSptVersion !== 'All' ||
    selectedCategory !== null ||
    activeAdvancedCount > 0;

  useEffect(() => {
    if (!filtersOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [filtersOpen]);

  return (
    <div className="shrink-0 mb-4 space-y-2.5">
      {/* Primary Single-Row Search & Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[230px] max-w-[360px]">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            data-global-search="true"
            type="text"
            value={searchText}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onSearchChange('');
                searchInputRef.current?.blur();
              }
            }}
            placeholder="Search mods or @Author..."
            className="w-full h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg pl-9 pr-14 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none transition-colors"
          />
          {searchText ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Clear search (Esc)"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd
              onClick={() => searchInputRef.current?.focus()}
              className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded cursor-pointer"
              title="Press Ctrl+K or '/' to focus search"
            >
              Ctrl K
            </kbd>
          )}
        </div>

        {/* Core Selects */}
        <select
          value={selectedSptVersion}
          onChange={(e) => onSptVersionChange(e.target.value)}
          className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          title="Filter mods by SPT release"
        >
          <option value="All">All SPT Versions</option>
          {sortedSptVersions.map((v) => {
            const count = v.modCount ?? (v as any).mods_count ?? (v as any).count;
            return (
              <option key={v.id || v.version} value={v.version}>
                {count && count > 0 ? `SPT ${v.version} (${count})` : `SPT ${v.version}`}
              </option>
            );
          })}
        </select>

        <select
          value={selectedCategory || ''}
          onChange={(e) => onCategoryChange(e.target.value ? Number(e.target.value) : null)}
          className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          title="Filter by category"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          value={selectedSort}
          onChange={(e) => onSortChange(e.target.value as CatalogSortOption)}
          className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          title="Sort catalog"
        >
          <option value="recent">Most Recent</option>
          <option value="downloads">Most Downloaded</option>
          <option value="endorsements">Most Endorsed</option>
          <option value="favourites">Most Favourited</option>
          <option value="name_az">Name (A-Z)</option>
          <option value="name_za">Name (Z-A)</option>
        </select>

        {/* Favorites Quick Toggle */}
        <button
          type="button"
          onClick={() => onToggleFavoritesOnly(!favoritesOnly)}
          className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
            favoritesOnly
              ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-bright)]'
              : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Show favorite mods only"
        >
          <Heart
            className={`w-3.5 h-3.5 ${
              favoritesOnly ? 'fill-current text-[var(--danger-bright)]' : ''
            }`}
          />
          <span className="font-mono tabular-nums text-[12px]">{favoritesCount}</span>
        </button>

        {/* Filters Popover Trigger */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              filtersOpen || activeAdvancedCount > 0
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Additional catalog filters and display options"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeAdvancedCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold">
                ({activeAdvancedCount})
              </span>
            )}
          </button>

          {filtersOpen && (
            <div className="absolute right-0 mt-2 w-[264px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl z-40 p-3 space-y-2.5 animate-fade-in">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Catalog Filters
                </span>
                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearFilters();
                      setFiltersOpen(false);
                    }}
                    className="text-[11.5px] font-medium text-[var(--accent-bright)] hover:underline cursor-pointer"
                  >
                    Reset all
                  </button>
                )}
              </div>

              <div className="space-y-1.5 text-[12.5px]">
                {[
                  { label: 'Fika Compatible Only', checked: fikaOnly, onChange: onToggleFikaOnly },
                  { label: 'Hide Installed Mods', checked: hideInstalled, onChange: onToggleHideInstalled },
                  { label: 'Hide Featured', checked: hideFeatured, onChange: onToggleHideFeatured },
                  { label: 'Hide Contains Ads', checked: hideContainsAds, onChange: onToggleHideContainsAds },
                  { label: 'Hide Contains AI', checked: hideContainsAi, onChange: onToggleHideContainsAi },
                  {
                    label: 'Show Recommendations',
                    checked: showRecommendedMods,
                    onChange: (val: boolean) => onToggleShowRecommended?.(val),
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer select-none text-[var(--text-primary)]"
                  >
                    <span>{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.onChange(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#D97706] cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[12px]">
                <span className="text-[var(--text-secondary)]">Results per page</span>
                <select
                  value={perPage}
                  onChange={(e) => onPerPageChange(Number(e.target.value))}
                  className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-[12px] font-mono text-[var(--text-primary)] focus:outline-none cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Refresh + Install Archive on Right */}
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="h-9 w-9 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg border border-[var(--border-subtle)] flex items-center justify-center transition-colors cursor-pointer"
            title="Refresh catalog from sp-mod.com"
            aria-label="Refresh catalog"
            type="button"
          >
            <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[var(--accent-bright)]' : ''}`} />
          </button>

          <label className="h-9 px-3 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] text-[12.5px] font-medium rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>Install Archive</span>
            <input
              type="file"
              accept=".zip,.7z,.rar"
              onChange={onFileInput}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Subtle Secondary Meta & Inline Pagination Line */}
      <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--text-muted)]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="tabular-nums">
            Showing <span className="text-[var(--text-secondary)] font-medium">{visibleModsCount}</span> of{' '}
            <span className="text-[var(--text-secondary)] font-medium">{totalMods.toLocaleString()}</span> mods
          </span>
          {isOfflineFallback && (
            <span className="text-[11px] font-medium text-[var(--accent-bright)]">
              · Offline cache active
            </span>
          )}
          {hasAnyFilter && (
            <button
              type="button"
              onClick={onClearFilters}
              className="text-[11.5px] font-medium text-[var(--accent-bright)] hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onPrevPage}
            disabled={currentPage <= 1}
            className="h-7 px-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-primary)] rounded-md border border-[var(--border-subtle)] flex items-center gap-1 text-[11.5px] cursor-pointer disabled:cursor-not-allowed transition-colors"
            type="button"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <span className="px-1.5 font-mono tabular-nums text-[11.5px] text-[var(--text-secondary)]">
            {currentPage} / {lastPage}
          </span>
          <button
            onClick={onNextPage}
            disabled={currentPage >= lastPage}
            className="h-7 px-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 text-[var(--text-primary)] rounded-md border border-[var(--border-subtle)] flex items-center gap-1 text-[11.5px] cursor-pointer disabled:cursor-not-allowed transition-colors"
            type="button"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
