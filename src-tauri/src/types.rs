use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub is_tauri: bool,
    pub platform: String,
    pub version: String,
    pub cpu_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PopulatedLayoutInfo {
    pub rel_path: String,
    pub count: usize,
    pub mods: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateModInfo {
    pub name: String,
    pub mod_name: String,
    pub locations: Vec<String>,
    pub layouts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSptDirectoryInfo {
    pub normalized_path: String,
    pub exists: bool,
    pub is_valid_spt_root: bool,
    pub spt_version: Option<String>,
    pub detected_server_binary: Option<String>,
    pub server_mod_path: String,
    pub client_mod_path: String,
    pub is_spt4x_layout: bool,
    pub is_layout_ambiguous: bool,
    pub layout_ambiguous: bool,
    pub ambiguous_layouts: Vec<String>,
    pub populated_server_layouts: Vec<PopulatedLayoutInfo>,
    pub duplicate_mods: Vec<DuplicateModInfo>,
    pub layout_warning: Option<String>,
    pub layout_evidence: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectSptDirectoryParams {
    pub spt_directory: Option<String>,
    pub target_path: Option<String>,
    pub preferred_spt_version: Option<String>,
    pub preferred_server_mod_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInstallProgressEvent {
    pub queue_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mod_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stage: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percent: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes_received: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download_speed: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInstallModParams {
    pub queue_id: String,
    pub spt_directory: String,
    pub spt_version: String,
    pub preferred_server_mod_path: Option<String>,
    pub mod_name: String,
    pub author: Option<String>,
    pub version: Option<String>,
    pub download_url: Option<String>,
    pub archive_base64: Option<String>,
    pub archive_file_path: Option<String>,
    pub archive_file_name: Option<String>,
    pub performance_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInstallModResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status_code: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub can_manual_extract: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub archive_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub destination_dir: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub archive_size_mb: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_paths: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelInstallResult {
    pub success: bool,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUninstallModParams {
    pub spt_directory: String,
    pub server_path: Option<String>,
    pub client_path: Option<String>,
    pub mod_name: Option<String>,
    pub client_paths: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FailedRemoval {
    pub path: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUninstallResult {
    pub success: bool,
    pub deleted_count: usize,
    pub deleted_paths: Vec<String>,
    pub skipped_protected: Vec<String>,
    pub failed_removals: Vec<FailedRemoval>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopToggleDisableParams {
    pub spt_directory: String,
    pub server_path: Option<String>,
    pub client_path: Option<String>,
    pub client_paths: Option<Vec<String>>,
    pub disable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopToggleDisableResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_path: Option<String>,
    pub client_paths: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanInstalledModsParams {
    pub spt_directory: String,
    pub preferred_server_mod_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModConfigFile {
    pub id: String,
    pub name: String,
    pub relative_path: String,
    pub format: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedInstalledMod {
    pub id: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub kind: String,
    pub spt_version: String,
    pub fika_compatibility: bool,
    pub install_date: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_paths: Option<Vec<String>>,
    pub is_disabled: bool,
    pub has_update: bool,
    pub latest_version: String,
    pub config_files: Vec<ModConfigFile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inferred_guid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_patcher: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duplicate_locations: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveModConfigParams {
    pub spt_directory: String,
    pub relative_path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveModConfigResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saved_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SptDirectoryParam {
    pub spt_directory: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelinkVfsProfileParams {
    pub spt_directory: String,
    #[serde(default)]
    pub enabled_mod_ids: Vec<String>,
    #[serde(default)]
    pub disabled_mod_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopVfsRelinkResult {
    pub success: bool,
    pub switched_count: usize,
    pub duration_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SptPlayerProfile {
    pub id: String,
    pub name: String,
    pub side: String,
    pub level: u32,
    pub experience: u64,
    pub edition: String,
    pub wipe_version: String,
    pub last_played: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopClearTempResult {
    pub success: bool,
    pub reclaimed_bytes: u64,
    pub deleted_count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchSptParams {
    pub spt_directory: String,
    pub spt_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchSptResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub already_running: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_exe: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSptStatusResult {
    pub is_running: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    pub has_launched_client: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopServerLogEvent {
    pub text: String,
    pub level: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SptClientLaunchedEvent {
    pub launcher_name: String,
    pub launcher_path: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SptServerExitEvent {
    pub code: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signal: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}
