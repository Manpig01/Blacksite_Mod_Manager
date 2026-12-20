import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Heart, Compass } from 'lucide-react';
import { Mod, ModCategory, SptVersionInfo, CatalogSortOption, InstalledMod, ModVersion } from '../types';
import { apiService, CatalogQueryResult, isAbortError } from '../services/apiService';
import { storageService } from '../services/storageService';
import {
  sortSptVersionsByMostRecent,
  findMatchingModVersion,
} from '../utils/versionUtils';
import { RecommendedModsSection } from './RecommendedModsSection';
import { BrowseFilterBar } from './browse/BrowseFilterBar';
import { BrowseModCard } from './browse/BrowseModCard';
import { ModDetailsDrawer } from './browse/ModDetailsDrawer';

interface BrowseModsTabProps {
  sptVersion: string;
  categories: ModCategory[];
  sptVersions: SptVersionInfo[];
  installedMods: InstalledMod[];
  onInstallMod: (mod: Mod, version?: string, targetSptVersion?: string) => void;
  onOpenVersions: (mod: Mod) => void;
  onInstallFromFile: (file: File) => void;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
  showRecommendedMods?: boolean;
  onToggleShowRecommended?: (show: boolean) => void;
}

export const BrowseModsTab: React.FC<BrowseModsTabProps> = ({
  sptVersion,
  categories,
  sptVersions,
  installedMods,
  onInstallMod,
  onOpenVersions,
  onInstallFromFile,
  onShowToast,
  showRecommendedMods = true,
  onToggleShowRecommended,
}) => {
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [selectedSptVersion, setSelectedSptVersion] = useState<string>('All');
  const [selectedSort, setSelectedSort] = useState<CatalogSortOption>('recent');
  const [perPage, setPerPage] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [hideFeatured, setHideFeatured] = useState<boolean>(false);
  const [hideContainsAds, setHideContainsAds] = useState<boolean>(false);
  const [hideContainsAi, setHideContainsAi] = useState<boolean>(false);
  const [hideInstalled, setHideInstalled] = useState<boolean>(false);
  const [fikaOnly, setFikaOnly] = useState<boolean>(false);
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(() => new Set(storageService.loadFavoriteModIds()));

  const [queryResult, setQueryResult] = useState<CatalogQueryResult>({
    mods: [],
    total: 0,
    currentPage: 1,
    lastPage: 1,
    isOfflineFallback: false,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [favoriteModsCache, setFavoriteModsCache] = useState<Record<number, Mod>>({});
  const [favoritesLoading, setFavoritesLoading] = useState<boolean>(false);
  const [selectedDetailMod, setSelectedDetailMod] = useState<Mod | null>(null);

  // Precomputed O(1) Set and array of installed GUIDs/IDs
  const { installedGuids, installedGuidSet, installedModIdSet } = useMemo(() => {
    const guids: string[] = [];
    const guidSet = new Set<string>();
    const modIdSet = new Set<number>();
    for (const m of installedMods) {
      guids.push(m.id);
      guidSet.add(m.id.toLowerCase());
      if (m.inferredGuid) guidSet.add(m.inferredGuid.toLowerCase());
      if (m.modId) modIdSet.add(m.modId);
    }
    return {
      installedGuids: guids,
      installedGuidSet: guidSet,
      installedModIdSet: modIdSet,
    };
  }, [installedMods]);

  // SPT versions sorted strictly in order of most recent releases
  const sortedSptVersions = useMemo(() => sortSptVersionsByMostRecent(sptVersions), [sptVersions]);

  // Active target SPT version
  const activeTargetSptVersion = selectedSptVersion !== 'All' ? selectedSptVersion : sptVersion;

  // Cache for mod versions to dynamically display and install the matching release
  const [modVersionsCache, setModVersionsCache] = useState<Record<number, ModVersion[]>>({});

  // Scroll container ref for smooth scroll-to-top on page change
  const catalogScrollRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    catalogScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentPage]);

  // Seed embedded versions and lazy-fetch only when genuinely missing
  useEffect(() => {
    const immediateSeeds: Record<number, ModVersion[]> = {};
    for (const m of queryResult.mods) {
      if (m.id && Array.isArray(m.versions) && m.versions.length > 0 && !modVersionsCache[m.id]) {
        immediateSeeds[m.id] = m.versions;
      }
    }
    if (Object.keys(immediateSeeds).length > 0) {
      setModVersionsCache((prev) => ({ ...prev, ...immediateSeeds }));
    }

    const modsToFetch = queryResult.mods.filter(
      (m) => m.id && !modVersionsCache[m.id] && (!m.versions || m.versions.length === 0)
    );
    if (modsToFetch.length === 0) return;

    let isMounted = true;
    const processInChunks = async () => {
      const chunkSize = 5;
      for (let i = 0; i < modsToFetch.length; i += chunkSize) {
        if (!isMounted) break;
        const chunk = modsToFetch.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map(async (m) => {
            try {
              const verList = await apiService.getModVersions(m.id);
              return { id: m.id, versions: verList };
            } catch {
              return null;
            }
          })
        );
        if (!isMounted) break;
        const newEntries: Record<number, ModVersion[]> = {};
        for (const res of results) {
          if (res && res.versions.length > 0) {
            newEntries[res.id] = res.versions;
          }
        }
        if (Object.keys(newEntries).length > 0) {
          setModVersionsCache((prev) => ({ ...prev, ...newEntries }));
        }
      }
    };
    processInChunks();

    return () => {
      isMounted = false;
    };
  }, [queryResult.mods]);

  const loadMods = useCallback(
    async (forceRefresh = false) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      try {
        const res = await apiService.searchMods({
          query: searchText,
          categoryId: selectedCategory,
          sptVersion: selectedSptVersion,
          sort: selectedSort,
          page: currentPage,
          perPage: perPage,
          hideFeatured,
          hideContainsAds,
          hideContainsAi,
          hideInstalled,
          fikaOnly,
          installedGuids,
          signal: controller.signal,
          forceRefresh,
        });

        if (controller.signal.aborted) return;

        const currentFavs = new Set(storageService.loadFavoriteModIds());
        setFavoriteIds(currentFavs);
        const modsWithFavorites: Mod[] = res.mods.map((m) => ({
          ...m,
          favorite: currentFavs.has(m.id),
        }));

        setQueryResult({
          ...res,
          mods: modsWithFavorites,
        });
      } catch (err) {
        if (isAbortError(err)) return;
        console.error(err);
        onShowToast('Catalog Query Error', 'Failed to retrieve mods from catalog.', 'error');
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [
      searchText,
      selectedCategory,
      selectedSptVersion,
      selectedSort,
      currentPage,
      perPage,
      hideFeatured,
      hideContainsAds,
      hideContainsAi,
      hideInstalled,
      fikaOnly,
      installedGuids,
      onShowToast,
    ]
  );

  // Debounced search query with cleanup abort
  useEffect(() => {
    const handler = setTimeout(() => {
      loadMods(false);
    }, 240);
    return () => {
      clearTimeout(handler);
      abortControllerRef.current?.abort();
    };
  }, [loadMods]);

  const handleToggleFavorite = useCallback(
    (mod: Mod, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const isNowFavorite = storageService.toggleFavoriteMod(mod.id);
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (isNowFavorite) {
          next.add(mod.id);
        } else {
          next.delete(mod.id);
        }
        return next;
      });

      setQueryResult((prev) => ({
        ...prev,
        mods: prev.mods.map((m) => (m.id === mod.id ? { ...m, favorite: isNowFavorite } : m)),
      }));

      onShowToast(
        isNowFavorite ? 'Added to Favorites' : 'Removed from Favorites',
        `"${mod.name}" was ${isNowFavorite ? 'added to' : 'removed from'} your favorites.`,
        isNowFavorite ? 'success' : 'info'
      );
    },
    [onShowToast]
  );

  const handleClearFilters = useCallback(() => {
    setSearchText('');
    setSelectedCategory(null);
    setSelectedSptVersion('All');
    setSelectedSort('downloads');
    setHideFeatured(false);
    setHideContainsAds(false);
    setHideContainsAi(false);
    setHideInstalled(false);
    setFikaOnly(false);
    setFavoritesOnly(false);
    setCurrentPage(1);
  }, []);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      onInstallFromFile(file);
      e.target.value = '';
    }
  };

  // Hydrate favorite mods cache from current catalog page
  useEffect(() => {
    const additions: Record<number, Mod> = {};
    for (const m of queryResult.mods) {
      if (favoriteIds.has(m.id) && !favoriteModsCache[m.id]) {
        additions[m.id] = m;
      }
    }
    if (Object.keys(additions).length > 0) {
      setFavoriteModsCache((prev) => ({ ...prev, ...additions }));
    }
  }, [queryResult.mods, favoriteIds, favoriteModsCache]);

  // Fetch any favorited mod IDs that aren't cached yet when Favorites tab is opened
  useEffect(() => {
    if (!favoritesOnly || favoriteIds.size === 0) return;
    const missingIds = Array.from(favoriteIds).filter((id) => !favoriteModsCache[id]);
    if (missingIds.length === 0) return;

    let cancelled = false;
    setFavoritesLoading(true);
    Promise.allSettled(missingIds.map((id) => apiService.getMod(id)))
      .then((results) => {
        if (cancelled) return;
        const fetched: Record<number, Mod> = {};
        results.forEach((res) => {
          if (res.status === 'fulfilled' && res.value && res.value.id) {
            fetched[res.value.id] = res.value;
          }
        });
        if (Object.keys(fetched).length > 0) {
          setFavoriteModsCache((prev) => ({ ...prev, ...fetched }));
        }
      })
      .finally(() => {
        if (!cancelled) setFavoritesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [favoritesOnly, favoriteIds, favoriteModsCache]);

  const visibleMods = useMemo(() => {
    if (!favoritesOnly) return queryResult.mods;
    const map = new Map<number, Mod>();
    for (const m of Object.values(favoriteModsCache)) {
      if (favoriteIds.has(m.id)) map.set(m.id, m);
    }
    for (const m of queryResult.mods) {
      if (favoriteIds.has(m.id)) map.set(m.id, m);
    }
    let list = Array.from(map.values());
    const q = searchText.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.teaser || '').toLowerCase().includes(q) ||
          (m.owner?.name || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [queryResult.mods, favoritesOnly, favoriteIds, favoriteModsCache, searchText]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden px-5 pt-4 pb-2 relative">
      {/* Browse / Favorites Tab Switcher */}
      <div className="flex items-center justify-between gap-3 mb-3 shrink-0">
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
          role="tablist"
          aria-label="Browse view filter"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!favoritesOnly}
            onClick={() => setFavoritesOnly(false)}
            className={`h-7 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              !favoritesOnly
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>All Mods</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={favoritesOnly}
            onClick={() => setFavoritesOnly(true)}
            className={`h-7 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              favoritesOnly
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                favoritesOnly ? 'text-[var(--danger-bright)] fill-current' : 'text-[var(--text-muted)]'
              }`}
            />
            <span>Favorites</span>
            <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded bg-[var(--bg-input)] text-[var(--text-secondary)]">
              {favoriteIds.size}
            </span>
          </button>
        </div>

        {favoritesOnly && favoriteIds.size > 0 && (
          <span className="text-[11.5px] text-[var(--text-muted)]">
            Showing {visibleMods.length} saved favorite{visibleMods.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <BrowseFilterBar
        searchText={searchText}
        onSearchChange={(val) => {
          setSearchText(val);
          setCurrentPage(1);
        }}
        selectedSptVersion={selectedSptVersion}
        onSptVersionChange={(val) => {
          setSelectedSptVersion(val);
          setCurrentPage(1);
        }}
        sortedSptVersions={sortedSptVersions}
        selectedCategory={selectedCategory}
        onCategoryChange={(val) => {
          setSelectedCategory(val);
          setCurrentPage(1);
        }}
        categories={categories}
        selectedSort={selectedSort}
        onSortChange={(val) => {
          setSelectedSort(val);
          setCurrentPage(1);
        }}
        perPage={perPage}
        onPerPageChange={(val) => {
          setPerPage(val);
          setCurrentPage(1);
        }}
        hideFeatured={hideFeatured}
        onToggleHideFeatured={setHideFeatured}
        hideContainsAds={hideContainsAds}
        onToggleHideContainsAds={setHideContainsAds}
        hideContainsAi={hideContainsAi}
        onToggleHideContainsAi={setHideContainsAi}
        hideInstalled={hideInstalled}
        onToggleHideInstalled={setHideInstalled}
        fikaOnly={fikaOnly}
        onToggleFikaOnly={setFikaOnly}
        favoritesOnly={favoritesOnly}
        onToggleFavoritesOnly={setFavoritesOnly}
        favoritesCount={favoriteIds.size}
        showRecommendedMods={showRecommendedMods}
        onToggleShowRecommended={onToggleShowRecommended}
        currentPage={currentPage}
        lastPage={queryResult.lastPage}
        totalMods={queryResult.total}
        visibleModsCount={visibleMods.length}
        isOfflineFallback={queryResult.isOfflineFallback}
        loading={loading}
        onPrevPage={() => setCurrentPage((p) => Math.max(1, p - 1))}
        onNextPage={() => setCurrentPage((p) => Math.min(queryResult.lastPage, p + 1))}
        onClearFilters={handleClearFilters}
        onRefresh={() => loadMods(true)}
        onFileInput={handleFileInput}
      />

      {/* Catalog Mod Grid */}
      <div ref={catalogScrollRef} className="flex-1 overflow-y-auto pr-1">
        {!favoritesOnly && showRecommendedMods && (
          <RecommendedModsSection
            installedMods={installedMods}
            categories={categories}
            installedGuids={installedGuids}
            onInstallMod={(m, v) => onInstallMod(m, v, activeTargetSptVersion)}
            onOpenVersions={onOpenVersions}
            onHide={() => onToggleShowRecommended?.(false)}
          />
        )}

        {(loading && queryResult.mods.length === 0) || (favoritesOnly && favoritesLoading && visibleMods.length === 0) ? (
          <div className="h-64 flex flex-col items-center justify-center text-[var(--text-secondary)]">
            <div className="w-7 h-7 border-2 border-[var(--accent-bright)] border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {favoritesOnly ? 'Loading favorite mods...' : 'Loading mod catalog...'}
            </p>
          </div>
        ) : visibleMods.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-[var(--text-secondary)]">
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {favoritesOnly ? 'No favorite mods saved yet' : 'No mods matched your filters'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
              {favoritesOnly
                ? 'Click the heart icon on any mod card to save it here for quick access.'
                : 'Try broadening your search terms or clearing active filters.'}
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-3 px-3.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-bright)] cursor-pointer transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4 pb-6">
            {visibleMods.map((mod) => {
              const isInstalled =
                installedModIdSet.has(mod.id) ||
                Boolean(mod.guid && installedGuidSet.has(mod.guid.toLowerCase()));
              const isFavorite = Boolean(mod.favorite ?? favoriteIds.has(mod.id));

              const versions = modVersionsCache[mod.id] || mod.versions || [];
              const matchingRelease = findMatchingModVersion(versions, activeTargetSptVersion);
              const displayVersion = matchingRelease?.version
                ? `v${matchingRelease.version.replace(/^v/i, '')}`
                : mod.versions?.[0]?.version
                ? `v${mod.versions[0].version.replace(/^v/i, '')}`
                : '';

              return (
                <BrowseModCard
                  key={mod.id}
                  mod={mod}
                  isInstalled={isInstalled}
                  isFavorite={isFavorite}
                  displayVersion={displayVersion}
                  matchingVersion={matchingRelease?.version}
                  activeTargetSptVersion={activeTargetSptVersion}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenVersions={onOpenVersions}
                  onInstallMod={onInstallMod}
                  onSelectMod={setSelectedDetailMod}
                />
              );
            })}
          </div>
        )}

        {/* Bottom Pagination Bar */}
        {!favoritesOnly && queryResult.mods.length > 0 && (queryResult.lastPage || 1) > 1 && (
          <div className="flex items-center justify-between py-3 px-4 border border-[var(--border-subtle)] mb-5 bg-[var(--bg-surface)] rounded-xl">
            <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
              Page {queryResult.currentPage} of {queryResult.lastPage} · {queryResult.total.toLocaleString()} mods
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-primary)] px-3 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1 text-xs font-medium cursor-pointer disabled:cursor-not-allowed transition-colors"
                type="button"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.min(queryResult.lastPage || 1, p + 1))}
                disabled={currentPage >= (queryResult.lastPage || 1)}
                className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-primary)] px-3 rounded-lg border border-[var(--border-subtle)] flex items-center gap-1 text-xs font-medium cursor-pointer disabled:cursor-not-allowed transition-colors"
                type="button"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-over Mod Details Drawer */}
      <ModDetailsDrawer
        mod={selectedDetailMod}
        isInstalled={
          selectedDetailMod
            ? installedModIdSet.has(selectedDetailMod.id) ||
              Boolean(selectedDetailMod.guid && installedGuidSet.has(selectedDetailMod.guid.toLowerCase()))
            : false
        }
        isFavorite={
          selectedDetailMod ? Boolean(selectedDetailMod.favorite ?? favoriteIds.has(selectedDetailMod.id)) : false
        }
        activeTargetSptVersion={activeTargetSptVersion}
        installedMods={installedMods}
        initialVersions={selectedDetailMod ? modVersionsCache[selectedDetailMod.id] : undefined}
        onClose={() => setSelectedDetailMod(null)}
        onToggleFavorite={handleToggleFavorite}
        onInstallMod={onInstallMod}
      />
    </div>
  );
};
