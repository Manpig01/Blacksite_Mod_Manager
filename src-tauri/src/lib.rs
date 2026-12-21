pub mod archive;
pub mod downloader;
pub mod mod_manager;
pub mod security;
pub mod spt_launcher;
pub mod spt_layout;
pub mod types;

use crate::security::{is_allowed_external_url, log_fatal_error, normalize_lexical_path};
use crate::spt_launcher::SptLauncherManager;
use crate::spt_layout::{inspect_spt_directory, normalize_spt_root};
use crate::types::{
    CancelInstallResult, DesktopClearTempResult, DesktopInstallModParams, DesktopInstallModResult,
    DesktopRuntimeInfo, DesktopSptDirectoryInfo, DesktopSptStatusResult,
    DesktopToggleDisableParams, DesktopToggleDisableResult, DesktopUninstallModParams,
    DesktopUninstallResult, DesktopVfsRelinkResult, InspectSptDirectoryParams, LaunchSptParams,
    LaunchSptResult, RelinkVfsProfileParams, SaveModConfigParams, SaveModConfigResult,
    ScanInstalledModsParams, ScannedInstalledMod, SptDirectoryParam, SptPlayerProfile,
};
use base64::Engine;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

const MAX_CUSTOM_ICON_BYTES: usize = 10 * 1024 * 1024; // 10 MB

pub struct AppState {
    pub active_installs: Arc<Mutex<HashMap<String, CancellationToken>>>,
    pub spt_launcher: Arc<SptLauncherManager>,
    pub is_shutting_down: Arc<AtomicBool>,
    pub last_maximized: Arc<AtomicBool>,
    pub minimize_to_tray_on_close: Arc<AtomicBool>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            active_installs: Arc::new(Mutex::new(HashMap::new())),
            spt_launcher: Arc::new(SptLauncherManager::default()),
            is_shutting_down: Arc::new(AtomicBool::new(false)),
            last_maximized: Arc::new(AtomicBool::new(false)),
            minimize_to_tray_on_close: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
fn get_runtime_info() -> DesktopRuntimeInfo {
    let platform = if cfg!(windows) {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    };
    let cpu_count = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    DesktopRuntimeInfo {
        is_tauri: true,
        platform: platform.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        cpu_count,
    }
}

#[tauri::command]
async fn dialog_select_directory(
    app: AppHandle,
    default_path: Option<String>,
) -> Option<String> {
    let valid_default = default_path
        .filter(|p| !p.trim().is_empty() && !p.contains('\0') && p.len() <= 4096)
        .and_then(|p| {
            let pb = PathBuf::from(&p);
            if pb.exists() {
                Some(pb)
            } else {
                pb.parent().filter(|parent| parent.exists()).map(Path::to_path_buf)
            }
        });

    let picked = tokio::task::spawn_blocking(move || {
        let mut builder = app
            .dialog()
            .file()
            .set_title("Select Single Player Tarkov (SPT) Root Folder");
        if let Some(dir) = valid_default {
            builder = builder.set_directory(dir);
        }
        builder.blocking_pick_folder()
    })
    .await
    .ok()
    .flatten()?;

    let path_buf = picked.into_path().ok()?;
    let normalized = normalize_spt_root(&path_buf.to_string_lossy());
    Some(normalized.to_string_lossy().to_string())
}

#[tauri::command]
async fn spt_inspect_directory(params: InspectSptDirectoryParams) -> DesktopSptDirectoryInfo {
    let raw_dir = params
        .spt_directory
        .or(params.target_path)
        .unwrap_or_default();
    let pref_ver = params.preferred_spt_version;
    let pref_layout = params.preferred_server_mod_path;

    tokio::task::spawn_blocking(move || {
        inspect_spt_directory(&raw_dir, pref_ver.as_deref(), pref_layout.as_deref())
    })
    .await
    .unwrap_or_else(|_| inspect_spt_directory("", None, None))
}

#[tauri::command]
async fn forge_fetch_image_data_url(url: String) -> Option<String> {
    downloader::fetch_image_data_url(&url).await
}

fn is_bare_drive_root(path: &Path) -> bool {
    let s = path.to_string_lossy();
    let trimmed = s.trim_end_matches(['\\', '/']);
    trimmed.len() == 2 && trimmed.as_bytes()[1] == b':'
}

fn open_dir_native_fallback(path: &Path) -> bool {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .is_ok()
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .is_ok()
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .is_ok()
    }
}

