# Context Summary — OpenCode Integration

Documentation for fast context loading when continuing work on this project.

## 1. Primary Request and Intent

The user's primary request was to correctly integrate the OpenCode server with the Kanban application. This involved several key aspects that evolved throughout the conversation:

- **Delegation of OpenCode Server Management (Initial Request):** The backend server (Kanban API) should be responsible for starting and stopping OpenCode server instances.
- **One OpenCode Server per Task (Initial Request):** A new instance of the OpenCode server should be spun up for each new card/task generated, with each instance running within the specific worktree folder associated with that task.
- **Backend Role (Initial Request):** The backend's role is strictly to manage the OpenCode server's lifecycle (initializing and stopping it).
- **Frontend Direct Communication (Initial Request):** Once an OpenCode server instance is initialized by the backend, the backend must return all necessary connection information (host, port, password, etc.) to the frontend, enabling the frontend to communicate directly with that specific OpenCode server instance.
- **Real-time Chat (Initial Request):** The Chat tab in the frontend must maintain a real-time connection with the OpenCode server to send and receive messages instantly.
- **Initial Prompt Behavior (Initial Request):** When a task moves to the "DOING" lane, the frontend should send a pre-configured prompt to the OpenCode server, explicitly instructing it to "start coding RIGHT NOW and don't ask anything else." This initial prompt should not block the UI.
- **Commit Changes (Initial Request):** All changes implemented must be committed with appropriate messages.
- **Auto-move to REVISION on Agent Finish (Subsequent Request):** The frontend app MUST always update the card task status to `REVISION` lane when the last part of an OpenCode message has the attributes `type` equal to `"step-finish"` and `reason` equal to `"stop"`, indicating the task was done or needs user intervention.
- **Detailed Diff Display in Frontend (Subsequent Request):** The frontend "Changes" tab MUST show the diff content for each file changed (worktree branch vs. main) in a clear manner, using collapsible components for each file and a side-by-side view with RED for deleted lines and GREEN for added lines.
- **Agent Commit Discipline in Prompt (Subsequent Request):** Refactor the prompt wrapper to include:
  1. Instructions for the agent to split the task into TODOs (small steps).
  2. A MANDATORY requirement for the agent to commit each TODO implemented (before starting the next) and to make a final commit when all work is finished.
  3. Guidance on using appropriate commit messages (e.g., conventional style).

## 2. Key Technical Concepts

- **OpenCode API:** The HTTP API provided by the `opencode serve` command, used for session management, message exchange, and event streaming.
- **Per-task OpenCode Server:** An architectural decision where each task gets its dedicated `opencode serve` instance running in its worktree.
- **HTTP Basic Authentication:** Used to secure OpenCode server instances with a dynamically generated password.
- **Server-Sent Events (SSE):** Used for real-time, one-way communication from the OpenCode server to the frontend, enabling live updates in the chat.
- **Rust (`kanban-api`):** Backend language and framework (Axum, tokio).
- **React (`kanban-web`):** Frontend JavaScript library.
- **Git Worktrees:** Used by the backend to manage separate working directories for each task.
- **`opencode-sdk-rs`:** A Rust client library for interacting with the OpenCode API (used in backend for health checks).
- **`reqwest`:** A Rust HTTP client library (used in backend for initial health check, later replaced by `opencode-sdk-rs`).
- **`fetch` API (JavaScript):** Used in the frontend for HTTP requests and streaming SSE.
- **`AbortController`:** Used in the frontend to manage and clean up `fetch` requests, especially for SSE streams.
- **`useMemo`, `useCallback`, `useEffect` (React hooks):** Used in the frontend for performance optimization and managing component lifecycle with side effects.
- **`Stdio::null()`:** Rust `std::process::Command` configuration to prevent child processes from blocking on `stderr`.
- **`POST /session/:id/prompt_async`:** OpenCode API endpoint for sending messages asynchronously (fire-and-forget).
- **Unified Diff Parsing:** Frontend logic to parse `git diff` output for side-by-side display.
- **CSS Grid (`grid-cols-[1fr_1fr]`):** Used for side-by-side diff display in the frontend.
- **`git rev-parse --show-toplevel`:** Backend command to resolve the root of a Git repository.
- **`git rev-parse --verify`:** Backend command to verify if a branch exists (used for detecting default branch).
- **`git diff --no-color`:** Backend command to ensure diff output is plain text without ANSI color codes.

## 3. Files and Code Sections

### `docs/CONTEXT_SUMMARY.md` (Created)

