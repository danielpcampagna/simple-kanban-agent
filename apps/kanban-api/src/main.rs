use axum::{
    extract::{Path, Query},
    routing::{get, patch, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use tower_http::cors::{Any, CorsLayer};

mod error;
mod git_worktree;
mod opencode;
mod opencode_server;
mod project_init;
mod store;

use error::ApiError;
use store::{AppSettingsPatch, Project, Store, Task, TaskStatus};

#[derive(Clone)]
struct AppState {
    store: Arc<Store>,
    /// Per-task OpenCode servers (start in worktree, stop on approve).
    opencode_servers: Arc<opencode_server::OpenCodeServerManager>,
    /// Root path for folder browser; paths outside this are rejected.
    browse_root: Option<PathBuf>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let data_dir = std::env::var("KANBAN_DATA_DIR").ok().map(PathBuf::from);
    let store = Store::new(data_dir).await?;

    let cors_origin = std::env::var("KANBAN_CORS_ORIGIN").ok();
    let opencode_servers = Arc::new(opencode_server::OpenCodeServerManager::new(cors_origin));
    let browse_root = std::env::var("KANBAN_BROWSE_ROOT")
        .ok()
        .map(PathBuf::from)
        .or_else(|| std::env::var("HOME").ok().map(PathBuf::from))
        .or_else(|| std::env::current_dir().ok());
    let state = AppState {
        store: Arc::new(store),
        opencode_servers,
        browse_root,
    };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/projects", get(list_projects).post(create_project))
        .route("/api/tasks", get(list_tasks).post(create_task))
        .route("/api/tasks/:id", get(get_task).patch(update_task))
        .route("/api/tasks/:id/changes", get(get_task_changes))
        .route("/api/tasks/:id/approve", post(approve_task))
        .route("/api/tasks/:id/reject", post(reject_task))
        .route("/api/fs/entries", get(get_fs_entries))
        .route("/api/fs/mkdir", post(post_fs_mkdir))
        .route("/api/settings", get(get_settings).patch(patch_settings))
        .layer(cors)
        .with_state(state);

    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], 3000));
    axum::serve(tokio::net::TcpListener::bind(addr).await?, app).await?;
    Ok(())
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "healthy": true, "service": "kanban-api" }))
}

#[derive(Debug, Deserialize)]
struct FsEntriesQuery {
    path: Option<String>,
}

#[derive(Debug, Serialize)]
struct FsEntry {
    name: String,
    path: String,
    is_dir: bool,
}

#[derive(Debug, Serialize)]
struct FsEntriesResponse {
    current_path: String,
    parent_path: Option<String>,
    entries: Vec<FsEntry>,
}

async fn get_fs_entries(
    axum::extract::State(state): axum::extract::State<AppState>,
    Query(q): Query<FsEntriesQuery>,
) -> Result<Json<FsEntriesResponse>, ApiError> {
    let root = state
        .browse_root
        .as_ref()
        .ok_or_else(|| ApiError::BadRequest("folder browser not configured (set KANBAN_BROWSE_ROOT)".to_string()))?;
    let root = root
        .canonicalize()
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("browse root: {}", e)))?;

    let requested = q.path.as_deref().unwrap_or("").trim();
    let base = if requested.is_empty() {
        root.clone()
    } else {
        let p = PathBuf::from(requested);
        let canonical = if p.is_absolute() {
            p.canonicalize()
        } else {
            root.join(p).canonicalize()
        };
        canonical.map_err(|_| ApiError::BadRequest("path not found or not accessible".to_string()))?
    };

    if !base.starts_with(&root) {
        return Err(ApiError::BadRequest(
            "path is outside allowed browse root".to_string(),
        ));
    }

    let mut entries = Vec::new();
    let mut read_dir = tokio::fs::read_dir(&base)
        .await
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("read dir: {}", e)))?;
    while let Some(entry) = read_dir
        .next_entry()
        .await
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("read dir entry: {}", e)))? {
        let path = entry.path();
        let is_dir = entry
            .file_type()
            .await
            .map(|ft| ft.is_dir())
            .unwrap_or(false);
        if is_dir {
            let name = entry
                .file_name()
                .to_string_lossy()
                .to_string();
            let full_path = path.to_string_lossy().to_string();
            entries.push(FsEntry {
                name,
                path: full_path,
                is_dir: true,
            });
        }
    }
    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    let parent_path = base
        .parent()
        .filter(|p| p.starts_with(root.as_path()))
        .map(|p| p.to_string_lossy().to_string());

    Ok(Json(FsEntriesResponse {
        current_path: base.to_string_lossy().to_string(),
        parent_path,
        entries,
    }))
}

