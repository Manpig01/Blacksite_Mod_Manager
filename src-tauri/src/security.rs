use chrono::Utc;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::net::IpAddr;
use std::path::{Component, Path, PathBuf};
use thiserror::Error;
use url::Url;

pub const ALLOWED_IMAGE_DOMAINS: &[&str] = &[
    "sp-mod.com",
    "sp-tarkov.com",
    "github.com",
    "githubusercontent.com",
    "cloudflarestorage.com",
];

pub const FORBIDDEN_SPT_CORE_PATHS: &[&str] = &[
    "bepinex/core",
    "bepinex/plugins/spt",
    "bepinex/plugins/aki",
    "bepinex/plugins/configurationmanager",
    "spt_data",
    "aki_data",
    "spt_runtime/spt.server.exe",
    "spt_runtime/spt.server",
    "spt/spt.server.exe",
    "escapefromtarkov.exe",
    "escapefromtarkov_data",
    "spt.server.exe",
    "spt.launcher.exe",
    "aki.server.exe",
    "aki.launcher.exe",
    "spt.server",
    "spt.launcher",
];

const PROTECTED_CORE_ITEMS: &[&str] = &[
    "spt",
    "spt-core",
    "spt_core",
    "spt-common",
    "spt-custom",
    "spt-debugging",
    "spt-reflection",
    "spt-singleplayer",
    "spt.prepatch",
    "spt-prepatch",
    "aki",
    "aki-core",
    "aki-common",
    "aki-custom",
    "aki-debugging",
    "aki-reflection",
    "aki-singleplayer",
    "aki.prepatch",
    "bepinex",
    "bepinex.preloader",
    "bepinex.harmony",
    "0harmony",
    "mono.cecil",
    "core",
    "configurationmanager",
    "spt_data",
    "aki_data",
    "spt.server.exe",
    "spt.launcher.exe",
    "aki.server.exe",
    "aki.launcher.exe",
    "escapefromtarkov.exe",
    "escapefromtarkov_data",
];

const MAX_CRASH_LOG_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("{0}")]
    UnsafeArchive(String),
    #[error("{0}")]
    ArchiveLimitExceeded(String),
    #[error("{0}")]
    UnsafeTarget(String),
    #[error("{0}")]
    InvalidUrl(String),
    #[error("{0}")]
    DownloadAborted(String),
    #[error("{0}")]
    DownloadLimitExceeded(String),
}

impl SecurityError {
    pub fn code(&self) -> &'static str {
        match self {
            SecurityError::UnsafeArchive(_) => "ERR_UNSAFE_ARCHIVE",
            SecurityError::ArchiveLimitExceeded(_) => "ERR_ARCHIVE_LIMIT_EXCEEDED",
            SecurityError::UnsafeTarget(_) => "ERR_SECURITY_VIOLATION",
            SecurityError::InvalidUrl(_) => "ERR_INVALID_URL",
            SecurityError::DownloadAborted(_) => "ERR_DOWNLOAD_ABORTED",
            SecurityError::DownloadLimitExceeded(_) => "ERR_DOWNLOAD_LIMIT_EXCEEDED",
        }
    }
}

#[derive(Debug, Clone)]
pub struct ResourceLimits {
    pub max_download_bytes: u64,
    pub max_extracted_bytes: u64,
    pub max_files: usize,
    pub max_compression_ratio: f64,
    pub ratio_threshold_bytes: u64,
}

impl Default for ResourceLimits {
    fn default() -> Self {
        Self {
            max_download_bytes: 8 * 1024 * 1024 * 1024,   // 8 GB
            max_extracted_bytes: 20 * 1024 * 1024 * 1024, // 20 GB
            max_files: 100_000,
            max_compression_ratio: 200.0,
            ratio_threshold_bytes: 10 * 1024 * 1024, // 10 MB
        }
    }
}