- **Summary:** Stores the cumulative conversation summary for fast context loading.
- **Changes:** Created this file with the content of the previous summary.

### `apps/kanban-api/Cargo.toml` (Modified in previous round)

- **Summary:** Defines dependencies for the Kanban API.
- **Changes:** Added `opencode-sdk-rs = "0.2"`, `http = "1"`, and `base64 = "0.22"`.

### `apps/kanban-api/src/opencode_server.rs` (Modified in previous round)

- **Summary:** Manages the lifecycle of per-task OpenCode server instances.
- **Changes:**
  - `OpenCodeServerManager` handles spawning `opencode serve`.
  - `stderr` for child process changed to `Stdio::null()`.
  - `wait_health_with_sdk` uses `opencode-sdk-rs` for health checks with Basic Auth.

### `apps/kanban-api/src/main.rs` (Modified multiple times)

- **Summary:** Handles API routes and orchestrates OpenCode server startup and task status updates.
- **Changes (previous round):**
  - Removed `Arc<OpenCodeClient>` from `AppState`; added `opencode_servers: Arc<opencode_server::OpenCodeServerManager>`.
  - `update_task`: When a task moves to `DOING` and `opencode_server_url` is not set, it calls `state.opencode_servers.start()`.
  - `approve_task`: Calls `state.opencode_servers.stop()` and clears `opencode_server_url`/`password`.