#[derive(Debug, Deserialize)]
struct FsMkdirRequest {
    parent_path: String,
    name: String,
}

#[derive(Debug, Serialize)]
struct FsMkdirResponse {
    path: String,
}

async fn post_fs_mkdir(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(req): Json<FsMkdirRequest>,
) -> Result<Json<FsMkdirResponse>, ApiError> {
    let root = state
        .browse_root
        .as_ref()
        .ok_or_else(|| ApiError::BadRequest("folder browser not configured".to_string()))?;
    let root = root
        .canonicalize()
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("browse root: {}", e)))?;

    let parent = PathBuf::from(req.parent_path.trim());
    let parent = if parent.is_absolute() {
        parent.canonicalize()
    } else {
        root.join(parent).canonicalize()
    };
    let parent = parent
        .map_err(|_| ApiError::BadRequest("parent path not found or not accessible".to_string()))?;

    if !parent.starts_with(&root) {
        return Err(ApiError::BadRequest(
            "path is outside allowed browse root".to_string(),
        ));
    }

    let name = req.name.trim();
    if name.is_empty() {
        return Err(ApiError::BadRequest("folder name is required".to_string()));
    }
    if name.contains(std::path::MAIN_SEPARATOR) || name.contains('/') || name.contains('\\') {
        return Err(ApiError::BadRequest(
            "folder name must not contain path separators".to_string(),
        ));
    }

    let new_path = parent.join(name);
    if new_path.exists() {
        return Err(ApiError::BadRequest("a file or folder with that name already exists".to_string()));
    }

    tokio::fs::create_dir(&new_path)
        .await
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("create dir: {}", e)))?;

    let path_str = new_path.to_string_lossy().to_string();
    Ok(Json(FsMkdirResponse { path: path_str }))
}

