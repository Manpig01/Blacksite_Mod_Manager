import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { APP_VERSION } from '../constants/appVersion';
import type {
  DesktopBridgeAPI,
  DesktopClearTempResult,
  DesktopInstallModParams,
  DesktopInstallModResult,
  DesktopInstallProgressEvent,
  DesktopServerLogEvent,
  DesktopSptDirectoryInfo,
  DesktopSptStatusResult,
  DesktopToggleDisableParams,
  DesktopToggleDisableResult,
  DesktopUninstallModParams,
  DesktopVfsRelinkResult,
  InstalledMod,
  SptPlayerProfile,
} from '../types';

interface TauriRuntimeInfo {
  isTauri: boolean;
  platform: string;
  version: string;
  cpuCount: number;
}

let cachedTauriBridge: DesktopBridgeAPI | null = null;

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

function subscribeTauriEvent<T>(
  eventName: string,
  callback: (payload: T) => void
): () => void {
  let disposed = false;
  let unlistenFn: UnlistenFn | null = null;

  listen<T>(eventName, (event) => {
    if (!disposed) {
      callback(event.payload);
    }
  })
    .then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlistenFn = fn;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (unlistenFn) {
      unlistenFn();
      unlistenFn = null;
    }
  };
}

function createTauriBridge(): DesktopBridgeAPI {
  const bridge: DesktopBridgeAPI = {
    isTauri: true,
    platform: 'win32',
    version: APP_VERSION,
    cpuCount:
      typeof navigator !== 'undefined' && Number(navigator.hardwareConcurrency) > 0
        ? Number(navigator.hardwareConcurrency)
        : 8,

    getPathForFile: (file: any) => (file && typeof file.path === 'string' ? file.path : null),

    selectDirectory: (defaultPath?: string) =>
      invoke<string | null>('dialog_select_directory', {
        defaultPath: defaultPath ?? null,
      }),

    inspectSptDirectory: (targetPath, options) =>
      invoke<DesktopSptDirectoryInfo | null>('spt_inspect_directory', {
        params: {
          sptDirectory: targetPath,
          preferredSptVersion: options?.preferredSptVersion ?? null,
          preferredServerModPath: options?.preferredServerModPath ?? null,
        },
      }),

    fetchImageDataUrl: (url: string) =>
      invoke<string | null>('forge_fetch_image_data_url', { url }),

    openFolder: (targetPath: string) =>
      invoke<boolean>('shell_open_folder', { targetPath }),

    showItemInFolder: (targetPath: string) =>
      invoke<boolean>('shell_show_item_in_folder', { targetPath }),

    openExternal: (url: string) =>
      invoke<boolean>('shell_open_external', { url }),

    installMod: (params: DesktopInstallModParams) =>
      invoke<DesktopInstallModResult>('mod_install', { params }),

    cancelInstall: (queueId: string) =>
      invoke<{ success: boolean; cancelled?: boolean }>('mod_cancel_install', { queueId }),

    onInstallProgress: (callback: (data: DesktopInstallProgressEvent) => void) =>
      subscribeTauriEvent<DesktopInstallProgressEvent>('mod:install-progress', callback),

    uninstallMod: (params: DesktopUninstallModParams) =>
      invoke<any>('mod_uninstall', { params }),

    uninstallAllMods: (params: { sptDirectory: string }) =>
      invoke<any>('mod_uninstall_all', { params }),

    toggleDisableMod: (params: DesktopToggleDisableParams) =>
      invoke<DesktopToggleDisableResult | null>('mod_toggle_disable', { params }),

    scanInstalledMods: (params: { sptDirectory: string; preferredServerModPath?: string }) =>
      invoke<Partial<InstalledMod>[]>('mod_scan_installed', { params }),

    saveModConfigFile: (params: {
      sptDirectory: string;
      relativePath: string;
      content: string;
    }) =>
      invoke<{ success: boolean; savedPath?: string; error?: string }>('mod_save_config', {
        params,
      }),

    relinkVfsProfile: (params: {
      sptDirectory: string;
      enabledModIds: string[];
      disabledModIds: string[];
    }) => invoke<DesktopVfsRelinkResult | null>('profile_relink_vfs', { params }),

    scanSptPlayerProfiles: (params: { sptDirectory: string }) =>
      invoke<SptPlayerProfile[]>('profile_scan_player_saves', { params }),

    clearTempFiles: (params: { sptDirectory: string }) =>
      invoke<DesktopClearTempResult | null>('mod_clear_temp', { params }),

    launchSpt: (params: { sptDirectory: string; sptVersion: string }) =>
      invoke<{ success: boolean; error?: string }>('spt_launch', { params }),

    stopSptServer: async () => {
      await invoke<boolean>('spt_stop');
    },

    getSptStatus: () => invoke<DesktopSptStatusResult | null>('spt_status'),

    onSptServerLog: (callback: (data: DesktopServerLogEvent) => void) =>
      subscribeTauriEvent<DesktopServerLogEvent>('spt:server-log', callback),

    onSptClientLaunched: (callback: (data: { launcherName: string }) => void) =>
      subscribeTauriEvent<{ launcherName: string }>('spt:client-launched', callback),

    onSptServerExit: (callback: (data: { code: number; signal?: string }) => void) =>
      subscribeTauriEvent<{ code: number; signal?: string }>('spt:server-exit', callback),

    onFileDrop: (callback: (data: { paths: string[] }) => void) =>
      subscribeTauriEvent<{ paths: string[] }>('desktop:file-drop', callback),

    onFileDragState: (callback: (isDragging: boolean) => void) =>
      subscribeTauriEvent<boolean>('desktop:file-drag-state', callback),

    onTrayLaunchSpt: (callback: () => void) =>
      subscribeTauriEvent<unknown>('desktop:tray-launch-spt', () => callback()),

    setCustomEmblem: async (dataUrl: string) => {
      await invoke<boolean>('app_set_custom_emblem', { dataUrl });
    },

    updateAppIcon: async (buffer: ArrayBuffer) => {
      await invoke<boolean>('branding_update_icon', {
        buffer: Array.from(new Uint8Array(buffer)),
      });
    },

    resetCustomEmblem: async () => {
      await invoke<boolean>('app_reset_custom_emblem');
    },

    setMinimizeToTray: async (enabled: boolean) => {
      await invoke<boolean>('window_set_minimize_to_tray', { enabled });
    },

    windowControl: {
      minimize: async () => {
        await invoke<boolean>('window_minimize');
      },
      maximize: () => invoke<boolean>('window_maximize'),
      close: async () => {
        await invoke<boolean>('window_close');
      },
      isMaximized: () => invoke<boolean>('window_is_maximized'),
      onMaximizedChange: (callback: (isMaximized: boolean) => void) =>
        subscribeTauriEvent<boolean>('window:maximized-change', callback),
    },
  };

  // Hydrate exact OS platform, version, and CPU count from the Rust backend asynchronously
  invoke<TauriRuntimeInfo>('get_runtime_info')
    .then((info) => {
      if (info) {
        bridge.platform = info.platform || bridge.platform;
        bridge.version = info.version || bridge.version;
        if (info.cpuCount > 0) {
          bridge.cpuCount = info.cpuCount;
        }
      }
    })
    .catch(() => {});

  return bridge;
}

/**
 * Strongly-typed wrapper for accessing the native Rust / Tauri v2 IPC Bridge.
 * Safely returns null when running inside a standard web browser preview.
 */
export function getDesktopBridge(): DesktopBridgeAPI | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (isTauriRuntime()) {
    if (!cachedTauriBridge) {
      cachedTauriBridge = createTauriBridge();
    }
    return cachedTauriBridge;
  }
  return null;
}

/**
 * Returns true when running inside the native Rust / Tauri v2 desktop shell.
 */
export function isDesktopEnvironment(): boolean {
  return Boolean(getDesktopBridge()?.isTauri);
}

/**
 * Returns true specifically when running on the native Rust / Tauri v2 backend.
 */
export function isTauriDesktop(): boolean {
  return Boolean(getDesktopBridge()?.isTauri);
}

/**
 * Returns the logical CPU core count exposed by the desktop bridge, or a sensible fallback.
 */
export function getDetectedCpuCores(fallback = 8): number {
  const bridge = getDesktopBridge();
  if (bridge?.cpuCount && Number.isFinite(Number(bridge.cpuCount))) {
    return Math.max(2, Number(bridge.cpuCount));
  }
  if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
    return Math.max(2, navigator.hardwareConcurrency);
  }
  return fallback;
}
