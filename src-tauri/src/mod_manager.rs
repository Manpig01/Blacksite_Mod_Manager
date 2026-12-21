use crate::archive::extract_archive;
use crate::downloader::stream_download_to_file;
use crate::security::{
    assert_safe_spt_target, is_mutable_config_file, is_protected_core_item,
    should_deep_merge_config_on_update, ResourceLimits,
};
use crate::spt_layout::{inspect_spt_directory, normalize_spt_root, strip_jsonc_comments};
use crate::types::{
    DesktopClearTempResult, DesktopInstallModParams, DesktopInstallModResult,
    DesktopInstallProgressEvent, DesktopToggleDisableParams, DesktopToggleDisableResult,
    DesktopUninstallModParams, DesktopUninstallResult, DesktopVfsRelinkResult, FailedRemoval,
    ModConfigFile, RelinkVfsProfileParams, SaveModConfigParams, SaveModConfigResult,
    ScanInstalledModsParams, ScannedInstalledMod, SptPlayerProfile,
};
use base64::Engine;
use chrono::Utc;
use once_cell::sync::Lazy;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio_util::sync::CancellationToken;
use walkdir::WalkDir;

static GUID_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b((?:com|net|org|me|xyz|dev|io|spt|eft|drakia|sain|fika)\.[a-zA-Z0-9_.-]{3,60})\b").expect("valid guid regex"));
static VERSION_SUFFIX_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"[-_.]v?\d+\.\d+(?:\.\d+)*.*$").expect("valid version suffix regex"));
static SEMVER_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b(\d+\.\d+\.\d+)\b").expect("valid semver regex"));

fn rel_slash(root: &Path, full: &Path) -> String {
    full.strip_prefix(root)
        .unwrap_or(full)
        .to_string_lossy()
        .replace('\\', "/")
}

fn sanitize_mod_id(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "mod".to_string()
    } else {
        cleaned
    }
}

fn deep_merge_json(base: &Value, existing_user: &Value) -> Value {
    match (base, existing_user) {
        (Value::Object(base_map), Value::Object(user_map)) => {
            let mut merged = base_map.clone();
            for (k, v_user) in user_map {
                if let Some(v_base) = merged.get(k) {
                    merged.insert(k.clone(), deep_merge_json(v_base, v_user));
                } else {
                    merged.insert(k.clone(), v_user.clone());
                }
            }
            Value::Object(merged)
        }
        (_, user_val) => user_val.clone(),
    }
}

/// Deploys a file from `.blacksite_library` depot into SPT target:
/// - Mutable config files are ALWAYS copied (and JSON deep-merged if an existing user config is present)
///   so user edits never corrupt `.blacksite_library`.
/// - Immutable binaries/assets use zero-copy NTFS/POSIX hardlinks with copy fallback.
fn deploy_file_vfs(depot_file: &Path, target_file: &Path, spt_root: &Path) -> Result<(), String> {
    assert_safe_spt_target(target_file, spt_root).map_err(|e| e.to_string())?;

    if let Some(parent) = target_file.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating target parent: {e}"))?;
    }

    if is_mutable_config_file(target_file) {
        if target_file.exists() && should_deep_merge_config_on_update(target_file) {
            if let (Ok(new_raw), Ok(old_raw)) = (
                fs::read_to_string(depot_file),
                fs::read_to_string(target_file),
            ) {
                if let (Ok(new_json), Ok(old_json)) = (
                    serde_json::from_str::<Value>(&strip_jsonc_comments(&new_raw)),
                    serde_json::from_str::<Value>(&strip_jsonc_comments(&old_raw)),
                ) {
                    let merged = deep_merge_json(&new_json, &old_json);
                    if let Ok(pretty) = serde_json::to_string_pretty(&merged) {
                        let _ = fs::remove_file(target_file);
                        fs::write(target_file, pretty)
                            .map_err(|e| format!("Failed writing merged config: {e}"))?;
                        return Ok(());
                    }
                }
            }
        }
        if target_file.exists() {
            let _ = fs::remove_file(target_file);
        }
        fs::copy(depot_file, target_file).map_err(|e| format!("Failed copying config file: {e}"))?;
        return Ok(());
    }

    if target_file.exists() {
        let _ = fs::remove_file(target_file);
    }
    if fs::hard_link(depot_file, target_file).is_err() {
        fs::copy(depot_file, target_file).map_err(|e| format!("Failed deploying binary file: {e}"))?;
    }
    Ok(())
}

fn deploy_tree_vfs(
    src_dir: &Path,
    depot_dest: &Path,
    target_dest: &Path,
    spt_root: &Path,
) -> Result<(), String> {
    if src_dir.is_file() {
        if let Some(p) = depot_dest.parent() {
            fs::create_dir_all(p).map_err(|e| format!("Failed creating depot dir: {e}"))?;
        }
        fs::copy(src_dir, depot_dest).map_err(|e| format!("Failed storing depot file: {e}"))?;
        return deploy_file_vfs(depot_dest, target_dest, spt_root);
    }

    for entry in WalkDir::new(src_dir).follow_links(false).into_iter().flatten() {
        let src_path = entry.path();
        let Ok(rel) = src_path.strip_prefix(src_dir) else {
            continue;
        };
        if rel.as_os_str().is_empty() {
            continue;
        }
        let depot_item = depot_dest.join(rel);
        let target_item = target_dest.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&depot_item).map_err(|e| format!("Failed creating depot subdir: {e}"))?;
            assert_safe_spt_target(&target_item, spt_root).map_err(|e| e.to_string())?;
            fs::create_dir_all(&target_item).map_err(|e| format!("Failed creating target subdir: {e}"))?;
        } else if entry.file_type().is_file() {
            if let Some(p) = depot_item.parent() {
                fs::create_dir_all(p).map_err(|e| format!("Failed creating depot parent: {e}"))?;
            }
            fs::copy(src_path, &depot_item).map_err(|e| format!("Failed copying to depot: {e}"))?;
            deploy_file_vfs(&depot_item, &target_item, spt_root)?;
        }
    }
    Ok(())
}

fn unwrap_single_root_dir(dir: &Path) -> PathBuf {
    let mut current = dir.to_path_buf();
    for _ in 0..3 {
        let Ok(rd) = fs::read_dir(&current) else {
            break;
        };
        let entries: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                !name.eq_ignore_ascii_case("__MACOSX") && !name.eq_ignore_ascii_case(".DS_Store")
            })
            .collect();
        if entries.len() == 1 && entries[0].is_dir() {
            let name = entries[0]
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if matches!(name.as_str(), "bepinex" | "user" | "spt" | "spt_runtime") {
                break;
            }
            // Don't unwrap if this folder itself is a direct server mod (has package.json)
            if entries[0].join("package.json").is_file() {
                break;
            }
            current = entries[0].clone();
        } else {
            break;
        }
    }
    current
}

#[derive(Debug, Clone)]
pub struct RouteResult {
    pub kind: String,
    pub server_path: Option<String>,
    pub client_path: Option<String>,
    pub client_paths: Vec<String>,
}