impl ResourceLimits {
    pub fn from_env() -> Self {
        let mut limits = Self::default();
        if let Ok(v) = std::env::var("BLACKSITE_MAX_DOWNLOAD_BYTES") {
            if let Ok(n) = v.parse::<u64>() {
                if n > 0 {
                    limits.max_download_bytes = n;
                }
            }
        }
        if let Ok(v) = std::env::var("BLACKSITE_MAX_EXTRACTED_BYTES") {
            if let Ok(n) = v.parse::<u64>() {
                if n > 0 {
                    limits.max_extracted_bytes = n;
                }
            }
        }
        if let Ok(v) = std::env::var("BLACKSITE_MAX_ARCHIVE_FILES") {
            if let Ok(n) = v.parse::<usize>() {
                if n > 0 {
                    limits.max_files = n;
                }
            }
        }
        if let Ok(v) = std::env::var("BLACKSITE_MAX_COMPRESSION_RATIO") {
            if let Ok(n) = v.parse::<f64>() {
                if n > 0.0 {
                    limits.max_compression_ratio = n;
                }
            }
        }
        limits
    }
}

#[derive(Debug, Default, Clone)]
pub struct ArchiveEntryMeta {
    pub is_symlink: bool,
    pub is_hardlink: bool,
    pub is_reparse_point: bool,
    pub posix_mode: Option<u32>,
    pub attributes: Option<String>,
    pub type_flag: Option<char>,
}

/// Checks whether a hostname resolves syntactically to loopback, private RFC1918,
/// link-local/cloud metadata, or local mDNS domains.
pub fn is_private_or_loopback_host(hostname: &str) -> bool {
    let trimmed = hostname.trim();
    if trimmed.is_empty() {
        return true;
    }
    let h = trimmed
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_ascii_lowercase();

    if h == "localhost"
        || h == "::1"
        || h == "0.0.0.0"
        || h.ends_with(".local")
        || h.ends_with(".localhost")
    {
        return true;
    }

    if let Ok(ip) = h.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                let octets = v4.octets();
                octets[0] == 127
                    || octets[0] == 10
                    || octets[0] == 0
                    || (octets[0] == 169 && octets[1] == 254)
                    || (octets[0] == 172 && (16..=31).contains(&octets[1]))
                    || (octets[0] == 192 && octets[1] == 168)
                    || v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
            }
            IpAddr::V6(v6) => {
                if let Some(mapped) = v6.to_ipv4_mapped() {
                    return is_private_or_loopback_host(&mapped.to_string());
                }
                let seg0 = v6.segments()[0];
                v6.is_loopback()
                    || v6.is_unspecified()
                    || (seg0 & 0xfe00) == 0xfc00 // fc00::/7 unique local
                    || (seg0 & 0xffc0) == 0xfe80 // fe80::/10 link-local
            }
        };
    }

    // Fallback prefix check for abbreviated IPv6 literals
    if h.starts_with("fc")
        || h.starts_with("fd")
        || h.starts_with("fe8")
        || h.starts_with("fe9")
        || h.starts_with("fea")
        || h.starts_with("feb")
    {
        return true;
    }

    false
}

/// Validates that a remote image URL is HTTPS and hosted on an allowlisted Forge/GitHub CDN domain.
pub fn is_allowed_image_url(raw_url: &str) -> bool {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return false;
    }
    let parsed = match Url::parse(trimmed) {
        Ok(u) => u,
        Err(_) => return false,
    };
    if parsed.scheme() != "https" {
        return false;
    }
    let host = match parsed.host_str() {
        Some(h) if !h.is_empty() => h.to_ascii_lowercase(),
        _ => return false,
    };
    if is_private_or_loopback_host(&host) {
        return false;
    }
    ALLOWED_IMAGE_DOMAINS
        .iter()
        .any(|domain| host == *domain || host.ends_with(&format!(".{domain}")))
}

pub fn is_sp_mod_host(raw_url: &str) -> bool {
    let parsed = match Url::parse(raw_url.trim()) {
        Ok(u) => u,
        Err(_) => return false,
    };
    match parsed.host_str() {
        Some(h) => {
            let host = h.to_ascii_lowercase();
            host == "sp-mod.com" || host.ends_with(".sp-mod.com")
        }
        None => false,
    }
}

pub fn is_allowed_external_url(raw_url: &str) -> bool {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() || trimmed.contains('\0') || trimmed.len() > 4096 {
        return false;
    }
    match Url::parse(trimmed) {
        Ok(parsed) => {
            (parsed.scheme() == "https" || parsed.scheme() == "http")
                && parsed.host_str().map(|h| !h.is_empty()).unwrap_or(false)
        }
        Err(_) => false,
    }
}

