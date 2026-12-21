use crate::security::{
    assert_archive_manifest_within_limits, normalize_lexical_path, validate_archive_entry_path,
    ArchiveEntryMeta, ResourceLimits, SecurityError,
};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use walkdir::WalkDir;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug)]
pub struct ExtractionError {
    pub message: String,
    pub code: String,
    pub can_manual_extract: bool,
    pub format: Option<String>,
}

impl std::fmt::Display for ExtractionError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for ExtractionError {}

impl From<SecurityError> for ExtractionError {
    fn from(err: SecurityError) -> Self {
        Self {
            code: err.code().to_string(),
            message: err.to_string(),
            can_manual_extract: false,
            format: None,
        }
    }
}

/// Detects archive format from leading magic bytes (`zip`, `7z`, `rar`, `tar.gz`).
pub fn detect_archive_format(file_path: &Path) -> Option<&'static str> {
    let mut file = File::open(file_path).ok()?;
    let mut buf = [0u8; 8];
    let n = file.read(&mut buf).ok()?;
    if n < 4 {
        return None;
    }
    if buf[0] == 0x50 && buf[1] == 0x4b {
        return Some("zip");
    }
    if buf[0] == 0x37 && buf[1] == 0x7a && buf[2] == 0xbc && buf[3] == 0xaf {
        return Some("7z");
    }
    if buf[0] == 0x52 && buf[1] == 0x61 && buf[2] == 0x72 && buf[3] == 0x21 {
        return Some("rar");
    }
    if buf[0] == 0x1f && buf[1] == 0x8b {
        return Some("tar.gz");
    }
    None
}

pub fn get_extraction_thread_count(performance_mode: &str) -> usize {
    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    match performance_mode {
        "turbo" => cores.max(4),
        "smooth" => (cores / 2).max(2),
        _ => cores.saturating_sub(2).max(2),
    }
}

/// Resolves a local 7-Zip executable across app data, bundled resources, and standard OS paths.
pub fn resolve_7za_binary() -> Option<PathBuf> {
    let is_win = cfg!(windows);
    let bin_subdir = if is_win {
        "win"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    };
    let exe_name = if is_win { "7za.exe" } else { "7za" };

    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Some(data_dir) = dirs::data_dir() {
        candidates.push(data_dir.join("Blacksite Mod Manager").join("bin").join(exe_name));
    }
    candidates.push(std::env::temp_dir().join("blacksite-bin").join(exe_name));

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("bin").join(bin_subdir).join(exe_name));
            candidates.push(exe_dir.join("bin").join(exe_name));
            candidates.push(exe_dir.join("resources").join("bin").join(bin_subdir).join(exe_name));
            candidates.push(exe_dir.join(exe_name));
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(
            cwd.join("node_modules")
                .join("7zip-bin")
                .join(bin_subdir)
                .join("x64")
                .join(exe_name),
        );
    }

    if is_win {
        candidates.push(PathBuf::from(r"C:\Program Files\7-Zip\7z.exe"));
        candidates.push(PathBuf::from(r"C:\Program Files (x86)\7-Zip\7z.exe"));
        candidates.push(PathBuf::from(r"C:\ProgramData\chocolatey\bin\7z.exe"));
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local_app).join("Programs").join("7-Zip").join("7z.exe"));
        }
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join("scoop").join("shims").join("7z.exe"));
        }
    } else {
        candidates.push(PathBuf::from("/usr/bin/7za"));
        candidates.push(PathBuf::from("/usr/bin/7z"));
        candidates.push(PathBuf::from("/usr/local/bin/7za"));
    }

    candidates.into_iter().find(|p| p.is_file())
}

fn resolve_tar_binary() -> Option<PathBuf> {
    if cfg!(windows) {
        let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let cand = PathBuf::from(sys_root).join("System32").join("tar.exe");
        if cand.is_file() {
            return Some(cand);
        }
        return Some(PathBuf::from("tar.exe"));
    }
    Some(PathBuf::from("tar"))
}

