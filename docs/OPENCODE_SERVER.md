# OpenCode server integration

This project talks to the **OpenCode server** (`opencode serve`) for creating sessions and sending messages. The frontend and the Kanban API both call the OpenCode HTTP API directly.

## Official documentation

- **Server docs (pt-BR):** https://opencode.ai/docs/pt-br/server.md  
- **OpenAPI spec (when server is running):** `http://<hostname>:<port>/doc` (e.g. `http://127.0.0.1:4096/doc`)

Use the official docs and the `/doc` spec for full endpoint details, request/response shapes, and new APIs.

---

## Endpoints we use

| Method | Path | Purpose |
|--------|------|--------|
| `GET` | `/global/health` | Health and version (`{ healthy, version }`) |
| `POST` | `/session` | Create a new session. **Query:** `directory` (working directory). **Body:** `{ parentID?, title? }`. Returns `Session` (use `id` for later calls). |
| `GET` | `/session/:id/message` | List messages. **Query:** `limit?`. Returns `{ info, parts }[]`. |
| `POST` | `/session/:id/message` | Send a message. **Body:** `{ parts }` (e.g. `{ parts: [{ type: "text", text: "..." }] }`). Returns `{ info, parts }`. |

**Note:** The server does **not** expose `POST /project/:projectID/session`. Session creation is `POST /session` with the `directory` query parameter (and optional body `title`). Unmatched routes return the OpenCode web app HTML, which causes “is not valid JSON” if parsed as JSON.

---

## Configuration

- **Kanban API / run script:** `OPENCODE_SERVER_URL` or default `http://127.0.0.1:4096` (see `apps/opencode-server/run-serve.sh`, `apps/kanban-api`).
- **Frontend:** `VITE_OPENCODE_SERVER_URL` (default `http://127.0.0.1:4096`). Must be an absolute `http`/`https` URL so the app does not hit the wrong origin and get HTML.
- **CORS:** For browser requests to OpenCode, start the server with `--cors <origin>` (e.g. `--cors http://localhost:4200`) or set `OPENCODE_CORS`.

---

## Authentication

Optional: set `OPENCODE_SERVER_PASSWORD` (and optionally `OPENCODE_SERVER_USERNAME`) to enable HTTP basic auth on the OpenCode server. If you enable it, the Kanban API and frontend must send the same credentials when calling the OpenCode API.
