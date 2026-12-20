import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Download,
  Check,
  X,
} from 'lucide-react';
import { Mod, ModCategory, InstalledMod, RecommendedModItem } from '../types';
import { apiService } from '../services/apiService';
import { ModThumbnail } from './ModThumbnail';

interface RecommendedModsSectionProps {
  installedMods: InstalledMod[];
  categories: ModCategory[];
  installedGuids: string[];
  onInstallMod: (mod: Mod, version?: string) => void;
  onOpenVersions: (mod: Mod) => void;
  onHide?: () => void;
}

export const RecommendedModsSection: React.FC<RecommendedModsSectionProps> = ({
  installedMods,
  categories,
  installedGuids,
  onInstallMod,
  onOpenVersions,
  onHide,
}) => {
  const [recommendations, setRecommendations] = useState<RecommendedModItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [selectedFilterCategory, setSelectedFilterCategory] = useState<string>('all');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const categoryStats = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const inst of installedMods) {
      let cat = inst.categoryTitle;
      if (!cat) {
        const lower = inst.name.toLowerCase();
        if (lower.includes('bot') || lower.includes('sain') || lower.includes('brain')) cat = 'Bots';
        else if (lower.includes('server') || lower.includes('svm') || lower.includes('overhaul')) cat = 'Overhauls';
        else if (lower.includes('graphics') || lower.includes('light') || lower.includes('retexture')) cat = 'Retextures';
        else if (lower.includes('trader') || lower.includes('flea')) cat = 'Traders';
        else if (lower.includes('weapon') || lower.includes('gun') || lower.includes('scope')) cat = 'Weapons';
        else cat = 'Other';
      }
      counts[cat] = (counts[cat] || 0) + 1;
    }

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return {
      sorted,
      totalInstalled: installedMods.length,
    };
  }, [installedMods]);

  const fetchRecommendations = async () => {
    setLoading(true);
    try {
      const items = await apiService.getRecommendedMods(installedMods, categories);
      setRecommendations(items);
    } catch {
      setRecommendations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendations();
  }, [installedMods.length]);

  const handleScroll = (direction: 'left' | 'right') => {
    scrollContainerRef.current?.scrollBy({
      left: direction === 'left' ? -360 : 360,
      behavior: 'smooth',
    });
  };

  const filteredRecs =
    selectedFilterCategory === 'all'
      ? recommendations
      : recommendations.filter(
          (r) => r.categoryTitle.toLowerCase() === selectedFilterCategory.toLowerCase()
        );

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 mb-5">
      {/* Header Row */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--accent-bright)] shrink-0" />
          <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] tracking-tight">
              Recommended for your loadout
            </h2>
            <span className="text-[11.5px] text-[var(--text-muted)] truncate">
              {categoryStats.totalInstalled > 0
                ? `Based on ${categoryStats.totalInstalled} installed mods`
                : 'Essential community picks for SPT 4.x'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!isCollapsed && categoryStats.sorted.length > 0 && (
            <div className="hidden md:flex items-center gap-1 text-[11.5px] mr-1">
              <button
                type="button"
                onClick={() => setSelectedFilterCategory('all')}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  selectedFilterCategory === 'all'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                All
              </button>
              {categoryStats.sorted.slice(0, 3).map(([cat]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedFilterCategory(cat.toLowerCase())}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    selectedFilterCategory === cat.toLowerCase()
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {!isCollapsed && (
            <>
              <button
                type="button"
                onClick={() => handleScroll('left')}
                className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
                title="Scroll left"
                aria-label="Scroll left"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleScroll('right')}
                className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
                title="Scroll right"
                aria-label="Scroll right"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={fetchRecommendations}
            className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            title="Refresh recommendations"
            aria-label="Refresh recommendations"
          >
            <RotateCw className={`w-3 h-3 ${loading ? 'animate-spin text-[var(--accent-bright)]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            title={isCollapsed ? 'Expand' : 'Collapse'}
            aria-label={isCollapsed ? 'Expand recommendations' : 'Collapse recommendations'}
          >
            {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          {onHide && (
            <button
              type="button"
              onClick={onHide}
              className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--danger)] text-[var(--text-muted)] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Hide recommendations (re-enable in Filters or Settings)"
              aria-label="Hide recommendations"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Strip */}
      {!isCollapsed && (
        <div className="mt-3">
          {loading ? (
            <div className="flex gap-3 overflow-hidden">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="w-[310px] shrink-0 h-[116px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-lg p-3 flex gap-3 animate-pulse"
                >
                  <div className="w-20 h-20 bg-[var(--bg-elevated)] rounded-md shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 bg-[var(--bg-elevated)] rounded w-3/4" />
                    <div className="h-2.5 bg-[var(--bg-elevated)] rounded w-1/2" />
                    <div className="h-6 bg-[var(--bg-elevated)] rounded w-full mt-3" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredRecs.length > 0 ? (
            <div ref={scrollContainerRef} className="flex gap-3 overflow-x-auto pb-1 scroll-smooth">
              {filteredRecs.map((rec) => {
                const mod = rec.mod;
                const isInstalled = mod.guid ? installedGuids.includes(mod.guid) : false;
                const latestVersion = mod.versions?.[0]?.version || '1.0.0';

                return (
                  <div
                    key={mod.id}
                    className="w-[312px] shrink-0 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-lg p-3 flex gap-3 group transition-colors"
                  >
                    <ModThumbnail mod={mod} className="!w-[82px] !h-[82px] !rounded-md self-center" />

                    <div className="flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        <span className="text-[10.5px] font-medium text-[var(--accent-bright)] truncate block">
                          {rec.reason}
                        </span>
                        <h3
                          className="text-[13px] font-semibold text-[var(--text-primary)] truncate mt-0.5"
                          title={mod.name}
                        >
                          {mod.name}
                        </h3>
                        <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5 font-mono tabular-nums">
                          v{latestVersion} · {mod.owner?.name || 'Unknown'}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 mt-1.5 border-t border-[var(--border-subtle)]">
                        <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                          {mod.downloads > 1000 ? `${(mod.downloads / 1000).toFixed(0)}k dl` : `${mod.downloads} dl`}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenVersions(mod)}
                            className="h-6 px-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            Versions
                          </button>
                          <button
                            type="button"
                            onClick={() => onInstallMod(mod)}
                            disabled={isInstalled}
                            className={`h-6 px-2.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                              isInstalled
                                ? 'bg-[var(--green-soft)] text-[var(--green-bright)] cursor-default'
                                : 'bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white'
                            }`}
                          >
                            {isInstalled ? <Check className="w-3 h-3" /> : <Download className="w-3 h-3" />}
                            <span>{isInstalled ? 'Installed' : 'Install'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-3 text-center text-[var(--text-muted)] text-[12px]">
              All top recommended mods for your categories are already installed.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