/// Validates a download URL before initiating or following a redirect hop.
/// Enforces HTTPS by default, rejects private/loopback hosts, and prevents HTTPS->HTTP downgrades.
pub fn validate_download_url(
    target_url: &str,
    allow_insecure_http: bool,
    previous_url: Option<&str>,
) -> Result<Url, SecurityError> {
    let trimmed = target_url.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err(SecurityError::InvalidUrl(
            "Download URL must be a non-empty string without null bytes.".into(),
        ));
    }
    let parsed = Url::parse(trimmed)
        .map_err(|e| SecurityError::InvalidUrl(format!("Invalid download URL: {e}")))?;

    let scheme = parsed.scheme();
    if scheme != "https" && scheme != "http" {
        return Err(SecurityError::InvalidUrl(format!(
            "Unsupported download protocol \"{scheme}:\". Only HTTPS is allowed."
        )));
    }

    if let Some(prev) = previous_url {
        if let Ok(prev_parsed) = Url::parse(prev) {
            if prev_parsed.scheme() == "https" && scheme == "http" {
                return Err(SecurityError::InvalidUrl(
                    "Blocked insecure redirect downgrade from HTTPS to HTTP.".into(),
                ));
            }
        }
    }

    if scheme == "http" && !allow_insecure_http {
        return Err(SecurityError::InvalidUrl(
            "Insecure HTTP downloads are blocked by default. Use HTTPS.".into(),
        ));
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| SecurityError::InvalidUrl("Download URL is missing a hostname.".into()))?;

    if !allow_insecure_http && is_private_or_loopback_host(host) {
        return Err(SecurityError::InvalidUrl(format!(
            "Blocked download targeting private or loopback host \"{host}\"."
        )));
    }

    Ok(parsed)
}

/// Lexically resolves `.` and `..` components without requiring the path to exist on disk.
pub fn normalize_lexical_path(path: &Path) -> PathBuf {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(path)
    };

    let mut normalized = PathBuf::new();
    for comp in abs.components() {
        match comp {
            Component::Prefix(p) => normalized.push(p.as_os_str()),
            Component::RootDir => normalized.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            Component::Normal(c) => normalized.push(c),
        }
    }
    normalized
}

fn path_to_slash_lower(path: &Path) -> String {
    path.to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase()
}

/// Strictly asserts that `target_path` is strictly inside `spt_directory` (cannot target root or escape)
/// and does not touch any protected core SPT, BepInEx, or Escape from Tarkov system files.
pub fn assert_safe_spt_target(
    target_path: &Path,
    spt_directory: &Path,
) -> Result<PathBuf, SecurityError> {
    if target_path.as_os_str().is_empty() || spt_directory.as_os_str().is_empty() {
        return Err(SecurityError::UnsafeTarget(
            "assert_safe_spt_target: target_path and spt_directory are required".into(),
        ));
    }

    let resolved_spt = normalize_lexical_path(spt_directory);
    let resolved_target = if target_path.is_absolute() {
        normalize_lexical_path(target_path)
    } else {
        normalize_lexical_path(&resolved_spt.join(target_path))
    };

    let spt_norm = path_to_slash_lower(&resolved_spt);
    let target_norm = path_to_slash_lower(&resolved_target);

    if target_norm == spt_norm || !target_norm.starts_with(&format!("{spt_norm}/")) {
        return Err(SecurityError::UnsafeTarget(format!(
            "Security Violation: Target path \"{}\" escapes or targets SPT root directory \"{}\" directly.",
            target_path.display(),
            spt_directory.display()
        )));
    }

    let rel_lower = &target_norm[spt_norm.len() + 1..];
    for forbidden in FORBIDDEN_SPT_CORE_PATHS {
        if rel_lower == *forbidden || rel_lower.starts_with(&format!("{forbidden}/")) {
            return Err(SecurityError::UnsafeTarget(format!(
                "Integrity Protection: Target path \"{rel_lower}\" targets protected core SPT system path \"{forbidden}\". Operation blocked."
            )));
        }
    }

    Ok(resolved_target)
}

