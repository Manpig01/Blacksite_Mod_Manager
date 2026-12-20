import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { CustomTitleBar } from './components/CustomTitleBar';
import { Sidebar, NavTabId } from './components/Sidebar';
import { Header } from './components/Header';
import { BrowseModsTab } from './components/BrowseModsTab';
import { AddonsTab } from './components/AddonsTab';
import { InstalledModsTab, InstalledSortField } from './components/InstalledModsTab';
import { SettingsTab } from './components/SettingsTab';
import { InstallQueueModal } from './components/InstallQueueModal';
import { VersionSelectionModal } from './components/VersionSelectionModal';
import { ConfigEditorModal } from './components/ConfigEditorModal';
import { DependencyInstallModal } from './components/DependencyInstallModal';
import { AddonDependencyPromptModal } from './components/AddonDependencyPromptModal';
import { SptLauncherModal } from './components/SptLauncherModal';
import { WindowsDownloadModal } from './components/WindowsDownloadModal';
import { ExportModsModal } from './components/ExportModsModal';
import { ManualExtractModal } from './components/ManualExtractModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { TacticalConfirmModal } from './components/TacticalConfirmModal';
import { ToastContainer } from './components/ToastContainer';
import { APP_VERSION, APP_VERSION_TAG, APP_FULL_TITLE } from './constants/appVersion';
import { getKnownDependencyMeta } from './data/knownDependencies';

import {
  Mod,
  ModCategory,
  SptVersionInfo,
  InstalledMod,
  ModKind,
  SettingsState,
  ModTag,
} from './types';
import { storageService } from './services/storageService';
import { apiService } from './services/apiService';
import { errorLogService } from './services/errorLogService';
import { getDesktopBridge } from './services/desktopBridgeService';
import { useToastQueue } from './hooks/useToastQueue';
import { useConfirmDialog } from './hooks/useConfirmDialog';
import { useDiskScanner } from './hooks/useDiskScanner';
import { useInstallQueue } from './hooks/useInstallQueue';