/// Routes an extracted staging folder into the detected SPT layout using `.blacksite_library` VFS hardlinks.
pub fn route_extracted_mod_to_spt(
    staging_dir: &Path,
    spt_root: &Path,
    mod_name: &str,
    version: &str,
    server_mod_rel_path: &str,
) -> Result<RouteResult, String> {
    let payload_root = unwrap_single_root_dir(staging_dir);
    let clean_mod_id = sanitize_mod_id(mod_name);
    let clean_ver = sanitize_mod_id(if version.is_empty() { "1.0.0" } else { version });
    let depot_root = spt_root
        .join(".blacksite_library")
        .join(format!("{clean_mod_id}_{clean_ver}"));
    if depot_root.exists() {
        let _ = fs::remove_dir_all(&depot_root);
    }
    fs::create_dir_all(&depot_root).map_err(|e| format!("Failed creating VFS depot: {e}"))?;

    let active_server_mods_abs = spt_root.join(server_mod_rel_path);
    let mut server_path: Option<String> = None;
    let mut client_paths: Vec<String> = Vec::new();

    // 1. Check for standard SPT server mod directories inside archive
    let server_source_candidates = [
        payload_root.join("SPT_Runtime/user/mods"),
        payload_root.join("SPT/user/mods"),
        payload_root.join("user/mods"),
    ];
    for src_mods_dir in &server_source_candidates {
        if src_mods_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(src_mods_dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !p.is_dir() {
                        continue;
                    }
                    let folder_name = entry.file_name().to_string_lossy().to_string();
                    if is_protected_core_item(&folder_name) {
                        continue;
                    }
                    let target_dir = active_server_mods_abs.join(&folder_name);
                    let depot_dir = depot_root.join("server").join(&folder_name);
                    deploy_tree_vfs(&p, &depot_dir, &target_dir, spt_root)?;
                    if server_path.is_none() {
                        server_path = Some(rel_slash(spt_root, &target_dir));
                    }
                }
            }
        }
    }

    // 2. Check for standard BepInEx folders inside archive
    let bepinex_subdirs = [
        ("BepInEx/plugins", "BepInEx/plugins"),
        ("BepInEx/patchers", "BepInEx/patchers"),
        ("BepInEx/config", "BepInEx/config"),
    ];
    for (src_rel, dst_rel) in &bepinex_subdirs {
        let src_dir = payload_root.join(src_rel);
        if src_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&src_dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    let name = entry.file_name().to_string_lossy().to_string();
                    if is_protected_core_item(&name) {
                        continue;
                    }
                    let target_item = spt_root.join(dst_rel).join(&name);
                    let depot_item = depot_root.join(dst_rel).join(&name);
                    deploy_tree_vfs(&p, &depot_item, &target_item, spt_root)?;
                    if *dst_rel != "BepInEx/config" {
                        let rel = rel_slash(spt_root, &target_item);
                        if !client_paths.contains(&rel) {
                            client_paths.push(rel);
                        }
                    }
                }
            }
        }
    }

    // 3. Fallback: Direct server mod or direct client plugin archive without BepInEx/user wrapper
    if server_path.is_none() && client_paths.is_empty() {
        let has_direct_pkg = payload_root.join("package.json").is_file();
        let has_single_pkg_child = fs::read_dir(&payload_root)
            .ok()
            .and_then(|rd| {
                let dirs: Vec<PathBuf> = rd
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| p.is_dir() && p.join("package.json").is_file())
                    .collect();
                if dirs.len() == 1 {
                    Some(dirs[0].clone())
                } else {
                    None
                }
            });

        if has_direct_pkg {
            let folder_name = sanitize_mod_id(mod_name);
            let target_dir = active_server_mods_abs.join(&folder_name);
            let depot_dir = depot_root.join("server").join(&folder_name);
            deploy_tree_vfs(&payload_root, &depot_dir, &target_dir, spt_root)?;
            server_path = Some(rel_slash(spt_root, &target_dir));
        } else if let Some(child_mod_dir) = has_single_pkg_child {
            let folder_name = child_mod_dir
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| sanitize_mod_id(mod_name));
            let target_dir = active_server_mods_abs.join(&folder_name);
            let depot_dir = depot_root.join("server").join(&folder_name);
            deploy_tree_vfs(&child_mod_dir, &depot_dir, &target_dir, spt_root)?;
            server_path = Some(rel_slash(spt_root, &target_dir));
        } else {
            // Check for DLLs -> route to BepInEx/plugins
            let mut root_dlls = Vec::new();
            if let Ok(rd) = fs::read_dir(&payload_root) {
                for entry in rd.flatten() {
                    let p = entry.path();
                    if p.is_file()
                        && p.extension()
                            .and_then(|e| e.to_str())
                            .map(|s| s.eq_ignore_ascii_case("dll"))
                            .unwrap_or(false)
                    {
                        root_dlls.push(p);
                    }
                }
            }

            if !root_dlls.is_empty() {
                for dll in root_dlls {
                    let name = dll.file_name().unwrap().to_string_lossy().to_string();
                    if is_protected_core_item(&name) {
                        continue;
                    }
                    let target_dll = spt_root.join("BepInEx/plugins").join(&name);
                    let depot_dll = depot_root.join("BepInEx/plugins").join(&name);
                    deploy_tree_vfs(&dll, &depot_dll, &target_dll, spt_root)?;
                    client_paths.push(rel_slash(spt_root, &target_dll));
                }
            } else {
                // Route entire folder as a plugin subfolder in BepInEx/plugins/<modName>
                let folder_name = sanitize_mod_id(mod_name);
                let target_dir = spt_root.join("BepInEx/plugins").join(&folder_name);
                let depot_dir = depot_root.join("BepInEx/plugins").join(&folder_name);
                deploy_tree_vfs(&payload_root, &depot_dir, &target_dir, spt_root)?;
                client_paths.push(rel_slash(spt_root, &target_dir));
            }
        }
    }

    let kind = match (server_path.is_some(), !client_paths.is_empty()) {
        (true, true) => "Both",
        (true, false) => "Server",
        _ => "Client",
    }
    .to_string();

    let client_path = client_paths.first().cloned();

    Ok(RouteResult {
        kind,
        server_path,
        client_path,
        client_paths,
    })
}