pub fn is_protected_core_item(name_or_rel_path: &str) -> bool {
    let trimmed = name_or_rel_path.trim();
    if trimmed.is_empty() {
        return true;
    }
    let normalized = trimmed.replace('\\', "/").to_ascii_lowercase();
    let base = normalized
        .rsplit('/')
        .next()
        .unwrap_or(&normalized)
        .trim_end_matches(".disabled");
    let base_no_ext = base
        .strip_suffix(".dll")
        .or_else(|| base.strip_suffix(".exe"))
        .unwrap_or(base);

    let protected_set: HashSet<&str> = PROTECTED_CORE_ITEMS.iter().copied().collect();
    if protected_set.contains(base) || protected_set.contains(base_no_ext) {
        return true;
    }

    for forbidden in FORBIDDEN_SPT_CORE_PATHS {
        if normalized == *forbidden
            || normalized.starts_with(&format!("{forbidden}/"))
            || normalized.ends_with(&format!("/{forbidden}"))
        {
            return true;
        }
    }
    false
}

/// Validates an archive entry path and metadata before extraction (fail-closed).
/// Blocks traversal (`..`), absolute paths, UNC shares, Windows drive letters,
/// Alternate Data Streams (`:`), null bytes, and symbolic/hard/reparse links.
pub fn validate_archive_entry_path(
    raw_entry_path: &str,
    meta: &ArchiveEntryMeta,
    destination_dir: Option<&Path>,
) -> Result<String, SecurityError> {
    if raw_entry_path.trim().is_empty() {
        return Err(SecurityError::UnsafeArchive(
            "Unsafe archive entry: empty entry path".into(),
        ));
    }
    if raw_entry_path.contains('\0') {
        return Err(SecurityError::UnsafeArchive(format!(
            "Unsafe archive entry (null byte rejected): \"{raw_entry_path}\""
        )));
    }

    if meta.is_symlink || meta.is_hardlink || meta.is_reparse_point {
        return Err(SecurityError::UnsafeArchive(format!(
            "Unsafe archive entry (symbolic link or reparse point rejected): \"{raw_entry_path}\""
        )));
    }

    if let Some(ref attrs) = meta.attributes {
        let lower = attrs.to_ascii_lowercase();
        if lower.contains("symbol")
            || lower.contains("reparse")
            || lower.contains("junction")
            || lower.contains("symlink")
        {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe archive entry (link attribute rejected): \"{raw_entry_path}\""
            )));
        }
    }

    if let Some(flag) = meta.type_flag {
        if matches!(flag, 'l' | 'h' | '2' | '1') {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe archive entry (link type flag rejected): \"{raw_entry_path}\""
            )));
        }
    }

    if let Some(mode) = meta.posix_mode {
        if (mode & 0o170000) == 0o120000 {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe archive entry (POSIX symlink rejected): \"{raw_entry_path}\""
            )));
        }
    }

    if raw_entry_path.starts_with("\\\\")
        || raw_entry_path.starts_with("//")
        || raw_entry_path.starts_with('/')
        || raw_entry_path.starts_with('\\')
    {
        return Err(SecurityError::UnsafeArchive(format!(
            "Unsafe archive entry (absolute or UNC path rejected): \"{raw_entry_path}\""
        )));
    }

    if raw_entry_path.contains(':') {
        return Err(SecurityError::UnsafeArchive(format!(
            "Unsafe archive entry (drive path or Windows Alternate Data Stream rejected): \"{raw_entry_path}\""
        )));
    }

    let normalized = raw_entry_path.replace('\\', "/");
    for seg in normalized.split('/') {
        if seg == ".." {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe archive entry (path traversal \"..\" rejected): \"{raw_entry_path}\""
            )));
        }
    }

    if let Some(dest) = destination_dir {
        let resolved_dest = normalize_lexical_path(dest);
        let resolved_target = normalize_lexical_path(&resolved_dest.join(&normalized));
        let dest_norm = path_to_slash_lower(&resolved_dest);
        let target_norm = path_to_slash_lower(&resolved_target);
        if target_norm != dest_norm && !target_norm.starts_with(&format!("{dest_norm}/")) {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe archive entry (escapes staging directory): \"{raw_entry_path}\""
            )));
        }
    }

    Ok(normalized)
}