async fn list_projects(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> Result<Json<Vec<Project>>, ApiError> {
    let list = state.store.projects().await;
    Ok(Json(list))
}

async fn create_project(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(p): Json<Project>,
) -> Result<Json<Project>, ApiError> {
    let folder_path = PathBuf::from(&p.folder_path);
    project_init::init_project_folder(&folder_path).map_err(ApiError::from_anyhow)?;
    state.store.add_project(p.clone()).await.map_err(ApiError::from_anyhow)?;
    Ok(Json(p))
}

async fn list_tasks(
    axum::extract::State(state): axum::extract::State<AppState>,
    axum::extract::Query(params): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<Vec<Task>>, ApiError> {
    let list = if let Some(pid) = params.get("project_id") {
        state.store.tasks_by_project(pid).await
    } else {
        state.store.tasks().await
    };
    Ok(Json(list))
}

async fn get_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Task>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    Ok(Json(task))
}

async fn create_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(mut t): Json<Task>,
) -> Result<Json<Task>, ApiError> {
    t.created_at = Some(chrono_iso());
    if t.status == TaskStatus::Doing {
        t.started_at = Some(chrono_iso());
    }
    state.store.add_task(t.clone()).await.map_err(ApiError::from_anyhow)?;

    // Create worktree when the task is created so the session can start in it (on move to DOING).
    if let Some(project) = state.store.project_by_id(&t.project_id).await {
        let repo_path = PathBuf::from(&project.folder_path);
        if repo_path.is_dir() {
            project_init::ensure_repo_has_commit(&repo_path).map_err(ApiError::from_anyhow)?;
            let settings = state.store.get_settings().await;
            let worktrees_base = settings
                .worktrees_base
                .filter(|b| !b.trim().is_empty())
                .unwrap_or_else(|| "/tmp".to_string());
            let base = PathBuf::from(worktrees_base.trim());
            let base = if base.as_os_str().is_empty() {
                PathBuf::from("/tmp")
            } else {
                base
            };
            let base_abs = base.canonicalize().unwrap_or(base);
            let task_slug = git_worktree::task_folder_slug(&t.id, &t.title);
            let project_slug = slugify_project_name(&project.name);
            // Path: /tmp/<project_slug>/task/<task_slug>/ (e.g. /tmp/test13/task/create_snake_game-<id>).
            let worktree_path = base_abs
                .join(&project_slug)
                .join("task")
                .join(&task_slug);
            if let Some(parent) = worktree_path.parent() {
                tokio::fs::create_dir_all(parent)
                    .await
                    .map_err(|e| ApiError::Internal(anyhow::anyhow!("create worktree parent dir: {}", e)))?;
            }

            match git_worktree::worktree_add(&repo_path, &worktree_path, &t.id, &t.title) {
                Ok((branch, path)) => {
                    let path_abs = PathBuf::from(&path)
                        .canonicalize()
                        .unwrap_or_else(|_| PathBuf::from(&path));
                    let path_to_store = path_abs.to_string_lossy().to_string();
                    let updated = state
                        .store
                        .update_task(&t.id, |task| {
                            task.worktree_branch = Some(branch);
                            task.worktree_path = Some(path_to_store);
                        })
                        .await
                        .map_err(ApiError::from_anyhow)?
                        .unwrap_or(t.clone());
                    return Ok(Json(updated));
                }
                Err(e) => {
                    return Err(ApiError::BadRequest(format!(
                        "git worktree creation failed: {}. Ensure the project folder is a git repo with at least one commit.",
                        e
                    )));
                }
            }
        }
    }
    Ok(Json(t))
}

async fn update_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
    Json(patch): Json<serde_json::Value>,
) -> Result<Json<Task>, ApiError> {
    let updated = state
        .store
        .update_task(&id, |t| {
            if let Some(status_val) = patch.get("status") {
                if let Ok(status) = serde_json::from_value::<TaskStatus>(status_val.clone()) {
                    let old_status = std::mem::replace(&mut t.status, status);
                    if t.status == TaskStatus::Doing && t.started_at.is_none() {
                        t.started_at = Some(chrono_iso());
                    }
                    if t.status == TaskStatus::Completed {
                        t.completed_at = Some(chrono_iso());
                    }
                    if old_status != TaskStatus::Doing && t.status == TaskStatus::Doing {
                        t.rejection_feedback = None;
                    }
                }
            }
            if let Some(sid) = patch.get("open_code_session_id").and_then(|v| v.as_str()) {
                t.open_code_session_id = Some(sid.to_string());
            }
        })
        .await
        .map_err(ApiError::from_anyhow)?
        .ok_or(ApiError::NotFound)?;

    // When moving to DOING: start a dedicated OpenCode server in the task's worktree (one server per folder).
    let mut updated = updated;
    if updated.status == TaskStatus::Doing
        && updated.opencode_server_url.is_none()
        && updated.worktree_path.as_ref().map(|p| std::path::Path::new(p).is_dir()).unwrap_or(false)
    {
        let worktree_path = PathBuf::from(updated.worktree_path.as_deref().unwrap());
        match state.opencode_servers.start(&id, &worktree_path).await {
            Ok((url, password)) => {
                if let Some(t) = state
                    .store
                    .update_task(&id, |t| {
                        t.opencode_server_url = Some(url);
                        t.opencode_server_password = Some(password);
                    })
                    .await
                    .map_err(ApiError::from_anyhow)?
                {
                    updated = t;
                }
            }
            Err(e) => {
                return Err(ApiError::BadRequest(format!(
                    "failed to start OpenCode server in worktree: {}",
                    e
                )));
            }
        }
    }
    Ok(Json(updated))
}

