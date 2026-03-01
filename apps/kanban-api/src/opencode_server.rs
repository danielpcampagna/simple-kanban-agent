//! Per-task OpenCode server lifecycle: spawn in worktree dir, track by task_id, stop on demand.
//! Uses `opencode-sdk-rs` for health check and type-safe API. OpenCode server is single-folder;
//! we start one instance per task in that task's worktree.

use anyhow::{Context, Result};
use base64::Engine;
use http::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use opencode_sdk_rs::Opencode;
use std::collections::HashMap;
use std::process::{Child, Command, Stdio};
use std::sync::RwLock;
use std::time::Duration;

const PORT_START: u16 = 4096;
const PORT_END: u16 = 4196;

/// Manages one OpenCode server process per task (worktree folder).
pub struct OpenCodeServerManager {
    /// task_id -> (child process, port, password)
    processes: RwLock<HashMap<String, (Child, u16, String)>>,
    /// Next port to try when allocating
    next_port: RwLock<u16>,
    /// CORS origin for browser (e.g. http://localhost:4200)
    cors_origin: String,
}

impl OpenCodeServerManager {
    pub fn new(cors_origin: Option<String>) -> Self {
        Self {
            processes: RwLock::new(HashMap::new()),
            next_port: RwLock::new(PORT_START),
            cors_origin: cors_origin.unwrap_or_else(|| "http://localhost:4200".to_string()),
        }
    }

    /// Start OpenCode server in `worktree_path` for this task. Returns (base_url, password).
    pub async fn start(
        &self,
        task_id: &str,
        worktree_path: &std::path::Path,
    ) -> Result<(String, String)> {
        let port = self.alloc_port()?;
        let password = generate_password();

        let mut child = Command::new("opencode")
            .arg("serve")
            .arg("--port")
            .arg(port.to_string())
            .arg("--hostname")
            .arg("127.0.0.1")
            .arg("--cors")
            .arg(&self.cors_origin)
            .current_dir(worktree_path)
            .env("OPENCODE_SERVER_PASSWORD", &password)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null()) // Piped stderr can block the child when buffer fills
            .spawn()
            .context("spawn opencode serve")?;

        let url = format!("http://127.0.0.1:{}", port);
        if !wait_health_with_sdk(&url, &password).await {
            let _ = child.kill();
            anyhow::bail!("opencode server did not become ready at {}", url);
        }

        let mut guard = self.processes.write().unwrap();
        guard.insert(task_id.to_string(), (child, port, password.clone()));
        Ok((url, password))
    }

    /// Stop the OpenCode server for this task. Idempotent.
    pub fn stop(&self, task_id: &str) {
        let mut guard = self.processes.write().unwrap();
        if let Some((mut child, _, _)) = guard.remove(task_id) {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Return connection info if this task has a running server (for frontend).
    pub fn get_info(&self, task_id: &str) -> Option<(String, String)> {
        let guard = self.processes.read().unwrap();
        guard.get(task_id).map(|(_, port, password)| {
            (format!("http://127.0.0.1:{}", port), password.clone())
        })
    }

    fn alloc_port(&self) -> Result<u16> {
        let mut next = self.next_port.write().unwrap();
        let guard = self.processes.read().unwrap();
        let used: std::collections::HashSet<u16> = guard.values().map(|(_, p, _)| *p).collect();
        for _ in PORT_START..=PORT_END {
            let port = *next;
            *next = if *next >= PORT_END { PORT_START } else { *next + 1 };
            if !used.contains(&port) && port_available(port) {
                return Ok(port);
            }
        }
        anyhow::bail!("no available port in {}-{}", PORT_START, PORT_END);
    }
}

fn port_available(port: u16) -> bool {
    std::net::TcpListener::bind(("127.0.0.1", port)).is_ok()
}

/// Build HTTP Basic auth header for OpenCode (username `opencode`, given password).
fn basic_auth_headers(password: &str) -> HeaderMap {
    let credentials = base64::engine::general_purpose::STANDARD.encode(format!("opencode:{}", password));
    let mut headers = HeaderMap::new();
    if let Ok(v) = HeaderValue::from_str(&format!("Basic {}", credentials)) {
        headers.insert(AUTHORIZATION, v);
    }
    headers
}

/// Wait for the OpenCode server at `url` to become ready using the SDK (with auth).
async fn wait_health_with_sdk(url: &str, password: &str) -> bool {
    let headers = basic_auth_headers(password);
    let client = match Opencode::builder()
        .base_url(url)
        .default_headers(headers)
        .timeout(Duration::from_secs(10))
        .max_retries(0)
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };

    // Retry for up to ~30s; server may be slow to start or do one-time setup.
    for _ in 0..100 {
        // Prefer SDK app().get() (GET /app); fall back to GET /global/health (opencode serve).
        if client.app().get(None).await.is_ok() {
            return true;
        }
        if client
            .get::<serde_json::Value>("/global/health", None)
            .await
            .is_ok()
        {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
    }
    false
}

fn generate_password() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let t = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    format!("{:x}-{:x}", t, rand_seed())
}

fn rand_seed() -> u64 {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u64(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs(),
    );
    hasher.finish()
}
