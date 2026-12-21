import React, { useState, useMemo, useCallback } from 'react';
import {
  CheckCircle,
  XCircle,
  Trash2,
  ArrowUpCircle,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Sparkles,
  ChevronRight,
  Download,
  Package,
  Pin,
  SlidersHorizontal,
} from 'lucide-react';
import { InstalledMod, ModKind, ModTag } from '../types';
import { InstalledSearchBar } from './InstalledSearchBar';
import { TagEditorModal } from './TagEditorModal';
import { ExportModsModal } from './ExportModsModal';
import { BatchModUpdateModal } from './BatchModUpdateModal';
import { InstalledModsStatsBar } from './installed/InstalledModsStatsBar';
import { InstalledModRowCard, ModDependencyStatus } from './installed/InstalledModRowCard';
import { TacticalConfirmModal } from './TacticalConfirmModal';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export type InstalledSortField =
  | 'loadOrder'
  | 'name'
  | 'date'
  | 'date-desc'
  | 'date-asc'
  | 'category'
  | 'status'
  | 'author';
export type GroupByMode = 'none' | 'category' | 'date';

interface InstalledModsTabProps {
  installedMods: InstalledMod[];
  sptVersion?: string;
  serverModPath?: string;
  clientModPath?: string;
  onToggleMod: (modId: string) => void;
  onUninstallMod: (modId: string) => void;
  onUpdateMod: (mod: InstalledMod) => Promise<boolean | void> | void;
  onEditConfigs: (mod: InstalledMod) => void;
  onEnableAll: () => void;
  onDisableAll: () => void;
  onUninstallAll: () => void;
  onCheckUpdates: () => void;
  onOpenFolder: (target: 'client' | 'server' | string | string[]) => void;
  onReorderMods: (reorderedMods: InstalledMod[]) => void;
  onUpdateModTags: (modId: string, tags: ModTag[]) => void;
  onBulkEnable?: (modIds: string[]) => void;
  onBulkDisable?: (modIds: string[]) => void;
  onBulkUninstall?: (modIds: string[]) => void;
  onInstallMissingDependency?: (dependencyId: string) => Promise<void> | void;
  onShowToast: (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error') => void;
  activeSortField?: InstalledSortField;
  activeSortDirection?: 'asc' | 'desc';
  onSortChange?: (field: InstalledSortField, direction: 'asc' | 'desc') => void;
  onOpenConfigBackup?: () => void;
  onOpenImportModlist?: () => void;
  onOpenActivityLog?: () => void;
  onTogglePinMod?: (modId: string) => void;
}

const DEFAULT_DEP_STATUS: ModDependencyStatus = {
  hasMissing: false,
  missingUninstalled: [],
  missingDisabled: [],
  allMissing: [],
};

export const InstalledModsTab: React.FC<InstalledModsTabProps> = ({
  installedMods,
  sptVersion,
  serverModPath = 'SPT/user/mods',
  clientModPath = 'BepInEx/plugins',
  onToggleMod,
  onUninstallMod,
  onUpdateMod,
  onEditConfigs,
  onEnableAll,
  onDisableAll,
  onUninstallAll,
  onCheckUpdates,
  onOpenFolder,
  onReorderMods,
  onUpdateModTags,
  onBulkEnable,
  onBulkDisable,
  onBulkUninstall,
  onInstallMissingDependency,
  onShowToast,
  activeSortField,
  activeSortDirection,
  onSortChange,
  onOpenConfigBackup,
  onOpenImportModlist,
  onOpenActivityLog,
  onTogglePinMod,
}) => {
  const [searchText, setSearchText] = useState('');
  const [selectedKind, setSelectedKind] = useState<ModKind | 'All'>('All');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>('All');
  const [localSortField, setLocalSortField] = useState<InstalledSortField>('loadOrder');
  const [localSortDirection, setLocalSortDirection] = useState<'asc' | 'desc'>('asc');

  const sortField = activeSortField ?? localSortField;
  const sortDirection = activeSortDirection ?? localSortDirection;

  const [updatesFirst, setUpdatesFirst] = useState(false);
  const [hideDisabled, setHideDisabled] = useState(false);
  const [filterMissingOnly, setFilterMissingOnly] = useState(false);
  const [filterPinnedOnly, setFilterPinnedOnly] = useState(false);
  const [filterUpdatesOnly, setFilterUpdatesOnly] = useState(false);
  const [filterConfigsOnly, setFilterConfigsOnly] = useState(false);

  // Auto-Sort & Grouping state
  const [showAutoSortMenu, setShowAutoSortMenu] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupByMode>('none');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Multi-Select state
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedModIds, setSelectedModIds] = useState<Set<string>>(new Set());

  // Drag and drop state
  const [draggingModId, setDraggingModId] = useState<string | null>(null);
  const [dragOverModId, setDragOverModId] = useState<string | null>(null);

  // Tag editing modal state
  const [tagModalMod, setTagModalMod] = useState<InstalledMod | null>(null);

