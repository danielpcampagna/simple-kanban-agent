//! JSON file persistence for projects, tasks, and app settings.

use anyhow::Context;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tokio::fs;
use tokio::sync::RwLock;

const DATA_DIR: &str = "data";
const PROJECTS_FILE: &str = "projects.json";
const TASKS_FILE: &str = "tasks.json";
const SETTINGS_FILE: &str = "settings.json";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct AppSettings {
    /// Base directory for git worktrees; worktrees are created at <base>/<project_slug>/<branch_slug>. Default /tmp.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktrees_base: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub folder_path: String,
    pub description: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: String,
    pub status: TaskStatus,
    pub project_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub open_code_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub started_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree_branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rejection_feedback: Option<String>,
    /// OpenCode server base URL for this task (backend starts one per task in worktree).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opencode_server_url: Option<String>,
    /// OpenCode server HTTP basic auth password (username: opencode).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opencode_server_password: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TaskStatus {
    Todo,
    Doing,
    Revision,
    Completed,
}

pub struct Store {
    base_dir: PathBuf,
    projects: RwLock<Vec<Project>>,
    tasks: RwLock<Vec<Task>>,
    settings: RwLock<AppSettings>,
}

impl Store {
    pub async fn new(base_dir: Option<PathBuf>) -> anyhow::Result<Self> {
        let base_dir = base_dir
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_default().join(DATA_DIR));
        fs::create_dir_all(&base_dir)
            .await
            .context("create data dir")?;
        let projects_path = base_dir.join(PROJECTS_FILE);
        let tasks_path = base_dir.join(TASKS_FILE);
        let settings_path = base_dir.join(SETTINGS_FILE);
        let projects = load_json(&projects_path).await.unwrap_or_default();
        let tasks = load_json(&tasks_path).await.unwrap_or_default();
        let settings = load_settings(&settings_path).await.unwrap_or_default();
        Ok(Self {
            base_dir,
            projects: RwLock::new(projects),
            tasks: RwLock::new(tasks),
            settings: RwLock::new(settings),
        })
    }

    pub async fn get_settings(&self) -> AppSettings {
        self.settings.read().await.clone()
    }

    pub async fn update_settings(&self, patch: AppSettingsPatch) -> anyhow::Result<AppSettings> {
        let path = self.base_dir.join(SETTINGS_FILE);
        let mut guard = self.settings.write().await;
        if let Some(b) = patch.worktrees_base {
            guard.worktrees_base = Some(b.trim().to_string()).filter(|s| !s.is_empty());
        }
        let out = guard.clone();
        save_settings(&path, &*guard).await?;
        Ok(out)
    }

    pub async fn projects(&self) -> Vec<Project> {
        self.projects.read().await.clone()
    }

    pub async fn project_by_id(&self, id: &str) -> Option<Project> {
        self.projects.read().await.iter().find(|p| p.id == id).cloned()
    }

    pub async fn tasks(&self) -> Vec<Task> {
        self.tasks.read().await.clone()
    }

    pub async fn add_project(&self, p: Project) -> anyhow::Result<()> {
        let mut guard = self.projects.write().await;
        guard.push(p);
        save_json(&self.base_dir.join(PROJECTS_FILE), &*guard).await
    }

    pub async fn add_task(&self, t: Task) -> anyhow::Result<()> {
        let mut guard = self.tasks.write().await;
        guard.push(t);
        save_json(&self.base_dir.join(TASKS_FILE), &*guard).await
    }

    pub async fn update_task<F>(&self, id: &str, f: F) -> anyhow::Result<Option<Task>>
    where
        F: FnOnce(&mut Task),
    {
        let mut guard = self.tasks.write().await;
        let pos = guard.iter().position(|t| t.id == id);
        if let Some(pos) = pos {
            f(&mut guard[pos]);
            let updated = guard[pos].clone();
            save_json(&self.base_dir.join(TASKS_FILE), &*guard).await?;
            Ok(Some(updated))
        } else {
            Ok(None)
        }
    }

    pub async fn task_by_id(&self, id: &str) -> Option<Task> {
        self.tasks.read().await.iter().find(|t| t.id == id).cloned()
    }

    pub async fn tasks_by_project(&self, project_id: &str) -> Vec<Task> {
        self.tasks
            .read()
            .await
            .iter()
            .filter(|t| t.project_id == project_id)
            .cloned()
            .collect()
    }
}

async fn load_json<T: serde::de::DeserializeOwned>(path: &std::path::Path) -> anyhow::Result<Vec<T>> {
    let data = fs::read_to_string(path).await.context("read store file")?;
    let v: Vec<T> = serde_json::from_str(&data).context("parse store json")?;
    Ok(v)
}

async fn save_json<T: serde::Serialize>(path: &std::path::Path, value: &[T]) -> anyhow::Result<()> {
    let data = serde_json::to_string_pretty(value).context("serialize store")?;
    fs::write(path, data).await.context("write store file")?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct AppSettingsPatch {
    pub worktrees_base: Option<String>,
}

async fn load_settings(path: &std::path::Path) -> anyhow::Result<AppSettings> {
    let data = match fs::read_to_string(path).await {
        Ok(d) => d,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(AppSettings::default()),
        Err(e) => return Err(e.into()),
    };
    let s: AppSettings = serde_json::from_str(&data).context("parse settings json")?;
    Ok(s)
}

async fn save_settings(path: &std::path::Path, value: &AppSettings) -> anyhow::Result<()> {
    let data = serde_json::to_string_pretty(value).context("serialize settings")?;
    fs::write(path, data).await.context("write settings file")?;
    Ok(())
}