async fn get_task_changes(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<TaskChangesResponse>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    let branch = task.worktree_branch.as_deref().ok_or(ApiError::NotFound)?;
    let project = state
        .store
        .project_by_id(&task.project_id)
        .await
        .ok_or(ApiError::NotFound)?;
    let repo_path = PathBuf::from(&project.folder_path);
    let repo_root = git_worktree::git_repo_root(&repo_path).map_err(ApiError::from_anyhow)?;
    let base_branch = git_worktree::default_branch(&repo_root).map_err(ApiError::from_anyhow)?;
    let commits = git_worktree::worktree_commits(&repo_path, branch)
        .map_err(ApiError::from_anyhow)?;
    let files = git_worktree::worktree_diff(&repo_path, branch).map_err(ApiError::from_anyhow)?;
    Ok(Json(TaskChangesResponse {
        base_branch: base_branch.clone(),
        compare_branch: branch.to_string(),
        commits,
        files,
    }))
}

#[derive(Serialize)]
struct TaskChangesResponse {
    base_branch: String,
    compare_branch: String,
    commits: Vec<git_worktree::CommitInfo>,
    files: Vec<git_worktree::FileDiff>,
}

async fn approve_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Task>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    let branch = task.worktree_branch.as_deref().ok_or(ApiError::NotFound)?;
    let project = state
        .store
        .project_by_id(&task.project_id)
        .await
        .ok_or(ApiError::NotFound)?;
    let repo_path = PathBuf::from(&project.folder_path);
    let worktree_path = task
        .worktree_path
        .as_ref()
        .map(PathBuf::from)
        .ok_or(ApiError::NotFound)?;
    state.opencode_servers.stop(&id);
    git_worktree::merge_branch_into_main(&repo_path, branch).map_err(ApiError::from_anyhow)?;
    git_worktree::worktree_remove(&repo_path, &worktree_path, branch)
        .map_err(ApiError::from_anyhow)?;
    let updated = state
        .store
        .update_task(&id, |t| {
            t.status = TaskStatus::Completed;
            t.completed_at = Some(chrono_iso());
            t.worktree_path = None;
            t.worktree_branch = None;
            t.opencode_server_url = None;
            t.opencode_server_password = None;
        })
        .await
        .map_err(ApiError::from_anyhow)?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(updated))
}

async fn reject_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<RejectBody>,
) -> Result<Json<Task>, ApiError> {
    let updated = state
        .store
        .update_task(&id, |t| {
            t.status = TaskStatus::Doing;
            t.rejection_feedback = Some(body.feedback);
        })
        .await
        .map_err(ApiError::from_anyhow)?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(updated))
}

#[derive(Deserialize)]
struct RejectBody {
    feedback: String,
}

#[derive(Debug, Serialize)]
struct SettingsResponse {
    worktrees_base: String,
}

async fn get_settings(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> Result<Json<SettingsResponse>, ApiError> {
    let s = state.store.get_settings().await;
    let worktrees_base = s
        .worktrees_base
        .filter(|b| !b.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_string());
    Ok(Json(SettingsResponse { worktrees_base }))
}

async fn patch_settings(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(patch): Json<AppSettingsPatch>,
) -> Result<Json<SettingsResponse>, ApiError> {
    let s = state
        .store
        .update_settings(patch)
        .await
        .map_err(ApiError::from_anyhow)?;
    let worktrees_base = s
        .worktrees_base
        .filter(|b| !b.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_string());
    Ok(Json(SettingsResponse { worktrees_base }))
}

fn chrono_iso() -> String {
    chrono::Utc::now().to_rfc3339()
}

/// Slug for use in worktree path: lowercase, non-alphanumeric to dash, trim dashes.
fn slugify_project_name(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let s = s.to_lowercase().trim_matches('-').to_string();
    if s.is_empty() {
        "project".to_string()
    } else {
        s
    }
}

fn build_initial_agent_prompt(task: &Task, project: &Project) -> String {
    let mut s = format!("Task: {}\n\n{}", task.title, task.description);
    if let Some(ref desc) = project.description {
        if !desc.is_empty() {
            s.push_str("\n\nProject context: ");
            s.push_str(desc);
        }
    }
    s
}
