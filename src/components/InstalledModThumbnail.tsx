import React, { useMemo } from 'react';
import { InstalledMod, FileCollision } from '../types';
import { Bot, Cpu, Eye, ShoppingBag, Wrench, Package, AlertTriangle, AlertCircle } from 'lucide-react';
import { buildCandidateImageUrls, useCachedImageCandidates } from './ModThumbnail';
import { getKnownDependencyMeta } from '../data/knownDependencies';

interface InstalledModThumbnailProps {
  mod: InstalledMod;
  collision?: FileCollision;
  hasMissingDeps?: boolean;
  missingDepSummary?: string[];
  onNavigateConflicts?: () => void;
  className?: string;
  compact?: boolean;
}

export const InstalledModThumbnail: React.FC<InstalledModThumbnailProps> = ({
  mod,
  collision,
  hasMissingDeps,
  missingDepSummary = [],
  onNavigateConflicts,
  className = '',
  compact = false,
}) => {
  const candidateImages = useMemo(() => {
    const known =
      getKnownDependencyMeta(mod.id) ||
      getKnownDependencyMeta(mod.name) ||
      getKnownDependencyMeta(mod.modId);
    const hubId = (mod as any).hub_id;

    return buildCandidateImageUrls([
      mod.thumbnail,
      known?.thumbnail,
      hubId ? `https://files.sp-mod.com/mods/${hubId}.png` : null,
      hubId ? `https://files.sp-mod.com/mods/${hubId}.jpg` : null,
      mod.modId ? `https://files.sp-mod.com/mods/${mod.modId}.png` : null,
      mod.modId ? `https://files.sp-mod.com/mods/${mod.modId}.jpg` : null,
    ]);
  }, [mod.thumbnail, mod.id, mod.name, mod.modId, (mod as any).hub_id]);

  const { currentImageUrl, isLoaded, hasAllFailed, handleImageError, handleImageLoad } =
    useCachedImageCandidates(candidateImages);

  const renderCategoryArtwork = () => {
    const nameLower = mod.name.toLowerCase();
    const idLower = mod.id.toLowerCase();
    const cat = (mod.categoryTitle || '').toLowerCase();
    const iconSize = compact ? 'w-4 h-4' : 'w-7 h-7';

    if (cat.includes('bot') || nameLower.includes('bot') || nameLower.includes('sain') || nameLower.includes('brain')) {
      return (
        <div className="w-full h-full bg-[#191526] flex flex-col items-center justify-center p-1 select-none">
          <Bot className={`${iconSize} text-[#A78BFA] opacity-85`} />
          {!compact && <span className="text-[9px] font-mono uppercase tracking-wider text-[#A78BFA] mt-1">BOTS</span>}
        </div>
      );
    }

    if (cat.includes('overhaul') || nameLower.includes('svm') || nameLower.includes('server') || mod.kind === 'Server') {
      return (
        <div className="w-full h-full bg-[#22190F] flex flex-col items-center justify-center p-1 select-none">
          <Cpu className={`${iconSize} text-[#F59E0B] opacity-85`} />
          {!compact && <span className="text-[9px] font-mono uppercase tracking-wider text-[#F59E0B] mt-1">SERVER</span>}
        </div>
      );
    }

    if (cat.includes('visual') || cat.includes('retexture') || nameLower.includes('graphic') || nameLower.includes('light')) {
      return (
        <div className="w-full h-full bg-[#0C1F26] flex flex-col items-center justify-center p-1 select-none">
          <Eye className={`${iconSize} text-[#38BDF8] opacity-85`} />
          {!compact && <span className="text-[9px] font-mono uppercase tracking-wider text-[#38BDF8] mt-1">VISUALS</span>}
        </div>
      );
    }

    if (cat.includes('trader') || nameLower.includes('trader') || nameLower.includes('flea')) {
      return (
        <div className="w-full h-full bg-[#0D2118] flex flex-col items-center justify-center p-1 select-none">
          <ShoppingBag className={`${iconSize} text-[#34D399] opacity-85`} />
          {!compact && <span className="text-[9px] font-mono uppercase tracking-wider text-[#34D399] mt-1">TRADER</span>}
        </div>
      );
    }

    if (cat.includes('tool') || idLower.includes('commonlib') || nameLower.includes('wtt') || nameLower.includes('tool')) {
      return (
        <div className="w-full h-full bg-[#1A2029] flex flex-col items-center justify-center p-1 select-none">
          <Wrench className={`${iconSize} text-[#94A3B8] opacity-85`} />
          {!compact && <span className="text-[9px] font-mono uppercase tracking-wider text-[#94A3B8] mt-1">TOOLS</span>}
        </div>
      );
    }

    return (
      <div className="w-full h-full bg-[var(--bg-elevated)] flex flex-col items-center justify-center p-1 select-none">
        <Package className={`${iconSize} text-[var(--accent-bright)] opacity-80`} />
        {!compact && (
          <span className="text-[9px] font-mono uppercase tracking-wider text-[var(--text-secondary)] mt-1 truncate max-w-full">
            {mod.name.slice(0, 10)}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className={`${
        compact ? 'w-10 h-10 rounded-lg' : 'w-[120px] h-[120px] rounded-lg'
      } shrink-0 relative bg-[var(--bg-input)] overflow-hidden border border-[var(--border-subtle)] ${
        mod.isDisabled ? 'opacity-60 grayscale' : ''
      } ${className}`}
    >
      {!isLoaded && !hasAllFailed && currentImageUrl && (
        <div className="absolute inset-0 bg-[var(--bg-elevated)] animate-pulse" />
      )}

      {currentImageUrl && (
        <img
          src={currentImageUrl}
          alt={mod.name}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          onLoad={handleImageLoad}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {(!currentImageUrl || hasAllFailed) && renderCategoryArtwork()}

      {!compact && (
        <>
          <div className="absolute top-1 left-1 bg-[#16A34A] rounded px-1.5 py-0.5 text-[9.5px] font-semibold text-white tracking-tight">
            SPT {mod.sptVersion || '4.x'}
          </div>

          {collision && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigateConflicts?.();
              }}
              className="absolute top-1 right-1 bg-[#3A2A10] border border-[#F59E0B] text-[#F59E0B] rounded px-1.5 py-0.5 text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer z-10"
              title={`${collision.relativePath}: ${collision.details}`}
              type="button"
            >
              <AlertTriangle className="w-2.5 h-2.5" />
              <span>CONFLICT</span>
            </button>
          )}

          {hasMissingDeps && (
            <div
              className="absolute bottom-1 right-1 bg-[#DC2626] text-white rounded px-1.5 py-0.5 text-[9px] font-bold flex items-center gap-0.5"
              title={`Missing dependencies: ${missingDepSummary.join(', ')}`}
            >
              <AlertCircle className="w-2.5 h-2.5" />
              <span>MISSING DEP</span>
            </div>
          )}
        </>
      )}
    </div>
  );
};