fn reveal_item_native_fallback(path: &Path) -> bool {
    #[cfg(windows)]
    {
        let arg = format!("/select,{}", path.to_string_lossy());
        std::process::Command::new("explorer.exe")
            .arg(arg)
            .spawn()
            .is_ok()
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R"])
            .arg(path)
            .spawn()
            .is_ok()
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let target = path.parent().unwrap_or(path);
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .is_ok()
    }
}

#[tauri::command]
async fn shell_open_folder(app: AppHandle, target_path: String) -> bool {
    if target_path.trim().is_empty() || target_path.contains('\0') || target_path.len() > 4096 {
        return false;
    }

    let normalized_input = normalize_lexical_path(Path::new(target_path.trim()));
    let input_str = normalized_input.to_string_lossy().to_string();

    let mut candidates: Vec<PathBuf> = vec![
        normalized_input.clone(),
        PathBuf::from(format!("{input_str}.disabled")),
    ];
    if let Some(stripped) = input_str.strip_suffix(".disabled") {
        candidates.push(PathBuf::from(stripped));
    }

    let sep = std::path::MAIN_SEPARATOR_STR;
    let variants = [
        (
            format!("SPT_Runtime{sep}user{sep}mods"),
            format!("SPT{sep}user{sep}mods"),
        ),
        (
            format!("SPT_Runtime{sep}user{sep}mods"),
            format!("user{sep}mods"),
        ),
        (
            format!("SPT{sep}user{sep}mods"),
            format!("SPT_Runtime{sep}user{sep}mods"),
        ),
        (format!("SPT{sep}user{sep}mods"), format!("user{sep}mods")),
        (format!("user{sep}mods"), format!("SPT{sep}user{sep}mods")),
        (
            format!("user{sep}mods"),
            format!("SPT_Runtime{sep}user{sep}mods"),
        ),
    ];
    for (from_seg, to_seg) in &variants {
        if input_str.contains(from_seg.as_str()) {
            let alt = input_str.replace(from_seg.as_str(), to_seg.as_str());
            candidates.push(PathBuf::from(&alt));
            candidates.push(PathBuf::from(format!("{alt}.disabled")));
        }
    }

    let mut path_to_open = candidates.iter().find(|p| p.exists()).cloned();

    if path_to_open.is_none() {
        'outer: for base in &candidates {
            let mut cur = base.clone();
            for _ in 0..4 {
                let Some(parent) = cur.parent() else {
                    break;
                };
                if parent == cur || is_bare_drive_root(parent) {
                    break;
                }
                if parent.exists() {
                    path_to_open = Some(parent.to_path_buf());
                    break 'outer;
                }
                cur = parent.to_path_buf();
            }
        }
    }

    let Some(resolved) = path_to_open.filter(|p| p.exists()) else {
        return false;
    };

    if resolved.is_file() {
        return app
            .opener()
            .reveal_item_in_dir(&resolved)
            .is_ok()
            || reveal_item_native_fallback(&resolved);
    }

    let path_str = resolved.to_string_lossy().to_string();
    app.opener().open_path(path_str, None::<&str>).is_ok() || open_dir_native_fallback(&resolved)
}

#[tauri::command]
async fn shell_show_item_in_folder(app: AppHandle, target_path: String) -> bool {
    if target_path.trim().is_empty() || target_path.contains('\0') || target_path.len() > 4096 {
        return false;
    }
    let resolved = normalize_lexical_path(Path::new(target_path.trim()));
    if !resolved.exists() {
        return false;
    }
    app.opener().reveal_item_in_dir(&resolved).is_ok() || reveal_item_native_fallback(&resolved)
}

#[tauri::command]
async fn shell_open_external(app: AppHandle, url: String) -> bool {
    if !is_allowed_external_url(&url) {
        return false;
    }
    app.opener().open_url(url.trim(), None::<&str>).is_ok()
}

