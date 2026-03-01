# Context Summary — OpenCode Integration

Documentation for fast context loading when continuing work on this project.

## 1. Primary Request and Intent

The user's primary request was to correctly integrate the OpenCode server with the Kanban application. This involved several key aspects:

- **Delegation of OpenCode Server Management:** The backend server (Kanban API) should be responsible for starting and stopping OpenCode server instances.
- **One OpenCode Server per Task:** A new instance of the OpenCode server should be spun up for each new card/task generated, with each instance running within the specific worktree folder associated with that task.
- **Backend Role:** The backend's role is strictly to manage the OpenCode server's lifecycle (initializing and stopping it).
- **Frontend Direct Communication:** Once an OpenCode server instance is initialized by the backend, the backend must return all necessary connection information (host, port, password, etc.) to the frontend, enabling the frontend to communicate directly with that specific OpenCode server instance.
- **Real-time Chat:** The Chat tab in the frontend must maintain a real-time connection with the OpenCode server to send and receive messages instantly.
- **Initial Prompt Behavior:** When a task moves to the "DOING" lane, the frontend should send a pre-configured prompt to the OpenCode server, explicitly instructing it to "start coding RIGHT NOW and don't ask anything else." This initial prompt should not block the UI.
- **Commit Changes:** All changes implemented must be committed with appropriate messages.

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

## 3. Files and Code Sections

### `apps/kanban-api/Cargo.toml`

- **Summary:** Defines dependencies for the Kanban API.
- **Changes:**
  - Added `opencode-sdk-rs = "0.2"` to integrate the Rust SDK for OpenCode.
  - Added `http = "1"` and `base64 = "0.22"` to support building `http::HeaderMap` for authentication with the SDK.

### `apps/kanban-api/src/opencode_server.rs` (Created/Modified)

- **Summary:** Manages the lifecycle of per-task OpenCode server instances.
- **Changes:**
  - `OpenCodeServerManager` now handles spawning `opencode serve` with dynamic port allocation, CORS, and a generated password.
  - `stderr` for the child process was changed to `Stdio::null()` to prevent blocking.
  - The `wait_health_async` function was replaced by `wait_health_with_sdk`.
  - `wait_health_with_sdk` now uses `opencode-sdk-rs` to build a client with the task's URL and Basic Auth headers.
  - The health check attempts to `client.app().get()` (for `/app`) and `client.get::<serde_json::Value>("/global/health", None)` (for `/global/health`) in a loop for robustness, retrying for up to ~30 seconds.
  - `basic_auth_headers` helper function was added to construct `http::HeaderMap` for Basic Auth.

### `apps/kanban-api/src/main.rs`

- **Summary:** Handles API routes and orchestrates OpenCode server startup.
- **Changes:**
  - Removed `Arc<OpenCodeClient>` from `AppState` and added `opencode_servers: Arc<opencode_server::OpenCodeServerManager>`.
  - Modified `update_task` function: When a task moves to `DOING` status and `opencode_server_url` is not set, it calls `state.opencode_servers.start()` to launch a new OpenCode server.
  - Updates the task with `opencode_server_url` and `opencode_server_password` received from `start()`.
  - On `approve_task`, it calls `state.opencode_servers.stop()` and clears `opencode_server_url`/`password`.

### `apps/kanban-api/src/store.rs`

- **Summary:** Defines data structures for projects and tasks, including persistence.
- **Changes:**
  - Added `opencode_server_url: Option<String>` and `opencode_server_password: Option<String>` fields to the `Task` struct.

### `apps/kanban-web/src/app/opencode.ts`

- **Summary:** Frontend OpenCode API client.
- **Changes:**
  - Refactored to introduce `createClient(baseUrl, password?)` for task-specific servers.
  - Added `promptAsync(sessionId, text)` to the `OpenCodeClient` interface and its implementations, using `POST /session/:id/prompt_async` (returns 204 No Content, no JSON parsing).
  - Added `subscribeEventStream(onEvent)` to `OpenCodeClient`, which uses `fetch` to connect to `GET /event` with Basic Auth, parses Server-Sent Events, and calls `onEvent` for each data payload.
  - Introduced `authHeaders` and `makeFetch204` helper functions.
  - The `createSession` method for task-specific clients no longer sends the `directory` parameter, as the server runs in the worktree.

### `apps/kanban-web/src/app/app.tsx`

- **Summary:** Main application component, handles overall task and project management.
- **Changes:**
  - Modified `handleTaskStatusChange`: when a task moves to `DOING`:
    - Uses `createClient` to obtain a task-specific OpenCode client.
    - Sends the initial prompt using `client.promptAsync()` instead of `client.sendMessage()` to avoid blocking the UI.
    - The initial prompt string was updated to explicitly include: `"Start coding RIGHT NOW. Do not ask anything else. Execute the task."`
    - Updates the task in the backend with the new `open_code_session_id`.

### `apps/kanban-web/src/app/task-card-dialog.tsx`