pub fn assert_archive_manifest_within_limits(
    file_count: usize,
    total_uncompressed_bytes: u64,
    compressed_bytes: u64,
    limits: &ResourceLimits,
) -> Result<(), SecurityError> {
    if file_count > limits.max_files {
        return Err(SecurityError::ArchiveLimitExceeded(format!(
            "Archive exceeds maximum file count limit ({file_count} files > {} allowed).",
            limits.max_files
        )));
    }
    if total_uncompressed_bytes > limits.max_extracted_bytes {
        let actual_gb = total_uncompressed_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
        let max_gb = limits.max_extracted_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
        return Err(SecurityError::ArchiveLimitExceeded(format!(
            "Archive exceeds maximum uncompressed size limit ({actual_gb:.2} GB > {max_gb:.2} GB allowed)."
        )));
    }
    if total_uncompressed_bytes > limits.ratio_threshold_bytes && compressed_bytes > 0 {
        let ratio = total_uncompressed_bytes as f64 / compressed_bytes as f64;
        if ratio > limits.max_compression_ratio {
            return Err(SecurityError::ArchiveLimitExceeded(format!(
                "Archive rejected due to extreme compression ratio ({ratio:.1}:1 exceeds {:.0}:1 safety limit).",
                limits.max_compression_ratio
            )));
        }
    }
    Ok(())
}

/// Files that users or mods routinely mutate at runtime MUST be copied (never hardlinked)
/// so edits never corrupt the immutable `.blacksite_library` depot.
pub fn is_mutable_config_file(path: &Path) -> bool {
    let lower = path.to_string_lossy().replace('\\', "/").to_ascii_lowercase();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if matches!(
        ext.as_str(),
        "cfg" | "ini" | "toml" | "yaml" | "yml" | "jsonc" | "xml" | "txt"
    ) {
        return true;
    }

    if ext == "json" {
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if matches!(
            file_name.as_str(),
            "package.json" | "package-lock.json" | "tsconfig.json" | "manifest.json" | "deps.json"
        ) {
            return false;
        }
        return lower.contains("/config/")
            || lower.contains("/configs/")
            || lower.contains("/cfg/")
            || file_name.contains("config")
            || file_name.contains("settings");
    }

    false
}

pub fn should_deep_merge_config_on_update(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    (ext == "json" || ext == "jsonc") && is_mutable_config_file(path)
}

