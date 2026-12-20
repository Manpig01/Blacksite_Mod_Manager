import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Puzzle,
  Layers,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Addon, AddonVersion, InstalledMod } from '../types';
import { apiService, isAbortError } from '../services/apiService';
import { parentModResolver } from '../services/parentModResolver';
import { AddonCard } from './addons/AddonCard';
import { AddonInspectModal } from './addons/AddonInspectModal';

interface AddonsTabProps {
  installedMods: InstalledMod[];
  onInstallAddon: (addon: Addon, version: AddonVersion) => void;
  onNavigateToMod?: (modId: number) => void;
  onShowToast: (title: string, message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AddonsTab: React.FC<AddonsTabProps> = ({
  installedMods,
  onInstallAddon,
  onNavigateToMod,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<'downloads_desc' | 'created_desc' | 'name_asc'>('downloads_desc');
  const [installedParentFilter, setInstalledParentFilter] = useState<
    'all' | 'installed_parent_only' | 'missing_parent_only'
  >('all');
  const [selectedParentModId, setSelectedParentModId] = useState<number | null>(null);
  const [selectedParentModName, setSelectedParentModName] = useState<string | null>(null);

  const [addons, setAddons] = useState<Addon[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineFallback, setIsOfflineFallback] = useState<boolean>(false);

  // Modal inspection state
  const [inspectAddon, setInspectAddon] = useState<Addon | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Debounce search input by 260ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 260);
    return () => clearTimeout(timer);
  }, [search]);

  // Set of installed mod names and IDs for fast relationship matching
  const installedModLookup = useMemo(() => {
    const nameMap = new Map<string, InstalledMod>();
    for (const m of installedMods) {
      nameMap.set(m.name.toLowerCase().trim(), m);
      nameMap.set(m.id.toLowerCase().trim(), m);
      if (m.modId) {
        nameMap.set(String(m.modId), m);
      }
    }
    return nameMap;
  }, [installedMods]);

  // Precompute O(1) lookup map for the current addons batch
  const addonStatusMap = useMemo(() => {
    const map = new Map<number, { parentInstalled: boolean; alreadyInstalled: boolean }>();
    const lookupKeys = Array.from(installedModLookup.keys());

    for (const addon of addons) {
      let parentInstalled = false;
      if (addon.mod_id && installedModLookup.has(String(addon.mod_id))) {
        parentInstalled = true;
      } else if (addon.mod) {
        const pName = addon.mod.name.toLowerCase().trim();
        const pSlug = addon.mod.slug?.toLowerCase().trim();
        if (installedModLookup.has(pName)) {
          parentInstalled = true;
        } else {
          for (const key of lookupKeys) {
            if (pSlug && (key.includes(pSlug) || pSlug.includes(key))) {
              parentInstalled = true;
              break;
            }
            if (key.includes(pName) || pName.includes(key)) {
              parentInstalled = true;
              break;
            }
          }
        }
      }

      const aName = addon.name.toLowerCase().trim();
      let alreadyInstalled = installedModLookup.has(aName);
      if (!alreadyInstalled) {
        for (const key of lookupKeys) {
          if (key.includes(aName) || aName.includes(key)) {
            alreadyInstalled = true;
            break;
          }
        }
      }

      map.set(addon.id, { parentInstalled, alreadyInstalled });
    }
    return map;
  }, [addons, installedModLookup]);