fn configure_hidden(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

/// Walks the extracted staging tree with `symlink_metadata` (never following symlinks) to verify
/// zero symlinks, zero Alternate Data Streams, zero staging escapes, and compliance with limits.
pub fn verify_extracted_staging_tree(
    destination_dir: &Path,
    limits: &ResourceLimits,
) -> Result<(usize, u64), SecurityError> {
    let resolved_dest = normalize_lexical_path(destination_dir);
    if !resolved_dest.exists() {
        return Ok((0, 0));
    }

    let dest_prefix = resolved_dest
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase();

    let mut file_count: usize = 0;
    let mut total_bytes: u64 = 0;

    for entry_res in WalkDir::new(&resolved_dest).follow_links(false) {
        let entry = entry_res.map_err(|e| {
            SecurityError::UnsafeArchive(format!("Failed scanning extracted staging entry: {e}"))
        })?;
        let path = entry.path();
        if path == resolved_dest {
            continue;
        }

        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if name.contains(':') {
                return Err(SecurityError::UnsafeArchive(format!(
                    "Unsafe extracted entry (Alternate Data Stream rejected): \"{name}\""
                )));
            }
        }

        let resolved_entry = normalize_lexical_path(path);
        let entry_norm = resolved_entry
            .to_string_lossy()
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_ascii_lowercase();
        if !entry_norm.starts_with(&format!("{dest_prefix}/")) {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe extracted entry (escaped staging root): \"{}\"",
                path.display()
            )));
        }

        let lstat = fs::symlink_metadata(path).map_err(|e| {
            SecurityError::UnsafeArchive(format!("Unable to stat extracted entry: {e}"))
        })?;
        let ftype = lstat.file_type();
        if ftype.is_symlink() {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe extracted entry (symbolic link rejected in staging): \"{}\"",
                path.display()
            )));
        }
        if ftype.is_file() {
            file_count += 1;
            total_bytes = total_bytes.saturating_add(lstat.len());
            if file_count > limits.max_files {
                return Err(SecurityError::ArchiveLimitExceeded(format!(
                    "Extracted file count ({file_count}) exceeds limit ({}).",
                    limits.max_files
                )));
            }
            if total_bytes > limits.max_extracted_bytes {
                return Err(SecurityError::ArchiveLimitExceeded(format!(
                    "Extracted total size ({total_bytes} bytes) exceeds limit ({} bytes).",
                    limits.max_extracted_bytes
                )));
            }
        } else if !ftype.is_dir() {
            return Err(SecurityError::UnsafeArchive(format!(
                "Unsafe extracted entry (unsupported special file type): \"{}\"",
                path.display()
            )));
        }
    }

    Ok((file_count, total_bytes))
}

