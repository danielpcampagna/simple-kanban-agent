# Development guide

This document describes how the development stack is run and the changes that led to the current setup.

## How the stack runs

- **Orchestration:** [Nx](https://nx.dev) runs all dev services. The root `pnpm dev` (and `pnpm start`) invokes:

  ```bash
  nx run-many -t serve --projects=@kanban-ai/kanban-web,kanban-api,opencode-server --parallel
  ```

- **Three services:**

  1. **Frontend** — `@kanban-ai/kanban-web`, Vite dev server at `http://localhost:4200`.
  2. **Backend API** — `kanban-api`, Rust Axum server at `http://127.0.0.1:3000`.
  3. **OpenCode server** — `opencode-server`, runs `opencode serve` at `http://127.0.0.1:4096` (port/host/cors configurable via env).

- The API uses the OpenCode server to create sessions and send messages when a task is moved to **Doing**. It does **not** start OpenCode itself; Nx starts it as a separate process.

## Changes from the previous setup

1. **Concurrently → Nx**  
   Services were previously started with `concurrently` (e.g. `concurrently "cargo run ..." "nx run @kanban-ai/kanban-web:serve"`). They are now started with a single Nx command: `nx run-many -t serve --projects=... --parallel`. The API was added as an Nx project via `apps/kanban-api/project.json` with `serve` and `build` targets.

2. **OpenCode as an Nx service**  
   OpenCode was originally started by the API when `KANBAN_START_OPENCODE` was set (spawned as a child process). It is now an Nx project (`opencode-server`) that runs in parallel with web and API. The `dev` script starts all three; the API always connects to OpenCode via `OPENCODE_SERVER_URL` (default `http://127.0.0.1:4096`).

3. **Removed API-side OpenCode spawn**  
   The `KANBAN_START_OPENCODE` env and the `opencode_server` module (spawn/wait) were removed. The API assumes OpenCode is already running (started by Nx or manually).

## Project layout (services)

| Path                         | Nx project          | Serve target |
|-----------------------------|---------------------|--------------|
| `apps/kanban-web/`          | `@kanban-ai/kanban-web` | Vite (inferred by Nx) |
| `apps/kanban-api/`          | `kanban-api`        | `cargo run` (see `project.json`) |
| `apps/opencode-server/`     | `opencode-server`   | `sh run-serve.sh` → `opencode serve` (see `project.json`) |

- **opencode-server** has no `package.json`; Nx discovers it via `apps/opencode-server/project.json`. The `serve` target runs `run-serve.sh`, which passes `OPENCODE_SERVER_PORT`, `OPENCODE_SERVER_HOSTNAME`, and optional `OPENCODE_CORS` to `opencode serve`.

## Environment variables

Used by the API and/or OpenCode:

| Variable                  | Used by      | Purpose |
|---------------------------|-------------|---------|
| `KANBAN_DATA_DIR`         | API         | JSON store directory (default: `./data`) |
| `KANBAN_WORKTREES_DIR`    | API         | Git worktrees directory (default: `./worktrees`) |
| `OPENCODE_SERVER_URL`     | API         | OpenCode base URL (default: `http://127.0.0.1:4096`) |
| `OPENCODE_SERVER_PORT`    | opencode-server script | Port for `opencode serve` (default: `4096`) |
| `OPENCODE_SERVER_HOSTNAME`| opencode-server script | Host for `opencode serve` (default: `127.0.0.1`) |
| `OPENCODE_CORS`           | opencode-server script | CORS origin(s) for OpenCode (e.g. `http://localhost:4200`) |

Ensure `OPENCODE_SERVER_URL` matches the port/host used by the OpenCode process (e.g. if you change `OPENCODE_SERVER_PORT`, set `OPENCODE_SERVER_URL=http://127.0.0.1:<port>` for the API).

## Running a single service

If you run only the API or only the frontend, start OpenCode separately so that “move to Doing” and chat work:

```bash
# Terminal 1: OpenCode
pnpm nx run opencode-server:serve

# Terminal 2: API
pnpm nx run kanban-api:serve

# Terminal 3: Frontend
pnpm nx run @kanban-ai/kanban-web:serve
```

Or run all three with `pnpm dev`.

## Prerequisites

- **opencode** must be on `PATH` for `opencode-server:serve`. Install the OpenCode CLI according to [OpenCode docs](https://opencode.ai/docs).
- Node/pnpm and Rust/Cargo for the web app and API.
