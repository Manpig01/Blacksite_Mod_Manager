use crate::types::{
    DesktopServerLogEvent, DesktopSptStatusResult, LaunchSptResult, SptClientLaunchedEvent,
    SptServerExitEvent,
};
use chrono::Local;
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{ChildStdin, Command as AsyncCommand};
use tokio::sync::{Mutex, Notify};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

static ANSI_ESCAPE_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"[\x1b\x9b][\[\]()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]")
        .expect("valid ansi regex")
});

static READY_MARKER_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"(?i)(server is ready|happy hunting|happy playing|started webserver|listening on|server started|started.*server|127\.0\.0\.1:6969)",
    )
    .expect("valid ready marker regex")
});

fn now_time_str() -> String {
    Local::now().format("%H:%M:%S").to_string()
}

fn emit_log(app: &AppHandle, text: impl Into<String>, level: &str) {
    let _ = app.emit(
        "spt:server-log",
        DesktopServerLogEvent {
            text: text.into(),
            level: level.to_string(),
            timestamp: now_time_str(),
        },
    );
}

pub fn find_server_executable(spt_directory: &Path) -> Option<PathBuf> {
    let subdirs = ["SPT_Runtime", "SPT", ""];
    let candidates = ["SPT.Server.exe", "Aki.Server.exe", "Server.exe"];
    for sub in subdirs {
        for name in candidates {
            let full = if sub.is_empty() {
                spt_directory.join(name)
            } else {
                spt_directory.join(sub).join(name)
            };
            if full.is_file() {
                return Some(full);
            }
        }
    }
    None
}

pub fn find_launcher_executable(spt_directory: &Path) -> Option<PathBuf> {
    let subdirs = ["SPT_Runtime", "SPT", ""];
    let candidates = ["SPT.Launcher.exe", "Aki.Launcher.exe", "EscapeFromTarkov.exe"];
    for sub in subdirs {
        for name in candidates {
            let full = if sub.is_empty() {
                spt_directory.join(name)
            } else {
                spt_directory.join(sub).join(name)
            };
            if full.is_file() {
                return Some(full);
            }
        }
    }
    None
}

/// Pings SPT's local loopback HTTPS listener (`https://127.0.0.1:6969/launcher/ping`)
/// to verify the HTTP server is accepting connections before launching the client.
async fn ping_spt_server() -> bool {
    let Ok(client) = Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(Duration::from_millis(1200))
        .build()
    else {
        return false;
    };

    match client.get("https://127.0.0.1:6969/launcher/ping").send().await {
        Ok(res) => {
            let code = res.status().as_u16();
            (200..500).contains(&code)
        }
        Err(_) => false,
    }
}

