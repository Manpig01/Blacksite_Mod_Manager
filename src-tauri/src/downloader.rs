use crate::security::{
    is_allowed_image_url, is_sp_mod_host, validate_download_url, ResourceLimits, SecurityError,
};
use base64::Engine;
use futures_util::StreamExt;
use once_cell::sync::Lazy;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, REFERER, USER_AGENT};
use reqwest::{redirect, Client};
use std::path::Path;
use std::time::{Duration, Instant};
use tokio::fs::{self, File};
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio_util::sync::CancellationToken;

const DESKTOP_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const MAX_REDIRECT_HOPS: usize = 10;
const MAX_IMAGE_BYTES: usize = 15 * 1024 * 1024; // 15 MB
const DOWNLOAD_WRITE_BUFFER_BYTES: usize = 1024 * 1024; // 1 MB buffered disk writes

static DOWNLOAD_CLIENT: Lazy<Result<Client, String>> = Lazy::new(|| {
    Client::builder()
        .redirect(redirect::Policy::none())
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(600))
        .tcp_nodelay(true)
        .tcp_keepalive(Some(Duration::from_secs(30)))
        .pool_max_idle_per_host(16)
        .pool_idle_timeout(Some(Duration::from_secs(90)))
        .http2_adaptive_window(true)
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
});

static IMAGE_CLIENT: Lazy<Option<Client>> = Lazy::new(|| {
    Client::builder()
        .redirect(redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(15))
        .tcp_nodelay(true)
        .tcp_keepalive(Some(Duration::from_secs(30)))
        .pool_max_idle_per_host(12)
        .pool_idle_timeout(Some(Duration::from_secs(60)))
        .http2_adaptive_window(true)
        .build()
        .ok()
});

#[derive(Debug, Clone)]
pub struct DownloadProgress {
    pub bytes_received: u64,
    pub total_bytes: u64,
    pub percent: u8,
    pub speed_label: String,
}

#[derive(Debug)]
pub struct DownloadError {
    pub message: String,
    pub code: String,
    pub status_code: Option<u16>,
}

impl std::fmt::Display for DownloadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for DownloadError {}

impl From<SecurityError> for DownloadError {
    fn from(err: SecurityError) -> Self {
        Self {
            code: err.code().to_string(),
            message: err.to_string(),
            status_code: Some(403),
        }
    }
}

fn shared_download_client() -> Result<&'static Client, DownloadError> {
    DOWNLOAD_CLIENT.as_ref().map_err(|msg| DownloadError {
        message: msg.clone(),
        code: "ERR_HTTP_CLIENT".into(),
        status_code: Some(500),
    })
}

fn format_speed(bytes_per_sec: f64) -> String {
    if bytes_per_sec >= 1024.0 * 1024.0 {
        format!("{:.1} MB/s", bytes_per_sec / (1024.0 * 1024.0))
    } else if bytes_per_sec >= 1024.0 {
        format!("{:.0} KB/s", bytes_per_sec / 1024.0)
    } else {
        format!("{:.0} B/s", bytes_per_sec)
    }
}

/// Streams a remote archive safely to disk with redirect-hop validation (blocking HTTPS->HTTP
/// downgrade and private/loopback targets), streaming byte-ceiling enforcement, and instant
/// cancellation via `CancellationToken` with guaranteed partial-file cleanup.
pub async fn stream_download_to_file<F>(
    initial_url: &str,
    dest_file_path: &Path,
    limits: &ResourceLimits,
    allow_insecure_http: bool,
    cancel_token: CancellationToken,
    mut on_progress: F,
) -> Result<u64, DownloadError>
where
    F: FnMut(DownloadProgress),
{
    let client = shared_download_client()?;

    if let Some(parent) = dest_file_path.parent() {
        fs::create_dir_all(parent).await.map_err(|e| DownloadError {
            message: format!("Failed to create download directory: {e}"),
            code: "ERR_FS_WRITE".into(),
            status_code: Some(500),
        })?;
    }

    let max_attempts = 3usize;
    let mut last_err: Option<DownloadError> = None;

    for attempt in 1..=max_attempts {
        if cancel_token.is_cancelled() {
            let _ = fs::remove_file(dest_file_path).await;
            return Err(DownloadError {
                message: "Download cancelled by user.".into(),
                code: "ERR_DOWNLOAD_ABORTED".into(),
                status_code: Some(499),
            });
        }

        match download_once(
            &client,
            initial_url,
            dest_file_path,
            limits,
            allow_insecure_http,
            &cancel_token,
            &mut on_progress,
        )
        .await
        {
            Ok(bytes) => return Ok(bytes),
            Err(err) => {
                let _ = fs::remove_file(dest_file_path).await;
                let non_retryable = matches!(
                    err.code.as_str(),
                    "ERR_DOWNLOAD_ABORTED"
                        | "ERR_INVALID_URL"
                        | "ERR_DOWNLOAD_LIMIT_EXCEEDED"
                        | "ERR_NOT_FOUND_404"
                );
                if non_retryable || attempt == max_attempts {
                    return Err(err);
                }
                last_err = Some(err);
                let backoff = Duration::from_millis(600 * attempt as u64);
                tokio::select! {
                    _ = cancel_token.cancelled() => {
                        return Err(DownloadError {
                            message: "Download cancelled by user.".into(),
                            code: "ERR_DOWNLOAD_ABORTED".into(),
                            status_code: Some(499),
                        });
                    }
                    _ = tokio::time::sleep(backoff) => {}
                }
            }
        }
    }

    Err(last_err.unwrap_or(DownloadError {
        message: "Download failed after retries.".into(),
        code: "ERR_DOWNLOAD_FAILED".into(),
        status_code: Some(500),
    }))
}