  // Load addons from API with AbortController support
  const fetchAddons = useCallback(
    async (forceRefresh = false) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const res = await apiService.getAddons({
          page,
          perPage: 24,
          search: debouncedSearch,
          sort,
          modId: selectedParentModId || undefined,
          forceRefresh,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setAddons(res.data);
        setTotalCount(res.total);
        setTotalPages(res.total_pages);
        setIsOfflineFallback(!!res.isOfflineFallback);

        if (res.data && res.data.length > 0) {
          const parentIds = res.data
            .filter((a) => !a.mod?.thumbnail && a.mod_id)
            .map((a) => a.mod_id);
          if (parentIds.length > 0) {
            const installedIds = new Set(installedMods.map((m) => m.modId).filter(Boolean) as number[]);
            parentModResolver
              .prefetchParentBatch(parentIds, installedIds, (ids) => apiService.getModsByIds(ids))
              .catch(() => {});
          }
        }
      } catch (err: any) {
        if (isAbortError(err)) return;
        console.error('Failed to load addons from SPT API:', err);
        setError(err?.message || 'Failed to retrieve addons catalog.');
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [page, debouncedSearch, sort, selectedParentModId, installedMods]
  );

  useEffect(() => {
    fetchAddons(false);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchAddons]);

  // Filter addons locally if installed-parent filter is active
  const filteredAddons = useMemo(() => {
    if (installedParentFilter === 'all') return addons;

    return addons.filter((addon) => {
      const status = addonStatusMap.get(addon.id);
      const installed = status?.parentInstalled ?? false;
      if (installedParentFilter === 'installed_parent_only') return installed;
      if (installedParentFilter === 'missing_parent_only') return !installed;
      return true;
    });
  }, [addons, installedParentFilter, addonStatusMap]);

  const handleInstallClick = useCallback(
    (addon: Addon, specifiedVersion?: AddonVersion) => {
      const targetVersion =
        specifiedVersion ||
        (addon.versions && addon.versions.length > 0
          ? addon.versions[0]
          : {
              id: addon.id * 10,
              addon_id: addon.id,
              version: '1.0.0',
              slug: '1-0-0',
              link: `https://sp-mod.com/addon/download/${addon.id}/${addon.slug || 'addon'}/1.0.0`,
            });

      onInstallAddon(addon, targetVersion);
    },
    [onInstallAddon]
  );

  const handleFilterByParentMod = useCallback(
    (modId: number, modName: string) => {
      setSelectedParentModId(modId);
      setSelectedParentModName(modName);
      setPage(1);
      onShowToast('Addon Filter', `Filtering addons for parent mod "${modName}"`, 'info');
    },
    [onShowToast]
  );

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--bg-canvas)] overflow-hidden text-[var(--text-primary)]">
      {/* Compact Single-Row Filter Bar */}
      <div className="px-5 pt-4 pb-3 shrink-0 space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Search input */}
          <div className="relative flex-1 min-w-[230px] max-w-[380px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
            <input
              ref={searchInputRef}
              data-global-search="true"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search addons, configs, or parent mods..."
              className="w-full h-9 bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg pl-9 pr-14 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none transition-colors"
            />
            {search ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Clear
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

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as 'downloads_desc' | 'created_desc' | 'name_asc');
              setPage(1);
            }}
            className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          >
            <option value="downloads_desc">Most Downloaded</option>
            <option value="created_desc">Recently Created</option>
            <option value="name_asc">Name (A-Z)</option>
          </select>

          <select
            value={installedParentFilter}
            onChange={(e) =>
              setInstalledParentFilter(
                e.target.value as 'all' | 'installed_parent_only' | 'missing_parent_only'
              )
            }
            className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          >
            <option value="all">All Addons</option>
            <option value="installed_parent_only">Parent Mod Installed</option>
            <option value="missing_parent_only">Missing Parent Mod</option>
          </select>

          <div className="ml-auto flex items-center gap-2.5">
            <span className="text-[12px] text-[var(--text-muted)] font-mono tabular-nums hidden sm:inline">
              {totalCount.toLocaleString()} addons
              {isOfflineFallback ? ' · Offline cache' : ''}
            </span>
            <button
              type="button"
              onClick={() => fetchAddons(true)}
              disabled={loading}
              className="h-9 w-9 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh addons from sp-mod.com"
              aria-label="Refresh addons"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[var(--accent-bright)]' : ''}`} />
            </button>
          </div>
        </div>

        {selectedParentModId && (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--accent-bright)]">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5" />
              <span>
                Filtered by parent mod: <strong>{selectedParentModName || `ID ${selectedParentModId}`}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedParentModId(null);
                setSelectedParentModName(null);
                setPage(1);
              }}
              className="text-[11.5px] font-semibold hover:underline cursor-pointer"
            >
              Show all
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 pb-5">
        {loading ? (
          <div className="h-64 flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
            <div className="w-7 h-7 border-2 border-[var(--accent-bright)] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-[var(--text-primary)]">Loading addons...</p>
          </div>
        ) : error ? (
          <div className="h-64 flex flex-col items-center justify-center gap-3 text-center">
            <AlertTriangle className="w-8 h-8 text-[var(--danger-bright)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">{error}</p>
            <button
              type="button"
              onClick={() => fetchAddons(true)}
              className="px-3.5 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs font-medium rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              Retry Connection
            </button>
          </div>
        ) : filteredAddons.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center gap-2 text-center text-[var(--text-secondary)]">
            <Puzzle className="w-9 h-9 opacity-30 text-[var(--text-muted)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">No addons found</p>
            <p className="text-xs text-[var(--text-muted)] max-w-sm">
              {debouncedSearch
                ? `No addons matched "${debouncedSearch}".`
                : 'No addons matched the active filter.'}
            </p>
            {(debouncedSearch || installedParentFilter !== 'all' || selectedParentModId) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setInstalledParentFilter('all');
                  setSelectedParentModId(null);
                  setSelectedParentModName(null);
                  setPage(1);
                }}
                className="mt-2 text-xs text-[var(--accent-bright)] hover:underline cursor-pointer font-medium"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filteredAddons.map((addon) => {
              const status = addonStatusMap.get(addon.id);
              return (
                <AddonCard
                  key={addon.id}
                  addon={addon}
                  parentInstalled={status?.parentInstalled ?? false}
                  alreadyInstalled={status?.alreadyInstalled ?? false}
                  onInspect={setInspectAddon}
                  onInstall={handleInstallClick}
                  onFilterByParentMod={handleFilterByParentMod}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      {!loading && totalPages > 1 && (
        <div className="bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] px-5 py-2.5 flex items-center justify-between shrink-0">
          <div className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
            Page {page} of {totalPages} · {totalCount.toLocaleString()} addons
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (page > 1) {
                  setPage((p) => p - 1);
                  scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              disabled={page <= 1}
              className="h-7 px-2.5 text-xs rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (page < totalPages) {
                  setPage((p) => p + 1);
                  scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              disabled={page >= totalPages}
              className="h-7 px-2.5 text-xs rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Addon Details & Versions Modal */}
      <AddonInspectModal
        addon={inspectAddon}
        parentInstalled={
          inspectAddon ? addonStatusMap.get(inspectAddon.id)?.parentInstalled ?? false : false
        }
        onClose={() => setInspectAddon(null)}
        onInstallVersion={handleInstallClick}
        onNavigateToMod={onNavigateToMod}
      />
    </div>
  );
};
