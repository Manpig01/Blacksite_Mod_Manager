use crate::security::{is_protected_core_item, normalize_lexical_path};
use crate::types::{DesktopSptDirectoryInfo, DuplicateModInfo, PopulatedLayoutInfo};
use once_cell::sync::Lazy;
use regex::Regex;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

static VER_LEADING_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^\d+\.\d+").expect("valid version regex"));
static DLL_SPT_VER_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b([34]\.\d+\.\d+)\b").expect("valid dll version regex"));
static VER_4_0_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^4\.0(\.|$)").expect("valid 4.0 regex"));
static VER_4_1_PLUS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^4\.[1-9]\d*(\.|$)").expect("valid 4.1+ regex"));

const VALID_SERVER_LAYOUTS: &[&str] = &["SPT_Runtime/user/mods", "SPT/user/mods", "user/mods"];

/// Strips JSONC `//` and `/* ... */` comments safely without damaging URLs inside strings.
pub fn strip_jsonc_comments(raw: &str) -> String {
    let chars: Vec<char> = raw.chars().collect();
    let len = chars.len();
    let mut out = String::with_capacity(raw.len());
    let mut i = 0;
    let mut in_string = false;
    let mut escaped = false;

    while i < len {
        let c = chars[i];
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            i += 1;
            continue;
        }

        if c == '"' {
            in_string = true;
            out.push(c);
            i += 1;
            continue;
        }

        if c == '/' && i + 1 < len && chars[i + 1] == '/' {
            i += 2;
            while i < len && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }

        if c == '/' && i + 1 < len && chars[i + 1] == '*' {
            i += 2;
            while i + 1 < len && !(chars[i] == '*' && chars[i + 1] == '/') {
                i += 1;
            }
            i = (i + 2).min(len);
            continue;
        }

        out.push(c);
        i += 1;
    }

    out
}

fn is_spt_root_candidate(dir: &Path) -> bool {
    if !dir.exists() {
        return false;
    }
    dir.join("EscapeFromTarkov.exe").exists()
        || dir.join("BepInEx").exists()
        || dir.join("SPT.Server.exe").exists()
        || dir.join("Aki.Server.exe").exists()
        || dir.join("SPT_Runtime").exists()
        || dir.join("SPT").join("user").exists()
        || dir.join("SPT").join("SPT_Data").exists()
}

/// Normalizes a user-selected folder to the true SPT root if they picked a subfolder
/// like `BepInEx/plugins`, `SPT/user/mods`, `SPT_Runtime`, or `user/mods`.
pub fn normalize_spt_root(raw_directory: &str) -> PathBuf {
    let trimmed = raw_directory.trim();
    if trimmed.is_empty() {
        return PathBuf::new();
    }
    let cleaned = normalize_lexical_path(Path::new(trimmed));
    if !cleaned.exists() {
        return cleaned;
    }

    let lower_base = cleaned
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    let parent1 = cleaned.parent();
    let parent2 = parent1.and_then(|p| p.parent());
    let parent3 = parent2.and_then(|p| p.parent());

    if matches!(lower_base.as_str(), "plugins" | "patchers" | "config" | "core") {
        if let Some(p1) = parent1 {
            let p1_base = p1
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if p1_base == "bepinex" {
                if let Some(p2) = parent2 {
                    if is_spt_root_candidate(p2) {
                        return p2.to_path_buf();
                    }
                }
            }
        }
    }

    if lower_base == "mods" {
        if let Some(p1) = parent1 {
            let p1_base = p1
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if p1_base == "user" {
                if let Some(p2) = parent2 {
                    let p2_base = p2
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|s| s.to_ascii_lowercase())
                        .unwrap_or_default();
                    if matches!(p2_base.as_str(), "spt" | "spt_runtime") {
                        if let Some(p3) = parent3 {
                            if is_spt_root_candidate(p3) {
                                return p3.to_path_buf();
                            }
                        }
                    }
                    if is_spt_root_candidate(p2) {
                        return p2.to_path_buf();
                    }
                }
            }
        }
    }

    if matches!(
        lower_base.as_str(),
        "bepinex" | "user" | "spt_runtime" | "spt_data" | "aki_data"
    ) {
        if let Some(p1) = parent1 {
            if is_spt_root_candidate(p1) {
                return p1.to_path_buf();
            }
        }
    }

    if lower_base == "spt" {
        if let Some(p1) = parent1 {
            if p1.join("BepInEx").exists() || p1.join("EscapeFromTarkov.exe").exists() {
                return p1.to_path_buf();
            }
        }
    }

    cleaned
}