/// Full end-to-end mod installation pipeline (download/base64/local file -> fail-closed extract -> VFS route).
pub async fn install_mod<F>(
    params: DesktopInstallModParams,
    cancel_token: CancellationToken,
    mut on_progress: F,
) -> DesktopInstallModResult
where
    F: FnMut(DesktopInstallProgressEvent) + Send + 'static,
{
    let spt_root = normalize_spt_root(&params.spt_directory);
    if spt_root.as_os_str().is_empty() || !spt_root.exists() {
        return DesktopInstallModResult {
            success: false,
            error: Some(format!("SPT directory does not exist: \"{}\"", params.spt_directory)),
            error_code: Some("ERR_INVALID_SPT_DIR".into()),
            status_code: Some(400),
            can_manual_extract: Some(false),
            archive_path: None,
            format: None,
            destination_dir: None,
            archive_size_mb: None,
            kind: None,
            server_path: None,
            client_path: None,
            client_paths: None,
        };
    }

    let limits = ResourceLimits::from_env();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let staging_base = spt_root
        .join(".blacksite_staging")
        .join(format!("inst-{}-{ts}", sanitize_mod_id(&params.queue_id)));
    let extract_dir = staging_base.join("extracted");

    if let Err(e) = fs::create_dir_all(&staging_base) {
        return DesktopInstallModResult {
            success: false,
            error: Some(format!("Failed creating staging directory: {e}")),
            error_code: Some("ERR_FS_WRITE".into()),
            status_code: Some(500),
            can_manual_extract: Some(false),
            archive_path: None,
            format: None,
            destination_dir: None,
            archive_size_mb: None,
            kind: None,
            server_path: None,
            client_path: None,
            client_paths: None,
        };
    }

    let archive_file_name = params
        .archive_file_name
        .clone()
        .unwrap_or_else(|| format!("{}.zip", sanitize_mod_id(&params.mod_name)));
    let archive_path: PathBuf;

    if let Some(ref local_path) = params.archive_file_path {
        let p = PathBuf::from(local_path);
        if !p.is_file() {
            let _ = fs::remove_dir_all(&staging_base);
            return DesktopInstallModResult {
                success: false,
                error: Some(format!("Local archive file does not exist: {local_path}")),
                error_code: Some("ERR_NOT_FOUND_404".into()),
                status_code: Some(404),
                can_manual_extract: Some(false),
                archive_path: None,
                format: None,
                destination_dir: None,
                archive_size_mb: None,
                kind: None,
                server_path: None,
                client_path: None,
                client_paths: None,
            };
        }
        archive_path = p;
    } else if let Some(ref b64) = params.archive_base64 {
        let target = staging_base.join(&archive_file_name);
        let decoded = match base64::engine::general_purpose::STANDARD.decode(b64.trim()) {
            Ok(bytes) => bytes,
            Err(e) => {
                let _ = fs::remove_dir_all(&staging_base);
                return DesktopInstallModResult {
                    success: false,
                    error: Some(format!("Invalid base64 archive payload: {e}")),
                    error_code: Some("ERR_INVALID_ARCHIVE".into()),
                    status_code: Some(400),
                    can_manual_extract: Some(false),
                    archive_path: None,
                    format: None,
                    destination_dir: None,
                    archive_size_mb: None,
                    kind: None,
                    server_path: None,
                    client_path: None,
                    client_paths: None,
                };
            }
        };
        if let Err(e) = fs::write(&target, decoded) {
            let _ = fs::remove_dir_all(&staging_base);
            return DesktopInstallModResult {
                success: false,
                error: Some(format!("Failed writing archive payload to staging: {e}")),
                error_code: Some("ERR_FS_WRITE".into()),
                status_code: Some(500),
                can_manual_extract: Some(false),
                archive_path: None,
                format: None,
                destination_dir: None,
                archive_size_mb: None,
                kind: None,
                server_path: None,
                client_path: None,
                client_paths: None,
            };
        }
        archive_path = target;
    } else if let Some(ref url) = params.download_url {
        let target = staging_base.join(&archive_file_name);
        let queue_id = params.queue_id.clone();
        let mod_name = params.mod_name.clone();
        let dl_res = stream_download_to_file(
            url,
            &target,
            &limits,
            false,
            cancel_token.clone(),
            |prog| {
                on_progress(DesktopInstallProgressEvent {
                    queue_id: queue_id.clone(),
                    mod_name: Some(mod_name.clone()),
                    stage: Some("downloading".into()),
                    percent: Some(prog.percent),
                    bytes_received: Some(prog.bytes_received),
                    total_bytes: Some(prog.total_bytes),
                    download_speed: Some(prog.speed_label),
                });
            },
        )
        .await;

        if let Err(err) = dl_res {
            let _ = fs::remove_dir_all(&staging_base);
            return DesktopInstallModResult {
                success: false,
                error: Some(err.message),
                error_code: Some(err.code),
                status_code: err.status_code.or(Some(500)),
                can_manual_extract: Some(false),
                archive_path: None,
                format: None,
                destination_dir: None,
                archive_size_mb: None,
                kind: None,
                server_path: None,
                client_path: None,
                client_paths: None,
            };
        }
        archive_path = target;
    } else {
        let _ = fs::remove_dir_all(&staging_base);
        return DesktopInstallModResult {
            success: false,
            error: Some("No downloadUrl, archiveFilePath, or archiveBase64 provided.".into()),
            error_code: Some("ERR_MISSING_SOURCE".into()),
            status_code: Some(400),
            can_manual_extract: Some(false),
            archive_path: None,
            format: None,
            destination_dir: None,
            archive_size_mb: None,
            kind: None,
            server_path: None,
            client_path: None,
            client_paths: None,
        };
    }

    if cancel_token.is_cancelled() {
        let _ = fs::remove_dir_all(&staging_base);
        return DesktopInstallModResult {
            success: false,
            error: Some("Installation cancelled by user.".into()),
            error_code: Some("ERR_DOWNLOAD_ABORTED".into()),
            status_code: Some(499),
            can_manual_extract: Some(false),
            archive_path: None,
            format: None,
            destination_dir: None,
            archive_size_mb: None,
            kind: None,
            server_path: None,
            client_path: None,
            client_paths: None,
        };
    }

    let perf_mode = params
        .performance_mode
        .clone()
        .unwrap_or_else(|| "balanced".into());
    let queue_id = params.queue_id;
    let mod_name = params.mod_name;
    let mod_version = params.version.unwrap_or_else(|| "1.0.0".into());
    let spt_version = params.spt_version;
    let preferred_server_mod_path = params.preferred_server_mod_path;

    let result = tokio::task::spawn_blocking(move || {
        let queue_id_prog = queue_id.clone();
        let mod_name_prog = mod_name.clone();
        let extract_res = extract_archive(
            &archive_path,
            &extract_dir,
            &perf_mode,
            &limits,
            |pct, msg| {
                on_progress(DesktopInstallProgressEvent {
                    queue_id: queue_id_prog.clone(),
                    mod_name: Some(mod_name_prog.clone()),
                    stage: Some("extracting".into()),
                    percent: Some(pct),
                    bytes_received: None,
                    total_bytes: None,
                    download_speed: Some(msg.to_string()),
                });
            },
        );

        if let Err(err) = extract_res {
            let size_mb = fs::metadata(&archive_path)
                .map(|m| format!("{:.1}", m.len() as f64 / (1024.0 * 1024.0)))
                .ok();
            let keep_for_manual = err.can_manual_extract
                && err.code != "ERR_UNSAFE_ARCHIVE"
                && err.code != "ERR_ARCHIVE_LIMIT_EXCEEDED";
            if !keep_for_manual {
                let _ = fs::remove_dir_all(&staging_base);
            }
            return DesktopInstallModResult {
                success: false,
                error: Some(err.message),
                error_code: Some(err.code),
                status_code: Some(500),
                can_manual_extract: Some(keep_for_manual),
                archive_path: if keep_for_manual {
                    Some(archive_path.to_string_lossy().to_string())
                } else {
                    None
                },
                format: err.format,
                destination_dir: if keep_for_manual {
                    Some(spt_root.to_string_lossy().to_string())
                } else {
                    None
                },
                archive_size_mb: size_mb,
                kind: None,
                server_path: None,
                client_path: None,
                client_paths: None,
            };
        }

        on_progress(DesktopInstallProgressEvent {
            queue_id: queue_id.clone(),
            mod_name: Some(mod_name.clone()),
            stage: Some("routing".into()),
            percent: Some(90),
            bytes_received: None,
            total_bytes: None,
            download_speed: Some("Deploying files via VFS hardlinks...".into()),
        });

        let layout = inspect_spt_directory(
            &spt_root.to_string_lossy(),
            Some(&spt_version),
            preferred_server_mod_path.as_deref(),
        );

        let route_res = route_extracted_mod_to_spt(
            &extract_dir,
            &spt_root,
            &mod_name,
            &mod_version,
            &layout.server_mod_path,
        );

        let _ = fs::remove_dir_all(&staging_base);

        match route_res {
            Ok(routed) => {
                on_progress(DesktopInstallProgressEvent {
                    queue_id,
                    mod_name: Some(mod_name),
                    stage: Some("installed".into()),
                    percent: Some(100),
                    bytes_received: None,
                    total_bytes: None,
                    download_speed: Some("Installed".into()),
                });
                DesktopInstallModResult {
                    success: true,
                    error: None,
                    error_code: None,
                    status_code: Some(200),
                    can_manual_extract: Some(false),
                    archive_path: None,
                    format: None,
                    destination_dir: None,
                    archive_size_mb: None,
                    kind: Some(routed.kind),
                    server_path: routed.server_path,
                    client_path: routed.client_path,
                    client_paths: Some(routed.client_paths),
                }
            }
            Err(err) => DesktopInstallModResult {
                success: false,
                error: Some(err),
                error_code: Some("ERR_ROUTING_FAILED".into()),
                status_code: Some(500),
                can_manual_extract: Some(false),
                archive_path: None,
                format: None,
                destination_dir: None,
                archive_size_mb: None,
                kind: None,
                server_path: None,
                client_path: None,
                client_paths: None,
            },
        }
    })
    .await;

    result.unwrap_or_else(|e| DesktopInstallModResult {
        success: false,
        error: Some(format!("Installation worker panicked: {e}")),
        error_code: Some("ERR_WORKER_PANIC".into()),
        status_code: Some(500),
        can_manual_extract: Some(false),
        archive_path: None,
        format: None,
        destination_dir: None,
        archive_size_mb: None,
        kind: None,
        server_path: None,
        client_path: None,
        client_paths: None,
    })
}

