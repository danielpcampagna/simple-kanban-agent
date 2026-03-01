# Agent context – project summary and conventions

This document is intended for AI agents (and maintainers) working on this codebase. It summarizes implemented features, technical decisions, and file roles so new agents can continue work without re-discovering context.

---

## 1. Primary request and intent

- **Initial request**: Implement the `@PRD.md` document, leveraging `.opencode/skills/`, committing every task. Requirements included: project creation must include folder and `git init`; moving a card to `DOING` must start the agent and `git worktree`. OpenCode server must start with our server initialization, creating a new session when a card moves to `DOING`.
- **Refactor to Nx**: Refactor the project to start services with Nx instead of `concurrently`.
- **Integrate OpenCode with Nx**: Nx starts the OpenCode server alongside the web app and API. The web app connects directly to OpenCode (clarified: the API connects where needed; frontend connects directly to OpenCode for session/messages). The API creates a new OpenCode session when a card moves to the `DOING` lane, assuming OpenCode is already running.
- **Document changes**: Document all refactoring and integration changes.
- **Commit changes**: Commit the documented changes.
- **Filesystem interaction for new project folder**: Allow users to interact with the file system to select the destination folder for a new project, rather than manually typing the path.
- **Fix parent navigation in folder browser**: User can navigate back to the parent folder; "Parent folder" button appears always. First directory displayed in the folder browser starts in `$HOME` (e.g. `/home/<user>/`), not the API working directory.
- **New feature: create new folder**: User can create a new folder directly within the folder browser dialog.
- **New feature: settings dialog with OpenCode sessions tab**: Settings dialog in the header with a tab showing all OpenCode session IDs.
- **Refactor: settings dialog lateral tabs and theme switcher**: Settings dialog has lateral (vertical) tabs with content in the center. Added "Geral" (General) tab with theme switcher (night, light, system).
- **New feature: start OpenCode session from chat tab**: Button in the task card’s chat tab to create a new OpenCode session if the card does not have one yet. Frontend connects directly to the OpenCode server for this, not via the Kanban API.
- **Refactor: frontend direct OpenCode connection**: All frontend and backend code for OpenCode session management (creation, messages) refactored so the frontend connects directly to the OpenCode server. Backend no longer proxies these requests; it only stores the session ID.
- **Refactor 1**: Do not fetch OpenCode session messages in the background; fetch them only when the task card dialog is open.
- **Refactor 2**: OpenCode session is opened in the project folder correctly (sessions created from frontend and when moving to DOING).
- **Refactor 3**: Add project folder and OpenCode session ID as card metadata in the task card dialog.

---

## 2. Technical concepts

- **Monorepo**: Nx, pnpm.
- **Frontend**: React, Vite, Tailwind CSS, Shadcn/ui, `@hello-pangea/dnd`, `localStorage` for theme persistence.
- **Backend**: Rust, Axum, `serde`, `anyhow`, `thiserror`, `tokio::fs` for async filesystem.
- **Persistence**: JSON file-based store.
- **Version control**: Git worktrees, `git` CLI.
- **AI agent integration**: OpenCode Server API (session creation with project directory, message list/send), `opencode serve` CLI. Frontend connects directly to OpenCode.
- **Orchestration**: Nx `run-many` for parallel services (web, API, OpenCode).
- **Configuration**: Env vars: `KANBAN_DATA_DIR`, `KANBAN_WORKTREES_DIR`, `OPENCODE_SERVER_URL`, `OPENCODE_SERVER_PORT`, `OPENCODE_SERVER_HOSTNAME`, `OPENCODE_CORS`, `KANBAN_BROWSE_ROOT`, `VITE_OPENCODE_SERVER_URL`.
- **Filesystem browsing**: Backend API to list directories; frontend folder browser UI.
- **UI**: Shadcn/ui Dialog, Button, Card, Tabs (lateral in settings).
- **Theme**: Tailwind `darkMode: 'class'`, system preference via `matchMedia`, `document.documentElement` class.

---

## 3. Files and code sections

- **`pnpm-workspace.yaml`**: Unchanged from initial setup.
- **`packages/ui/`**: Shadcn/ui components (`button`, `dialog`, `card`, `tabs`), `index.ts` exports.
- **`apps/kanban-web/src/app/types.ts`**: Core types: `Task`, `Project`.
- **`apps/kanban-api/src/git_worktree.rs`**: Git CLI operations.
- **`apps/kanban-api/src/opencode.rs`**: Rust client for OpenCode Server API.
- **`apps/kanban-api/src/project_init.rs`**: Git init of project folders.
- **`PRD.md`**: Primary specification.
- **`.gitignore`**: Ignores `/data`, `/worktrees`.

### Root / orchestration

- **`package.json` (root)**: Monorepo scripts; `dev` uses `nx run-many` (no `concurrently`). `build` builds web and api via Nx.
- **`apps/kanban-api/project.json`**: Nx targets for Rust API (serve, build).
- **`apps/opencode-server/run-serve.sh`**: Starts OpenCode server with env-based config; executable.
- **`apps/opencode-server/project.json`**: Nx target for OpenCode server.

### Backend (Rust API)

- **`apps/kanban-api/src/main.rs`**:
  - No OpenCode server spawning; `OpenCodeClient` assumes OpenCode runs externally.
  - `AppState.browse_root`; handlers: `GET /api/fs/entries`, `POST /api/fs/mkdir`.
  - No proxy routes for OpenCode messages or start-session; `update_task` still handles `open_code_session_id` in PATCH and creates an OpenCode session (via `create_session_in_project`) when a task moves to `DOING` without a session. Uses `project.id` and worktree path for session directory.