#[tauri::command]
async fn mod_install(
    app: AppHandle,
    state: State<'_, AppState>,
    params: DesktopInstallModParams,
) -> Result<DesktopInstallModResult, String> {
    let queue_id = params.queue_id.clone();
    let token = CancellationToken::new();

    {
        let mut guard = state.active_installs.lock().await;
        guard.insert(queue_id.clone(), token.clone());
    }

    let app_for_progress = app.clone();
    let result = mod_manager::install_mod(params, token, move |progress| {
        let _ = app_for_progress.emit("mod:install-progress", progress);
    })
    .await;

    {
        let mut guard = state.active_installs.lock().await;
        guard.remove(&queue_id);
    }

    Ok(result)
}

#[tauri::command]
async fn mod_cancel_install(
    state: State<'_, AppState>,
    queue_id: String,
) -> Result<CancelInstallResult, String> {
    let mut guard = state.active_installs.lock().await;
    if let Some(token) = guard.remove(&queue_id) {
        token.cancel();
        return Ok(CancelInstallResult {
            success: true,
            cancelled: true,
        });
    }
    Ok(CancelInstallResult {
        success: true,
        cancelled: false,
    })
}

#[tauri::command]
async fn mod_uninstall(params: DesktopUninstallModParams) -> DesktopUninstallResult {
    tokio::task::spawn_blocking(move || mod_manager::uninstall_mod(&params))
        .await
        .unwrap_or_else(|e| DesktopUninstallResult {
            success: false,
            deleted_count: 0,
            deleted_paths: Vec::new(),
            skipped_protected: Vec::new(),
            failed_removals: Vec::new(),
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn mod_uninstall_all(params: SptDirectoryParam) -> DesktopUninstallResult {
    let dir = params.spt_directory.unwrap_or_default();
    tokio::task::spawn_blocking(move || mod_manager::uninstall_all_mods(&dir))
        .await
        .unwrap_or_else(|e| DesktopUninstallResult {
            success: false,
            deleted_count: 0,
            deleted_paths: Vec::new(),
            skipped_protected: Vec::new(),
            failed_removals: Vec::new(),
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn mod_toggle_disable(params: DesktopToggleDisableParams) -> DesktopToggleDisableResult {
    tokio::task::spawn_blocking(move || mod_manager::toggle_mod_disable(&params))
        .await
        .unwrap_or_else(|e| DesktopToggleDisableResult {
            success: false,
            server_path: None,
            client_path: None,
            client_paths: Vec::new(),
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn mod_scan_installed(params: ScanInstalledModsParams) -> Vec<ScannedInstalledMod> {
    tokio::task::spawn_blocking(move || mod_manager::scan_installed_mods(&params))
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn mod_save_config(params: SaveModConfigParams) -> SaveModConfigResult {
    tokio::task::spawn_blocking(move || mod_manager::save_mod_config_file(&params))
        .await
        .unwrap_or_else(|e| SaveModConfigResult {
            success: false,
            saved_path: None,
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn profile_relink_vfs(params: RelinkVfsProfileParams) -> DesktopVfsRelinkResult {
    tokio::task::spawn_blocking(move || mod_manager::relink_vfs_profile(&params))
        .await
        .unwrap_or_else(|e| DesktopVfsRelinkResult {
            success: false,
            switched_count: 0,
            duration_ms: 0,
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn profile_scan_player_saves(params: SptDirectoryParam) -> Vec<SptPlayerProfile> {
    let dir = params.spt_directory.unwrap_or_default();
    tokio::task::spawn_blocking(move || mod_manager::scan_spt_player_profiles(&dir))
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn mod_clear_temp(params: Option<SptDirectoryParam>) -> DesktopClearTempResult {
    let dir = params.and_then(|p| p.spt_directory);
    tokio::task::spawn_blocking(move || mod_manager::clear_temp_directories(dir.as_deref()))
        .await
        .unwrap_or_else(|e| DesktopClearTempResult {
            success: false,
            reclaimed_bytes: 0,
            deleted_count: 0,
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn spt_launch(
    app: AppHandle,
    state: State<'_, AppState>,
    params: LaunchSptParams,
) -> Result<LaunchSptResult, String> {
    Ok(state
        .spt_launcher
        .launch_sequence(app, params.spt_directory, params.spt_version)
        .await)
}

#[tauri::command]
async fn spt_stop(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.spt_launcher.stop_server(Some(&app), 5000).await)
}

#[tauri::command]
async fn spt_status(state: State<'_, AppState>) -> Result<DesktopSptStatusResult, String> {
    Ok(state.spt_launcher.status().await)
}

#[tauri::command]
async fn app_set_custom_emblem(app: AppHandle, data_url: String) -> bool {
    if !data_url.starts_with("data:image/") || data_url.len() > MAX_CUSTOM_ICON_BYTES {
        return false;
    }
    let Some((_, b64)) = data_url.split_once("base64,") else {
        return false;
    };
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64.trim()) else {
        return false;
    };
    apply_window_icon_bytes(&app, &bytes)
}

#[tauri::command]
async fn branding_update_icon(app: AppHandle, buffer: Vec<u8>) -> bool {
    if buffer.is_empty() || buffer.len() > MAX_CUSTOM_ICON_BYTES {
        return false;
    }
    apply_window_icon_bytes(&app, &buffer)
}

#[tauri::command]
async fn app_reset_custom_emblem(app: AppHandle) -> bool {
    let Some(window) = app.get_webview_window("main") else {
        return false;
    };
    if let Some(default_icon) = app.default_window_icon() {
        return window.set_icon(default_icon.clone()).is_ok();
    }
    false
}

fn apply_window_icon_bytes(app: &AppHandle, bytes: &[u8]) -> bool {
    let Some(window) = app.get_webview_window("main") else {
        return false;
    };
    let Ok(img) = tauri::image::Image::from_bytes(bytes) else {
        return false;
    };
    window.set_icon(img).is_ok()
}

#[tauri::command]
async fn window_minimize(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .map(|w| w.minimize().is_ok())
        .unwrap_or(false)
}

#[tauri::command]
async fn window_maximize(app: AppHandle) -> bool {
    let Some(win) = app.get_webview_window("main") else {
        return false;
    };
    let is_max = win.is_maximized().unwrap_or(false);
    if is_max {
        let _ = win.unmaximize();
        false
    } else {
        let _ = win.maximize();
        true
    }
}

#[tauri::command]
async fn window_is_maximized(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false)
}

async fn graceful_shutdown_and_exit(app: AppHandle, state: Arc<SptLauncherManager>, flag: Arc<AtomicBool>) {
    if flag.swap(true, Ordering::SeqCst) {
        return;
    }

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }

    // Always gracefully stop SPT Server so PMC profile JSON saves flush to disk
    let status = state.status().await;
    if status.is_running {
        let _ = tokio::time::timeout(
            std::time::Duration::from_millis(4500),
            state.stop_server(None, 4000),
        )
        .await;
    }

    app.exit(0);
}

#[tauri::command]
fn window_set_minimize_to_tray(state: State<'_, AppState>, enabled: bool) -> bool {
    state
        .minimize_to_tray_on_close
        .store(enabled, Ordering::SeqCst);
    enabled
}

#[tauri::command]
async fn window_close(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    if state.minimize_to_tray_on_close.load(Ordering::SeqCst)
        && !state.is_shutting_down.load(Ordering::SeqCst)
    {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.hide();
        }
        return Ok(true);
    }
    let launcher = Arc::clone(&state.spt_launcher);
    let flag = Arc::clone(&state.is_shutting_down);
    tauri::async_runtime::spawn(async move {
        graceful_shutdown_and_exit(app, launcher, flag).await;
    });
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    std::panic::set_hook(Box::new(|info| {
        log_fatal_error("RUST_PANIC", &info.to_string());
    }));

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            if let Some(tray) = app.tray_by_id("blacksite-tray") {
                let show_item = MenuItem::with_id(app, "tray-show", "Show Blacksite", true, None::<&str>)?;
                let hide_item = MenuItem::with_id(app, "tray-hide", "Hide to Tray", true, None::<&str>)?;
                let sep1 = PredefinedMenuItem::separator(app)?;
                let launch_item = MenuItem::with_id(app, "tray-launch-spt", "Launch SPT", true, None::<&str>)?;
                let stop_item = MenuItem::with_id(app, "tray-stop-spt", "Stop SPT Server", true, None::<&str>)?;
                let sep2 = PredefinedMenuItem::separator(app)?;
                let quit_item = MenuItem::with_id(app, "tray-quit", "Quit Blacksite", true, None::<&str>)?;

                let menu = Menu::with_items(
                    app,
                    &[&show_item, &hide_item, &sep1, &launch_item, &stop_item, &sep2, &quit_item],
                )?;
                tray.set_menu(Some(menu))?;

                let app_for_menu = app.handle().clone();
                tray.on_menu_event(move |app_handle, event| match event.id.as_ref() {
                    "tray-show" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "tray-hide" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.hide();
                        }
                    }
                    "tray-launch-spt" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                        let _ = app_handle.emit("desktop:tray-launch-spt", true);
                    }
                    "tray-stop-spt" => {
                        let state = app_handle.state::<AppState>();
                        let launcher = Arc::clone(&state.spt_launcher);
                        let handle = app_for_menu.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = launcher.stop_server(Some(&handle), 5000).await;
                        });
                    }
                    "tray-quit" => {
                        let state = app_handle.state::<AppState>();
                        let launcher = Arc::clone(&state.spt_launcher);
                        let flag = Arc::clone(&state.is_shutting_down);
                        let handle = app_handle.clone();
                        tauri::async_runtime::spawn(async move {
                            graceful_shutdown_and_exit(handle, launcher, flag).await;
                        });
                    }
                    _ => {}
                });

                tray.on_tray_icon_event(|tray_icon, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(win) = tray_icon.app_handle().get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.unminimize();
                                let _ = win.set_focus();
                            }
                        }
                    }
                });
            }

            if let Some(window) = app.get_webview_window("main") {
                let app_handle = app.handle().clone();
                let win_clone = window.clone();
                window.on_window_event(move |event| match event {
                    WindowEvent::Resized(_) => {
                        let state = app_handle.state::<AppState>();
                        let is_max = win_clone.is_maximized().unwrap_or(false);
                        let prev = state.last_maximized.swap(is_max, Ordering::SeqCst);
                        if prev != is_max {
                            let _ = app_handle.emit("window:maximized-change", is_max);
                        }
                    }
                    WindowEvent::DragDrop(drag_event) => match drag_event {
                        DragDropEvent::Enter { .. } => {
                            let _ = app_handle.emit("desktop:file-drag-state", true);
                        }
                        DragDropEvent::Leave => {
                            let _ = app_handle.emit("desktop:file-drag-state", false);
                        }
                        DragDropEvent::Drop { paths, .. } => {
                            let _ = app_handle.emit("desktop:file-drag-state", false);
                            let safe_paths: Vec<String> = paths
                                .iter()
                                .filter_map(|p| {
                                    let s = p.to_string_lossy().trim().to_string();
                                    if s.is_empty() || s.contains('\0') || s.len() > 4096 {
                                        None
                                    } else {
                                        Some(s)
                                    }
                                })
                                .collect();
                            if !safe_paths.is_empty() {
                                let _ = app_handle.emit(
                                    "desktop:file-drop",
                                    serde_json::json!({ "paths": safe_paths }),
                                );
                            }
                        }
                        _ => {}
                    },
                    WindowEvent::CloseRequested { api, .. } => {
                        let state = app_handle.state::<AppState>();
                        if !state.is_shutting_down.load(Ordering::SeqCst) {
                            api.prevent_close();
                            if state.minimize_to_tray_on_close.load(Ordering::SeqCst) {
                                let _ = win_clone.hide();
                            } else {
                                let app_for_exit = app_handle.clone();
                                let launcher = Arc::clone(&state.spt_launcher);
                                let flag = Arc::clone(&state.is_shutting_down);
                                tauri::async_runtime::spawn(async move {
                                    graceful_shutdown_and_exit(app_for_exit, launcher, flag).await;
                                });
                            }
                        }
                    }
                    _ => {}
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            dialog_select_directory,
            spt_inspect_directory,
            forge_fetch_image_data_url,
            shell_open_folder,
            shell_show_item_in_folder,
            shell_open_external,
            mod_install,
            mod_cancel_install,
            mod_uninstall,
            mod_uninstall_all,
            mod_toggle_disable,
            mod_scan_installed,
            mod_save_config,
            profile_relink_vfs,
            profile_scan_player_saves,
            mod_clear_temp,
            spt_launch,
            spt_stop,
            spt_status,
            app_set_custom_emblem,
            branding_update_icon,
            app_reset_custom_emblem,
            window_minimize,
            window_maximize,
            window_is_maximized,
            window_set_minimize_to_tray,
            window_close,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Blacksite Mod Manager Tauri application");
}