fn remove_path_recursive(target: &Path) -> std::io::Result<()> {
    let meta = fs::symlink_metadata(target)?;
    if meta.is_dir() {
        fs::remove_dir_all(target)
    } else {
        fs::remove_file(target)
    }
}

pub fn uninstall_mod(params: &DesktopUninstallModParams) -> DesktopUninstallResult {
    let normalized_root = normalize_spt_root(&params.spt_directory);
    if normalized_root.as_os_str().is_empty() || !normalized_root.exists() {
        return DesktopUninstallResult {
            success: false,
            deleted_count: 0,
            deleted_paths: Vec::new(),
            skipped_protected: Vec::new(),
            failed_removals: Vec::new(),
            error: Some("SPT Directory not set or does not exist".into()),
        };
    }

    let mut deleted_paths = Vec::new();
    let mut skipped_protected = Vec::new();
    let mut failed_removals = Vec::new();

    let mut delete_target = |rel_or_abs: &str| {
        if rel_or_abs.trim().is_empty() {
            return;
        }
        let full = if Path::new(rel_or_abs).is_absolute() {
            PathBuf::from(rel_or_abs)
        } else {
            normalized_root.join(rel_or_abs)
        };
        let rel_label = rel_slash(&normalized_root, &full);

        if assert_safe_spt_target(&full, &normalized_root).is_err() {
            skipped_protected.push(rel_label);
            return;
        }

        let base = full
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .trim_end_matches(".disabled");
        if is_protected_core_item(base) || is_protected_core_item(&rel_label) {
            skipped_protected.push(rel_label);
            return;
        }

        let full_str = full.to_string_lossy().to_string();
        let alt = if let Some(stripped) = full_str.strip_suffix(".disabled") {
            PathBuf::from(stripped)
        } else {
            PathBuf::from(format!("{full_str}.disabled"))
        };

        for candidate in [full, alt] {
            if candidate.exists() {
                let cand_rel = rel_slash(&normalized_root, &candidate);
                match remove_path_recursive(&candidate) {
                    Ok(()) => {
                        if !deleted_paths.contains(&cand_rel) {
                            deleted_paths.push(cand_rel);
                        }
                    }
                    Err(e) => {
                        failed_removals.push(FailedRemoval {
                            path: cand_rel,
                            error: e.to_string(),
                        });
                    }
                }
            }
        }
    };

    if let Some(ref sp) = params.server_path {
        delete_target(sp);
    }
    if let Some(ref cp) = params.client_path {
        delete_target(cp);
    }
    if let Some(ref cps) = params.client_paths {
        for p in cps {
            delete_target(p);
        }
    }

    if let Some(ref mod_name) = params.mod_name {
        let clean = mod_name.trim();
        if !clean.is_empty()
            && !clean.contains('/')
            && !clean.contains('\\')
            && clean != "."
            && clean != ".."
            && !is_protected_core_item(clean)
        {
            let candidates = [
                format!("SPT/user/mods/{clean}"),
                format!("SPT_Runtime/user/mods/{clean}"),
                format!("user/mods/{clean}"),
                format!("BepInEx/plugins/{clean}"),
                format!("BepInEx/plugins/{clean}.dll"),
                format!("BepInEx/patchers/{clean}"),
                format!("BepInEx/patchers/{clean}.dll"),
            ];
            for cand in &candidates {
                delete_target(cand);
            }
        }

        let clean_id = sanitize_mod_id(clean).to_ascii_lowercase();
        let lib_dir = normalized_root.join(".blacksite_library");
        if let Ok(rd) = fs::read_dir(&lib_dir) {
            for entry in rd.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.to_ascii_lowercase().starts_with(&format!("{clean_id}_")) {
                    let p = entry.path();
                    if fs::remove_dir_all(&p).is_ok() {
                        deleted_paths.push(rel_slash(&normalized_root, &p));
                    }
                }
            }
        }
    }

    let error = failed_removals
        .first()
        .map(|f| format!("Failed to remove {} item(s): {}", failed_removals.len(), f.error));

    DesktopUninstallResult {
        success: failed_removals.is_empty(),
        deleted_count: deleted_paths.len(),
        deleted_paths,
        skipped_protected,
        failed_removals,
        error,
    }
}

pub fn uninstall_all_mods(spt_directory: &str) -> DesktopUninstallResult {
    let normalized_root = normalize_spt_root(spt_directory);
    if normalized_root.as_os_str().is_empty() || !normalized_root.exists() {
        return DesktopUninstallResult {
            success: false,
            deleted_count: 0,
            deleted_paths: Vec::new(),
            skipped_protected: Vec::new(),
            failed_removals: Vec::new(),
            error: Some("SPT Directory not set or does not exist".into()),
        };
    }

    let mut deleted_paths = Vec::new();
    let mut skipped_protected = Vec::new();
    let mut failed_removals = Vec::new();

    let mut remove_safe = |target: &Path| {
        let rel_label = rel_slash(&normalized_root, target);
        let clean_name = target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .trim_end_matches(".disabled");

        if is_protected_core_item(clean_name) || is_protected_core_item(&rel_label) {
            skipped_protected.push(rel_label);
            return;
        }
        if assert_safe_spt_target(target, &normalized_root).is_err() {
            skipped_protected.push(rel_label);
            return;
        }
        match remove_path_recursive(target) {
            Ok(()) => deleted_paths.push(rel_label),
            Err(e) => failed_removals.push(FailedRemoval {
                path: rel_label,
                error: e.to_string(),
            }),
        }
    };

    for rel_dir in ["SPT/user/mods", "SPT_Runtime/user/mods", "user/mods"] {
        let abs = normalized_root.join(rel_dir);
        if let Ok(rd) = fs::read_dir(&abs) {
            for entry in rd.flatten() {
                if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    remove_safe(&entry.path());
                }
            }
        }
    }

    for rel_dir in ["BepInEx/plugins", "BepInEx/patchers"] {
        let abs = normalized_root.join(rel_dir);
        if let Ok(rd) = fs::read_dir(&abs) {
            for entry in rd.flatten() {
                remove_safe(&entry.path());
            }
        }
    }

    let lib_dir = normalized_root.join(".blacksite_library");
    if lib_dir.exists() && fs::remove_dir_all(&lib_dir).is_ok() {
        deleted_paths.push(".blacksite_library".into());
    }

    let error = failed_removals
        .first()
        .map(|f| format!("Failed to remove {} item(s): {}", failed_removals.len(), f.error));

    DesktopUninstallResult {
        success: failed_removals.is_empty(),
        deleted_count: deleted_paths.len(),
        deleted_paths,
        skipped_protected,
        failed_removals,
        error,
    }
}