  // Export mods modal state
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // 1-Click Batch Mod Updater state
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchUpdateMods, setBatchUpdateMods] = useState<InstalledMod[]>([]);
  const [installingDepId, setInstallingDepId] = useState<string | null>(null);

  const handleInstallDepClick = useCallback(
    async (depId: string) => {
      if (!onInstallMissingDependency || installingDepId) return;
      setInstallingDepId(depId);
      try {
        await onInstallMissingDependency(depId);
      } finally {
        setInstallingDepId(null);
      }
    },
    [onInstallMissingDependency, installingDepId]
  );

  const { requestConfirm, confirmModalProps } = useConfirmDialog();

  // Precomputed O(1) counts & lookup maps
  const { activeCount, disabledCount, updateCount, pinnedCount, configCount, kindCounts } = useMemo(() => {
    let active = 0;
    let disabled = 0;
    let updates = 0;
    let pinned = 0;
    let configs = 0;
    const kinds: Record<ModKind, number> = { Server: 0, Client: 0, Both: 0 };

    for (const m of installedMods) {
      if (m.isDisabled) disabled++;
      else active++;
      if (m.hasUpdate && !m.isPinned) updates++;
      if (m.isPinned) pinned++;
      if (m.configFiles && m.configFiles.length > 0) configs++;
      if (m.kind && kinds[m.kind] !== undefined) {
        kinds[m.kind]++;
      }
    }

    return {
      activeCount: active,
      disabledCount: disabled,
      updateCount: updates,
      pinnedCount: pinned,
      configCount: configs,
      kindCounts: kinds,
    };
  }, [installedMods]);

  const selectedModsWithUpdatesCount = useMemo(
    () => installedMods.filter((m) => selectedModIds.has(m.id) && m.hasUpdate).length,
    [installedMods, selectedModIds]
  );

  // Compute all unique tags and tag counts across installed mods
  const { allExistingTags, tagCountMap } = useMemo(() => {
    const map = new Map<string, ModTag>();
    const counts = new Map<string, number>();

    for (const m of installedMods) {
      if (!m.tags) continue;
      for (const t of m.tags) {
        const key = t.name.toLowerCase();
        if (!map.has(key)) {
          map.set(key, t);
        }
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return {
      allExistingTags: Array.from(map.values()),
      tagCountMap: counts,
    };
  }, [installedMods]);

  // Compute Missing Dependencies Map for all installed mods
  const dependencyStatusMap = useMemo(() => {
    const installedIdMap = new Map<string, InstalledMod>();
    for (const m of installedMods) {
      installedIdMap.set(m.id.toLowerCase(), m);
    }

    const statusMap = new Map<string, ModDependencyStatus>();

    for (const mod of installedMods) {
      const deps = mod.dependencies || [];
      const missingUninstalled: string[] = [];
      const missingDisabled: { id: string; name: string }[] = [];

      for (const depId of deps) {
        const found = installedIdMap.get(depId.toLowerCase());
        if (!found) {
          missingUninstalled.push(depId);
        } else if (found.isDisabled) {
          missingDisabled.push({ id: found.id, name: found.name });
        }
      }

      const allMissing = [
        ...missingUninstalled,
        ...missingDisabled.map((d) => `${d.name} (Disabled)`),
      ];

      statusMap.set(mod.id, {
        hasMissing: allMissing.length > 0,
        missingUninstalled,
        missingDisabled,
        allMissing,
      });
    }

    return statusMap;
  }, [installedMods]);

  const modsWithMissingDepsCount = useMemo(() => {
    let count = 0;
    dependencyStatusMap.forEach((status) => {
      if (status.hasMissing) count++;
    });
    return count;
  }, [dependencyStatusMap]);

  // Automated load order reorganization by Category, Install Date, or Dependencies
  const handleApplyAutoSort = useCallback(
    (mode: 'category' | 'date-desc' | 'date-asc' | 'smart-deps') => {
      const enabledMods = installedMods.filter((m) => !m.isDisabled);
      const disabledMods = installedMods.filter((m) => m.isDisabled);
      const sortedEnabled = [...enabledMods];

      if (mode === 'category') {
        const kindPriority: Record<ModKind, number> = { Server: 1, Both: 2, Client: 3 };
        sortedEnabled.sort((a, b) => {
          const pA = kindPriority[a.kind] || 4;
          const pB = kindPriority[b.kind] || 4;
          if (pA !== pB) return pA - pB;
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        });
        setLocalSortField('category');
        setLocalSortDirection('asc');
        onSortChange?.('category', 'asc');
        onShowToast(
          'Auto-Sorted by Category',
          `Reorganized ${sortedEnabled.length} active mods: Server mods first (#1), then Dual mods, then Client plugins.`,
          'success'
        );
      } else if (mode === 'date-desc') {
        sortedEnabled.sort((a, b) => {
          const tA = new Date(a.installDate).getTime() || 0;
          const tB = new Date(b.installDate).getTime() || 0;
          if (tA !== tB) return tB - tA;
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        });
        setLocalSortField('date-desc');
        setLocalSortDirection('desc');
        onSortChange?.('date-desc', 'desc');
        onShowToast(
          'Auto-Sorted by Install Date',
          `Reorganized ${sortedEnabled.length} active mods: Newest installations first (#1).`,
          'success'
        );
      } else if (mode === 'date-asc') {
        sortedEnabled.sort((a, b) => {
          const tA = new Date(a.installDate).getTime() || 0;
          const tB = new Date(b.installDate).getTime() || 0;
          if (tA !== tB) return tA - tB;
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        });
        setLocalSortField('date-asc');
        setLocalSortDirection('asc');
        onSortChange?.('date-asc', 'asc');
        onShowToast(
          'Auto-Sorted Chronologically',
          `Reorganized ${sortedEnabled.length} active mods: Oldest installations first (#1).`,
          'success'
        );
      } else if (mode === 'smart-deps') {
        const depTargetFrequency = new Map<string, number>();
        for (const m of installedMods) {
          m.dependencies?.forEach((d) => {
            depTargetFrequency.set(d.toLowerCase(), (depTargetFrequency.get(d.toLowerCase()) || 0) + 1);
          });
        }

        sortedEnabled.sort((a, b) => {
          const aIsCore =
            a.name.toLowerCase().includes('commonlib') ||
            a.id.toLowerCase().includes('commonlib') ||
            a.id.toLowerCase().includes('bigbrain') ||
            a.tags?.some((t) => t.name.toLowerCase().includes('core') || t.name.toLowerCase().includes('dependency'));
          const bIsCore =
            b.name.toLowerCase().includes('commonlib') ||
            b.id.toLowerCase().includes('commonlib') ||
            b.id.toLowerCase().includes('bigbrain') ||
            b.tags?.some((t) => t.name.toLowerCase().includes('core') || t.name.toLowerCase().includes('dependency'));

          if (aIsCore && !bIsCore) return -1;
          if (!aIsCore && bIsCore) return 1;

          const freqA = depTargetFrequency.get(a.id.toLowerCase()) || 0;
          const freqB = depTargetFrequency.get(b.id.toLowerCase()) || 0;
          if (freqA !== freqB) return freqB - freqA;

          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        });

        setLocalSortField('loadOrder');
        setLocalSortDirection('asc');
        onSortChange?.('loadOrder', 'asc');
        onShowToast(
          'Smart Dependency Auto-Sort',
          'Assigned optimal load order: Core libraries and prerequisites loaded first.',
          'success'
        );
      }

      const nextInstalledMods = [
        ...sortedEnabled.map((mod, index) => ({
          ...mod,
          loadOrder: index + 1,
        })),
        ...disabledMods,
      ];

      onReorderMods(nextInstalledMods);
      setShowAutoSortMenu(false);
    },
    [installedMods, onReorderMods, onShowToast, onSortChange]
  );

  const handleSortFieldChange = (newField: InstalledSortField) => {
    const nextDir: 'asc' | 'desc' = newField === 'date-desc' || newField === 'date' ? 'desc' : 'asc';
    setLocalSortField(newField);
    setLocalSortDirection(nextDir);
    onSortChange?.(newField, nextDir);

    if (newField === 'category') {
      handleApplyAutoSort('category');
    } else if (newField === 'date-desc' || newField === 'date') {
      handleApplyAutoSort('date-desc');
    } else if (newField === 'date-asc') {
      handleApplyAutoSort('date-asc');
    }
  };

  const handleToggleSortDirection = () => {
    const nextDir = sortDirection === 'asc' ? 'desc' : 'asc';
    setLocalSortDirection(nextDir);
    onSortChange?.(sortField, nextDir);
  };

  const toggleCollapseGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleReorder = useCallback(
    (draggedId: string, targetId: string) => {
      if (draggedId === targetId) return;

      const enabledMods = installedMods
        .filter((m) => !m.isDisabled)
        .sort((a, b) => (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999));

      const draggedIdx = enabledMods.findIndex((m) => m.id === draggedId);
      const targetIdx = enabledMods.findIndex((m) => m.id === targetId);

      if (draggedIdx === -1 || targetIdx === -1) return;

      const reorderedList = [...enabledMods];
      const [moved] = reorderedList.splice(draggedIdx, 1);
      reorderedList.splice(targetIdx, 0, moved);

      const newOrderMap = new Map<string, number>();
      reorderedList.forEach((mod, index) => {
        newOrderMap.set(mod.id, index + 1);
      });

      const nextInstalledMods = installedMods.map((mod) => {
        if (newOrderMap.has(mod.id)) {
          return {
            ...mod,
            loadOrder: newOrderMap.get(mod.id)!,
          };
        }
        return mod;
      });

      onReorderMods(nextInstalledMods);
      setLocalSortField('loadOrder');
      setLocalSortDirection('asc');
      onSortChange?.('loadOrder', 'asc');
      onShowToast(
        'Load Order Updated',
        `Moved "${moved.name}" to position #${targetIdx + 1}.`,
        'success'
      );
    },
    [installedMods, onReorderMods, onShowToast, onSortChange]
  );

  const handleMoveStep = useCallback(
    (modId: string, direction: 'up' | 'down') => {
      const enabledMods = installedMods
        .filter((m) => !m.isDisabled)
        .sort((a, b) => (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999));
      const currentIndex = enabledMods.findIndex((m) => m.id === modId);
      if (currentIndex === -1) return;
      const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex < 0 || targetIndex >= enabledMods.length) return;

      handleReorder(modId, enabledMods[targetIndex].id);
    },
    [installedMods, handleReorder]
  );

  // Memoized filtered & sorted list
  const displayed = useMemo(() => {
    let list = [...installedMods];

    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.author.toLowerCase().includes(q) ||
          (m.categoryTitle && m.categoryTitle.toLowerCase().includes(q)) ||
          (m.kind && m.kind.toLowerCase().includes(q)) ||
          (m.kind === 'Client' && 'client plugin'.includes(q)) ||
          (m.kind === 'Server' && 'server mod'.includes(q)) ||
          (m.kind === 'Both' && ('dual'.includes(q) || 'hybrid'.includes(q))) ||
          m.id.toLowerCase().includes(q) ||
          (m.teaser && m.teaser.toLowerCase().includes(q)) ||
          (m.serverPath && m.serverPath.toLowerCase().includes(q)) ||
          (m.clientPath && m.clientPath.toLowerCase().includes(q)) ||
          m.tags?.some((t) => t.name.toLowerCase().includes(q))
      );
    }

    if (selectedKind !== 'All') {
      list = list.filter((m) => m.kind === selectedKind);
    }

    if (selectedTagFilter !== 'All') {
      const tagLower = selectedTagFilter.toLowerCase();
      list = list.filter((m) => m.tags?.some((t) => t.name.toLowerCase() === tagLower));
    }

    if (filterMissingOnly) {
      list = list.filter((m) => dependencyStatusMap.get(m.id)?.hasMissing);
    }

    if (filterPinnedOnly) {
      list = list.filter((m) => Boolean(m.isPinned));
    }

    if (filterUpdatesOnly) {
      list = list.filter((m) => Boolean(m.hasUpdate && !m.isPinned));
    }

    if (filterConfigsOnly) {
      list = list.filter((m) => Boolean(m.configFiles && m.configFiles.length > 0));
    }

    if (hideDisabled) {
      list = list.filter((m) => !m.isDisabled);
    }

    list.sort((a, b) => {
      if (updatesFirst) {
        if (a.hasUpdate && !b.hasUpdate) return -1;
        if (!a.hasUpdate && b.hasUpdate) return 1;
      }

      let comparison = 0;

      switch (sortField) {
        case 'loadOrder': {
          if (a.isDisabled !== b.isDisabled) {
            comparison = a.isDisabled ? 1 : -1;
          } else {
            comparison = (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999);
          }
          break;
        }
        case 'name':
          comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
          break;
        case 'category': {
          const orderMap: Record<ModKind, number> = { Server: 1, Both: 2, Client: 3 };
          const catA = orderMap[a.kind] || 4;
          const catB = orderMap[b.kind] || 4;
          if (catA !== catB) {
            comparison = catA - catB;
          } else {
            comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
          }
          break;
        }
        case 'date':
        case 'date-desc':
        case 'date-asc': {
          const timeA = new Date(a.installDate).getTime() || 0;
          const timeB = new Date(b.installDate).getTime() || 0;
          comparison = timeA - timeB;
          break;
        }
        case 'status': {
          const statusA = a.isDisabled ? 1 : 0;
          const statusB = b.isDisabled ? 1 : 0;
          comparison = statusA - statusB;
          if (comparison === 0) {
            comparison = (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999);
          }
          break;
        }
        case 'author':
          comparison = a.author.localeCompare(b.author, undefined, { sensitivity: 'base' });
          break;
        default:
          comparison = (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999);
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return list;
  }, [
    installedMods,
    searchText,
    selectedKind,
    selectedTagFilter,
    filterMissingOnly,
    filterPinnedOnly,
    filterUpdatesOnly,
    filterConfigsOnly,
    hideDisabled,
    updatesFirst,
    sortField,
    sortDirection,
    dependencyStatusMap,
  ]);

  // Multi-Select helpers
  const toggleSelectMod = useCallback((modId: string, enableMultiSelect = false) => {
    if (enableMultiSelect) {
      setIsMultiSelectMode(true);
    }
    setSelectedModIds((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) {
        next.delete(modId);
      } else {
        next.add(modId);
      }
      return next;
    });
  }, []);

  const selectAllDisplayed = () => {
    setSelectedModIds(new Set(displayed.map((m) => m.id)));
  };

  const clearSelection = () => {
    setSelectedModIds(new Set());
  };

  const invertSelection = () => {
    setSelectedModIds((prev) => {
      const next = new Set<string>();
      for (const m of displayed) {
        if (!prev.has(m.id)) {
          next.add(m.id);
        }
      }
      return next;
    });
  };

  const handleApplyBulkEnable = () => {
    const ids = Array.from(selectedModIds);
    if (ids.length === 0) return;
    if (onBulkEnable) {
      onBulkEnable(ids);
    } else {
      ids.forEach((id) => {
        const mod = installedMods.find((m) => m.id === id);
        if (mod && mod.isDisabled) onToggleMod(id);
      });
      onShowToast('Bulk Enable', `Enabled ${ids.length} selected mods.`, 'success');
    }
    clearSelection();
  };

  const handleApplyBulkDisable = () => {
    const ids = Array.from(selectedModIds);
    if (ids.length === 0) return;
    if (onBulkDisable) {
      onBulkDisable(ids);
    } else {
      ids.forEach((id) => {
        const mod = installedMods.find((m) => m.id === id);
        if (mod && !mod.isDisabled) onToggleMod(id);
      });
      onShowToast('Bulk Disable', `Disabled ${ids.length} selected mods.`, 'warning');
    }
    clearSelection();
  };

  const handleApplyBulkUninstall = async () => {
    const ids = Array.from(selectedModIds);
    if (ids.length === 0) return;
    if (onBulkUninstall) {
      onBulkUninstall(ids);
    } else {
      const confirmed = await requestConfirm({
        title: 'Bulk Uninstall Mods',
        message: `Permanently uninstall ${ids.length} selected mod${ids.length > 1 ? 's' : ''} and delete their files from disk?`,
        confirmLabel: 'Uninstall Selected',
        severity: 'danger',
      });
      if (confirmed) {
        ids.forEach((id) => onUninstallMod(id));
        onShowToast('Bulk Uninstall', `Uninstalled ${ids.length} mods.`, 'warning');
      }
    }
    clearSelection();
  };

  const handleEnableGroupMods = (modsToEnable: InstalledMod[]) => {
    if (onBulkEnable) {
      onBulkEnable(modsToEnable.map((m) => m.id));
    } else {
      modsToEnable.forEach((m) => {
        if (m.isDisabled) onToggleMod(m.id);
      });
    }
  };

  const handleDisableGroupMods = (modsToDisable: InstalledMod[]) => {
    if (onBulkDisable) {
      onBulkDisable(modsToDisable.map((m) => m.id));
    } else {
      modsToDisable.forEach((m) => {
        if (!m.isDisabled) onToggleMod(m.id);
      });
    }
  };

  const handleSelectGroupMods = (modsToSelect: InstalledMod[]) => {
    setIsMultiSelectMode(true);
    setSelectedModIds((prev) => {
      const next = new Set(prev);
      modsToSelect.forEach((m) => next.add(m.id));
      return next;
    });
  };

  const categoryGroups = useMemo(() => {
    const serverMods: InstalledMod[] = [];
    const bothMods: InstalledMod[] = [];
    const clientMods: InstalledMod[] = [];
    for (const m of displayed) {
      if (m.kind === 'Server') serverMods.push(m);
      else if (m.kind === 'Both') bothMods.push(m);
      else if (m.kind === 'Client') clientMods.push(m);
    }
    return [
      {
        id: 'group-server',
        title: 'Server Mods',
        subtitle: serverModPath,
        mods: serverMods,
      },
      {
        id: 'group-both',
        title: 'Dual / Hybrid Mods',
        subtitle: `Combined ${serverModPath} & ${clientModPath}`,
        mods: bothMods,
      },
      {
        id: 'group-client',
        title: 'Client Plugins',
        subtitle: clientModPath,
        mods: clientMods,
      },
    ];
  }, [displayed, serverModPath, clientModPath]);

  const dateGroups = useMemo(() => {
    const now = Date.now();
    const recent: InstalledMod[] = [];
    const earlier: InstalledMod[] = [];
    const older: InstalledMod[] = [];

    for (const m of displayed) {
      const t = new Date(m.installDate).getTime();
      if (!t) {
        older.push(m);
        continue;
      }
      const days = Math.floor((now - t) / (1000 * 60 * 60 * 24));
      if (days <= 7) recent.push(m);
      else if (days <= 30) earlier.push(m);
      else older.push(m);
    }

    return [
      { id: 'date-recent', title: 'Recent Installations (Last 7 Days)', mods: recent },
      { id: 'date-earlier', title: 'Earlier This Month', mods: earlier },
      { id: 'date-older', title: 'Older Installations', mods: older },
    ];
  }, [displayed]);

  const handleCardDragStart = useCallback(
    (modId: string, e: React.DragEvent) => {
      if (isMultiSelectMode) return;
      setDraggingModId(modId);
      e.dataTransfer.setData('text/plain', modId);
      e.dataTransfer.effectAllowed = 'move';
    },
    [isMultiSelectMode]
  );

  const handleCardDragOver = useCallback(
    (modId: string, e: React.DragEvent) => {
      if (isMultiSelectMode) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDragOverModId((prev) => (prev !== modId ? modId : prev));
    },
    [isMultiSelectMode]
  );

  const handleCardDragLeave = useCallback((modId: string) => {
    setDragOverModId((prev) => (prev === modId ? null : prev));
  }, []);

  const handleCardDrop = useCallback(
    (modId: string, e: React.DragEvent) => {
      e.preventDefault();
      setDragOverModId(null);
      const sourceId = e.dataTransfer.getData('text/plain') || draggingModId;
      if (sourceId && sourceId !== modId) {
        handleReorder(sourceId, modId);
      }
      setDraggingModId(null);
    },
    [draggingModId, handleReorder]
  );

  const handleCardDragEnd = useCallback(() => {
    setDraggingModId(null);
    setDragOverModId(null);
  }, []);

  const renderModCard = (mod: InstalledMod) => (
    <InstalledModRowCard
      key={mod.id}
      mod={mod}
      depStatus={dependencyStatusMap.get(mod.id) || DEFAULT_DEP_STATUS}
      searchText={searchText}
      isMultiSelectMode={isMultiSelectMode}
      isSelected={selectedModIds.has(mod.id)}
      isDragging={draggingModId === mod.id}
      isDragOver={dragOverModId === mod.id && draggingModId !== mod.id}
      onToggleSelect={toggleSelectMod}
      onDragStart={handleCardDragStart}
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={handleCardDrop}
      onDragEnd={handleCardDragEnd}
      onMoveStep={handleMoveStep}
      onToggleMod={onToggleMod}
      onTogglePin={onTogglePinMod}
      onUpdateMod={onUpdateMod}
      onEditConfigs={onEditConfigs}
      onOpenTagModal={setTagModalMod}
      onFilterByTag={setSelectedTagFilter}
      onOpenFolder={onOpenFolder}
      onUninstallMod={onUninstallMod}
      onInstallMissingDependency={onInstallMissingDependency ? handleInstallDepClick : undefined}
      installingDepId={installingDepId}
      serverModPath={serverModPath}
      clientModPath={clientModPath}
    />
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden px-5 pt-4 pb-2">
      {/* Summary & Primary Actions */}
      <InstalledModsStatsBar
        totalInstalledCount={installedMods.length}
        activeCount={activeCount}
        disabledCount={disabledCount}
        updateCount={updateCount}
        modsWithMissingDepsCount={modsWithMissingDepsCount}
        filterMissingOnly={filterMissingOnly}
        onToggleFilterMissing={() => setFilterMissingOnly((prev) => !prev)}
        isMultiSelectMode={isMultiSelectMode}
        selectedCount={selectedModIds.size}
        onToggleMultiSelect={() => {
          setIsMultiSelectMode((prev) => !prev);
          if (isMultiSelectMode) clearSelection();
        }}
        onEnableAll={onEnableAll}
        onDisableAll={onDisableAll}
        onOpenFolder={onOpenFolder}
        onUninstallAll={onUninstallAll}
        onCheckUpdates={onCheckUpdates}
        onOpenBatchUpdate={() => {
          setBatchUpdateMods(installedMods.filter((m) => m.hasUpdate && !m.isPinned));
          setIsBatchModalOpen(true);
        }}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        onOpenConfigBackup={onOpenConfigBackup}
        onOpenImportModlist={onOpenImportModlist}
        onOpenActivityLog={onOpenActivityLog}
        clientModPath={clientModPath}
        serverModPath={serverModPath}
      />

      {/* Bulk Action Bar (shown only when selecting) */}
      {(isMultiSelectMode || selectedModIds.size > 0) && (
        <div className="bg-[var(--bg-surface)] border border-[var(--accent-border)] rounded-xl px-3.5 py-2 mb-3 flex items-center justify-between flex-wrap gap-2 text-xs animate-fade-in">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-[var(--accent-bright)] font-mono tabular-nums">
              {selectedModIds.size} / {displayed.length} selected
            </span>

            <button
              onClick={selectAllDisplayed}
              className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors cursor-pointer"
              type="button"
            >
              All ({displayed.length})
            </button>

            {selectedModIds.size > 0 && (
              <button
                onClick={clearSelection}
                className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                type="button"
              >
                None
              </button>
            )}

            <button
              onClick={invertSelection}
              className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              type="button"
            >
              Invert
            </button>

            <div className="h-4 w-px bg-[var(--border-subtle)] mx-0.5" />

            {selectedModsWithUpdatesCount > 0 && (
              <button
                onClick={() => {
                  const toUpdate = installedMods.filter((m) => selectedModIds.has(m.id) && m.hasUpdate);
                  setBatchUpdateMods(toUpdate);
                  setIsBatchModalOpen(true);
                }}
                className="h-7 px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                type="button"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>Update ({selectedModsWithUpdatesCount})</span>
              </button>
            )}

            <button
              disabled={selectedModIds.size === 0}
              onClick={handleApplyBulkEnable}
              className="h-7 px-2.5 rounded-md bg-[var(--green-soft)] text-[var(--green-bright)] border border-[var(--green-border)] disabled:opacity-35 flex items-center gap-1 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
              type="button"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>Enable</span>
            </button>

            <button
              disabled={selectedModIds.size === 0}
              onClick={handleApplyBulkDisable}
              className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] disabled:opacity-35 flex items-center gap-1 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
              type="button"
            >
              <XCircle className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Disable</span>
            </button>

            <button
              disabled={selectedModIds.size === 0}
              onClick={handleApplyBulkUninstall}
              className="h-7 px-2.5 rounded-md bg-[var(--danger-soft)] hover:bg-[#DC2626] text-[var(--danger-bright)] hover:text-white border border-[var(--danger-border)] disabled:opacity-35 flex items-center gap-1 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
              type="button"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Uninstall</span>
            </button>

            <button
              disabled={selectedModIds.size === 0}
              onClick={() => setIsExportModalOpen(true)}
              className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] disabled:opacity-35 flex items-center gap-1 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
              type="button"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
              <span>Export</span>
            </button>
          </div>

          <button
            onClick={() => {
              setIsMultiSelectMode(false);
              clearSelection();
            }}
            className="h-7 px-2.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            type="button"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Clean Single-Row Search, Filter & Sort Toolbar */}
      <div className="flex items-center gap-2 flex-wrap mb-3 shrink-0">
        <InstalledSearchBar
          value={searchText}
          onChange={setSearchText}
          onClear={() => setSearchText('')}
          totalCount={installedMods.length}
          filteredCount={displayed.length}
          placeholder="Search installed mods..."
          className="flex-1 min-w-[210px] max-w-[320px]"
        />

        <select
          value={selectedKind}
          onChange={(e) => setSelectedKind(e.target.value as ModKind | 'All')}
          className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          title="Filter by mod type"
        >
          <option value="All">All Types ({installedMods.length})</option>
          <option value="Server">Server ({kindCounts.Server})</option>
          <option value="Client">Client ({kindCounts.Client})</option>
          <option value="Both">Hybrid ({kindCounts.Both})</option>
        </select>

        {allExistingTags.length > 0 && (
          <select
            value={selectedTagFilter}
            onChange={(e) => setSelectedTagFilter(e.target.value)}
            className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer max-w-[140px]"
            title="Filter by custom tag"
          >
            <option value="All">All Tags</option>
            {allExistingTags.map((tag) => (
              <option key={tag.id} value={tag.name}>
                {tag.name} ({tagCountMap.get(tag.name.toLowerCase()) || 0})
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1">
          <select
            value={sortField}
            onChange={(e) => handleSortFieldChange(e.target.value as InstalledSortField)}
            className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
            title="Sort installed mods"
          >
            <option value="loadOrder">Load Order</option>
            <option value="category">Category</option>
            <option value="name">Name</option>
            <option value="date-desc">Newest Installed</option>
            <option value="date-asc">Oldest Installed</option>
            <option value="status">Status</option>
            <option value="author">Author</option>
          </select>

          <button
            onClick={handleToggleSortDirection}
            className="h-9 w-9 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg border border-[var(--border-subtle)] flex items-center justify-center cursor-pointer transition-colors"
            title={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
            aria-label="Toggle sort direction"
            type="button"
          >
            {sortDirection === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            )}
          </button>
        </div>

        {/* Auto-Sort Menu */}
        <div className="relative">
          <button
            onClick={() => setShowAutoSortMenu((prev) => !prev)}
            className="h-9 px-3 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors"
            title="Automatically assign sequential load orders"
            type="button"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-bright)]" />
            <span>Auto-Sort</span>
            <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
          </button>

          {showAutoSortMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowAutoSortMenu(false)} />
              <div className="absolute left-0 mt-1.5 w-72 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-2xl p-1.5 z-40 space-y-0.5 animate-fade-in">
                <div className="px-2.5 py-1.5 text-[10.5px] font-semibold text-[var(--text-muted)] uppercase tracking-[0.08em]">
                  Assign Load Order
                </div>

                <button
                  onClick={() => handleApplyAutoSort('smart-deps')}
                  className="w-full text-left px-2.5 py-2 hover:bg-[var(--bg-elevated)] rounded-lg text-xs flex flex-col gap-0.5 cursor-pointer transition-colors"
                  type="button"
                >
                  <span className="font-semibold text-[var(--accent-bright)]">Smart Dependency Order</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Prerequisites load before dependent mods
                  </span>
                </button>

                <button
                  onClick={() => handleApplyAutoSort('category')}
                  className="w-full text-left px-2.5 py-2 hover:bg-[var(--bg-elevated)] rounded-lg text-xs flex flex-col gap-0.5 cursor-pointer transition-colors"
                  type="button"
                >
                  <span className="font-semibold text-[var(--text-primary)]">By Category</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Server mods first, then Hybrid, then Client
                  </span>
                </button>

                <button
                  onClick={() => handleApplyAutoSort('date-desc')}
                  className="w-full text-left px-2.5 py-2 hover:bg-[var(--bg-elevated)] rounded-lg text-xs flex flex-col gap-0.5 cursor-pointer transition-colors"
                  type="button"
                >
                  <span className="font-semibold text-[var(--text-primary)]">Newest First</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Most recently installed mods at #01
                  </span>
                </button>

                <button
                  onClick={() => handleApplyAutoSort('date-asc')}
                  className="w-full text-left px-2.5 py-2 hover:bg-[var(--bg-elevated)] rounded-lg text-xs flex flex-col gap-0.5 cursor-pointer transition-colors"
                  type="button"
                >
                  <span className="font-semibold text-[var(--text-primary)]">Chronological (Oldest First)</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Order by original installation timestamp
                  </span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Group Selector */}
        <select
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
          className="h-9 bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent-bright)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
          title="Group installed mods"
        >
          <option value="none">Flat List</option>
          <option value="category">Group by Type</option>
          <option value="date">Group by Date</option>
        </select>

        <div className="ml-auto flex items-center gap-3 text-[12px] text-[var(--text-secondary)]">
          <label className="flex items-center gap-1.5 cursor-pointer select-none hover:text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={updatesFirst}
              onChange={(e) => setUpdatesFirst(e.target.checked)}
              className="accent-[#D97706] cursor-pointer"
            />
            <span>Updates first</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer select-none hover:text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={hideDisabled}
              onChange={(e) => setHideDisabled(e.target.checked)}
              className="accent-[#D97706] cursor-pointer"
            />
            <span>Hide disabled</span>
          </label>
        </div>
      </div>

      {/* Smart Quick Filter Chips */}
      <div className="flex items-center gap-1.5 flex-wrap mb-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setFilterUpdatesOnly((prev) => !prev)}
          className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
            filterUpdatesOnly
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
        >
          <ArrowUpCircle className="w-3.5 h-3.5" />
          <span>Updates</span>
          <span className="font-mono tabular-nums opacity-80">{updateCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterPinnedOnly((prev) => !prev)}
          className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
            filterPinnedOnly
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
          <span>Pinned</span>
          <span className="font-mono tabular-nums opacity-80">{pinnedCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterConfigsOnly((prev) => !prev)}
          className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
            filterConfigsOnly
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-bright)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Has Configs</span>
          <span className="font-mono tabular-nums opacity-80">{configCount}</span>
        </button>

        {(filterPinnedOnly || filterUpdatesOnly || filterConfigsOnly || filterMissingOnly) && (
          <button
            type="button"
            onClick={() => {
              setFilterPinnedOnly(false);
              setFilterUpdatesOnly(false);
              setFilterConfigsOnly(false);
              setFilterMissingOnly(false);
            }}
            className="h-7 px-2 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Installed Mod List */}
      <div className="flex-1 overflow-y-auto pr-1 pb-6">
        {displayed.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-[var(--text-secondary)]">
            <Package className="w-9 h-9 text-[var(--text-muted)] opacity-35 mb-2.5" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">No installed mods found</p>
            {searchText.trim() ? (
              <div className="flex flex-col items-center gap-2 mt-1 max-w-sm">
                <p className="text-xs text-[var(--text-muted)]">
                  No installed mods matched <span className="text-[var(--accent-bright)]">"{searchText}"</span>.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="mt-1 px-3 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--accent-bright)] text-xs font-medium rounded-lg border border-[var(--border-subtle)] transition-colors cursor-pointer"
                >
                  Clear Search
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                {filterMissingOnly
                  ? 'All installed mods have their required dependencies satisfied.'
                  : filterPinnedOnly
                  ? 'No mods are pinned yet. Click the pin icon on a mod to protect it from updates and bulk actions.'
                  : filterUpdatesOnly
                  ? 'All unpinned installed mods are up to date.'
                  : filterConfigsOnly
                  ? 'No installed mods currently have detected config files.'
                  : selectedTagFilter !== 'All'
                  ? `No mods tagged "${selectedTagFilter}".`
                  : 'Install mods from Browse Mods or drop an archive to get started.'}
              </p>
            )}
          </div>
        ) : groupBy === 'category' ? (
          <div className="space-y-4">
            {categoryGroups.map((grp) => {
              if (grp.mods.length === 0) return null;
              const isCollapsed = Boolean(collapsedGroups[grp.id]);
              return (
                <section key={grp.id} className="space-y-2">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => toggleCollapseGroup(grp.id)}
                      className="flex items-center gap-2 cursor-pointer text-left select-none"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {grp.title}
                      </span>
                      <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                        ({grp.mods.length})
                      </span>
                    </button>

                    <div className="flex items-center gap-2 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => handleSelectGroupMods(grp.mods)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Select
                      </button>
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleEnableGroupMods(grp.mods)}
                        className="text-[var(--green-bright)] hover:underline cursor-pointer"
                      >
                        Enable all
                      </button>
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleDisableGroupMods(grp.mods)}
                        className="text-[var(--text-muted)] hover:text-[var(--danger-bright)] cursor-pointer"
                      >
                        Disable all
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="flex flex-col gap-1.5">
                      {grp.mods.map(renderModCard)}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : groupBy === 'date' ? (
          <div className="space-y-4">
            {dateGroups.map((grp) => {
              if (grp.mods.length === 0) return null;
              const isCollapsed = Boolean(collapsedGroups[grp.id]);
              return (
                <section key={grp.id} className="space-y-2">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => toggleCollapseGroup(grp.id)}
                      className="flex items-center gap-2 cursor-pointer text-left select-none"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {grp.title}
                      </span>
                      <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                        ({grp.mods.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectGroupMods(grp.mods)}
                      className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Select group
                    </button>
                  </div>

                  {!isCollapsed && (
                    <div className="flex flex-col gap-1.5">
                      {grp.mods.map(renderModCard)}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {displayed.map(renderModCard)}
          </div>
        )}
      </div>

      {/* Tag Editor Modal */}
      <TagEditorModal
        mod={tagModalMod}
        isOpen={Boolean(tagModalMod)}
        onClose={() => setTagModalMod(null)}
        onSaveTags={(modId, tags) => {
          onUpdateModTags(modId, tags);
          onShowToast('Tags Saved', 'Custom mod tags updated successfully.', 'success');
        }}
        allExistingTags={allExistingTags}
      />

      {/* Export Installed Mods Modal */}
      <ExportModsModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        installedMods={installedMods}
        selectedModIds={selectedModIds}
        onShowToast={onShowToast}
      />

      {/* 1-Click Batch Mod Updater Modal */}
      <BatchModUpdateModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        modsToUpdate={batchUpdateMods}
        onExecuteUpdateMod={async (mod) => {
          await onUpdateMod(mod);
        }}
        onShowToast={onShowToast}
        sptVersion={sptVersion}
      />

      {/* Tactical Confirmation Modal */}
      <TacticalConfirmModal {...confirmModalProps} />
    </div>
  );
};
