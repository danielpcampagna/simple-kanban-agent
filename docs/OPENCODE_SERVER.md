# OpenCode server integration

The **OpenCode server** (`opencode serve`) is bound to a **single folder** (its process working directory). It does not support creating sessions in different folders from one running instance. So we run **one OpenCode server per task**, each in that task’s **worktree folder**.

## Who does what

- **Backend (Kanban API)**  
  - **Only manages** the OpenCode server **lifecycle** for each task: **start** and **stop**.  
  - When a task moves to **DOING**, the backend starts `opencode serve` in that task’s worktree directory (with a free port in 4096–4196, CORS from `KANBAN_CORS_ORIGIN`, and a generated password).  
  - When the task is **approved**, the backend stops that task’s OpenCode server and clears the worktree.  
  - The backend does **not** proxy OpenCode API calls; it only starts/stops the process and stores connection info on the task.

- **Frontend**  
  - Talks **directly** to the OpenCode server instance for that task using the connection info returned by the API: **host/port** (as `opencode_server_url`) and **password** (`opencode_server_password`).  
  - Uses `createClient(task.opencodeServerUrl, task.opencodeServerPassword)` and then creates sessions and sends messages to that URL with HTTP Basic auth (`opencode` / password).  
  - For a task’s server, session creation is `POST /session` with body `{ title? }` only—no directory, because the server is already running in the worktree.

## Official documentation

- **Server docs:** https://opencode.ai/docs/server.md  
- **OpenAPI spec (when a server is running):** `http://<hostname>:<port>/doc` (e.g. `http://127.0.0.1:4096/doc`)

---

## Endpoints we use

| Method | Path | Purpose |
|--------|------|--------|
| `GET` | `/global/health` | Health and version (used by backend to wait until server is ready) |
| `POST` | `/session` | Create a session. For task servers: body `{ title? }` only (server is already in worktree). |
| `GET` | `/session/:id/message` | List messages. Query: `limit?`. Returns `{ info, parts }[]`. |
| `POST` | `/session/:id/message` | Send a message. Body: `{ parts }` (e.g. `{ parts: [{ type: "text", text: "..." }] }`). |

---

## Configuration

- **Backend:** `KANBAN_CORS_ORIGIN` — CORS origin passed to `opencode serve --cors` (default `http://localhost:4200`).  
- **Frontend:** `VITE_OPENCODE_SERVER_URL` is only used as a fallback when a task has no per-task server (e.g. legacy or manual use). For normal flow, the frontend uses `task.opencodeServerUrl` and `task.opencodeServerPassword` from the API.

## Authentication

The backend sets `OPENCODE_SERVER_PASSWORD` when starting each task’s server and stores the generated password on the task. The frontend sends HTTP Basic auth with username `opencode` and that password when calling the task’s OpenCode server.

## Backend implementation

The Kanban API uses the **[opencode-sdk-rs](https://github.com/longcipher/opencode-sdk-rs)** Rust crate for the health check after starting each per-task OpenCode server (type-safe client with base URL and Basic auth). **Building the API** may require **cmake** and a C++ toolchain on your system, because the SDK’s HTTP client (hpx) can pull in BoringSSL. Install them if you see a build error like `failed to execute command: No such file or directory (os error 2) is cmake not installed?`.
