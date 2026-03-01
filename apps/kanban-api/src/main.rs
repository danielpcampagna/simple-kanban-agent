use axum::{
    extract::{Path, Query},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use tower_http::cors::{Any, CorsLayer};

mod error;
mod git_worktree;
mod opencode;
mod project_init;
mod store;

use error::ApiError;
use store::{Project, Store, Task, TaskStatus};

#[derive(Clone)]
struct AppState {
    store: Arc<Store>,
    opencode: Arc<opencode::OpenCodeClient>,
    worktrees_dir: PathBuf,
    /// Root path for folder browser; paths outside this are rejected.
    browse_root: Option<PathBuf>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let data_dir = std::env::var("KANBAN_DATA_DIR").ok().map(PathBuf::from);
    let store = Store::new(data_dir).await?;
    let worktrees_dir = std::env::var("KANBAN_WORKTREES_DIR")
        .unwrap_or_else(|_| "worktrees".to_string())
        .into();

    // OpenCode is started by Nx (opencode-server project); API connects via OPENCODE_SERVER_URL.
    let opencode_url = std::env::var("OPENCODE_SERVER_URL").ok();
    let opencode = opencode::OpenCodeClient::new(opencode_url);
    let browse_root = std::env::var("KANBAN_BROWSE_ROOT")
        .ok()
        .map(PathBuf::from)
        .or_else(|| std::env::var("HOME").ok().map(PathBuf::from))
        .or_else(|| std::env::current_dir().ok());
    let state = AppState {
        store: Arc::new(store),
        opencode: Arc::new(opencode),
        worktrees_dir,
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
        .route("/api/tasks/:id/messages", get(get_task_messages).post(post_task_message))
        .route("/api/tasks/:id/changes", get(get_task_changes))
        .route("/api/tasks/:id/approve", post(approve_task))
        .route("/api/tasks/:id/reject", post(reject_task))
        .route("/api/tasks/:id/start-session", post(post_task_start_session))
        .route("/api/fs/entries", get(get_fs_entries))
        .route("/api/fs/mkdir", post(post_fs_mkdir))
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
    Ok(Json(t))
}

async fn update_task(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
    Json(patch): Json<serde_json::Value>,
) -> Result<Json<Task>, ApiError> {
    let old_task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    let mut updated = state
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

    if updated.status == TaskStatus::Doing
        && updated.open_code_session_id.is_none()
        && old_task.status != TaskStatus::Doing
    {
        if let Some(project) = state.store.project_by_id(&updated.project_id).await {
            let repo_path = PathBuf::from(&project.folder_path);
            let worktree_path = state.worktrees_dir.join(&updated.id);
            if repo_path.is_dir() {
                if let Ok((branch, path)) =
                    git_worktree::worktree_add(&repo_path, &worktree_path, &updated.id, &updated.title)
                {
                    if let Ok(session) = state.opencode.create_session(Some(&updated.title)).await {
                        let initial_prompt = build_initial_agent_prompt(&updated, &project);
                        let _ = state
                            .opencode
                            .send_message(&session.id, &initial_prompt)
                            .await;
                        updated = state
                            .store
                            .update_task(&id, |t| {
                                t.worktree_branch = Some(branch);
                                t.worktree_path = Some(path);
                                t.open_code_session_id = Some(session.id);
                            })
                            .await
                            .map_err(ApiError::from_anyhow)?
                            .unwrap_or(updated);
                    }
                }
            }
        }
    }

    Ok(Json(updated))
}

/// Create a new OpenCode session for the task and attach it. Fails if task already has a session.
async fn post_task_start_session(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Task>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    if task.open_code_session_id.is_some() {
        return Err(ApiError::BadRequest(
            "Task already has an OpenCode session".to_string(),
        ));
    }
    let session = state
        .opencode
        .create_session(Some(&task.title))
        .await
        .map_err(ApiError::from_anyhow)?;
    let initial_prompt = if let Some(project) = state.store.project_by_id(&task.project_id).await {
        build_initial_agent_prompt(&task, &project)
    } else {
        format!("Task: {}\n\n{}", task.title, task.description)
    };
    let _ = state
        .opencode
        .send_message(&session.id, &initial_prompt)
        .await;
    let updated = state
        .store
        .update_task(&id, |t| {
            t.open_code_session_id = Some(session.id.clone());
        })
        .await
        .map_err(ApiError::from_anyhow)?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(updated))
}

async fn get_task_messages(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
    axum::extract::Query(params): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<Json<Vec<opencode::SessionMessage>>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    let session_id = task.open_code_session_id.as_deref().ok_or(ApiError::NotFound)?;
    let limit = params.get("limit").and_then(|s| s.parse().ok()).unwrap_or(50);
    let list = state
        .opencode
        .list_messages(session_id, Some(limit))
        .await
        .map_err(ApiError::from_anyhow)?;
    Ok(Json(list))
}

async fn post_task_message(
    axum::extract::State(state): axum::extract::State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<SendMessageBody>,
) -> Result<Json<opencode::SessionMessage>, ApiError> {
    let task = state.store.task_by_id(&id).await.ok_or(ApiError::NotFound)?;
    let session_id = task.open_code_session_id.as_deref().ok_or(ApiError::NotFound)?;
    let msg = state
        .opencode
        .send_message(session_id, &body.text)
        .await
        .map_err(ApiError::from_anyhow)?;
    Ok(Json(msg))
}

#[derive(Deserialize)]
struct SendMessageBody {
    text: String,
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
    let commits = git_worktree::worktree_commits(&repo_path, branch)
        .map_err(ApiError::from_anyhow)?;
    let files = git_worktree::worktree_diff(&repo_path, branch).map_err(ApiError::from_anyhow)?;
    Ok(Json(TaskChangesResponse { commits, files }))
}

#[derive(Serialize)]
struct TaskChangesResponse {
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

fn chrono_iso() -> String {
    chrono::Utc::now().to_rfc3339()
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