/// Validates and extracts a ZIP archive natively in pure Rust with fail-closed security checks.
fn extract_zip_native<F>(
    archive_path: &Path,
    destination_dir: &Path,
    compressed_bytes: u64,
    limits: &ResourceLimits,
    on_progress: &mut F,
) -> Result<(), ExtractionError>
where
    F: FnMut(u8, &str),
{
    let file = File::open(archive_path).map_err(|e| ExtractionError {
        message: format!("Failed to open ZIP archive: {e}"),
        code: "ERR_EXTRACTION_FAILED".into(),
        can_manual_extract: true,
        format: Some("zip".into()),
    })?;

    let mut archive = zip::ZipArchive::new(file).map_err(|e| ExtractionError {
        message: format!("Failed to parse ZIP central directory: {e}"),
        code: "ERR_EXTRACTION_FAILED".into(),
        can_manual_extract: true,
        format: Some("zip".into()),
    })?;

    // Pass 1: Fail-closed manifest validation before writing a single byte to disk
    let total_entries = archive.len();
    let mut file_count: usize = 0;
    let mut total_uncompressed: u64 = 0;

    for i in 0..total_entries {
        let entry = archive.by_index(i).map_err(|e| ExtractionError {
            message: format!("Failed inspecting ZIP entry #{i}: {e}"),
            code: "ERR_EXTRACTION_FAILED".into(),
            can_manual_extract: true,
            format: Some("zip".into()),
        })?;

        let meta = ArchiveEntryMeta {
            posix_mode: entry.unix_mode(),
            is_symlink: entry
                .unix_mode()
                .map(|m| (m & 0o170000) == 0o120000)
                .unwrap_or(false),
            ..Default::default()
        };

        validate_archive_entry_path(entry.name(), &meta, Some(destination_dir))?;

        if !entry.is_dir() {
            file_count += 1;
            total_uncompressed = total_uncompressed.saturating_add(entry.size());
        }
        assert_archive_manifest_within_limits(
            file_count,
            total_uncompressed,
            compressed_bytes,
            limits,
        )?;
    }

    // Pass 2: Extract validated entries cleanly with running byte ceiling enforcement
    fs::create_dir_all(destination_dir).map_err(|e| ExtractionError {
        message: format!("Failed to create staging directory: {e}"),
        code: "ERR_FS_WRITE".into(),
        can_manual_extract: false,
        format: Some("zip".into()),
    })?;

    let mut written_bytes: u64 = 0;
    let mut copy_buf = vec![0u8; 256 * 1024];
    for i in 0..total_entries {
        let mut entry = archive.by_index(i).map_err(|e| ExtractionError {
            message: format!("Failed reading ZIP entry #{i}: {e}"),
            code: "ERR_EXTRACTION_FAILED".into(),
            can_manual_extract: true,
            format: Some("zip".into()),
        })?;

        let safe_rel = validate_archive_entry_path(
            entry.name(),
            &ArchiveEntryMeta {
                posix_mode: entry.unix_mode(),
                ..Default::default()
            },
            Some(destination_dir),
        )?;

        let out_path = destination_dir.join(&safe_rel);
        if entry.is_dir() || safe_rel.ends_with('/') {
            fs::create_dir_all(&out_path).map_err(|e| ExtractionError {
                message: format!("Failed creating extracted folder: {e}"),
                code: "ERR_FS_WRITE".into(),
                can_manual_extract: false,
                format: Some("zip".into()),
            })?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| ExtractionError {
                    message: format!("Failed creating extracted parent folder: {e}"),
                    code: "ERR_FS_WRITE".into(),
                    can_manual_extract: false,
                    format: Some("zip".into()),
                })?;
            }
            let out_file = File::create(&out_path).map_err(|e| ExtractionError {
                message: format!("Failed creating extracted file: {e}"),
                code: "ERR_FS_WRITE".into(),
                can_manual_extract: false,
                format: Some("zip".into()),
            })?;
            let mut writer = io::BufWriter::with_capacity(256 * 1024, out_file);

            loop {
                let n = entry.read(&mut copy_buf).map_err(|e| ExtractionError {
                    message: format!("Failed decompressing ZIP entry: {e}"),
                    code: "ERR_EXTRACTION_FAILED".into(),
                    can_manual_extract: true,
                    format: Some("zip".into()),
                })?;
                if n == 0 {
                    break;
                }
                written_bytes = written_bytes.saturating_add(n as u64);
                if written_bytes > limits.max_extracted_bytes {
                    return Err(SecurityError::ArchiveLimitExceeded(format!(
                        "Actual extracted ZIP payload exceeded limit ({} bytes).",
                        limits.max_extracted_bytes
                    ))
                    .into());
                }
                writer.write_all(&copy_buf[..n]).map_err(|e| ExtractionError {
                    message: format!("Failed writing extracted ZIP entry: {e}"),
                    code: "ERR_FS_WRITE".into(),
                    can_manual_extract: false,
                    format: Some("zip".into()),
                })?;
            }
            writer.flush().map_err(|e| ExtractionError {
                message: format!("Failed flushing extracted ZIP entry: {e}"),
                code: "ERR_FS_WRITE".into(),
                can_manual_extract: false,
                format: Some("zip".into()),
            })?;
        }

        if total_entries > 0 && (i % 15 == 0 || i + 1 == total_entries) {
            let pct = (((i + 1) as f64 / total_entries as f64) * 95.0).round() as u8;
            on_progress(pct.clamp(5, 95), "Extracting ZIP (Native Rust)...");
        }
    }

    Ok(())
}