fn list_mod_subdirs(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut names = Vec::new();
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if !ft.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let clean = name
            .strip_suffix(".disabled")
            .or_else(|| name.strip_suffix(".DISABLED"))
            .unwrap_or(&name)
            .to_string();
        if !is_protected_core_item(&clean) {
            names.push(clean);
        }
    }
    names
}

/// Inspects an SPT root directory to detect version, server binary, active server mod layout
/// (`user/mods` for 3.x, `SPT/user/mods` for 4.0, `SPT_Runtime/user/mods` for 4.1+),
/// ambiguity warnings, and duplicate server mod folders.
pub fn inspect_spt_directory(
    raw_directory: &str,
    preferred_spt_version: Option<&str>,
    preferred_server_mod_path: Option<&str>,
) -> DesktopSptDirectoryInfo {
    let normalized = normalize_spt_root(raw_directory);
    let normalized_str = if normalized.as_os_str().is_empty() {
        raw_directory.to_string()
    } else {
        normalized.to_string_lossy().to_string()
    };

    let preferred_layout = preferred_server_mod_path
        .map(|s| s.replace('\\', "/"))
        .filter(|s| VALID_SERVER_LAYOUTS.contains(&s.as_str()));

    if normalized.as_os_str().is_empty() || !normalized.exists() {
        let default_layout = preferred_layout.unwrap_or_else(|| "SPT/user/mods".to_string());
        return DesktopSptDirectoryInfo {
            normalized_path: normalized_str,
            exists: false,
            is_valid_spt_root: false,
            spt_version: None,
            detected_server_binary: None,
            is_spt4x_layout: default_layout != "user/mods",
            server_mod_path: default_layout,
            client_mod_path: "BepInEx/plugins".into(),
            is_layout_ambiguous: false,
            layout_ambiguous: false,
            ambiguous_layouts: Vec::new(),
            populated_server_layouts: Vec::new(),
            duplicate_mods: Vec::new(),
            layout_warning: None,
            layout_evidence: None,
        };
    }

    // 1. Detect Server Binary
    let server_candidates: &[(&str, &str, Option<&str>)] = &[
        ("SPT_Runtime/SPT.Server.exe", "SPT_Runtime/SPT.Server.exe", Some("SPT_Runtime/user/mods")),
        ("SPT/SPT.Server.exe", "SPT/SPT.Server.exe", Some("SPT/user/mods")),
        ("SPT.Server.exe", "SPT.Server.exe", None),
        ("Aki.Server.exe", "Aki.Server.exe", Some("user/mods")),
        ("Server.exe", "Server.exe", None),
    ];

    let mut detected_server_binary: Option<String> = None;
    let mut binary_implied_layout: Option<String> = None;
    for (rel, label, layout) in server_candidates {
        if normalized.join(rel).exists() {
            detected_server_binary = Some((*label).to_string());
            binary_implied_layout = layout.map(|s| s.to_string());
            break;
        }
    }

    // 2. Detect SPT Version from core.json, package.json, or core DLLs
    let mut detected_version: Option<String> = None;

    let core_json_paths = [
        normalized.join("SPT_Runtime/SPT_Data/Server/configs/core.json"),
        normalized.join("SPT/SPT_Data/Server/configs/core.json"),
        normalized.join("SPT_Data/Server/configs/core.json"),
        normalized.join("Aki_Data/Server/configs/core.json"),
    ];
    for path in &core_json_paths {
        if let Ok(raw) = fs::read_to_string(path) {
            let clean = strip_jsonc_comments(&raw);
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
                let ver = val
                    .get("sptVersion")
                    .or_else(|| val.get("akiVersion"))
                    .or_else(|| val.get("version"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim());
                if let Some(v) = ver {
                    if VER_LEADING_RE.is_match(v) {
                        detected_version = Some(v.to_string());
                        break;
                    }
                }
            }
        }
    }

    if detected_version.is_none() {
        let pkg_paths = [
            normalized.join("SPT_Runtime/package.json"),
            normalized.join("SPT/package.json"),
            normalized.join("SPT_Data/Server/package.json"),
            normalized.join("package.json"),
        ];
        for path in &pkg_paths {
            if let Ok(raw) = fs::read_to_string(path) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let ver = val
                        .get("sptVersion")
                        .or_else(|| val.get("akiVersion"))
                        .or_else(|| val.get("version"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.trim());
                    if let Some(v) = ver {
                        if VER_LEADING_RE.is_match(v) {
                            detected_version = Some(v.to_string());
                            break;
                        }
                    }
                }
            }
        }
    }

    if detected_version.is_none() {
        let dll_paths = [
            normalized.join("BepInEx/plugins/spt/spt-core.dll"),
            normalized.join("BepInEx/plugins/spt/spt-singleplayer.dll"),
            normalized.join("BepInEx/plugins/aki/aki-core.dll"),
        ];
        for path in &dll_paths {
            if let Ok(bytes) = fs::read(path) {
                let text: String = bytes.iter().map(|&b| b as char).collect();
                if let Some(caps) = DLL_SPT_VER_RE.captures(&text) {
                    if let Some(m) = caps.get(1) {
                        detected_version = Some(m.as_str().to_string());
                        break;
                    }
                }
            }
        }
    }

    // 3. Inspect layout directories and duplicate mod folders
    let has_spt_runtime = normalized.join("SPT_Runtime/SPT.Server.exe").exists()
        || normalized.join("SPT_Runtime/SPT_Data").exists()
        || normalized.join("SPT_Runtime/user/mods").exists();
    let has_spt_40 = normalized.join("SPT/SPT.Server.exe").exists()
        || normalized.join("SPT/SPT_Data").exists()
        || normalized.join("SPT/user/mods").exists();
    let has_spt_3 = normalized.join("Aki.Server.exe").exists()
        || normalized.join("Aki_Data").exists()
        || normalized.join("user/mods").exists();

    let mut populated_layouts: Vec<String> = Vec::new();
    let mut populated_server_layouts: Vec<PopulatedLayoutInfo> = Vec::new();
    let mut existing_layouts: Vec<String> = Vec::new();
    let mut mod_to_layouts: BTreeMap<String, DuplicateModInfo> = BTreeMap::new();

    for rel in VALID_SERVER_LAYOUTS {
        let abs = normalized.join(rel);
        if abs.exists() {
            existing_layouts.push((*rel).to_string());
            let subdirs = list_mod_subdirs(&abs);
            if !subdirs.is_empty() {
                populated_layouts.push((*rel).to_string());
                populated_server_layouts.push(PopulatedLayoutInfo {
                    rel_path: (*rel).to_string(),
                    count: subdirs.len(),
                    mods: subdirs.clone(),
                });
                for mod_dir in subdirs {
                    let key = mod_dir.to_ascii_lowercase();
                    let entry = mod_to_layouts.entry(key).or_insert_with(|| DuplicateModInfo {
                        name: mod_dir.clone(),
                        mod_name: mod_dir.clone(),
                        locations: Vec::new(),
                        layouts: Vec::new(),
                    });
                    entry.layouts.push((*rel).to_string());
                    entry.locations.push(format!("{rel}/{mod_dir}"));
                }
            }
        }
    }

    let duplicate_mods: Vec<DuplicateModInfo> = mod_to_layouts
        .into_values()
        .filter(|info| info.layouts.len() > 1)
        .collect();

    // 4. Evidence-backed serverModPath determination
    let mut evidence_layout: Option<String> = None;
    let mut layout_evidence: Option<String> = None;

    if let Some(ref ver) = detected_version {
        if ver.starts_with("3.") {
            evidence_layout = Some("user/mods".into());
            layout_evidence = Some(format!("Detected SPT {ver} (3.x layout)"));
        } else if VER_4_0_RE.is_match(ver) {
            evidence_layout = Some("SPT/user/mods".into());
            layout_evidence = Some(format!("Detected SPT {ver} (4.0 layout)"));
        } else if VER_4_1_PLUS_RE.is_match(ver) {
            evidence_layout = Some("SPT_Runtime/user/mods".into());
            layout_evidence = Some(format!("Detected SPT {ver} (4.1+ layout)"));
        }
    }

    if evidence_layout.is_none() {
        if let Some(ref bin_layout) = binary_implied_layout {
            evidence_layout = Some(bin_layout.clone());
            layout_evidence = detected_server_binary
                .as_ref()
                .map(|b| format!("Server binary at {b}"));
        }
    }

    if evidence_layout.is_none() {
        let mut marker_layouts = Vec::new();
        if normalized.join("SPT_Runtime/SPT_Data").exists() {
            marker_layouts.push("SPT_Runtime/user/mods");
        }
        if normalized.join("SPT/SPT_Data").exists() {
            marker_layouts.push("SPT/user/mods");
        }
        if normalized.join("Aki_Data").exists() {
            marker_layouts.push("user/mods");
        }
        if marker_layouts.len() == 1 {
            evidence_layout = Some(marker_layouts[0].to_string());
            layout_evidence = Some("Detected SPT data folder structure".into());
        }
    }

    let is_layout_ambiguous =
        populated_layouts.len() > 1 || (evidence_layout.is_none() && existing_layouts.len() > 1);

    let effective_version = detected_version
        .as_deref()
        .or_else(|| preferred_spt_version.map(str::trim).filter(|s| !s.is_empty()));

    let server_mod_path = if is_layout_ambiguous
        && preferred_layout
            .as_ref()
            .map(|p| existing_layouts.contains(p))
            .unwrap_or(false)
    {
        preferred_layout.clone().unwrap()
    } else if let Some(ref ev) = evidence_layout {
        ev.clone()
    } else if preferred_layout
        .as_ref()
        .map(|p| existing_layouts.contains(p))
        .unwrap_or(false)
    {
        preferred_layout.clone().unwrap()
    } else if existing_layouts.len() == 1 {
        existing_layouts[0].clone()
    } else if let Some(ver) = effective_version {
        if ver.starts_with("3.") {
            "user/mods".to_string()
        } else if VER_4_0_RE.is_match(ver) {
            "SPT/user/mods".to_string()
        } else if VER_4_1_PLUS_RE.is_match(ver) {
            "SPT_Runtime/user/mods".to_string()
        } else {
            "SPT/user/mods".to_string()
        }
    } else if has_spt_40 {
        "SPT/user/mods".to_string()
    } else if has_spt_runtime {
        "SPT_Runtime/user/mods".to_string()
    } else if has_spt_3 {
        "user/mods".to_string()
    } else {
        "SPT/user/mods".to_string()
    };

    let layout_warning = if !duplicate_mods.is_empty() {
        let dup_names: Vec<String> = duplicate_mods
            .iter()
            .map(|d| format!("{} ({})", d.name, d.layouts.join(" & ")))
            .collect();
        Some(format!(
            "Duplicate server mod folders detected across layouts: {}. Using active layout \"{server_mod_path}\".",
            dup_names.join(", ")
        ))
    } else if is_layout_ambiguous {
        let dirs = if populated_layouts.len() > 1 {
            populated_layouts.join(", ")
        } else {
            existing_layouts.join(", ")
        };
        Some(format!(
            "Multiple server mod directories exist on disk ({dirs}). Active layout set to \"{server_mod_path}\"."
        ))
    } else {
        None
    };

    let is_valid_spt_root = detected_server_binary.is_some()
        || normalized.join("EscapeFromTarkov.exe").exists()
        || normalized.join("BepInEx").exists()
        || has_spt_runtime
        || has_spt_40
        || has_spt_3;

    let final_binary = detected_server_binary.or_else(|| {
        if normalized.join("EscapeFromTarkov.exe").exists() {
            Some("EscapeFromTarkov.exe".into())
        } else {
            None
        }
    });

    let ambiguous_layouts = if is_layout_ambiguous {
        if populated_layouts.len() > 1 {
            populated_layouts
        } else {
            existing_layouts
        }
    } else {
        Vec::new()
    };

    DesktopSptDirectoryInfo {
        normalized_path: normalized_str,
        exists: true,
        is_valid_spt_root,
        spt_version: detected_version,
        detected_server_binary: final_binary,
        is_spt4x_layout: server_mod_path != "user/mods",
        server_mod_path,
        client_mod_path: "BepInEx/plugins".into(),
        is_layout_ambiguous,
        layout_ambiguous: is_layout_ambiguous,
        ambiguous_layouts,
        populated_server_layouts,
        duplicate_mods,
        layout_warning,
        layout_evidence,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn detects_spt_3x_40_41_and_preserves_preferred_when_ambiguous() {
        // SPT 3.x
        let tmp3 = tempdir().unwrap();
        fs::create_dir_all(tmp3.path().join("Aki_Data/Server/configs")).unwrap();
        fs::create_dir_all(tmp3.path().join("user/mods")).unwrap();
        fs::write(
            tmp3.path().join("Aki_Data/Server/configs/core.json"),
            r#"{ /* comment */ "akiVersion": "3.9.8" }"#,
        )
        .unwrap();
        let info3 = inspect_spt_directory(tmp3.path().to_str().unwrap(), None, None);
        assert_eq!(info3.server_mod_path, "user/mods");
        assert_eq!(info3.spt_version.as_deref(), Some("3.9.8"));
        assert!(!info3.is_spt4x_layout);

        // SPT 4.0
        let tmp40 = tempdir().unwrap();
        fs::create_dir_all(tmp40.path().join("SPT/SPT_Data/Server/configs")).unwrap();
        fs::create_dir_all(tmp40.path().join("SPT/user/mods")).unwrap();
        fs::write(
            tmp40.path().join("SPT/SPT_Data/Server/configs/core.json"),
            r#"{ "sptVersion": "4.0.2" }"#,
        )
        .unwrap();
        let info40 = inspect_spt_directory(tmp40.path().to_str().unwrap(), None, None);
        assert_eq!(info40.server_mod_path, "SPT/user/mods");
        assert!(info40.is_spt4x_layout);

        // SPT 4.1+
        let tmp41 = tempdir().unwrap();
        fs::create_dir_all(tmp41.path().join("SPT_Runtime/SPT_Data/Server/configs")).unwrap();
        fs::create_dir_all(tmp41.path().join("SPT_Runtime/user/mods")).unwrap();
        fs::write(
            tmp41.path().join("SPT_Runtime/SPT_Data/Server/configs/core.json"),
            r#"{ "sptVersion": "4.1.6" }"#,
        )
        .unwrap();
        let info41 = inspect_spt_directory(tmp41.path().to_str().unwrap(), None, None);
        assert_eq!(info41.server_mod_path, "SPT_Runtime/user/mods");

        // Ambiguous layouts preserve preferredServerModPath
        let tmp_amb = tempdir().unwrap();
        fs::create_dir_all(tmp_amb.path().join("SPT/user/mods/ModA")).unwrap();
        fs::create_dir_all(tmp_amb.path().join("SPT_Runtime/user/mods/ModB")).unwrap();
        let info_amb = inspect_spt_directory(
            tmp_amb.path().to_str().unwrap(),
            None,
            Some("SPT/user/mods"),
        );
        assert!(info_amb.is_layout_ambiguous);
        assert_eq!(info_amb.server_mod_path, "SPT/user/mods");
    }
}