- **Changes (current round - for diff display and commit discipline):**
  - `get_task_changes` function:
    - Now explicitly resolves the `repo_root` using `git_worktree::git_repo_root(&repo_path)`.
    - Detects the `base_branch` (default branch) using `git_worktree::default_branch(&repo_root)`.
    - Populates `TaskChangesResponse` with `base_branch` and `compare_branch` (which is the task's `worktree_branch`).
  - `TaskChangesResponse` struct now includes `base_branch: String` and `compare_branch: String` fields.

**Important Code Snippet (`get_task_changes`):**

```rust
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
```

### `apps/kanban-api/src/store.rs` (Modified in previous round)

- **Summary:** Defines data structures for projects and tasks, including persistence.
- **Changes:** Added `opencode_server_url: Option<String>` and `opencode_server_password: Option<String>` fields to the `Task` struct.

### `apps/kanban-api/src/git_worktree.rs` (Modified for diff display and commit discipline)

- **Summary:** Contains utilities for Git worktree management, commit listing, and diff generation.
- **Changes:**
  - **`git_repo_root(path: &Path)`:** New public function to get the absolute path to the Git repository root from any given path within the repo or a worktree using `git -C <path> rev-parse --show-toplevel`.
  - **`default_branch(repo_path: &Path)`:** New public function to detect the default branch name (`main` or `master`) by checking their existence in the repository.
  - **`worktree_commits(repo_path: &Path, branch: &str)`:** Modified to use `git_repo_root(repo_path)` and `default_branch(&repo_root)` for determining the base branch in the `git log` command, making it robust to the repo's actual default branch.
  - **`worktree_diff(repo_path: &Path, branch: &str)`:** Modified to use `git_repo_root(repo_path)` and `default_branch(&repo_root)`. Added the `--no-color` argument to all `git diff` commands to ensure plain unified diff output for frontend parsing.
  - **`merge_branch_into_main(repo_path: &Path, branch: &str)`:** Modified to use `git_repo_root(repo_path)` and `default_branch(&repo_root)` for checking out and merging into the correct default branch.

**Important Code Snippet (`default_branch`):**

```rust
pub fn default_branch(repo_path: &Path) -> Result<String> {
    let repo_path = repo_path.canonicalize().context("repo path")?;
    for name in ["main", "master"] {
        let out = Command::new("git")
            .current_dir(&repo_path)
            .args(["rev-parse", "--verify", name])
            .output()
            .context("git rev-parse --verify")?;
        if out.status.success() {
            return Ok(name.to_string());
        }
    }
    anyhow::bail!("could not determine default branch (no main or master)")
}
```

### `apps/kanban-web/src/app/agent-prompt.ts` (Created for agent commit discipline)

- **Summary:** Defines shared, mandatory instructions for the OpenCode agent's workflow, especially regarding task decomposition and commit discipline.
- **Changes:** New file exporting `AGENT_PROMPT_INSTRUCTIONS` (a multiline string) and `buildAgentPrompt` function.

**Important Code Snippet (`AGENT_PROMPT_INSTRUCTIONS`):**

```typescript
export const AGENT_PROMPT_INSTRUCTIONS = `
WORKFLOW (mandatory):

1. Split this task into small TODOs (concrete steps). List them mentally or in a short plan, then implement one by one.

2. COMMITS ARE MANDATORY:
   - After implementing EACH TODO, commit your changes with a clear, descriptive commit message BEFORE starting the next TODO.
   - When ALL work is finished, make a final commit that completes the task.
   - Do not leave uncommitted changes at the end.

3. Commit messages: Use conventional style (e.g. "feat: add login form", "fix: validate input", "refactor: extract helper"). One concise line per commit is fine.

4. Start coding immediately. Do not ask for confirmation or clarification. Do not reply with only a plan—implement the first TODO right away.
`.trim();

export function buildAgentPrompt(taskContext: string): string {
  return [taskContext, '', AGENT_PROMPT_INSTRUCTIONS].join('\n');
}
```

### `apps/kanban-web/src/app/diff-utils.ts` (Created for diff display)

- **Summary:** Utility to parse unified diff strings into a structured format for side-by-side display.
- **Changes:** New file exporting `parseUnifiedDiff` function, `DiffLineType`, `DiffRow`, and `DiffHunk` types.

**Important Code Snippet (`parseUnifiedDiff`):**

```typescript
export type DiffLineType = 'context' | 'deletion' | 'addition';
export interface DiffRow {
  left: string | null;
  right: string | null;
  type: DiffLineType;
}
export interface DiffHunk {
  header: string;
  rows: DiffRow[];
}
export function parseUnifiedDiff(diff: string): DiffHunk[] {
  // ... implementation ...
}
```

### `apps/kanban-web/src/app/file-diff-view.tsx` (Created for diff display)

- **Summary:** React component to display a single file's diff in a collapsible, side-by-side, color-coded manner.
- **Changes:** New file implementing `FileDiffView` component.
- **Important Features:**
  - Takes `file: FileDiff` and `defaultOpen` props.
  - Uses `parseUnifiedDiff` to process the diff string.
  - Renders a collapsible header with the file path.
  - When open, displays hunks with sticky headers (`@@` lines).
  - Uses a CSS grid for side-by-side display:
    - Left column shows `main` content, with deletions (`-` lines) highlighted in red.
    - Right column shows `worktree` content, with additions (`+` lines) highlighted in green.
  - Ensures line-by-line alignment across columns.
  - Falls back to raw `<pre>` display if no hunks are parsed (e.g., binary files).

### `apps/kanban-web/src/app/opencode.ts` (Modified in previous round)

- **Summary:** Frontend OpenCode API client.
- **Changes:** Refactored `createClient`, added `promptAsync` (POST `/session/:id/prompt_async`), added `subscribeEventStream` (SSE with `fetch` + Basic Auth).

### `apps/kanban-web/src/app/app.tsx` (Modified multiple times)

- **Summary:** Main application component, handles overall task and project management.
- **Changes (previous rounds):**
  - `handleTaskStatusChange`: when task moves to `DOING`: uses `createClient`, sends initial prompt via `client.promptAsync()` with: `"Start coding RIGHT NOW. Do not ask anything else. Execute the task."`
- **Latest change (for agent commit discipline):**
  - Updated `handleTaskStatusChange` to import and use `buildAgentPrompt(taskContext)` from `./agent-prompt`.

**Important Code Snippet (Updated prompt logic in `handleTaskStatusChange`):**

```typescript
// ...
const taskContext = [
  `Task: ${mapped.title}`,
  '',
  mapped.description || '',
  project?.description ? `\n\nProject context: ${project.description}` : '',
].join('\n').trim();
const prompt = buildAgentPrompt(taskContext); // Uses shared prompt instructions
const client = createClient(
  mapped.opencodeServerUrl,
  mapped.opencodeServerPassword
);
const session = await client.createSession(mapped.title);
await client.promptAsync(session.id, prompt);
// ...
```

### `apps/kanban-web/src/app/task-card-dialog.tsx` (Modified multiple times)

- **Summary:** Component for displaying and interacting with a task's details and chat.
- **Changes (previous rounds):**
  - `opencodeClient` memoized; removed 5-second polling.
  - `useEffect` hook manages SSE subscription calling `loadMessages()`.
  - `loadMessages` made robust to handle various API message list response formats.
  - `handleStartSession` (manual session start) uses `opencodeClient.promptAsync` with: `"Start coding RIGHT NOW. Do not ask anything else. Execute the task."`
  - **Added `lastMessageHasStepFinishStop` helper:** Checks if the last message part has `type === 'step-finish'` and `reason === 'stop'`.
  - **Modified `loadMessages` to auto-move to REVISION:** If `task.status === 'DOING'` and `lastMessageHasStepFinishStop(arr)` is true, it calls `api.tasks.update(task.id, { status: 'REVISION' })` and `onTaskUpdate`.
- **Changes (current round - for diff display and agent commit discipline):**
  - Imports `FileDiffView` from `./file-diff-view`.
  - Imports `buildAgentPrompt` from `./agent-prompt`.
  - **Changes tab rendering:**
    - The "File diffs" section now uses `FileDiffView` components for each `FileDiff` returned from the API. The first file is `defaultOpen`.
    - The section title is "File diffs (worktree vs default branch)".
    - A new descriptive legend is added: "Left: {changes.base_branch ?? 'main'}. Right: {changes.compare_branch ?? 'worktree'}. Red = deleted, green = added."
  - **Prompt for manual session start:**
    - Updated `handleStartSession` to use `buildAgentPrompt(taskContext)` from `./agent-prompt`.

### `apps/kanban-web/src/app/api.ts` & `apps/kanban-web/src/app/types.ts` (Modified multiple times)

- **Summary:** API client and type definitions for frontend.
- **Changes (previous round):** Updated `Task` type in `types.ts` and `mapTaskFromApi` in `api.ts` to include `opencodeServerUrl` and `opencodeServerPassword`.
- **Latest change (for diff display):** `TaskChanges` interface in `api.ts` now includes `base_branch: string` and `compare_branch: string` fields.

### `docs/OPENCODE_SERVER.md` (Modified in previous round)

- **Summary:** Documentation for the OpenCode server integration.
- **Changes:** Updated to reflect the new architecture (backend manages lifecycle, frontend communicates directly via URL/password, SSE for real-time updates). Added a note about the `cmake` build requirement for the backend due to `opencode-sdk-rs` and its dependency on BoringSSL.

### `package.json` (root) (Modified in previous round)

- **Summary:** Root project configuration.
- **Changes:** Removed `opencode-server` from the `dev` script as the backend now manages its own `opencode serve` instances per task.

## 4. Errors and Fixes

### Error 1 (Previous Round): OpenCode server did not become ready

- **Symptom:** `bad request: failed to start OpenCode server in worktree: opencode server did not become ready at http://127.0.0.1:4097`
- **Cause:** The `opencode serve` child process was blocking because its `stderr` was piped but never read. Additionally, the health check was not sending HTTP Basic Auth, potentially receiving a 401 Unauthorized from the secured OpenCode server. The timeout (5s) was also potentially too short.
- **Fix:** Changed `stderr(Stdio::piped())` to `stderr(Stdio::null())` in `opencode_server.rs`. Modified `wait_health_async` to send `reqwest::RequestBuilder::basic_auth("opencode", Some(password))` in the health check. Increased retries and sleep duration (total timeout ~30s).

### Error 2 (Previous Round): cmake not installed (opencode-sdk-rs build)

- **Symptom:** `failed to execute command: No such file or directory (os error 2) is cmake not installed?` during `cargo build` after integrating `opencode-sdk-rs`.
- **Cause:** The `opencode-sdk-rs` crate (via its transitive dependency `hpx`) was pulling in BoringSSL by default, which requires `cmake` and a C++ toolchain to build.
- **Fix:** The `opencode-sdk-rs` implementation was kept. The health check in `opencode_server.rs` was refined for robustness. A note was added to `docs/OPENCODE_SERVER.md` about the `cmake` and C++ toolchain build requirement.

### Error 3 (Current Round - User Reported): Backend returns empty diffs

- **Symptom:** Backend returns empty diffs.
- **Cause:** The coding agent was not committing its changes, leading `git diff` to show no differences against the `main` branch.
- **Fix:** The user identified this as a problem with agent behavior. The fix was to refactor the agent's initial prompt to explicitly mandate committing after each small step (`TODO`) and at the end of the task, along with using appropriate commit messages. This ensures the worktree has actual commits for the backend to diff.

## 5. Problem Solving

- **OpenCode Server Lifecycle:** Initial plan to have frontend manage OpenCode server startup was revised. Delegated *per-task* server management (start/stop) to the backend due to OpenCode's single-folder instance model.
- **Real-time Chat Updates:** Initial polling was insufficient. Switched to OpenCode's SSE stream (`GET /event`) for push-based, real-time updates. Required custom `fetch` and SSE parsing in the frontend for Basic Auth support.
- **UI Responsiveness on Initial Prompt:** `sendMessage` blocks until agent responds. Implemented `promptAsync` (POST `/session/:id/prompt_async`) for a fire-and-forget approach, keeping the UI responsive.
- **Client Instantiation & SSE Re-subscriptions:** Used `useMemo` for stable OpenCode client instances in `task-card-dialog.tsx` to prevent unnecessary SSE re-subscriptions.
- **Robust Message Loading:** `loadMessages` was made resilient to variations in OpenCode API's message list response format.
- **Automated Task Status Update:** Implemented logic to automatically move a task to `REVISION` based on specific OpenCode message part (`step-finish` with `reason: "stop"`), indicating agent completion or need for review.
- **Detailed Diff Visualization:** Developed a frontend solution to parse raw unified diffs from the backend and display them in an interactive, collapsible, side-by-side view with color-coding for additions (green) and deletions (red). This involved creating new utility and component files.
- **Backend Diff Robustness:** Enhanced backend `git_worktree` functions to dynamically determine the Git repository root and default branch (`main` or `master`) and added `--no-color` to `git diff` commands for consistent output. Modified the API response to explicitly include the `base_branch` and `compare_branch` names for clarity in the frontend.
- **Agent Behavior Steering:** Addressed the agent's failure to commit by implementing a detailed and mandatory workflow in the initial prompt, instructing the agent to break tasks into steps, commit after each step, and use clear commit messages. This aims to ensure the backend receives actual changes to diff.

## 6. All User Messages

1. Backend should manage OpenCode server; one server per task in worktree; backend returns connection info; frontend talks directly to OpenCode.
2. Error when moving card to DOING: opencode server did not become ready at http://127.0.0.1:4097.
3. Re-implement using `opencode-sdk-rs` Rust library.
4. Chat tab must stay connected, sending and receiving messages in real time.
5. Fix: on move to DOING, messages not visible; flow: backend updates task → starts OpenCode → returns info → frontend connects, sends prompt, shows all messages; commit changes.
6. Save summary as documentation for fast context loading.
7. Adjustments: agent should start coding immediately (refactor prompt); frontend must move card to REVISION when last message part has `type: "step-finish"` and `reason: "stop"`.
8. Show diff content in Changes tab: merge worktree with main; collapsible file diffs, side-by-side, RED deleted / GREEN added.
9. Backend must capture file differences and return to frontend (not only frontend changes).
10. Empty diffs: agent not committing; refactor prompt: (1) split into TODOs, (2) MANDATORY commit each TODO and final commit, (3) appropriate commit messages.
11. Commit this changes.

## 7. Pending Tasks

There are no explicitly pending tasks after the last "Commit this changes" request. However, the commit executed only captured a subset of the changes.

## 8. Current Work (Uncommitted)

The following work may still be uncommitted:

- **Frontend Diff Visualization:**
  - `apps/kanban-web/src/app/diff-utils.ts`: New file with `parseUnifiedDiff` and types.
  - `apps/kanban-web/src/app/file-diff-view.tsx`: New file for `FileDiffView` component.
  - `apps/kanban-web/src/app/task-card-dialog.tsx`: Integration of `FileDiffView` in Changes tab, title, legend.

- **Backend Diff Robustness:**
  - `apps/kanban-api/src/git_worktree.rs`: `git_repo_root`, `default_branch`, `worktree_commits`, `worktree_diff`, `merge_branch_into_main` updates; `--no-color` on diffs.
  - `apps/kanban-api/src/main.rs`: `get_task_changes` with `repo_root`/`base_branch`; `TaskChangesResponse` with `base_branch`/`compare_branch`.
  - `apps/kanban-web/src/app/api.ts`: `TaskChanges` with `base_branch` and `compare_branch`.

- **Agent Prompt Refactor (TODOs & Mandatory Commits):**
  - `apps/kanban-web/src/app/agent-prompt.ts`: New file with `AGENT_PROMPT_INSTRUCTIONS` and `buildAgentPrompt`.
  - `apps/kanban-web/src/app/app.tsx`: Uses `buildAgentPrompt` for initial prompt.
  - `apps/kanban-web/src/app/task-card-dialog.tsx`: Uses `buildAgentPrompt` for manual session start.

## 9. Optional Next Step

If the last commit did not include all of the above, run `git add` for the remaining changes and commit again so the full context (diff display + backend robustness + agent prompt) is recorded.