/// Inspects a 7z/RAR/ZIP archive manifest via `7za l -slt -ba` before extracting.
fn inspect_manifest_via_7za(
    bin_7za: &Path,
    archive_path: &Path,
    destination_dir: &Path,
    compressed_bytes: u64,
    limits: &ResourceLimits,
) -> Result<(), ExtractionError> {
    let mut cmd = Command::new(bin_7za);
    cmd.args(["l", "-slt", "-ba"])
        .arg(archive_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_hidden(&mut cmd);

    let output = cmd.output().map_err(|e| ExtractionError {
        message: format!("Failed spawning 7za manifest inspection: {e}"),
        code: "ERR_EXTRACTION_FAILED".into(),
        can_manual_extract: true,
        format: None,
    })?;

    if !output.status.success() && output.status.code() != Some(1) {
        return Err(ExtractionError {
            message: format!(
                "7za manifest inspection failed with exit code {:?}",
                output.status.code()
            ),
            code: "ERR_EXTRACTION_FAILED".into(),
            can_manual_extract: true,
            format: None,
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut file_count: usize = 0;
    let mut total_uncompressed: u64 = 0;

    let mut cur_path: Option<String> = None;
    let mut cur_size: u64 = 0;
    let mut cur_is_dir = false;
    let mut cur_attrs: Option<String> = None;
    let mut cur_symlink = false;

    let flush_entry = |cur_path: &mut Option<String>,
                       cur_size: &mut u64,
                       cur_is_dir: &mut bool,
                       cur_attrs: &mut Option<String>,
                       cur_symlink: &mut bool,
                       file_count: &mut usize,
                       total_uncompressed: &mut u64|
     -> Result<(), ExtractionError> {
        if let Some(p) = cur_path.take() {
            let meta = ArchiveEntryMeta {
                is_symlink: *cur_symlink,
                attributes: cur_attrs.take(),
                ..Default::default()
            };
            validate_archive_entry_path(&p, &meta, Some(destination_dir))?;
            if !*cur_is_dir {
                *file_count += 1;
                *total_uncompressed = total_uncompressed.saturating_add(*cur_size);
            }
            assert_archive_manifest_within_limits(
                *file_count,
                *total_uncompressed,
                compressed_bytes,
                limits,
            )?;
        }
        *cur_size = 0;
        *cur_is_dir = false;
        *cur_attrs = None;
        *cur_symlink = false;
        Ok(())
    };

    for raw_line in stdout.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.is_empty() {
            flush_entry(
                &mut cur_path,
                &mut cur_size,
                &mut cur_is_dir,
                &mut cur_attrs,
                &mut cur_symlink,
                &mut file_count,
                &mut total_uncompressed,
            )?;
            continue;
        }
        if let Some((k, v)) = line.split_once(" = ") {
            match k.trim().to_ascii_lowercase().as_str() {
                "path" => cur_path = Some(v.to_string()),
                "size" => cur_size = v.trim().parse::<u64>().unwrap_or(0),
                "folder" => cur_is_dir = v.trim() == "+",
                "attributes" => {
                    let attr = v.trim().to_string();
                    if attr.starts_with('D') {
                        cur_is_dir = true;
                    }
                    let lower = attr.to_ascii_lowercase();
                    if lower.contains("symlink") || lower.contains("reparse") {
                        cur_symlink = true;
                    }
                    cur_attrs = Some(attr);
                }
                "symbolic link" if !v.trim().is_empty() => {
                    cur_symlink = true;
                }
                "mode" if v.trim().starts_with('l') => {
                    cur_symlink = true;
                }
                _ => {}
            }
        }
    }

    flush_entry(
        &mut cur_path,
        &mut cur_size,
        &mut cur_is_dir,
        &mut cur_attrs,
        &mut cur_symlink,
        &mut file_count,
        &mut total_uncompressed,
    )?;

    Ok(())
}

/// Fail-closed multi-engine archive extraction:
/// 1. Native Rust ZIP extraction for `.zip` archives.
/// 2. Pre-validated 7-Zip extraction (strictly without `-spf`) for `.7z`, `.rar`, or fallback.
/// 3. System `tar` fallback for `.tar.gz` / `.zip`.
///
/// Always verifies the extracted staging tree with `lstat` and wipes staging on any failure.
pub fn extract_archive<F>(
    archive_path: &Path,
    destination_dir: &Path,
    performance_mode: &str,
    limits: &ResourceLimits,
    mut on_progress: F,
) -> Result<(), ExtractionError>
where
    F: FnMut(u8, &str),
{
    let wipe_staging = || {
        if destination_dir.exists() {
            let _ = fs::remove_dir_all(destination_dir);
        }
    };

    let archive_meta = fs::metadata(archive_path).map_err(|e| ExtractionError {
        message: format!("Archive file not accessible: {e}"),
        code: "ERR_EXTRACTION_FAILED".into(),
        can_manual_extract: true,
        format: None,
    })?;
    let compressed_bytes = archive_meta.len();
    if compressed_bytes > limits.max_download_bytes {
        return Err(SecurityError::ArchiveLimitExceeded(format!(
            "Archive size ({compressed_bytes} bytes) exceeds maximum allowed ({} bytes).",
            limits.max_download_bytes
        ))
        .into());
    }

    let format = detect_archive_format(archive_path).map(|s| s.to_string());
    let is_zip = format.as_deref() == Some("zip")
        || (format.is_none()
            && archive_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.eq_ignore_ascii_case("zip"))
                .unwrap_or(false));

    // 1. Native Rust ZIP extractor (zero external binary dependency, instant fail-closed validation)
    if is_zip {
        on_progress(10, "Validating & extracting ZIP (Native Rust)...");
        match extract_zip_native(
            archive_path,
            destination_dir,
            compressed_bytes,
            limits,
            &mut on_progress,
        ) {
            Ok(()) => {
                if let Err(err) = verify_extracted_staging_tree(destination_dir, limits) {
                    wipe_staging();
                    return Err(err.into());
                }
                on_progress(100, "Extraction complete");
                return Ok(());
            }
            Err(err) => {
                wipe_staging();
                if err.code == "ERR_UNSAFE_ARCHIVE" || err.code == "ERR_ARCHIVE_LIMIT_EXCEEDED" {
                    return Err(err);
                }
            }
        }
    }

    // 2. 7-Zip extractor (strictly without -spf, with pre-extraction manifest inspection)
    if let Some(bin_7za) = resolve_7za_binary() {
        on_progress(15, "Inspecting archive manifest (7-Zip)...");
        match inspect_manifest_via_7za(
            &bin_7za,
            archive_path,
            destination_dir,
            compressed_bytes,
            limits,
        ) {
            Ok(()) => {
                let _ = fs::create_dir_all(destination_dir);
                let threads = get_extraction_thread_count(performance_mode);
                let clean_dest = destination_dir
                    .to_string_lossy()
                    .trim_end_matches(['/', '\\'])
                    .to_string();

                on_progress(35, "Extracting archive (7-Zip Multi-core)...");
                let mut cmd = Command::new(&bin_7za);
                // Security invariant: NEVER pass -spf to 7za
                cmd.args(["x"])
                    .arg(archive_path)
                    .args([
                        "-y",
                        "-aoa",
                        "-bb0",
                        "-bso0",
                        "-bsp0",
                        &format!("-o{clean_dest}"),
                        &format!("-mmt={threads}"),
                    ])
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                configure_hidden(&mut cmd);

                if let Ok(out) = cmd.output() {
                    if out.status.success() || out.status.code() == Some(1) {
                        if let Err(err) = verify_extracted_staging_tree(destination_dir, limits) {
                            wipe_staging();
                            return Err(err.into());
                        }
                        on_progress(100, "Extraction complete");
                        return Ok(());
                    }
                }
                wipe_staging();
            }
            Err(err) => {
                wipe_staging();
                if err.code == "ERR_UNSAFE_ARCHIVE" || err.code == "ERR_ARCHIVE_LIMIT_EXCEEDED" {
                    return Err(err);
                }
            }
        }
    }

    // 3. System tar fallback (tar.gz / zip only)
    if format.as_deref() != Some("7z") && format.as_deref() != Some("rar") {
        if let Some(tar_bin) = resolve_tar_binary() {
            // Inspect tar listing first
            let mut list_cmd = Command::new(&tar_bin);
            list_cmd
                .args(["-tvf"])
                .arg(archive_path)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            configure_hidden(&mut list_cmd);

            if let Ok(list_out) = list_cmd.output() {
                if list_out.status.success() {
                    let stdout = String::from_utf8_lossy(&list_out.stdout);
                    let mut file_count = 0usize;
                    let mut total_uncompressed = 0u64;
                    for line in stdout.lines().filter(|l| !l.trim().is_empty()) {
                        let first = line.chars().next();
                        let is_link = matches!(first, Some('l' | 'h')) || line.contains(" -> ");
                        let is_dir = matches!(first, Some('d'));
                        let parts: Vec<&str> = line.split_whitespace().collect();
                        let size_val = parts
                            .get(4)
                            .and_then(|s| s.parse::<u64>().ok())
                            .unwrap_or(0);
                        let entry_path = if parts.len() >= 9 {
                            parts[8..].join(" ")
                        } else {
                            parts.last().copied().unwrap_or("").to_string()
                        };
                        let meta = ArchiveEntryMeta {
                            is_symlink: is_link,
                            type_flag: first,
                            ..Default::default()
                        };
                        if let Err(err) =
                            validate_archive_entry_path(&entry_path, &meta, Some(destination_dir))
                        {
                            wipe_staging();
                            return Err(err.into());
                        }
                        if !is_dir {
                            file_count += 1;
                            total_uncompressed = total_uncompressed.saturating_add(size_val);
                        }
                        if let Err(err) = assert_archive_manifest_within_limits(
                            file_count,
                            total_uncompressed,
                            compressed_bytes,
                            limits,
                        ) {
                            wipe_staging();
                            return Err(err.into());
                        }
                    }

                    let _ = fs::create_dir_all(destination_dir);
                    let mut extract_cmd = Command::new(&tar_bin);
                    extract_cmd
                        .args(["-xf"])
                        .arg(archive_path)
                        .args(["-C"])
                        .arg(destination_dir)
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped());
                    configure_hidden(&mut extract_cmd);

                    if let Ok(ext_out) = extract_cmd.output() {
                        if ext_out.status.success() {
                            if let Err(err) = verify_extracted_staging_tree(destination_dir, limits)
                            {
                                wipe_staging();
                                return Err(err.into());
                            }
                            on_progress(100, "Extraction complete");
                            return Ok(());
                        }
                    }
                    wipe_staging();
                }
            }
        }
    }

    wipe_staging();
    let size_mb = compressed_bytes as f64 / (1024.0 * 1024.0);
    Err(ExtractionError {
        message: format!(
            "Unable to extract archive with any available engine. Format: {}, Size: {size_mb:.1} MB",
            format.as_deref().unwrap_or("unknown")
        ),
        code: "ERR_EXTRACTION_FAILED".into(),
        can_manual_extract: true,
        format,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::tempdir;
    use zip::write::SimpleFileOptions;

    #[test]
    fn extract_archive_fails_closed_on_zip_slip_and_cleans_staging() {
        let tmp = tempdir().unwrap();
        let zip_path = tmp.path().join("malicious.zip");
        let staging = tmp.path().join("staging");

        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("../escaped.dll", SimpleFileOptions::default())
                .unwrap();
            writer.write_all(b"evil").unwrap();
            writer.finish().unwrap();
        }

        let res = extract_archive(
            &zip_path,
            &staging,
            "balanced",
            &ResourceLimits::default(),
            |_, _| {},
        );
        assert!(res.is_err());
        assert_eq!(res.unwrap_err().code, "ERR_UNSAFE_ARCHIVE");
        assert!(!staging.exists(), "Staging directory must be wiped on unsafe archive");
    }

    #[test]
    fn extract_archive_extracts_safe_zip_natively() {
        let tmp = tempdir().unwrap();
        let zip_path = tmp.path().join("safe.zip");
        let staging = tmp.path().join("staging");

        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("BepInEx/plugins/TestMod/TestMod.dll", SimpleFileOptions::default())
                .unwrap();
            writer.write_all(b"MZ-test-binary").unwrap();
            writer.finish().unwrap();
        }

        let res = extract_archive(
            &zip_path,
            &staging,
            "balanced",
            &ResourceLimits::default(),
            |_, _| {},
        );
        assert!(res.is_ok());
        assert!(staging.join("BepInEx/plugins/TestMod/TestMod.dll").is_file());
    }
}
