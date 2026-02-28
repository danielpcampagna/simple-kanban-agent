//! JSON file persistence for projects and tasks.

use anyhow::Context;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tokio::fs;
use tokio::sync::RwLock;

const DATA_DIR: &str = "data";
const PROJECTS_FILE: &str = "projects.json";
const TASKS_FILE: &str = "tasks.json";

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
        let projects = load_json(&projects_path).await.unwrap_or_default();
        let tasks = load_json(&tasks_path).await.unwrap_or_default();
        Ok(Self {
            base_dir,
            projects: RwLock::new(projects),
            tasks: RwLock::new(tasks),
        })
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