async fn download_once<F>(
    client: &Client,
    initial_url: &str,
    dest_file_path: &Path,
    limits: &ResourceLimits,
    allow_insecure_http: bool,
    cancel_token: &CancellationToken,
    on_progress: &mut F,
) -> Result<u64, DownloadError>
where
    F: FnMut(DownloadProgress),
{
    let mut current_url = validate_download_url(initial_url, allow_insecure_http, None)?;
    let mut response = None;

    for _hop in 0..=MAX_REDIRECT_HOPS {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(DESKTOP_USER_AGENT));
        headers.insert(ACCEPT, HeaderValue::from_static("*/*"));
        if is_sp_mod_host(current_url.as_str()) {
            headers.insert(REFERER, HeaderValue::from_static("https://sp-mod.com/"));
        }

        let req_fut = client.get(current_url.clone()).headers(headers).send();
        let res = tokio::select! {
            _ = cancel_token.cancelled() => {
                return Err(DownloadError {
                    message: "Download cancelled by user.".into(),
                    code: "ERR_DOWNLOAD_ABORTED".into(),
                    status_code: Some(499),
                });
            }
            r = req_fut => r.map_err(|e| DownloadError {
                message: format!("Network error during download: {e}"),
                code: "ERR_NETWORK".into(),
                status_code: Some(502),
            })?,
        };

        let status = res.status();
        if status.is_redirection() {
            let loc = res
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| DownloadError {
                    message: "Redirect response missing Location header.".into(),
                    code: "ERR_REDIRECT".into(),
                    status_code: Some(status.as_u16()),
                })?;

            let next_url = current_url.join(loc).map_err(|e| DownloadError {
                message: format!("Invalid redirect URL \"{loc}\": {e}"),
                code: "ERR_INVALID_URL".into(),
                status_code: Some(400),
            })?;

            current_url = validate_download_url(
                next_url.as_str(),
                allow_insecure_http,
                Some(current_url.as_str()),
            )?;
            continue;
        }

        if status.as_u16() == 404 {
            return Err(DownloadError {
                message: format!("Remote mod file not found (HTTP 404): {current_url}"),
                code: "ERR_NOT_FOUND_404".into(),
                status_code: Some(404),
            });
        }

        if !status.is_success() {
            return Err(DownloadError {
                message: format!("Server returned HTTP {} for {}", status.as_u16(), current_url),
                code: "ERR_HTTP_STATUS".into(),
                status_code: Some(status.as_u16()),
            });
        }

        response = Some(res);
        break;
    }

    let res = response.ok_or_else(|| DownloadError {
        message: "Too many HTTP redirects while downloading archive.".into(),
        code: "ERR_TOO_MANY_REDIRECTS".into(),
        status_code: Some(310),
    })?;

    let total_bytes = res.content_length().unwrap_or(0);
    if total_bytes > limits.max_download_bytes {
        return Err(SecurityError::DownloadLimitExceeded(format!(
            "Download size ({total_bytes} bytes) exceeds safety limit ({} bytes).",
            limits.max_download_bytes
        ))
        .into());
    }

    let raw_file = File::create(dest_file_path).await.map_err(|e| DownloadError {
        message: format!("Failed to create destination file: {e}"),
        code: "ERR_FS_WRITE".into(),
        status_code: Some(500),
    })?;
    let mut file = BufWriter::with_capacity(DOWNLOAD_WRITE_BUFFER_BYTES, raw_file);

    let mut stream = res.bytes_stream();
    let mut bytes_received: u64 = 0;
    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut last_emit_bytes: u64 = 0;
    let mut smoothed_bps: f64 = 0.0;

    loop {
        let next_chunk = tokio::select! {
            _ = cancel_token.cancelled() => {
                drop(file);
                let _ = fs::remove_file(dest_file_path).await;
                return Err(DownloadError {
                    message: "Download cancelled by user.".into(),
                    code: "ERR_DOWNLOAD_ABORTED".into(),
                    status_code: Some(499),
                });
            }
            item = stream.next() => item,
        };

        let Some(chunk_res) = next_chunk else {
            break;
        };

        let chunk = chunk_res.map_err(|e| DownloadError {
            message: format!("Connection interrupted during download: {e}"),
            code: "ERR_STREAM_DISCONNECT".into(),
            status_code: Some(502),
        })?;

        bytes_received = bytes_received.saturating_add(chunk.len() as u64);
        if bytes_received > limits.max_download_bytes {
            drop(file);
            let _ = fs::remove_file(dest_file_path).await;
            return Err(SecurityError::DownloadLimitExceeded(format!(
                "Download exceeded safety limit ({} bytes).",
                limits.max_download_bytes
            ))
            .into());
        }

        file.write_all(&chunk).await.map_err(|e| DownloadError {
            message: format!("Failed writing downloaded bytes to disk: {e}"),
            code: "ERR_FS_WRITE".into(),
            status_code: Some(500),
        })?;

        let dt = last_emit.elapsed();
        if dt >= Duration::from_millis(100) {
            let window_secs = dt.as_secs_f64().max(0.05);
            let window_bytes = bytes_received.saturating_sub(last_emit_bytes) as f64;
            let inst_bps = window_bytes / window_secs;
            smoothed_bps = if smoothed_bps <= 0.0 {
                inst_bps
            } else {
                smoothed_bps * 0.65 + inst_bps * 0.35
            };
            let pct = if total_bytes > 0 {
                ((bytes_received as f64 / total_bytes as f64) * 100.0).min(99.0) as u8
            } else {
                0
            };
            on_progress(DownloadProgress {
                bytes_received,
                total_bytes,
                percent: pct,
                speed_label: format_speed(smoothed_bps),
            });
            last_emit = Instant::now();
            last_emit_bytes = bytes_received;
        }
    }

    file.flush().await.map_err(|e| DownloadError {
        message: format!("Failed flushing downloaded archive: {e}"),
        code: "ERR_FS_WRITE".into(),
        status_code: Some(500),
    })?;

    if total_bytes > 0 && bytes_received < total_bytes {
        let _ = fs::remove_file(dest_file_path).await;
        return Err(DownloadError {
            message: format!(
                "Incomplete download: received {bytes_received} of {total_bytes} bytes before disconnect."
            ),
            code: "ERR_INCOMPLETE_DOWNLOAD".into(),
            status_code: Some(502),
        });
    }

    let elapsed = started.elapsed().as_secs_f64().max(0.05);
    on_progress(DownloadProgress {
        bytes_received,
        total_bytes: if total_bytes > 0 {
            total_bytes
        } else {
            bytes_received
        },
        percent: 100,
        speed_label: format_speed(bytes_received as f64 / elapsed),
    });

    Ok(bytes_received)
}

/// Fetches a remote Forge/GitHub image safely over HTTPS (host-allowlisted) and encodes as a Base64 data URL.
pub async fn fetch_image_data_url(image_url: &str) -> Option<String> {
    if !is_allowed_image_url(image_url) {
        return None;
    }

    let client = IMAGE_CLIENT.as_ref()?;

    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(DESKTOP_USER_AGENT));
    headers.insert(
        ACCEPT,
        HeaderValue::from_static(
            "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        ),
    );
    if is_sp_mod_host(image_url) {
        headers.insert(REFERER, HeaderValue::from_static("https://sp-mod.com/"));
    }

    let res = client.get(image_url.trim()).headers(headers).send().await.ok()?;
    if !res.status().is_success() {
        return None;
    }

    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/png")
        .split(';')
        .next()
        .unwrap_or("image/png")
        .trim()
        .to_string();

    if !content_type.starts_with("image/") {
        return None;
    }

    if let Some(len) = res.content_length() {
        if len as usize > MAX_IMAGE_BYTES {
            return None;
        }
    }

    let bytes = res.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }

    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Some(format!("data:{content_type};base64,{encoded}"))
}