pub fn toggle_mod_disable(params: &DesktopToggleDisableParams) -> DesktopToggleDisableResult {
    let spt_root = normalize_spt_root(&params.spt_directory);
    if spt_root.as_os_str().is_empty() {
        return DesktopToggleDisableResult {
            success: false,
            server_path: params.server_path.clone(),
            client_path: params.client_path.clone(),
            client_paths: params.client_paths.clone().unwrap_or_default(),
            error: Some("SPT Directory not set".into()),
        };
    }

    let handle_path = |target_str: &str| -> String {
        let full = if Path::new(target_str).is_absolute() {
            PathBuf::from(target_str)
        } else {
            spt_root.join(target_str)
        };

        if assert_safe_spt_target(&full, &spt_root).is_err() {
            return target_str.to_string();
        }

        let base = full.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if is_protected_core_item(base) {
            return target_str.to_string();
        }

        let full_str = full.to_string_lossy().to_string();
        let (enabled_full, disabled_full) = if let Some(stripped) = full_str.strip_suffix(".disabled") {
            (PathBuf::from(stripped), PathBuf::from(&full_str))
        } else {
            (PathBuf::from(&full_str), PathBuf::from(format!("{full_str}.disabled")))
        };

        if params.disable {
            if enabled_full.exists() && !disabled_full.exists() {
                let _ = fs::rename(&enabled_full, &disabled_full);
            }
            rel_slash(&spt_root, &disabled_full)
        } else {
            if disabled_full.exists() && !enabled_full.exists() {
                let _ = fs::rename(&disabled_full, &enabled_full);
            }
            rel_slash(&spt_root, &enabled_full)
        }
    };

    let updated_server = params.server_path.as_deref().map(&handle_path);
    let updated_client = params.client_path.as_deref().map(&handle_path);

    let mut candidates = params.client_paths.clone().unwrap_or_default();
    if let Some(ref cp) = params.client_path {
        if !candidates.contains(cp) {
            candidates.push(cp.clone());
        }
    }

    let mut updated_client_paths = Vec::new();
    for cp in candidates {
        let updated = handle_path(&cp);
        if !updated.is_empty() && !updated_client_paths.contains(&updated) {
            updated_client_paths.push(updated);
        }
    }

    DesktopToggleDisableResult {
        success: true,
        server_path: updated_server,
        client_path: updated_client,
        client_paths: updated_client_paths,
        error: None,
    }
}

fn normalize_mod_match_key(raw: &str) -> String {
    let mut s = raw
        .to_ascii_lowercase()
        .trim_end_matches(".disabled")
        .trim_end_matches(".dll")
        .trim_end_matches(".zip")
        .trim_end_matches(".7z")
        .trim_end_matches(".rar")
        .to_string();
    s = VERSION_SUFFIX_RE.replace(&s, "").trim().to_string();
    if s.contains('-') {
        let parts: Vec<&str> = s.split('-').filter(|p| !p.is_empty()).collect();
        if parts.len() >= 2 {
            s = parts[1..].join("");
        }
    }
    s.chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

fn inspect_managed_dll(dll_path: &Path) -> (Option<String>, Option<String>) {
    let Ok(bytes) = fs::read(dll_path) else {
        return (None, None);
    };
    let slice = if bytes.len() > 2 * 1024 * 1024 {
        &bytes[..2 * 1024 * 1024]
    } else {
        &bytes[..]
    };
    let ascii: String = slice
        .iter()
        .map(|&b| if (0x20..=0x7e).contains(&b) { b as char } else { ' ' })
        .collect();
    let guid = GUID_RE
        .captures(&ascii)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string());
    let ver = SEMVER_RE
        .captures(&ascii)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string());
    (guid, ver)
}

fn resolve_mod_author(
    pkg: Option<&Value>,
    folder_name: &str,
    inferred_guid: Option<&str>,
) -> String {
    if let Some(p) = pkg {
        if let Some(a) = p.get("author").and_then(|v| v.as_str()) {
            if !a.trim().is_empty() {
                return a.trim().to_string();
            }
        }
        if let Some(a) = p
            .get("author")
            .and_then(|v| v.get("name"))
            .and_then(|v| v.as_str())
        {
            if !a.trim().is_empty() {
                return a.trim().to_string();
            }
        }
    }
    let clean = folder_name
        .trim_end_matches(".disabled")
        .trim_end_matches(".dll");
    if let Some((prefix, _)) = clean.split_once('-') {
        let p = prefix.trim();
        if p.len() >= 2 && !matches!(p.to_ascii_lowercase().as_str(), "spt" | "aki" | "mod") {
            return p.to_string();
        }
    }
    if let Some(guid) = inferred_guid {
        let parts: Vec<&str> = guid.split('.').collect();
        if parts.len() >= 3
            && !matches!(
                parts[1].to_ascii_lowercase().as_str(),
                "com" | "net" | "org" | "me" | "xyz" | "dev" | "io" | "spt" | "eft" | "bepinex"
            )
        {
            return parts[1].to_string();
        }
    }
    "Community Author".into()
}

fn discover_config_files_in_dir(base_dir: &Path, spt_root: &Path) -> Vec<ModConfigFile> {
    let mut configs = Vec::new();
    let candidate_dirs = [
        base_dir.join("config"),
        base_dir.join("configs"),
        base_dir.join("cfg"),
        base_dir.to_path_buf(),
    ];
    let mut seen = HashSet::new();
    let skip_names = [
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        "manifest.json",
        "deps.json",
    ];

    for dir in &candidate_dirs {
        let Ok(rd) = fs::read_dir(dir) else {
            continue;
        };
        for entry in rd.flatten() {
            if configs.len() >= 12 {
                break;
            }
            if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let lower = name.to_ascii_lowercase();
            if skip_names.contains(&lower.as_str()) {
                continue;
            }
            let ext = Path::new(&lower)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("");
            if !matches!(ext, "json" | "jsonc" | "cfg" | "ini") {
                continue;
            }
            if dir == base_dir
                && matches!(ext, "json" | "jsonc")
                && !lower.contains("config")
                && !lower.contains("settings")
            {
                continue;
            }
            let full = entry.path();
            if !seen.insert(full.clone()) {
                continue;
            }
            if let Ok(meta) = fs::metadata(&full) {
                if meta.len() > 0 && meta.len() <= 256 * 1024 {
                    if let Ok(content) = fs::read_to_string(&full) {
                        let rel = rel_slash(spt_root, &full);
                        configs.push(ModConfigFile {
                            id: format!("cfg-{rel}"),
                            name,
                            relative_path: rel,
                            format: if matches!(ext, "cfg" | "ini") {
                                "ini".into()
                            } else {
                                "json".into()
                            },
                            content,
                        });
                    }
                }
            }
        }
    }

    configs
}

