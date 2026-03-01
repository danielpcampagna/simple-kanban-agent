//! OpenCode Server API client: create session, list/send messages.

use anyhow::Context;
use reqwest::Client;
use serde::{Deserialize, Serialize};

const DEFAULT_BASE: &str = "http://127.0.0.1:4096";

#[derive(Clone)]
pub struct OpenCodeClient {
    base_url: String,
    client: Client,
}

impl OpenCodeClient {
    pub fn new(base_url: Option<String>) -> Self {
        let base_url = base_url
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_BASE.to_string());
        let base_url = base_url.trim_end_matches('/').to_string();
        Self {
            base_url,
            client: Client::new(),
        }
    }

    pub async fn health(&self) -> anyhow::Result<bool> {
        let url = format!("{}/global/health", self.base_url);
        let res = self.client.get(&url).send().await;
        let ok = res
            .context("opencode health request")?
            .json::<HealthResponse>()
            .await
            .context("opencode health parse")?;
        Ok(ok.healthy)
    }

    /// Create a new session in a project with a working directory. POST /project/:projectID/session with directory.
    pub async fn create_session_in_project(
        &self,
        project_id: &str,
        directory: &str,
        title: Option<&str>,
    ) -> anyhow::Result<OpenCodeSession> {
        let url = format!("{}/project/{}/session", self.base_url, project_id);
        let body = CreateProjectSessionRequest {
            directory: directory.to_string(),
            title: title.map(String::from),
        };
        let res = self
            .client
            .post(&url)
            .json(&body)
            .send()
            .await
            .context("opencode create session in project request")?;
        let session = res
            .json::<OpenCodeSession>()
            .await
            .context("opencode create session in project parse")?;
        Ok(session)
    }

    /// List messages for a session. GET /session/:id/message?limit=
    pub async fn list_messages(
        &self,
        session_id: &str,
        limit: Option<u32>,
    ) -> anyhow::Result<Vec<SessionMessage>> {
        let mut url = format!("{}/session/{}/message", self.base_url, session_id);
        if let Some(n) = limit {
            url.push_str(&format!("?limit={}", n));
        }
        let res = self
            .client
            .get(&url)
            .send()
            .await
            .context("opencode list messages request")?;
        let list: Vec<SessionMessage> = res
            .json()
            .await
            .context("opencode list messages parse")?;
        Ok(list)
    }

    /// Send a message. POST /session/:id/message with body { parts: [{ type: "text", text: "..." }] }
    pub async fn send_message(
        &self,
        session_id: &str,
        text: &str,
    ) -> anyhow::Result<SessionMessage> {
        let url = format!("{}/session/{}/message", self.base_url, session_id);
        let body = SendMessageRequest {
            parts: vec![MessagePart { type_: "text".into(), text: text.to_string() }],
        };
        let res = self
            .client
            .post(&url)
            .json(&body)
            .send()
            .await
            .context("opencode send message request")?;
        let msg = res
            .json::<SessionMessage>()
            .await
            .context("opencode send message parse")?;
        Ok(msg)
    }
}

#[derive(Deserialize)]
struct HealthResponse {
    healthy: bool,
}

#[derive(Serialize)]
struct CreateProjectSessionRequest {
    directory: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

#[derive(Deserialize, Debug, Clone)]
pub struct OpenCodeSession {
    pub id: String,
    #[serde(rename = "parentID")]
    pub parent_id: Option<String>,
    pub title: Option<String>,
}

#[derive(Deserialize, Serialize, Debug, Clone)]
pub struct SessionMessage {
    pub info: Option<serde_json::Value>,
    pub parts: Option<Vec<serde_json::Value>>,
}

#[derive(Serialize)]
struct MessagePart {
    #[serde(rename = "type")]
    type_: String,
    text: String,
}

#[derive(Serialize)]
struct SendMessageRequest {
    parts: Vec<MessagePart>,
}