/// Bounded 2 MB rotating crash logger matching Electron's crash log path & behavior.
pub fn log_fatal_error(context: &str, message: &str) {
    let base = dirs::data_local_dir()
        .or_else(dirs::config_dir)
        .unwrap_or_else(std::env::temp_dir);
    let crash_dir = base.join("blacksite-mod-manager");
    let crash_log = crash_dir.join("crash.log");

    if fs::create_dir_all(&crash_dir).is_err() {
        return;
    }

    if let Ok(meta) = fs::metadata(&crash_log) {
        if meta.len() > MAX_CRASH_LOG_BYTES {
            let backup = crash_dir.join("crash.log.old");
            let _ = fs::remove_file(&backup);
            let _ = fs::rename(&crash_log, &backup);
        }
    }

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&crash_log) {
        let line = format!(
            "[{}] [{}] {}\n{}\n",
            Utc::now().to_rfc3339(),
            context,
            message,
            "-".repeat(72)
        );
        let _ = file.write_all(line.as_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_archive_traversal_unc_drive_ads_and_symlinks() {
        let staging = PathBuf::from("/tmp/blacksite-staging-test");
        let default_meta = ArchiveEntryMeta::default();

        assert!(validate_archive_entry_path("../escape.dll", &default_meta, Some(&staging)).is_err());
        assert!(validate_archive_entry_path("a/../../escape.dll", &default_meta, Some(&staging)).is_err());
        assert!(validate_archive_entry_path("/etc/passwd", &default_meta, Some(&staging)).is_err());
        assert!(validate_archive_entry_path("\\\\server\\share\\x.dll", &default_meta, Some(&staging)).is_err());
        assert!(validate_archive_entry_path("C:\\Windows\\win.ini", &default_meta, Some(&staging)).is_err());
        assert!(validate_archive_entry_path("mod/readme.txt:hidden", &default_meta, Some(&staging)).is_err());

        let symlink_meta = ArchiveEntryMeta {
            is_symlink: true,
            ..Default::default()
        };
        assert!(validate_archive_entry_path("BepInEx/plugins/link", &symlink_meta, Some(&staging)).is_err());

        let posix_link = ArchiveEntryMeta {
            posix_mode: Some(0o120777),
            ..Default::default()
        };
        assert!(validate_archive_entry_path("BepInEx/plugins/link", &posix_link, Some(&staging)).is_err());

        let valid = validate_archive_entry_path("BepInEx/plugins/SAIN/SAIN.dll", &default_meta, Some(&staging));
        assert_eq!(valid.unwrap(), "BepInEx/plugins/SAIN/SAIN.dll");
    }

    #[test]
    fn enforces_archive_manifest_resource_limits() {
        let limits = ResourceLimits {
            max_download_bytes: 100 * 1024 * 1024,
            max_extracted_bytes: 50 * 1024 * 1024,
            max_files: 100,
            max_compression_ratio: 50.0,
            ratio_threshold_bytes: 1024 * 1024,
        };

        assert!(assert_archive_manifest_within_limits(101, 1024, 512, &limits).is_err());
        assert!(assert_archive_manifest_within_limits(5, 60 * 1024 * 1024, 30 * 1024 * 1024, &limits).is_err());
        assert!(assert_archive_manifest_within_limits(5, 10 * 1024 * 1024, 100 * 1024, &limits).is_err());
        assert!(assert_archive_manifest_within_limits(20, 5 * 1024 * 1024, 2 * 1024 * 1024, &limits).is_ok());
    }

    #[test]
    fn validates_download_urls_and_blocks_ssrf_and_downgrade() {
        assert!(validate_download_url("https://files.sp-mod.com/mod.zip", false, None).is_ok());
        assert!(validate_download_url("http://files.sp-mod.com/mod.zip", false, None).is_err());
        assert!(
            validate_download_url(
                "http://files.sp-mod.com/mod.zip",
                true,
                Some("https://files.sp-mod.com/redirect")
            )
            .is_err()
        );
        assert!(validate_download_url("https://127.0.0.1/secret.zip", false, None).is_err());
        assert!(validate_download_url("https://169.254.169.254/latest/meta-data/", false, None).is_err());
        assert!(validate_download_url("https://192.168.1.1/file.zip", false, None).is_err());
    }

    #[test]
    fn validates_image_allowlist_and_private_hosts() {
        assert!(is_allowed_image_url("https://files.sp-mod.com/mods/123.png"));
        assert!(is_allowed_image_url("https://raw.githubusercontent.com/Manpig01/Blacksite_Mod_Manager/main/public/emblem.png"));
        assert!(!is_allowed_image_url("http://files.sp-mod.com/mods/123.png"));
        assert!(!is_allowed_image_url("https://127.0.0.1/secret.png"));
        assert!(!is_allowed_image_url("https://sp-mod.com.evil.org/phish.png"));
        assert!(is_private_or_loopback_host("172.16.0.5"));
        assert!(is_private_or_loopback_host("fd00::1"));
        assert!(!is_private_or_loopback_host("files.sp-mod.com"));
    }

    #[test]
    fn enforces_spt_root_confinement_and_core_protection() {
        let root = PathBuf::from("/tmp/spt-root");
        assert!(assert_safe_spt_target(&root, &root).is_err());
        assert!(assert_safe_spt_target(&root.join("../outside"), &root).is_err());
        assert!(assert_safe_spt_target(&root.join("BepInEx/plugins/spt/spt-core.dll"), &root).is_err());
        assert!(assert_safe_spt_target(&root.join("EscapeFromTarkov.exe"), &root).is_err());
        assert!(assert_safe_spt_target(&root.join("SPT/user/mods/MyCustomMod"), &root).is_ok());
        assert!(is_protected_core_item("BepInEx/plugins/spt"));
        assert!(!is_protected_core_item("SAIN"));
    }
}