export const App: React.FC = () => {
  // Core Persistent State
  const [settings, setSettings] = useState<SettingsState>(storageService.loadSettings);
  const [installedMods, setInstalledMods] = useState<InstalledMod[]>(storageService.loadInstalledMods);

  // Toast & Tactical Confirmation Hooks
  const { toasts, showToast, dismissToast } = useToastQueue();
  const { requestConfirm, confirmModalProps } = useConfirmDialog();

  // Status Bar Text
  const [statusText, setStatusText] = useState<string>('Ready');

  // Reactive Auto-Sort State for Installed Mods
  const [installedSortField, setInstalledSortField] = useState<InstalledSortField>(() => {
    return (localStorage.getItem('blacksite_installed_sort_field') as InstalledSortField) || 'category';
  });
  const [installedSortDirection, setInstalledSortDirection] = useState<'asc' | 'desc'>('asc');

  // Reactively sorted installed mods list
  const sortedInstalledMods = useMemo(() => {
    const list = [...installedMods];
    list.sort((a, b) => {
      let comparison = 0;
      switch (installedSortField) {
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
        case 'name':
          comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
          break;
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
        case 'loadOrder':
        default: {
          if (a.isDisabled !== b.isDisabled) {
            comparison = a.isDisabled ? 1 : -1;
          } else {
            comparison = (a.loadOrder ?? 9999) - (b.loadOrder ?? 9999);
          }
          break;
        }
      }
      return installedSortDirection === 'asc' ? comparison : -comparison;
    });
    return list;
  }, [installedMods, installedSortField, installedSortDirection]);

  const handleInstalledSortChange = useCallback(
    (field: InstalledSortField, direction?: 'asc' | 'desc') => {
      setInstalledSortField(field);
      if (direction) {
        setInstalledSortDirection(direction);
      }
      localStorage.setItem('blacksite_installed_sort_field', field);
    },
    []
  );

  // Metadata
  const [categories, setCategories] = useState<ModCategory[]>([]);
  const [sptVersions, setSptVersions] = useState<SptVersionInfo[]>([]);

  // Navigation
  const [activeTab, setActiveTab] = useState<NavTabId>('browse');

  const updatesAvailableCount = useMemo(
    () => installedMods.filter((m) => m.hasUpdate).length,
    [installedMods]
  );

  // Modals
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [selectedModForConfig, setSelectedModForConfig] = useState<InstalledMod | null>(null);
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);
  const [isSptServerRunning, setIsSptServerRunning] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isExportModsModalOpen, setIsExportModsModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isManualPathModalOpen, setIsManualPathModalOpen] = useState(false);
  const [manualPathInput, setManualPathInput] = useState('');
  const startupUpdateCheckedRef = useRef(false);

  const handleUpdateSettings = useCallback((partial: Partial<SettingsState>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...partial };
      storageService.saveSettings(updated);
      return updated;
    });
  }, []);

  // Disk Scanner Hook
  const { isScanningMods, handleRescanDirectory, handlePickDirectory } = useDiskScanner({
    settings,
    onUpdateSettings: handleUpdateSettings,
    setInstalledMods,
    setStatusText,
    showToast,
    onRequestManualDirectory: () => {
      setManualPathInput(settings.sptDirectory || '');
      setIsManualPathModalOpen(true);
    },
  });

  // Install Queue & Dependency / Addon Orchestration Hook
  const {
    queue,
    setQueue,
    handleCancelInstall,
    handleRetryInstall,
    handleInstallMod,
    handleConfirmDependencies,
    handleInstallAddon,
    handleConfirmInstallBothAddon,
    handleConfirmInstallAddonOnly,
    handleSelectVersion,
    handleInstallFromFile,
    selectedModForVersions,
    setSelectedModForVersions,
    versionRecoveryNotice,
    setVersionRecoveryNotice,
    dependencyModalState,
    setDependencyModalState,
    addonPromptState,
    setAddonPromptState,
    manualExtractInfo,
    setManualExtractInfo,
  } = useInstallQueue({
    settings,
    installedMods,
    setInstalledMods,
    setStatusText,
    showToast,
  });

  // Initialize Catalog Metadata
  useEffect(() => {
    apiService.getCategories().then(setCategories);
    apiService.getSptVersions().then(setSptVersions);
    showToast('Blacksite Ready', `Blacksite Mod Manager ${APP_VERSION_TAG} initialized.`, 'info');
  }, [showToast]);

  // Persist installed mods state changes (debounced)
  useEffect(() => {
    storageService.saveInstalledModsDebounced(installedMods);
  }, [installedMods]);

  // Dynamically update document theme class and data-theme attribute
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    }
  }, [settings.theme]);

  // Global Ctrl+K / Cmd+K Command Palette listener
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Mod Management Actions
  const handleToggleMod = async (modId: string) => {
    const mod = installedMods.find((m) => m.id === modId);
    if (!mod) return;
    const newState = !mod.isDisabled;

    const bridge = getDesktopBridge();
    let res = null;
    if (bridge?.toggleDisableMod) {
      try {
        res = await bridge.toggleDisableMod({
          sptDirectory: settings.sptDirectory,
          serverPath: mod.serverPath,
          clientPath: mod.clientPath,
          clientPaths: mod.clientPaths || [],
          disable: newState,
        });
      } catch (err) {
        console.error('Failed toggling mod state on disk:', err);
      }
    }

    setInstalledMods((prev) =>
      prev.map((m) => {
        if (m.id === modId) {
          return {
            ...m,
            isDisabled: newState,
            serverPath: res?.serverPath || m.serverPath,
            clientPath: res?.clientPath || m.clientPath,
            clientPaths: res?.clientPaths || m.clientPaths,
          };
        }
        return m;
      })
    );
    showToast(
      newState ? 'Mod Disabled' : 'Mod Enabled',
      `${mod.name} is now ${newState ? 'disabled (.disabled)' : 'active'}.`,
      'info'
    );
  };

  const handleUninstallMod = async (modId: string) => {
    const mod = installedMods.find((m) => m.id === modId);
    if (!mod) return;

    const confirmed = await requestConfirm({
      title: 'Uninstall Mod',
      message: `Permanently uninstall "${mod.name}" (v${mod.version}) and delete its files from your SPT directory?`,
      confirmLabel: 'Uninstall Mod',
      severity: 'danger',
    });

    if (confirmed) {
      const bridge = getDesktopBridge();
      if (bridge?.uninstallMod) {
        try {
          await bridge.uninstallMod({
            sptDirectory: settings.sptDirectory,
            serverPath: mod.serverPath,
            clientPath: mod.clientPath,
            modName: mod.name,
            clientPaths: mod.clientPaths,
          });
        } catch (err) {
          console.error('Failed to remove mod files from disk:', err);
        }
      }
      setInstalledMods((prev) => {
        const next = prev.filter((m) => m.id !== modId);
        storageService.saveInstalledMods(next);
        return next;
      });
      showToast('Mod Uninstalled', `Deleted ${mod.name} from SPT folder.`, 'warning');
    }
  };

  const handleUpdateMod = async (mod: InstalledMod): Promise<void> => {
    if (!mod.latestVersion) return;
    showToast(
      'Config-Safe Update',
      `Preserving configs and updating ${mod.name} to v${mod.latestVersion}...`,
      'info'
    );

    let downloadUrl: string | undefined = mod.latestVersionLink;
    let targetVersion = mod.latestVersion;

    if (!downloadUrl && mod.modId) {
      try {
        const versions = await apiService.getModVersions(mod.modId);
        const match = versions.find((v) => v.version === targetVersion) || versions[0];
        if (match) {
          downloadUrl = match.link || undefined;
          targetVersion = match.version;
        }
      } catch (e) {
        console.warn('Could not fetch versions for update:', e);
      }
    }

    if (!downloadUrl) {
      downloadUrl = `https://sp-mod.com/mod/download/${mod.modId || 0}/${mod.id || 'mod'}/${targetVersion}`;
    }

    const targetModObj: Mod = {
      id: mod.modId || 0,
      name: mod.name,
      slug: mod.id,
      teaser: mod.teaser || '',
      thumbnail: mod.thumbnail || '',
      downloads: 0,
      favourites_count: 0,
      endorsements_count: 0,
      versions: [
        {
          id: mod.latestVersionId || 0,
          version: targetVersion,
          description: null,
          link: downloadUrl,
          content_length: mod.latestContentLength ?? null,
          spt_version_constraint: settings.sptVersion,
          downloads: 0,
          fika_compatibility: null,
          published_at: null,
        },
      ],
    };

    await handleInstallMod(targetModObj, targetVersion, settings.sptVersion, true);
  };

  const handleEnableAll = async () => {
    const bridge = getDesktopBridge();
    const updatedPathMap = new Map<string, { serverPath?: string; clientPath?: string; clientPaths?: string[] }>();

    if (bridge?.toggleDisableMod) {
      for (const m of installedMods) {
        if (m.isDisabled) {
          try {
            const res = await bridge.toggleDisableMod({
              sptDirectory: settings.sptDirectory,
              serverPath: m.serverPath,
              clientPath: m.clientPath,
              clientPaths: m.clientPaths || [],
              disable: false,
            });
            if (res?.success) {
              updatedPathMap.set(m.id, {
                serverPath: res.serverPath || undefined,
                clientPath: res.clientPath || undefined,
                clientPaths: res.clientPaths || undefined,
              });
            }
          } catch (_) {}
        }
      }
    }
    setInstalledMods((prev) => {
      const next = prev.map((m) => {
        const resPath = updatedPathMap.get(m.id);
        return {
          ...m,
          isDisabled: false,
          serverPath: resPath?.serverPath ?? m.serverPath?.replace(/\.disabled$/i, ''),
          clientPath: resPath?.clientPath ?? m.clientPath?.replace(/\.disabled$/i, ''),
          clientPaths: resPath?.clientPaths ?? m.clientPaths?.map((p) => p.replace(/\.disabled$/i, '')),
        };
      });
      storageService.saveInstalledMods(next);
      return next;
    });
    showToast('All Mods Enabled', 'Removed .disabled suffix from all installed mods.', 'success');
  };

  const handleDisableAll = async () => {
    const bridge = getDesktopBridge();
    const updatedPathMap = new Map<string, { serverPath?: string; clientPath?: string; clientPaths?: string[] }>();

    if (bridge?.toggleDisableMod) {
      for (const m of installedMods) {
        if (!m.isDisabled) {
          try {
            const res = await bridge.toggleDisableMod({
              sptDirectory: settings.sptDirectory,
              serverPath: m.serverPath,
              clientPath: m.clientPath,
              clientPaths: m.clientPaths || [],
              disable: true,
            });
            if (res?.success) {
              updatedPathMap.set(m.id, {
                serverPath: res.serverPath || undefined,
                clientPath: res.clientPath || undefined,
                clientPaths: res.clientPaths || undefined,
              });
            }
          } catch (_) {}
        }
      }
    }
    setInstalledMods((prev) => {
      const next = prev.map((m) => {
        const resPath = updatedPathMap.get(m.id);
        return {
          ...m,
          isDisabled: true,
          serverPath:
            resPath?.serverPath ??
            (m.serverPath && !m.serverPath.endsWith('.disabled') ? `${m.serverPath}.disabled` : m.serverPath),
          clientPath:
            resPath?.clientPath ??
            (m.clientPath && !m.clientPath.endsWith('.disabled') ? `${m.clientPath}.disabled` : m.clientPath),
          clientPaths:
            resPath?.clientPaths ??
            m.clientPaths?.map((p) => (!p.endsWith('.disabled') ? `${p}.disabled` : p)),
        };
      });
      storageService.saveInstalledMods(next);
      return next;
    });
    showToast('All Mods Disabled', 'Renamed all installed mod folders with .disabled suffix.', 'warning');
  };

  const handleUninstallAll = async () => {
    if (installedMods.length === 0) return;
    const confirmed = await requestConfirm({
      title: 'Uninstall All Mods',
      message: `Permanently delete ALL ${installedMods.length} installed mods from your SPT directory (${settings.sptDirectory})? This action cannot be undone.`,
      confirmLabel: 'Uninstall All Mods',
      severity: 'danger',
    });

    if (confirmed) {
      const bridge = getDesktopBridge();
      if (bridge?.uninstallAllMods && settings.sptDirectory) {
        try {
          await bridge.uninstallAllMods({ sptDirectory: settings.sptDirectory });
        } catch (err) {
          console.error('Failed deep uninstallAllMods:', err);
        }
      } else if (bridge?.uninstallMod) {
        for (const m of installedMods) {
          await bridge
            .uninstallMod({
              sptDirectory: settings.sptDirectory,
              serverPath: m.serverPath,
              clientPath: m.clientPath,
              modName: m.name,
              clientPaths: m.clientPaths,
            })
            .catch(() => {});
        }
      }
      setInstalledMods([]);
      storageService.saveInstalledMods([]);
      showToast('All Mods Uninstalled', 'Removed all community mods from SPT directory.', 'warning');
    }
  };

  const handleCheckUpdates = useCallback(
    async (silent = false) => {
      if (!silent) {
        showToast(
          'Checking Updates',
          'Querying official SP-Mod Forge updates endpoint (GET /api/v0/mods/updates)...',
          'info'
        );
      }
      setStatusText('Checking mod updates against SP-Mod Forge...');
      try {
        const res = await apiService.checkModUpdates(installedMods, settings.sptVersion);
        if (res.hasUpdates && res.updatedMods.length > 0) {
          const updateMap = new Map<string, (typeof res.updatedMods)[0]>();
          for (const u of res.updatedMods) {
            updateMap.set(u.installedModId.toLowerCase(), u);
            if (u.modId) updateMap.set(String(u.modId), u);
            if (u.guid) updateMap.set(u.guid.toLowerCase(), u);
          }

          setInstalledMods((prev) => {
            const updated = prev.map((m) => {
              const match =
                updateMap.get(m.id.toLowerCase()) ||
                (m.modId ? updateMap.get(String(m.modId)) : undefined) ||
                (m.inferredGuid ? updateMap.get(m.inferredGuid.toLowerCase()) : undefined);

              if (match) {
                return {
                  ...m,
                  hasUpdate: true,
                  latestVersion: match.latestVersion,
                  latestVersionLink: match.downloadUrl,
                  latestVersionId: match.versionId,
                  latestContentLength: match.contentLength,
                };
              }
              return { ...m, hasUpdate: false };
            });
            storageService.saveInstalledMods(updated);
            return updated;
          });

          showToast(
            'Updates Available',
            `Found ${res.updatesCount} update${res.updatesCount > 1 ? 's' : ''} for your installed mods.`,
            'success'
          );
        } else {
          setInstalledMods((prev) => {
            const updated = prev.map((m) => ({ ...m, hasUpdate: false }));
            storageService.saveInstalledMods(updated);
            return updated;
          });
          if (!silent) {
            showToast(
              'All Mods Up to Date',
              `All ${installedMods.length} installed mods are verified up to date for SPT ${settings.sptVersion}.`,
              'info'
            );
          }
        }
      } catch (err) {
        console.warn('Update check error:', err);
        if (!silent) {
          showToast('Update Check Notice', 'Unable to reach updates API. Catalog comparison used.', 'warning');
        }
      } finally {
        setStatusText('Ready');
      }
    },
    [installedMods, settings.sptVersion, showToast]
  );

  // Silent auto-check for mod updates once on startup when enabled
  useEffect(() => {
    if (startupUpdateCheckedRef.current) return;
    if (settings.autoCheckUpdates === false) return;
    if (installedMods.length === 0) return;

    const timer = setTimeout(() => {
      if (startupUpdateCheckedRef.current) return;
      startupUpdateCheckedRef.current = true;
      handleCheckUpdates(true);
    }, 1800);

    return () => clearTimeout(timer);
  }, [settings.autoCheckUpdates, installedMods.length, handleCheckUpdates]);

  // One-click search & install for missing dependencies in Installed Mods
  const handleInstallMissingDependency = useCallback(
    async (dependencyId: string) => {
      const cleanId = dependencyId.trim();
      if (!cleanId) return;

      setStatusText(`Resolving dependency ${cleanId}...`);
      try {
        const known = getKnownDependencyMeta(cleanId);
        let matchedMod: Mod | null = null;

        if (known?.id) {
          matchedMod = await apiService.getMod(known.id);
        }

        if (!matchedMod) {
          const shortToken = cleanId.includes('.') ? cleanId.split('.').pop() || cleanId : cleanId;
          const queries = Array.from(new Set([known?.name, cleanId, shortToken].filter(Boolean) as string[]));

          for (const q of queries) {
            const res = await apiService.searchMods({
              query: q,
              sptVersion: 'All',
              page: 1,
              perPage: 10,
            });
            if (res.mods.length > 0) {
              const lowerClean = cleanId.toLowerCase();
              const lowerShort = shortToken.toLowerCase();
              matchedMod =
                res.mods.find((m) => m.guid?.toLowerCase() === lowerClean) ||
                res.mods.find((m) => m.slug?.toLowerCase() === lowerShort) ||
                res.mods.find((m) => m.name.toLowerCase().includes(lowerShort)) ||
                res.mods[0];
              if (matchedMod) break;
            }
          }
        }

        if (matchedMod) {
          showToast(
            'Dependency Found',
            `Installing "${matchedMod.name}" for SPT ${settings.sptVersion}...`,
            'info'
          );
          await handleInstallMod(matchedMod, undefined, settings.sptVersion);
        } else {
          showToast(
            'Dependency Not Found',
            `Could not locate "${cleanId}" automatically on sp-mod.com. Try searching in Browse Mods.`,
            'warning'
          );
        }
      } catch (err) {
        console.warn('Failed resolving missing dependency:', err);
        showToast(
          'Dependency Lookup Failed',
          `Unable to resolve "${cleanId}" right now.`,
          'error'
        );
      } finally {
        setStatusText('Ready');
      }
    },
    [settings.sptVersion, handleInstallMod, showToast]
  );

  const handleReorderMods = useCallback((reorderedMods: InstalledMod[]) => {
    setInstalledMods(reorderedMods);
    storageService.saveInstalledModsDebounced(reorderedMods);
  }, []);

  const handleUpdateModTags = useCallback((modId: string, tags: ModTag[]) => {
    setInstalledMods((prev) => {
      const updated = prev.map((m) => (m.id === modId ? { ...m, tags } : m));
      storageService.saveInstalledModsDebounced(updated);
      return updated;
    });
  }, []);

  const handleBulkEnableMods = async (modIds: string[]) => {
    const idSet = new Set(modIds);
    const bridge = getDesktopBridge();
    const updatedPathMap = new Map<string, { serverPath?: string; clientPath?: string; clientPaths?: string[] }>();

    if (bridge?.toggleDisableMod) {
      const targets = installedMods.filter((m) => idSet.has(m.id) && m.isDisabled);
      for (const m of targets) {
        try {
          const res = await bridge.toggleDisableMod({
            sptDirectory: settings.sptDirectory,
            serverPath: m.serverPath,
            clientPath: m.clientPath,
            clientPaths: m.clientPaths || [],
            disable: false,
          });
          if (res?.success) {
            updatedPathMap.set(m.id, {
              serverPath: res.serverPath || undefined,
              clientPath: res.clientPath || undefined,
              clientPaths: res.clientPaths || undefined,
            });
          }
        } catch (_) {}
      }
    }
    setInstalledMods((prev) => {
      const updated = prev.map((m) => {
        if (!idSet.has(m.id)) return m;
        const resPath = updatedPathMap.get(m.id);
        return {
          ...m,
          isDisabled: false,
          serverPath: resPath?.serverPath ?? m.serverPath?.replace(/\.disabled$/i, ''),
          clientPath: resPath?.clientPath ?? m.clientPath?.replace(/\.disabled$/i, ''),
          clientPaths: resPath?.clientPaths ?? m.clientPaths?.map((p) => p.replace(/\.disabled$/i, '')),
        };
      });
      storageService.saveInstalledModsDebounced(updated);
      return updated;
    });
    showToast('Bulk Enable', `Enabled ${modIds.length} selected mod${modIds.length > 1 ? 's' : ''}.`, 'success');
  };

  const handleBulkDisableMods = async (modIds: string[]) => {
    const idSet = new Set(modIds);
    const bridge = getDesktopBridge();
    const updatedPathMap = new Map<string, { serverPath?: string; clientPath?: string; clientPaths?: string[] }>();

    if (bridge?.toggleDisableMod) {
      const targets = installedMods.filter((m) => idSet.has(m.id) && !m.isDisabled);
      for (const m of targets) {
        try {
          const res = await bridge.toggleDisableMod({
            sptDirectory: settings.sptDirectory,
            serverPath: m.serverPath,
            clientPath: m.clientPath,
            clientPaths: m.clientPaths || [],
            disable: true,
          });
          if (res?.success) {
            updatedPathMap.set(m.id, {
              serverPath: res.serverPath || undefined,
              clientPath: res.clientPath || undefined,
              clientPaths: res.clientPaths || undefined,
            });
          }
        } catch (_) {}
      }
    }
    setInstalledMods((prev) => {
      const updated = prev.map((m) => {
        if (!idSet.has(m.id)) return m;
        const resPath = updatedPathMap.get(m.id);
        return {
          ...m,
          isDisabled: true,
          serverPath: resPath?.serverPath ?? (m.serverPath && !m.serverPath.endsWith('.disabled') ? `${m.serverPath}.disabled` : m.serverPath),
          clientPath: resPath?.clientPath ?? (m.clientPath && !m.clientPath.endsWith('.disabled') ? `${m.clientPath}.disabled` : m.clientPath),
          clientPaths: resPath?.clientPaths ?? m.clientPaths?.map((p) => (!p.endsWith('.disabled') ? `${p}.disabled` : p)),
        };
      });
      storageService.saveInstalledModsDebounced(updated);
      return updated;
    });
    showToast('Bulk Disable', `Disabled ${modIds.length} selected mod${modIds.length > 1 ? 's' : ''}.`, 'warning');
  };

  const handleBulkUninstallMods = async (modIds: string[]) => {
    if (modIds.length === 0) return;
    const confirmed = await requestConfirm({
      title: 'Bulk Uninstall Mods',
      message: `Permanently uninstall ${modIds.length} selected mod${
        modIds.length > 1 ? 's' : ''
      } and delete their files from your SPT directory?`,
      confirmLabel: `Uninstall (${modIds.length})`,
      severity: 'danger',
    });

    if (confirmed) {
      const idSet = new Set(modIds);
      const bridge = getDesktopBridge();
      if (bridge?.uninstallMod) {
        const toDelete = installedMods.filter((m) => idSet.has(m.id));
        for (const m of toDelete) {
          await bridge
            .uninstallMod({
              sptDirectory: settings.sptDirectory,
              serverPath: m.serverPath,
              clientPath: m.clientPath,
              modName: m.name,
              clientPaths: m.clientPaths,
            })
            .catch(() => {});
        }
      }
      setInstalledMods((prev) => {
        const updated = prev.filter((m) => !idSet.has(m.id));
        storageService.saveInstalledMods(updated);
        return updated;
      });
      showToast(
        'Bulk Uninstall',
        `Removed ${modIds.length} selected mod${modIds.length > 1 ? 's' : ''} from SPT directory.`,
        'warning'
      );
    }
  };

  const handleOpenFolder = async (target: 'client' | 'server' | string | string[]) => {
    const targets = Array.isArray(target) ? target : [target];
    const isSpt4 = settings.sptVersion.startsWith('4');
    const bridge = getDesktopBridge();

    const fullPaths: string[] = [];
    const openedPaths: string[] = [];
    const failedPaths: string[] = [];

    const cleanRoot = (settings.sptDirectory || 'C:\\SPT').replace(/[\\/]+$/, '');

    for (const item of targets) {
      let relPath = '';
      if (item === 'client') {
        relPath = settings.clientModPath || 'BepInEx/plugins';
      } else if (item === 'server') {
        relPath = settings.serverModPath || (isSpt4 ? 'SPT/user/mods' : 'user/mods');
      } else {
        relPath = item;
      }

      const normalizedRel = relPath.replace(/^[\\/]+/, '').replace(/\//g, '\\');
      const isAbsolute = /^[a-zA-Z]:[/\\]/.test(relPath) || relPath.startsWith('\\\\');
      const fullPath = isAbsolute ? relPath.replace(/\//g, '\\') : `${cleanRoot}\\${normalizedRel}`;
      fullPaths.push(fullPath);

      if (bridge?.openFolder) {
        try {
          const ok = await bridge.openFolder(fullPath);
          if (ok) {
            openedPaths.push(fullPath);
          } else {
            failedPaths.push(fullPath);
          }
        } catch (err) {
          failedPaths.push(fullPath);
          const message = err instanceof Error ? err.message : String(err);
          const stack = err instanceof Error ? err.stack : undefined;
          console.error('Failed to open folder:', err);
          errorLogService.logError('DiskRouter', `Failed opening folder: ${fullPath}`, stack || message);
        }
      }
    }

    if (!bridge?.openFolder) {
      showToast(
        'Desktop .EXE Required',
        `Browser preview cannot launch Windows File Explorer directly.\nTarget path: ${fullPaths.join(' / ')}`,
        'info'
      );
      return;
    }

    if (openedPaths.length === 0 && failedPaths.length > 0) {
      showToast(
        'Directory Not Found on Disk',
        `Folder does not exist on disk:\n${failedPaths.join('\n')}\nClick "Set SPT Directory" to select your actual SPT installation folder.`,
        'warning'
      );
      return;
    }

    if (openedPaths.length > 1) {
      showToast(
        'Opened Mod Locations',
        `Opened ${openedPaths.length} folders in File Explorer:\n${openedPaths.join('\n')}`,
        'success'
      );
    } else if (openedPaths.length === 1) {
      showToast('Directory Explorer', `Opened folder in File Explorer: ${openedPaths[0]}`, 'success');
    }
  };

  // Config Saving
  const handleSaveConfigFile = async (modId: string, fileId: string, newContent: string): Promise<boolean> => {
    const targetMod = installedMods.find((m) => m.id === modId);
    const targetFile = targetMod?.configFiles.find((f) => f.id === fileId);

    const bridge = getDesktopBridge();
    if (bridge?.saveModConfigFile && targetFile?.relativePath && settings.sptDirectory) {
      try {
        const res = await bridge.saveModConfigFile({
          sptDirectory: settings.sptDirectory,
          relativePath: targetFile.relativePath,
          content: newContent,
        });
        if (res && typeof res === 'object' && res.success === false) {
          showToast('Config Save Failed', res.error || 'Could not write configuration file to disk.', 'error');
          return false;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not write configuration file to disk.';
        console.error('Failed saving config file to disk:', err);
        showToast('Config Save Failed', msg, 'error');
        return false;
      }
    }

    setInstalledMods((prev) =>
      prev.map((m) => {
        if (m.id === modId) {
          const updatedFiles = m.configFiles.map((f) => {
            if (f.id === fileId) {
              const backups = f.backups || [];
              return {
                ...f,
                content: newContent,
                backups: [{ timestamp: new Date().toISOString(), content: f.content }, ...backups].slice(0, 10),
              };
            }
            return f;
          });
          return { ...m, configFiles: updatedFiles };
        }
        return m;
      })
    );
    return true;
  };

  // Diagnostics Export
  const handleExportDiagnostics = () => {
    const diagnostics = {
      appVersion: APP_FULL_TITLE,
      timestamp: new Date().toISOString(),
      os: getDesktopBridge()?.platform || 'Windows 11 x64',
      sptPath: settings.sptDirectory,
      sptVersion: settings.sptVersion,
      layout: settings.isSpt4xLayout ? 'SPT 4.x (SPT_Runtime)' : 'Legacy',
      installedMods: installedMods.map((m) => ({
        id: m.id,
        name: m.name,
        version: m.version,
        disabled: m.isDisabled,
      })),
    };

    const blob = new Blob([JSON.stringify(diagnostics, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blacksite-diagnostics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);

    showToast('Diagnostics Exported', 'Downloaded diagnostics manifest bundle.', 'success');
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Slim Frameless Window Drag Strip */}
      <CustomTitleBar
        theme={settings.theme}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
        }
        onMinimize={() => {
          const bridge = getDesktopBridge();
          if (bridge?.windowControl?.minimize) {
            bridge.windowControl.minimize();
          } else {
            showToast('Minimize', 'Minimized to taskbar.', 'info');
          }
        }}
        onMaximize={async () => {
          const bridge = getDesktopBridge();
          if (bridge?.windowControl?.maximize) {
            await bridge.windowControl.maximize();
          } else {
            showToast('Maximize', 'Window maximized.', 'info');
          }
        }}
        onClose={() => {
          const bridge = getDesktopBridge();
          if (bridge?.windowControl?.close) {
            bridge.windowControl.close();
          } else {
            showToast('Close', 'Closing Blacksite Mod Manager.', 'info');
          }
        }}
      />

      {/* Two-Zone Workspace Shell: Left Sidebar + Main Column */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          installedCount={installedMods.length}
          updatesCount={updatesAvailableCount}
          queue={queue}
          statusText={statusText}
          isScanningMods={isScanningMods}
          onOpenQueue={() => setIsQueueOpen(true)}
          onRescanMods={() => handleRescanDirectory(settings.sptDirectory, true)}
          onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {/* Slim Contextual Workspace Bar */}
          <Header
            activeTab={activeTab}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onPickDirectory={handlePickDirectory}
            onRescanMods={(customPath) => handleRescanDirectory(customPath, true)}
            isScanningMods={isScanningMods}
            onLaunchSpt={() => setIsLauncherOpen(true)}
            onOpenSettingsTab={() => setActiveTab('settings')}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            isServerRunning={isSptServerRunning}
          />

          {/* Main Tab Content */}
          <main className="flex-1 overflow-hidden flex flex-col bg-[var(--bg-canvas)]">
        {activeTab === 'browse' && (
          <BrowseModsTab
            sptVersion={settings.sptVersion}
            categories={categories}
            sptVersions={sptVersions}
            installedMods={installedMods}
            onInstallMod={handleInstallMod}
            onOpenVersions={setSelectedModForVersions}
            onInstallFromFile={handleInstallFromFile}
            onShowToast={showToast}
            showRecommendedMods={settings.showRecommendedMods !== false}
            onToggleShowRecommended={(show) => handleUpdateSettings({ showRecommendedMods: show })}
          />
        )}

        {activeTab === 'addons' && (
          <AddonsTab
            installedMods={installedMods}
            onInstallAddon={handleInstallAddon}
            onNavigateToMod={async (modId) => {
              try {
                const parent = await apiService.getMod(modId);
                if (parent) {
                  setSelectedModForVersions(parent);
                } else {
                  setActiveTab('browse');
                }
              } catch {
                setActiveTab('browse');
              }
            }}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'installed' && (
          <InstalledModsTab
            installedMods={sortedInstalledMods}
            sptVersion={settings.sptVersion}
            serverModPath={settings.serverModPath}
            clientModPath={settings.clientModPath}
            activeSortField={installedSortField}
            activeSortDirection={installedSortDirection}
            onSortChange={handleInstalledSortChange}
            onToggleMod={handleToggleMod}
            onUninstallMod={handleUninstallMod}
            onUpdateMod={handleUpdateMod}
            onEditConfigs={setSelectedModForConfig}
            onEnableAll={handleEnableAll}
            onDisableAll={handleDisableAll}
            onUninstallAll={handleUninstallAll}
            onCheckUpdates={() => handleCheckUpdates(false)}
            onOpenFolder={handleOpenFolder}
            onReorderMods={handleReorderMods}
            onUpdateModTags={handleUpdateModTags}
            onBulkEnable={handleBulkEnableMods}
            onBulkDisable={handleBulkDisableMods}
            onBulkUninstall={handleBulkUninstallMods}
            onInstallMissingDependency={handleInstallMissingDependency}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onPickDirectory={handlePickDirectory}
            onRescanMods={(customPath) => handleRescanDirectory(customPath, true)}
            isScanningMods={isScanningMods}
            onSaveSettings={() => {
              storageService.saveSettings(settings);
              handleRescanDirectory(settings.sptDirectory, false);
              showToast('Settings Saved', 'Paths and preferences saved to disk.', 'success');
            }}
            installedMods={installedMods}
            onClearTempFiles={async () => {
              const bridge = getDesktopBridge();
              if (bridge?.clearTempFiles) {
                try {
                  const res = await bridge.clearTempFiles({ sptDirectory: settings.sptDirectory });
                  const mb = ((res?.reclaimedBytes || 0) / (1024 * 1024)).toFixed(1);
                  showToast(
                    'Temp Cleaned',
                    `Purged .blacksite_staging and temporary artifacts. Reclaimed ${mb} MB (${res?.deletedCount || 0} items).`,
                    'success'
                  );
                  return;
                } catch (e) {
                  console.warn('Clear temp error:', e);
                }
              }
              showToast('Temp Cleaned', 'Cleaned staging cache and archive buffers.', 'info');
            }}
            onExportDiagnostics={handleExportDiagnostics}
            onExportMods={() => setIsExportModsModalOpen(true)}
            onShowToast={showToast}
          />
        )}
          </main>
        </div>
      </div>

      {/* Modals */}
      <InstallQueueModal
        isOpen={isQueueOpen}
        onClose={() => setIsQueueOpen(false)}
        queue={queue}
        onCancelItem={handleCancelInstall}
        onRetryItem={handleRetryInstall}
        onClearCompleted={() =>
          setQueue((prev) => prev.filter((q) => q.status !== 'installed' && q.status !== 'failed'))
        }
      />

      <VersionSelectionModal
        mod={selectedModForVersions}
        targetSptVersion={settings.sptVersion}
        recoveryNotice={versionRecoveryNotice}
        onClose={() => {
          setSelectedModForVersions(null);
          setVersionRecoveryNotice(null);
        }}
        onSelectVersion={handleSelectVersion}
        onInstallFromFile={handleInstallFromFile}
      />

      {dependencyModalState.isOpen && dependencyModalState.targetMod && (
        <DependencyInstallModal
          isOpen={dependencyModalState.isOpen}
          targetMod={dependencyModalState.targetMod}
          targetVersion={dependencyModalState.targetVersion}
          targetDownloadUrl={dependencyModalState.targetDownloadUrl}
          dependencies={dependencyModalState.dependencies}
          onConfirm={handleConfirmDependencies}
          onClose={() =>
            setDependencyModalState({
              isOpen: false,
              targetMod: null,
              targetVersion: '',
              dependencies: [],
            })
          }
        />
      )}

      <AddonDependencyPromptModal
        isOpen={addonPromptState.isOpen}
        addon={addonPromptState.addon}
        addonVersion={addonPromptState.addonVersion}
        parentMod={addonPromptState.parentMod}
        onInstallBoth={handleConfirmInstallBothAddon}
        onInstallAddonOnly={handleConfirmInstallAddonOnly}
        onClose={() =>
          setAddonPromptState({
            isOpen: false,
            addon: null,
            addonVersion: null,
            parentMod: null,
          })
        }
      />

      <ConfigEditorModal
        mod={selectedModForConfig}
        isOpen={Boolean(selectedModForConfig)}
        onClose={() => setSelectedModForConfig(null)}
        onSaveConfigFile={handleSaveConfigFile}
        onShowToast={showToast}
      />

      <SptLauncherModal
        isOpen={isLauncherOpen}
        onClose={() => setIsLauncherOpen(false)}
        sptDirectory={settings.sptDirectory}
        sptVersion={settings.sptVersion}
        onShowToast={showToast}
        onServerStatusChange={(running) => setIsSptServerRunning(running)}
      />

      <WindowsDownloadModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
        appVersion={APP_VERSION}
        onShowToast={showToast}
      />

      <ExportModsModal
        isOpen={isExportModsModalOpen}
        onClose={() => setIsExportModsModalOpen(false)}
        installedMods={sortedInstalledMods}
        onShowToast={showToast}
      />

      <ManualExtractModal
        isOpen={Boolean(manualExtractInfo)}
        onClose={() => setManualExtractInfo(null)}
        info={manualExtractInfo}
        sptDirectory={settings.sptDirectory}
        onRetry={
          manualExtractInfo?.sourceMod
            ? () => {
                if (manualExtractInfo?.sourceMod) {
                  handleInstallMod(manualExtractInfo.sourceMod, manualExtractInfo.version);
                }
              }
            : undefined
        }
      />

      {isManualPathModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          onClick={() => setIsManualPathModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = manualPathInput.trim();
              setIsManualPathModalOpen(false);
              if (trimmed) {
                handleRescanDirectory(trimmed, true);
              }
            }}
            className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Set SPT Root Directory</h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Enter the folder path containing your Single Player Tarkov installation.
              </p>
            </div>
            <div className="p-5 space-y-3">
              <input
                type="text"
                autoFocus
                value={manualPathInput}
                onChange={(e) => setManualPathInput(e.target.value)}
                placeholder="D:\Games\SPT-4.0"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-strong)] focus:border-[var(--accent-bright)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none"
              />
            </div>
            <div className="px-5 py-3 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsManualPathModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                Save Directory
              </button>
            </div>
          </form>
        </div>
      )}

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        installedMods={sortedInstalledMods}
        theme={settings.theme}
        isServerRunning={isSptServerRunning}
        onNavigateTab={setActiveTab}
        onLaunchSpt={() => setIsLauncherOpen(true)}
        onCheckUpdates={() => handleCheckUpdates(false)}
        onRescanDirectory={() => handleRescanDirectory(settings.sptDirectory, true)}
        onOpenQueue={() => setIsQueueOpen(true)}
        onPickDirectory={handlePickDirectory}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
        }
        onOpenExportMods={() => setIsExportModsModalOpen(true)}
        onEditModConfig={setSelectedModForConfig}
        onToggleMod={handleToggleMod}
      />

      <TacticalConfirmModal {...confirmModalProps} />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