pub fn scan_installed_mods(params: &ScanInstalledModsParams) -> Vec<ScannedInstalledMod> {
    let normalized_root = normalize_spt_root(&params.spt_directory);
    if normalized_root.as_os_str().is_empty() || !normalized_root.exists() {
        return Vec::new();
    }

    let layout = inspect_spt_directory(
        &normalized_root.to_string_lossy(),
        None,
        params.preferred_server_mod_path.as_deref(),
    );
    let default_spt_ver = layout
        .spt_version
        .clone()
        .unwrap_or_else(|| "4.1.0".to_string());
    let today = Utc::now().format("%Y-%m-%d").to_string();

    let mut results: Vec<ScannedInstalledMod> = Vec::new();
    let mut match_keys: Vec<HashSet<String>> = Vec::new();
    let mut used_ids: HashSet<String> = HashSet::new();
    let mut seen_server_folders: HashMap<String, usize> = HashMap::new();

    let mut ensure_unique_id = |preferred: Option<&str>, prefix: &str, name: &str| -> String {
        let base = preferred
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|| format!("{prefix}.{}", sanitize_mod_id(name).to_ascii_lowercase()));
        if used_ids.insert(base.clone()) {
            return base;
        }
        let mut idx = 2usize;
        loop {
            let cand = format!("{base}-{idx}");
            if used_ids.insert(cand.clone()) {
                return cand;
            }
            idx += 1;
        }
    };

    // Prioritize active server layout first
    let mut ordered_layouts = vec![layout.server_mod_path.clone()];
    for l in ["SPT_Runtime/user/mods", "SPT/user/mods", "user/mods"] {
        if !ordered_layouts.iter().any(|x| x == l) {
            ordered_layouts.push(l.to_string());
        }
    }

    // 1. Scan server mods
    for rel_dir in ordered_layouts {
        let abs_dir = normalized_root.join(&rel_dir);
        let Ok(rd) = fs::read_dir(&abs_dir) else {
            continue;
        };
        for entry in rd.flatten() {
            if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            let raw_name = entry.file_name().to_string_lossy().to_string();
            let is_disabled = raw_name.to_ascii_lowercase().ends_with(".disabled");
            let clean_name = raw_name
                .strip_suffix(".disabled")
                .or_else(|| raw_name.strip_suffix(".DISABLED"))
                .unwrap_or(&raw_name)
                .to_string();
            if is_protected_core_item(&clean_name) {
                continue;
            }

            let rel_path = format!("{rel_dir}/{raw_name}");
            let folder_key = clean_name.to_ascii_lowercase();
            if let Some(&existing_idx) = seen_server_folders.get(&folder_key) {
                let dups = results[existing_idx]
                    .duplicate_locations
                    .get_or_insert_with(Vec::new);
                if !dups.contains(&rel_path) {
                    dups.push(rel_path);
                }
                continue;
            }

            let mod_dir = entry.path();
            let pkg: Option<Value> = fs::read_to_string(mod_dir.join("package.json"))
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok());

            let display_name = pkg
                .as_ref()
                .and_then(|p| p.get("name").and_then(|v| v.as_str()))
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&clean_name)
                .to_string();
            let version = pkg
                .as_ref()
                .and_then(|p| p.get("version").and_then(|v| v.as_str()))
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("1.0.0")
                .to_string();
            let spt_ver = pkg
                .as_ref()
                .and_then(|p| {
                    p.get("sptVersion")
                        .or_else(|| p.get("akiVersion"))
                        .and_then(|v| v.as_str())
                })
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&default_spt_ver)
                .to_string();
            let author = resolve_mod_author(pkg.as_ref(), &clean_name, None);
            let configs = discover_config_files_in_dir(&mod_dir, &normalized_root);

            let id = ensure_unique_id(None, "disk.server", &clean_name);
            let mut keys = HashSet::new();
            keys.insert(normalize_mod_match_key(&clean_name));
            keys.insert(normalize_mod_match_key(&display_name));

            seen_server_folders.insert(folder_key, results.len());
            match_keys.push(keys);
            results.push(ScannedInstalledMod {
                id,
                name: display_name,
                author,
                version: version.clone(),
                kind: "Server".into(),
                spt_version: spt_ver,
                fika_compatibility: true,
                install_date: today.clone(),
                server_path: Some(rel_path),
                client_path: None,
                client_paths: None,
                is_disabled,
                has_update: false,
                latest_version: version,
                config_files: configs,
                inferred_guid: None,
                is_patcher: None,
                duplicate_locations: None,
            });
        }
    }

    let find_matching_idx =
        |keys_list: &[HashSet<String>], mods: &[ScannedInstalledMod], key_a: &str, guid: Option<&str>| -> Option<usize> {
            let norm = normalize_mod_match_key(key_a);
            if let Some(g) = guid {
                let gl = g.to_ascii_lowercase();
                if let Some(idx) = mods
                    .iter()
                    .position(|m| m.inferred_guid.as_deref().map(|x| x.eq_ignore_ascii_case(&gl)).unwrap_or(false))
                {
                    return Some(idx);
                }
            }
            if norm.len() >= 3 {
                return keys_list.iter().position(|ks| ks.contains(&norm));
            }
            None
        };

    // 2. Scan BepInEx/plugins
    let plugins_dir = normalized_root.join("BepInEx/plugins");
    if let Ok(rd) = fs::read_dir(&plugins_dir) {
        for entry in rd.flatten() {
            let raw_name = entry.file_name().to_string_lossy().to_string();
            let is_disabled = raw_name.to_ascii_lowercase().ends_with(".disabled");
            let clean_name = raw_name
                .strip_suffix(".disabled")
                .or_else(|| raw_name.strip_suffix(".DISABLED"))
                .unwrap_or(&raw_name)
                .to_string();
            if is_protected_core_item(&clean_name) {
                continue;
            }

            let entry_path = entry.path();
            let rel_path = format!("BepInEx/plugins/{raw_name}");
            let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
            let is_dll = !is_dir && clean_name.to_ascii_lowercase().ends_with(".dll");
            if !is_dir && !is_dll {
                continue;
            }

            let base_name = clean_name
                .strip_suffix(".dll")
                .or_else(|| clean_name.strip_suffix(".DLL"))
                .unwrap_or(&clean_name)
                .to_string();

            let (inferred_guid, dll_ver) = if is_dll {
                inspect_managed_dll(&entry_path)
            } else {
                // Inspect first DLL inside plugin directory
                WalkDir::new(&entry_path)
                    .max_depth(2)
                    .into_iter()
                    .flatten()
                    .find(|e| {
                        e.file_type().is_file()
                            && e.path()
                                .extension()
                                .and_then(|x| x.to_str())
                                .map(|s| s.eq_ignore_ascii_case("dll"))
                                .unwrap_or(false)
                    })
                    .map(|e| inspect_managed_dll(e.path()))
                    .unwrap_or((None, None))
            };

            let extra_configs = if is_dir {
                discover_config_files_in_dir(&entry_path, &normalized_root)
            } else {
                Vec::new()
            };

            if let Some(idx) = find_matching_idx(
                &match_keys,
                &results,
                &base_name,
                inferred_guid.as_deref(),
            ) {
                let m = &mut results[idx];
                if m.server_path.is_some() {
                    m.kind = "Both".into();
                }
                let cps = m.client_paths.get_or_insert_with(|| {
                    m.client_path.clone().into_iter().collect()
                });
                if !cps.contains(&rel_path) {
                    cps.push(rel_path.clone());
                }
                if m.client_path.is_none() {
                    m.client_path = Some(rel_path);
                }
                if m.inferred_guid.is_none() {
                    m.inferred_guid = inferred_guid;
                }
                for cfg in extra_configs {
                    if !m.config_files.iter().any(|c| c.relative_path == cfg.relative_path) {
                        m.config_files.push(cfg);
                    }
                }
                continue;
            }

            let version = dll_ver.unwrap_or_else(|| "1.0.0".into());
            let author = resolve_mod_author(None, &base_name, inferred_guid.as_deref());
            let id = ensure_unique_id(inferred_guid.as_deref(), "disk.client", &base_name);
            let mut keys = HashSet::new();
            keys.insert(normalize_mod_match_key(&base_name));
            match_keys.push(keys);

            results.push(ScannedInstalledMod {
                id,
                name: base_name,
                author,
                version: version.clone(),
                kind: "Client".into(),
                spt_version: default_spt_ver.clone(),
                fika_compatibility: true,
                install_date: today.clone(),
                server_path: None,
                client_path: Some(rel_path.clone()),
                client_paths: Some(vec![rel_path]),
                is_disabled,
                has_update: false,
                latest_version: version,
                config_files: extra_configs,
                inferred_guid,
                is_patcher: None,
                duplicate_locations: None,
            });
        }
    }

    // 3. Scan BepInEx/patchers
    let patchers_dir = normalized_root.join("BepInEx/patchers");
    if let Ok(rd) = fs::read_dir(&patchers_dir) {
        for entry in rd.flatten() {
            if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let raw_name = entry.file_name().to_string_lossy().to_string();
            let is_disabled = raw_name.to_ascii_lowercase().ends_with(".disabled");
            let clean_name = raw_name
                .strip_suffix(".disabled")
                .or_else(|| raw_name.strip_suffix(".DISABLED"))
                .unwrap_or(&raw_name)
                .to_string();
            if !clean_name.to_ascii_lowercase().ends_with(".dll") || is_protected_core_item(&clean_name) {
                continue;
            }
            let base_name = clean_name
                .strip_suffix(".dll")
                .or_else(|| clean_name.strip_suffix(".DLL"))
                .unwrap_or(&clean_name)
                .to_string();
            let rel_path = format!("BepInEx/patchers/{raw_name}");
            let (inferred_guid, dll_ver) = inspect_managed_dll(&entry.path());

            if let Some(idx) = find_matching_idx(
                &match_keys,
                &results,
                &base_name,
                inferred_guid.as_deref(),
            ) {
                let m = &mut results[idx];
                let cps = m.client_paths.get_or_insert_with(|| {
                    m.client_path.clone().into_iter().collect()
                });
                if !cps.contains(&rel_path) {
                    cps.push(rel_path.clone());
                }
                if m.client_path.is_none() {
                    m.client_path = Some(rel_path);
                }
                continue;
            }

            let version = dll_ver.unwrap_or_else(|| "1.0.0".into());
            let author = resolve_mod_author(None, &base_name, inferred_guid.as_deref());
            let id = ensure_unique_id(inferred_guid.as_deref(), "disk.patcher", &base_name);
            let mut keys = HashSet::new();
            keys.insert(normalize_mod_match_key(&base_name));
            match_keys.push(keys);

            results.push(ScannedInstalledMod {
                id,
                name: base_name,
                author,
                version: version.clone(),
                kind: "Client".into(),
                spt_version: default_spt_ver.clone(),
                fika_compatibility: true,
                install_date: today.clone(),
                server_path: None,
                client_path: Some(rel_path.clone()),
                client_paths: Some(vec![rel_path]),
                is_disabled,
                has_update: false,
                latest_version: version,
                config_files: Vec::new(),
                inferred_guid,
                is_patcher: Some(true),
                duplicate_locations: None,
            });
        }
    }

    // 4. Attach BepInEx/config/*.cfg files to matched mods
    let bep_cfg_dir = normalized_root.join("BepInEx/config");
    if let Ok(rd) = fs::read_dir(&bep_cfg_dir) {
        for entry in rd.flatten() {
            if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let ext = Path::new(&name)
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if !matches!(ext.as_str(), "cfg" | "ini" | "json") {
                continue;
            }
            let stem = Path::new(&name)
                .file_stem()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if is_protected_core_item(&stem) {
                continue;
            }

            let matched_idx = results
                .iter()
                .position(|m| {
                    m.inferred_guid
                        .as_deref()
                        .map(|g| stem.contains(&g.to_ascii_lowercase()))
                        .unwrap_or(false)
                })
                .or_else(|| find_matching_idx(&match_keys, &results, &stem, None));

            if let Some(idx) = matched_idx {
                if results[idx].config_files.len() < 15 {
                    let full = entry.path();
                    if let Ok(meta) = fs::metadata(&full) {
                        if meta.len() > 0 && meta.len() <= 256 * 1024 {
                            let rel_path = format!("BepInEx/config/{name}");
                            if !results[idx]
                                .config_files
                                .iter()
                                .any(|c| c.relative_path == rel_path)
                            {
                                if let Ok(content) = fs::read_to_string(&full) {
                                    results[idx].config_files.push(ModConfigFile {
                                        id: format!("cfg-{rel_path}"),
                                        name,
                                        relative_path: rel_path,
                                        format: if ext == "json" {
                                            "json".into()
                                        } else {
                                            "ini".into()
                                        },
                                        content,
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    results
}

/// Persists edited configuration content to disk inside the SPT directory,
/// unlinking first so any existing hardlink can never mutate `.blacksite_library`.
pub fn save_mod_config_file(params: &SaveModConfigParams) -> SaveModConfigResult {
    let normalized_root = normalize_spt_root(&params.spt_directory);
    if normalized_root.as_os_str().is_empty() || params.relative_path.trim().is_empty() {
        return SaveModConfigResult {
            success: false,
            saved_path: None,
            error: Some("Invalid config save parameters".into()),
        };
    }

    let rel_clean = params.relative_path.replace('\\', "/");
    let full_target = if Path::new(&rel_clean).is_absolute() {
        PathBuf::from(&rel_clean)
    } else {
        normalized_root.join(&rel_clean)
    };

    if let Err(err) = assert_safe_spt_target(&full_target, &normalized_root) {
        return SaveModConfigResult {
            success: false,
            saved_path: None,
            error: Some(err.to_string()),
        };
    }

    if let Some(parent) = full_target.parent() {
        if let Err(e) = fs::create_dir_all(parent) {
            return SaveModConfigResult {
                success: false,
                saved_path: None,
                error: Some(format!("Failed creating config directory: {e}")),
            };
        }
    }

    // Break any potential hardlink before writing so `.blacksite_library` stays immutable
    if full_target.exists() {
        let _ = fs::remove_file(&full_target);
    }

    match fs::write(&full_target, &params.content) {
        Ok(()) => SaveModConfigResult {
            success: true,
            saved_path: Some(full_target.to_string_lossy().to_string()),
            error: None,
        },
        Err(e) => SaveModConfigResult {
            success: false,
            saved_path: None,
            error: Some(e.to_string()),
        },
    }
}

pub fn scan_spt_player_profiles(spt_directory: &str) -> Vec<SptPlayerProfile> {
    let normalized_root = normalize_spt_root(spt_directory);
    if normalized_root.as_os_str().is_empty() || !normalized_root.exists() {
        return Vec::new();
    }

    let mut results = Vec::new();
    let mut seen_ids = HashSet::new();

    for rel in [
        "SPT/user/profiles",
        "SPT_Runtime/user/profiles",
        "user/profiles",
    ] {
        let dir = normalized_root.join(rel);
        let Ok(rd) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            if !p
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.eq_ignore_ascii_case("json"))
                .unwrap_or(false)
            {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&p) else {
                continue;
            };
            let Ok(data) = serde_json::from_str::<Value>(&raw) else {
                continue;
            };
            let profile_id = data
                .pointer("/info/id")
                .or_else(|| data.get("_id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    p.file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("profile")
                        .to_string()
                });
            if !seen_ids.insert(profile_id.clone()) {
                continue;
            }

            let pmc = data.pointer("/characters/pmc/Info").or_else(|| data.get("info"));
            let nickname = pmc
                .and_then(|i| i.get("Nickname").or_else(|| i.get("username")).and_then(|v| v.as_str()))
                .unwrap_or(&profile_id)
                .to_string();
            let raw_side = pmc
                .and_then(|i| i.get("Side").and_then(|v| v.as_str()))
                .unwrap_or("")
                .to_ascii_lowercase();
            let side = if raw_side.contains("bear") {
                "Bear"
            } else if raw_side.contains("usec") {
                "Usec"
            } else {
                "Unknown"
            }
            .to_string();
            let level = pmc
                .and_then(|i| i.get("Level").and_then(|v| v.as_u64()))
                .unwrap_or(1) as u32;
            let experience = pmc
                .and_then(|i| i.get("Experience").and_then(|v| v.as_u64()))
                .unwrap_or(0);
            let edition = pmc
                .and_then(|i| i.get("AccountType").and_then(|v| v.as_str()))
                .or_else(|| data.pointer("/info/edition").and_then(|v| v.as_str()))
                .unwrap_or("Standard")
                .to_string();
            let wipe_version = data
                .pointer("/info/wipeVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("4.x")
                .to_string();

            results.push(SptPlayerProfile {
                id: profile_id,
                name: nickname,
                side,
                level,
                experience,
                edition,
                wipe_version,
                last_played: "Local Save".into(),
            });
        }
    }

    results
}

pub fn relink_vfs_profile(params: &RelinkVfsProfileParams) -> DesktopVfsRelinkResult {
    let start = Instant::now();
    let normalized_root = normalize_spt_root(&params.spt_directory);
    if normalized_root.as_os_str().is_empty() || !normalized_root.exists() {
        return DesktopVfsRelinkResult {
            success: false,
            switched_count: 0,
            duration_ms: 0,
            error: Some("Invalid SPT directory".into()),
        };
    }

    let enabled_set: HashSet<String> = params
        .enabled_mod_ids
        .iter()
        .map(|s| s.to_ascii_lowercase())
        .collect();
    let disabled_set: HashSet<String> = params
        .disabled_mod_ids
        .iter()
        .map(|s| s.to_ascii_lowercase())
        .collect();

    let disk_mods = scan_installed_mods(&ScanInstalledModsParams {
        spt_directory: normalized_root.to_string_lossy().to_string(),
        preferred_server_mod_path: None,
    });

    let mut switched = 0usize;
    for m in disk_mods {
        let id_low = m.id.to_ascii_lowercase();
        if enabled_set.contains(&id_low) && m.is_disabled {
            let _ = toggle_mod_disable(&DesktopToggleDisableParams {
                spt_directory: normalized_root.to_string_lossy().to_string(),
                server_path: m.server_path,
                client_path: m.client_path,
                client_paths: m.client_paths,
                disable: false,
            });
            switched += 1;
        } else if disabled_set.contains(&id_low) && !m.is_disabled {
            let _ = toggle_mod_disable(&DesktopToggleDisableParams {
                spt_directory: normalized_root.to_string_lossy().to_string(),
                server_path: m.server_path,
                client_path: m.client_path,
                client_paths: m.client_paths,
                disable: true,
            });
            switched += 1;
        }
    }

    DesktopVfsRelinkResult {
        success: true,
        switched_count: switched,
        duration_ms: start.elapsed().as_millis() as u64,
        error: None,
    }
}

pub fn clear_temp_directories(spt_directory: Option<&str>) -> DesktopClearTempResult {
    let mut reclaimed_bytes: u64 = 0;
    let mut deleted_count: usize = 0;

    fn wipe_dir_accounting(dir: &Path, reclaimed_bytes: &mut u64, deleted_count: &mut usize) {
        if !dir.exists() {
            return;
        }
        for entry in WalkDir::new(dir).contents_first(true).into_iter().flatten() {
            let p = entry.path();
            if entry.file_type().is_file() {
                if let Ok(m) = fs::metadata(p) {
                    *reclaimed_bytes = reclaimed_bytes.saturating_add(m.len());
                }
                if fs::remove_file(p).is_ok() {
                    *deleted_count += 1;
                }
            } else if entry.file_type().is_dir() && fs::remove_dir(p).is_ok() {
                *deleted_count += 1;
            }
        }
    }

    if let Some(raw) = spt_directory {
        let root = normalize_spt_root(raw);
        if root.exists() {
            wipe_dir_accounting(
                &root.join(".blacksite_staging"),
                &mut reclaimed_bytes,
                &mut deleted_count,
            );
        }
    }

    let tmp_dir = std::env::temp_dir();
    if let Ok(rd) = fs::read_dir(&tmp_dir) {
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("blacksite-")
                || name.starts_with("bs-staging-")
                || name.starts_with("bs-extract-")
                || name.starts_with("inst-")
            {
                let p = entry.path();
                if p.is_dir() {
                    wipe_dir_accounting(&p, &mut reclaimed_bytes, &mut deleted_count);
                } else {
                    if let Ok(m) = fs::metadata(&p) {
                        reclaimed_bytes = reclaimed_bytes.saturating_add(m.len());
                    }
                    if fs::remove_file(&p).is_ok() {
                        deleted_count += 1;
                    }
                }
            }
        }
    }

    DesktopClearTempResult {
        success: true,
        reclaimed_bytes,
        deleted_count,
        error: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn vfs_copies_mutable_configs_and_preserves_depot_on_edit() {
        let tmp = tempdir().unwrap();
        let spt = tmp.path().join("spt");
        let staging = tmp.path().join("staging");
        fs::create_dir_all(spt.join("SPT/user/mods")).unwrap();
        fs::create_dir_all(spt.join("BepInEx/plugins")).unwrap();
        fs::create_dir_all(staging.join("SPT/user/mods/TestHybrid/config")).unwrap();
        fs::create_dir_all(staging.join("BepInEx/plugins/TestHybrid")).unwrap();

        fs::write(
            staging.join("SPT/user/mods/TestHybrid/config/config.json"),
            r#"{"enabled": true}"#,
        )
        .unwrap();
        fs::write(
            staging.join("BepInEx/plugins/TestHybrid/TestHybrid.dll"),
            b"binary-payload",
        )
        .unwrap();

        let routed = route_extracted_mod_to_spt(
            &staging,
            &spt,
            "TestHybrid",
            "1.0.0",
            "SPT/user/mods",
        )
        .unwrap();
        assert_eq!(routed.kind, "Both");

        // Edit deployed config via save_mod_config_file
        let save_res = save_mod_config_file(&SaveModConfigParams {
            spt_directory: spt.to_string_lossy().to_string(),
            relative_path: "SPT/user/mods/TestHybrid/config/config.json".into(),
            content: r#"{"enabled": false}"#.into(),
        });
        assert!(save_res.success);

        // Verify .blacksite_library depot copy was NOT mutated
        let depot_cfg = spt.join(".blacksite_library/TestHybrid_1.0.0/server/TestHybrid/config/config.json");
        assert_eq!(fs::read_to_string(depot_cfg).unwrap(), r#"{"enabled": true}"#);
    }

    #[test]
    fn uninstall_all_cleans_mods_while_protecting_spt_core() {
        let tmp = tempdir().unwrap();
        let spt = tmp.path();
        fs::create_dir_all(spt.join("SPT/user/mods/UserModA")).unwrap();
        fs::create_dir_all(spt.join("BepInEx/plugins/UserPlugin")).unwrap();
        fs::create_dir_all(spt.join("BepInEx/plugins/spt")).unwrap();
        fs::create_dir_all(spt.join("BepInEx/patchers")).unwrap();
        fs::write(spt.join("BepInEx/plugins/spt/spt-core.dll"), b"core").unwrap();
        fs::write(spt.join("BepInEx/patchers/spt-prepatch.dll"), b"core").unwrap();

        let res = uninstall_all_mods(spt.to_str().unwrap());
        assert!(res.success);
        assert!(!spt.join("SPT/user/mods/UserModA").exists());
        assert!(!spt.join("BepInEx/plugins/UserPlugin").exists());
        assert!(spt.join("BepInEx/plugins/spt/spt-core.dll").exists());
        assert!(spt.join("BepInEx/patchers/spt-prepatch.dll").exists());
    }

    #[test]
    fn toggle_mod_disable_safely_renames_and_rejects_escape() {
        let tmp = tempdir().unwrap();
        let spt = tmp.path();
        fs::create_dir_all(spt.join("SPT/user/mods/SafeMod")).unwrap();

        let res = toggle_mod_disable(&DesktopToggleDisableParams {
            spt_directory: spt.to_string_lossy().to_string(),
            server_path: Some("SPT/user/mods/SafeMod".into()),
            client_path: Some("../outside-payload".into()),
            client_paths: None,
            disable: true,
        });
        assert!(res.success);
        assert_eq!(res.server_path.as_deref(), Some("SPT/user/mods/SafeMod.disabled"));
        assert!(spt.join("SPT/user/mods/SafeMod.disabled").exists());
        // Escape path was left untouched
        assert_eq!(res.client_path.as_deref(), Some("../outside-payload"));
    }
}
