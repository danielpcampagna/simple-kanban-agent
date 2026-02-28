//! Spawn OpenCode server process at startup so we only need to create sessions when moving to DOING.

use anyhow::Context;
use std::process::Stdio;
use std::time::Duration;

const DEFAULT_PORT: u16 = 4096;
const DEFAULT_HOST: &str = "127.0.0.1";
const READY_TIMEOUT_SECS: u64 = 30;
const READY_POLL_INTERVAL_MS: u64 = 500;

/// Spawn `opencode serve` with configured port/host/cors.
/// Returns the child process handle; keep it alive for the server to keep running.
pub fn spawn_opencode_server() -> anyhow::Result<std::process::Child> {
    let port = std::env::var("OPENCODE_SERVER_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(DEFAULT_PORT);
    let host = std::env::var("OPENCODE_SERVER_HOSTNAME")
        .unwrap_or_else(|_| DEFAULT_HOST.to_string());
    let cors = std::env::var("OPENCODE_CORS").ok();

    let mut cmd = std::process::Command::new("opencode");
    cmd.args(["serve", "--port", &port.to_string(), "--hostname", &host]);
    if let Some(ref c) = cors {
        cmd.arg("--cors").arg(c);
    }
    cmd.stdout(Stdio::null());
    cmd.stderr(Stdio::piped());
    cmd.stdin(Stdio::null());

    let child = cmd
        .spawn()
        .context("spawn opencode serve (is 'opencode' on PATH?)")?;
    Ok(child)
}

/// Poll GET {base_url}/global/health until 200 or timeout.
pub async fn wait_for_opencode_ready(base_url: &str) -> anyhow::Result<()> {
    let url = format!("{}/global/health", base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let deadline = std::time::Instant::now()
        + Duration::from_secs(READY_TIMEOUT_SECS);
    while std::time::Instant::now() < deadline {
        if let Ok(res) = client.get(&url).send().await {
            if res.status().is_success() {
                return Ok(());
            }
        }
        tokio::time::sleep(Duration::from_millis(READY_POLL_INTERVAL_MS)).await;
    }
    anyhow::bail!(
        "OpenCode server at {} did not become ready within {}s",
        base_url,
        READY_TIMEOUT_SECS
    );
}

/// Base URL for the OpenCode server we spawn (from env or defaults).
pub fn opencode_base_url() -> String {
    let port = std::env::var("OPENCODE_SERVER_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(DEFAULT_PORT);
    let host = std::env::var("OPENCODE_SERVER_HOSTNAME")
        .unwrap_or_else(|_| DEFAULT_HOST.to_string());
    format!("http://{}:{}", host, port)
}