- **Summary:** Component for displaying and interacting with a task's details and chat.
- **Changes:**
  - `opencodeClient` is now memoized using `useMemo` based on `task.opencodeServerUrl` and `task.opencodeServerPassword` to ensure a stable client instance and prevent excessive re-subscriptions to SSE.
  - The 5-second polling for messages was removed.
  - An `useEffect` hook now manages the SSE subscription: it calls `opencodeClient.subscribeEventStream(() => loadMessages())` when the Chat tab is active and a session exists, and unsubscribes on cleanup.
  - `loadMessages` was made more robust to handle cases where the API might return messages wrapped in an object (`{ messages: [...] }`) instead of a direct array.
  - `handleStartSession` (manual session start) was updated to use `opencodeClient.promptAsync` and the explicit "Start coding RIGHT NOW" prompt.

### `apps/kanban-web/src/app/api.ts` & `apps/kanban-web/src/app/types.ts`

- **Summary:** API client and type definitions for frontend.
- **Changes:** Updated `Task` type in `types.ts` and `mapTaskFromApi` in `api.ts` to include `opencodeServerUrl` and `opencodeServerPassword`.

### `docs/OPENCODE_SERVER.md`

- **Summary:** Documentation for the OpenCode server integration.
- **Changes:** Updated to reflect the new architecture (backend manages lifecycle, frontend communicates directly via URL/password, SSE for real-time updates). Added a note about the `cmake` build requirement for the backend due to `opencode-sdk-rs` and its dependency on BoringSSL.

### `package.json` (root)

- **Summary:** Root project configuration.
- **Changes:** Removed `opencode-server` from the `dev` script as the backend now manages its own `opencode serve` instances per task.

## 4. Errors and Fixes

### Error 1: OpenCode server did not become ready

- **Symptom:** `bad request: failed to start OpenCode server in worktree: opencode server did not become ready at http://127.0.0.1:4097`
- **Cause:** The `opencode serve` child process was blocking because its `stderr` was piped but never read. Additionally, the health check was not sending HTTP Basic Auth, potentially receiving a 401 Unauthorized from the secured OpenCode server. The timeout (5s) was also potentially too short.
- **Fix:**
  - Changed `stderr(Stdio::piped())` to `stderr(Stdio::null())` in `opencode_server.rs` to prevent blocking.
  - Modified `wait_health_async` to send `reqwest::RequestBuilder::basic_auth("opencode", Some(password))` in the health check.
  - Increased retries to 100 (from 25) and sleep duration to 300ms (from 200ms), extending the total timeout to ~30s.

### Error 2: cmake not installed (opencode-sdk-rs build)

- **Symptom:** `failed to execute command: No such file or directory (os error 2) is cmake not installed?` during `cargo build` after integrating `opencode-sdk-rs`.
- **Cause:** The `opencode-sdk-rs` crate (via its transitive dependency `hpx`) was pulling in BoringSSL by default, which requires `cmake` and a C++ toolchain to build.
- **Fix:**
  - The `opencode-sdk-rs` implementation was kept.
  - The health check in `opencode_server.rs` was refined to try `client.app().get()` (hitting `/app`) and then `client.get::<serde_json::Value>("/global/health", None)` for broader compatibility with different OpenCode server API versions.
  - A note was added to `docs/OPENCODE_SERVER.md` to inform users about the `cmake` and C++ toolchain build requirement.

## 5. Problem Solving

- **OpenCode Server Lifecycle:** Initially, the plan was to have the frontend manage OpenCode server startup. After reviewing docs, it was clear that server instances are single-folder, leading to the decision to delegate *per-task* server management to the backend.
- **Real-time Chat Updates:** The initial polling mechanism was identified as insufficient for real-time updates. The solution involved leveraging OpenCode's SSE stream (`GET /event`) for push-based updates. This required custom `fetch` and SSE parsing in the frontend since `EventSource` doesn't support custom headers for authentication.
- **UI Responsiveness on Initial Prompt:** Recognizing that `sendMessage` blocks until the agent responds, `promptAsync` was identified and implemented to allow the UI to remain responsive while the agent processes the initial prompt.
- **Client Instantiation & SSE Re-subscriptions:** The `useMemo` hook was introduced to ensure the OpenCode client instance in `task-card-dialog.tsx` remains stable (as long as `opencodeServerUrl` and `opencodeServerPassword` don't change), preventing unnecessary re-subscriptions to the SSE stream on every render.
- **Robust Message Loading:** The `loadMessages` function was made more resilient to potential variations in the OpenCode API's message list response format, ensuring messages are displayed even if wrapped in a `{ messages: [...] }` object.

## 6. Pending Tasks

All tasks explicitly requested by the user throughout the conversation have been addressed and committed.

## 7. Latest Commit Message

```
OpenCode per-task server: DOING flow, Chat tab messages, prompt async

- Backend: start OpenCode server in task worktree when moving to DOING; return
  opencode_server_url and opencode_server_password; stop server on approve.
- Frontend: on move to DOING, connect to task server, create session, send
  initial prompt via prompt_async (no wait) with explicit 'Start coding RIGHT
  NOW. Do not ask anything else.' so UI stays responsive.
- Chat tab: subscribe to OpenCode event stream for real-time updates; load and
  show all session messages; normalize message list response for robustness.
- Add promptAsync to OpenCode client (POST /session/:id/prompt_async).
- Remove opencode-server from dev script (backend starts per-task servers).
```

## 8. Optional Next Step

No further steps are pending based on the explicit requests in the conversation. All identified issues have been addressed and committed.