pub fn launch_client(app: &AppHandle, spt_directory: &Path) -> bool {
    let Some(launcher_path) = find_launcher_executable(spt_directory) else {
        emit_log(
            app,
            format!(
                "[Blacksite Launcher] Warning: Could not find SPT.Launcher.exe or Aki.Launcher.exe in {}",
                spt_directory.display()
            ),
            "warn",
        );
        return false;
    };

    let launcher_name = launcher_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("SPT.Launcher.exe")
        .to_string();
    let launcher_cwd = launcher_path
        .parent()
        .unwrap_or(spt_directory)
        .to_path_buf();

    emit_log(
        app,
        format!(
            "[Blacksite Launcher] Ready marker detected! Starting {launcher_name} from {}...",
            launcher_cwd.display()
        ),
        "info",
    );

    let mut cmd = std::process::Command::new(&launcher_path);
    cmd.current_dir(&launcher_cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    match cmd.spawn() {
        Ok(_) => {
            let _ = app.emit(
                "spt:client-launched",
                SptClientLaunchedEvent {
                    launcher_name: launcher_name.clone(),
                    launcher_path: launcher_path.to_string_lossy().to_string(),
                    timestamp: now_time_str(),
                },
            );
            emit_log(
                app,
                format!("[Blacksite Launcher] {launcher_name} launched successfully!"),
                "info",
            );
            true
        }
        Err(e) => {
            emit_log(
                app,
                format!("[Blacksite Launcher] Error launching {launcher_name}: {e}"),
                "error",
            );
            false
        }
    }
}

struct SptInner {
    active_pid: Option<u32>,
    stdin: Option<ChildStdin>,
    has_launched_client: bool,
    is_launching: bool,
    is_stopping: bool,
}

pub struct SptLauncherManager {
    inner: Mutex<SptInner>,
    exit_notify: Arc<Notify>,
    stop_done_notify: Arc<Notify>,
}

impl Default for SptLauncherManager {
    fn default() -> Self {
        Self {
            inner: Mutex::new(SptInner {
                active_pid: None,
                stdin: None,
                has_launched_client: false,
                is_launching: false,
                is_stopping: false,
            }),
            exit_notify: Arc::new(Notify::new()),
            stop_done_notify: Arc::new(Notify::new()),
        }
    }
}

impl SptLauncherManager {
    pub async fn status(&self) -> DesktopSptStatusResult {
        let guard = self.inner.lock().await;
        DesktopSptStatusResult {
            is_running: guard.active_pid.is_some(),
            pid: guard.active_pid,
            has_launched_client: guard.has_launched_client,
        }
    }

    pub async fn launch_sequence(
        self: &Arc<Self>,
        app: AppHandle,
        spt_directory: String,
        spt_version: Option<String>,
    ) -> LaunchSptResult {
        let spt_dir = PathBuf::from(&spt_directory);
        if !spt_dir.exists() {
            return LaunchSptResult {
                success: false,
                already_running: None,
                pid: None,
                server_exe: None,
                error: Some(format!("SPT directory does not exist: \"{spt_directory}\"")),
            };
        }

        let Some(server_exe) = find_server_executable(&spt_dir) else {
            return LaunchSptResult {
                success: false,
                already_running: None,
                pid: None,
                server_exe: None,
                error: Some(format!(
                    "Could not find SPT.Server.exe or Aki.Server.exe in \"{spt_directory}\". Please verify your SPT Folder Configuration in Settings."
                )),
            };
        };

        // Wait for any in-flight stop operation so port 6969 is released first
        loop {
            let stopping = self.inner.lock().await.is_stopping;
            if !stopping {
                break;
            }
            self.stop_done_notify.notified().await;
        }

        let server_name = server_exe
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("SPT.Server.exe")
            .to_string();
        let server_cwd = server_exe.parent().unwrap_or(&spt_dir).to_path_buf();

        {
            let mut guard = self.inner.lock().await;
            if guard.active_pid.is_some() || guard.is_launching {
                let pid = guard.active_pid;
                drop(guard);
                emit_log(
                    &app,
                    format!(
                        "[Blacksite Launcher] SPT.Server is already running (PID: {}). Triggering launcher...",
                        pid.map(|p| p.to_string()).unwrap_or_else(|| "starting".into())
                    ),
                    "info",
                );
                if pid.is_some() {
                    launch_client(&app, &spt_dir);
                }
                return LaunchSptResult {
                    success: true,
                    already_running: Some(true),
                    pid,
                    server_exe: Some(server_name),
                    error: None,
                };
            }
            guard.is_launching = true;
            guard.has_launched_client = false;
        }

        emit_log(
            &app,
            format!(
                "[Blacksite Launcher] Initializing {server_name} (SPT {})...",
                spt_version.as_deref().unwrap_or("4.x")
            ),
            "info",
        );
        emit_log(
            &app,
            format!("[Blacksite Launcher] Server Binary: {}", server_exe.display()),
            "info",
        );
        emit_log(
            &app,
            format!("[Blacksite Launcher] Working Directory: {}", server_cwd.display()),
            "info",
        );

        let mut cmd = AsyncCommand::new(&server_exe);
        cmd.current_dir(&server_cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let mut guard = self.inner.lock().await;
                guard.is_launching = false;
                return LaunchSptResult {
                    success: false,
                    already_running: None,
                    pid: None,
                    server_exe: None,
                    error: Some(format!("Failed spawning {server_name}: {e}")),
                };
            }
        };

        let pid = child.id();
        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        {
            let mut guard = self.inner.lock().await;
            guard.active_pid = pid;
            guard.stdin = stdin;
            guard.is_launching = false;
        }

        // Stream stdout
        if let Some(out) = stdout {
            let manager_out = Arc::clone(self);
            let app_out = app.clone();
            let spt_dir_out = spt_dir.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(out).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let clean = ANSI_ESCAPE_RE.replace_all(&line, "").trim().to_string();
                    if clean.is_empty() {
                        continue;
                    }
                    emit_log(&app_out, clean.clone(), "info");

                    if READY_MARKER_RE.is_match(&clean) {
                        let should_launch = {
                            let mut g = manager_out.inner.lock().await;
                            if !g.has_launched_client {
                                g.has_launched_client = true;
                                true
                            } else {
                                false
                            }
                        };
                        if should_launch {
                            let app_ping = app_out.clone();
                            let dir_ping = spt_dir_out.clone();
                            tokio::spawn(async move {
                                let is_alive = ping_spt_server().await;
                                emit_log(
                                    &app_ping,
                                    format!(
                                        "[Blacksite Launcher] Server readiness confirmed{}. Launching Tarkov client...",
                                        if is_alive { " (Loopback ping verified)" } else { "" }
                                    ),
                                    "info",
                                );
                                tokio::time::sleep(Duration::from_millis(500)).await;
                                launch_client(&app_ping, &dir_ping);
                            });
                        }
                    }
                }
            });
        }

        // Stream stderr
        if let Some(err_stream) = stderr {
            let app_err = app.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(err_stream).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let clean = ANSI_ESCAPE_RE.replace_all(&line, "").trim().to_string();
                    if !clean.is_empty() {
                        emit_log(&app_err, clean, "warn");
                    }
                }
            });
        }

        // Monitor process exit
        let manager_exit = Arc::clone(self);
        let app_exit = app.clone();
        let server_name_exit = server_name.clone();
        tokio::spawn(async move {
            let status = child.wait().await;
            let exit_code = status.ok().and_then(|s| s.code()).unwrap_or(-1);
            emit_log(
                &app_exit,
                format!(
                    "[Blacksite Launcher] {server_name_exit} process exited (Code: {exit_code})."
                ),
                "info",
            );
            {
                let mut guard = manager_exit.inner.lock().await;
                guard.active_pid = None;
                guard.stdin = None;
                guard.is_launching = false;
                guard.has_launched_client = false;
            }
            manager_exit.exit_notify.notify_waiters();
            let _ = app_exit.emit(
                "spt:server-exit",
                SptServerExitEvent {
                    code: exit_code,
                    signal: None,
                    error: None,
                },
            );
        });

        LaunchSptResult {
            success: true,
            already_running: Some(false),
            pid,
            server_exe: Some(server_name),
            error: None,
        }
    }

    /// Gracefully stops the SPT Server so PMC profile JSON saves flush to disk before exit.
    /// Deduplicates concurrent stop calls and falls back to forced process-tree termination after `grace_period_ms`.
    pub async fn stop_server(&self, app: Option<&AppHandle>, grace_period_ms: u64) -> bool {
        let pid = {
            let mut guard = self.inner.lock().await;
            if guard.is_stopping {
                drop(guard);
                self.stop_done_notify.notified().await;
                return true;
            }
            let Some(pid) = guard.active_pid else {
                return true;
            };
            guard.is_stopping = true;
            // Closing stdin signals console processes that interactive input ended
            guard.stdin = None;
            pid
        };

        if let Some(a) = app {
            emit_log(
                a,
                format!(
                    "[Blacksite Launcher] Initiating graceful shutdown of SPT Server (PID: {pid}). Flushing profile saves..."
                ),
                "info",
            );
        }

        // Send soft termination signal first
        #[cfg(windows)]
        {
            let mut cmd = std::process::Command::new("taskkill");
            cmd.args(["/PID", &pid.to_string(), "/T"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
            let _ = cmd.status();
        }
        #[cfg(not(windows))]
        {
            let _ = std::process::Command::new("kill")
                .args(["-TERM", &pid.to_string()])
                .status();
        }

        // Wait up to grace_period_ms for clean process exit
        let exited_gracefully = tokio::time::timeout(
            Duration::from_millis(grace_period_ms),
            async {
                loop {
                    if self.inner.lock().await.active_pid.is_none() {
                        break;
                    }
                    self.exit_notify.notified().await;
                }
            },
        )
        .await
        .is_ok();

        if !exited_gracefully {
            if let Some(a) = app {
                emit_log(
                    a,
                    format!(
                        "[Blacksite Launcher] Grace period expired ({grace_period_ms}ms). Terminating process tree..."
                    ),
                    "warn",
                );
            }
            #[cfg(windows)]
            {
                let mut cmd = std::process::Command::new("taskkill");
                cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(CREATE_NO_WINDOW);
                let _ = cmd.status();
            }
            #[cfg(not(windows))]
            {
                let _ = std::process::Command::new("kill")
                    .args(["-KILL", &pid.to_string()])
                    .status();
            }
        } else if let Some(a) = app {
            emit_log(
                a,
                "[Blacksite Launcher] SPT Server exited gracefully. Profiles flushed.",
                "info",
            );
        }

        {
            let mut guard = self.inner.lock().await;
            guard.active_pid = None;
            guard.stdin = None;
            guard.has_launched_client = false;
            guard.is_stopping = false;
        }
        self.stop_done_notify.notify_waiters();
        true
    }
}