- **`apps/kanban-api/src/error.rs`**: Custom API errors; `BadRequest(String)` and `IntoResponse`.
- **`apps/kanban-api/src/opencode.rs`**:
  - `create_session_in_project(project_id, directory, title)` calling `POST /project/:projectID/session` with `CreateProjectSessionRequest` (`directory`, `title`). No old `POST /session` usage.

### Frontend

- **`apps/kanban-web/src/app/api.ts`**: Kanban API client; `api.fs.entries`, `api.fs.mkdir`; no `api.tasks.messages` / `sendMessage` / `startSession`. `TaskMessage` type kept for UI if needed.
- **`apps/kanban-web/src/app/folder-browser-dialog.tsx`**: Folder browser: navigation, "Parent folder" always visible (disabled when no parent), current path, "New folder".
- **`apps/kanban-web/src/app/create-project-dialog.tsx`**: Uses `FolderBrowserDialog` for folder selection.
- **`packages/ui/src/components/ui/tabs.tsx`**: Shadcn-style Tabs (`@radix-ui/react-tabs`).
- **`packages/ui/src/index.ts`**: Exports tabs.
- **`packages/ui/package.json`**: `@radix-ui/react-tabs`.
- **`apps/kanban-web/src/app/settings-dialog.tsx`**: Settings dialog; lateral tabs; "OpenCode sessions" tab (session IDs); "Geral" tab with theme switcher (Light, Night, System) using `theme.ts`.
- **`apps/kanban-web/src/app/theme.ts`**: `getTheme`, `setTheme`, `applyTheme`, `initTheme`; `localStorage`; `matchMedia`; `dark` class on `document.documentElement`.
- **`apps/kanban-web/src/main.tsx`**: Calls `initTheme()` early.
- **`apps/kanban-web/src/app/opencode.ts`**: Frontend OpenCode client: `createSessionInProject(projectId, directory, title?)`, `listMessages`, `sendMessage`; base URL `VITE_OPENCODE_SERVER_URL` (default `http://127.0.0.1:4096`).
- **`apps/kanban-web/src/app/task-card-dialog.tsx`**:
  - Chat: messages from `opencode.listMessages` when dialog open and chat tab active; send via `opencode.sendMessage`. "Start OpenCode session" calls `opencode.createSessionInProject(project.id, project.folderPath, task.title)`, then `api.tasks.update` to persist `open_code_session_id`. Button disabled if `!project?.folderPath`.
  - Details tab metadata: "Project folder:" and "OpenCode session ID:" (replacing "Agent session").
- **`apps/kanban-web/src/app/kanban-board.tsx`**: Accepts `projects`; derives `selectedProject` from `selectedTask.projectId`; passes `project={selectedProject}` to `TaskCardDialog`.

### Docs

- **`README.md`**: Quick start (Nx), OpenCode env vars, `KANBAN_BROWSE_ROOT`, `VITE_OPENCODE_SERVER_URL`, `OPENCODE_CORS` for direct frontend.
- **`docs/DEVELOPMENT.md`**: Nx, service layout, env vars, etc.

---

## 4. Errors and fixes (reference)

- **`Command::args` type**: Use `&worktree_path.to_string_lossy()` for `&Path` → `&str`.
- **`Store` Clone**: Removed `#[derive(Clone)]` from `Store` (RwLock).
- **`opencode.create_session`**: Context made `async`, future awaited.
- **`package.json` replace**: Use exact match strings (file may be minified).
- **`use anyhow::Context`**: Removed unused import in `main.rs`.
- **API filesystem browser**: `std::env::current_dir` returns `Result` (use `.ok()`); wrap `tokio::fs` errors in `anyhow::anyhow!`; compare paths with `root.as_path()` / `p.starts_with()`; restore `list_projects` if corrupted by replace.
- **Frontend `useEffect`**: `load` in dependency array via `useCallback`.
- **Parent folder button**: Always render; `disabled={data?.parent_path == null}` when no parent.
- **Default folder browser path**: Fallback order: `KANBAN_BROWSE_ROOT` → `$HOME` → cwd.
- **Settings dialog JSX**: Fix ternary syntax (expected `")"` but found `"}"`).
- **`urlencoding::encode`**: Removed; UUIDs in paths safe; crate not a dependency.

---

## 5. Problem-solving summary

- **Monorepo**: Nx for Rust backend and React/Vite frontend.
- **Services**: Nx `run-many` instead of spawning OpenCode from API; API connects to external OpenCode.
- **OpenCode**: Frontend talks to OpenCode for sessions/messages; API only stores session ID and creates session when moving to DOING (in project folder).
- **Folder UX**: Backend-driven browse API, validation, folder creation; frontend browser with parent and $HOME default.
- **OpenCode session directory**: Use `/project/:projectID/session` with `directory` (and `title`) so sessions open in project/worktree folder (frontend and backend).

---

## 6. Commits (refactors)

- **Refactor 1 – fetch messages only when card open**: Removed background session message polling; load messages in task card dialog when open and chat tab active. Commit `b640be5`.
- **Refactor 2 – OpenCode session in project folder**: Backend and frontend use `create_session_in_project` / `createSessionInProject` with project ID and folder path. Commit `09eef09`.
- **Refactor 3 – card metadata**: Details tab shows "Project folder" and "OpenCode session ID". Commit `6472723`.

---

## 7. Optional next step

All explicit user requests above have been implemented and committed. Next: ask the user what they want to do next, or proceed with any follow-up they specify.
