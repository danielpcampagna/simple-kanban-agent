# Kanban Agent

A multi-agent coding tool managed by a Kanban board. Tasks move through lanes (TODO → DOING → REVISION → COMPLETED); moving a task to **DOING** starts an OpenCode agent in that task’s git worktree. You review changes in the **Changes** tab (commits + side-by-side file diffs) and approve to merge into main. See [PRD.md](./PRD.md) for full product requirements.

## Quick start

```bash
pnpm install
pnpm dev
```

This starts two services via Nx (in parallel):

- **Frontend:** `http://localhost:4200` — `apps/kanban-web` (Vite + React + Shadcn)
- **Backend API:** `http://127.0.0.1:3000` — `apps/kanban-api` (Rust, Axum)

There is **no global OpenCode server**. When you move a card to **DOING**, the **backend** starts a dedicated `opencode serve` instance in that task’s worktree and returns the server URL and password to the frontend. The **frontend** then connects directly to that per-task OpenCode server for the **Chat** tab (real-time messages via SSE) and sends an initial prompt so the agent starts coding immediately. When the agent finishes, the task is auto-moved to **REVISION**; you review commits and file diffs, then approve (merge worktree into main and stop the server) or reject with feedback.

- **UI package:** `packages/ui` (isolated Shadcn components)

### Env (optional)

| Env | Description |
|-----|-------------|
| `KANBAN_DATA_DIR` | Directory for JSON store (default: `./data`) |
| `KANBAN_WORKTREES_DIR` | Directory for git worktrees (default: `./worktrees`) |
| `KANBAN_CORS_ORIGIN` | CORS origin for per-task OpenCode servers (default: `http://localhost:4200`) |
| `KANBAN_BROWSE_ROOT` | Root path for the folder browser in “New project” (default: cwd, then `$HOME`). Only paths under this root can be selected. |

### Build requirements (API)

Building the Rust API may require **cmake** and a C++ toolchain (used by `opencode-sdk-rs` / BoringSSL). Install them if you see a build error about cmake. See [docs/OPENCODE_SERVER.md](./docs/OPENCODE_SERVER.md) for details.

## Development

Services are started with **Nx**. The root script `pnpm dev` runs two Nx projects in parallel:

| Nx project | Role | Default URL |
|------------|------|--------------|
| `@kanban-ai/kanban-web` | Vite frontend | `http://localhost:4200` |
| `kanban-api` | Rust API | `http://127.0.0.1:3000` |

The **frontend** uses the Kanban API for projects and tasks. When a task has status DOING and a per-task OpenCode server, the frontend uses `task.opencodeServerUrl` and `task.opencodeServerPassword` (returned by the API) to talk to that OpenCode instance for sessions and chat. The **API** starts and stops `opencode serve` per task only (lifecycle only; it does not proxy OpenCode traffic).

### Running services

```bash
# Both (recommended)
pnpm dev

# Individual services
pnpm nx run @kanban-ai/kanban-web:serve
pnpm nx run kanban-api:serve
```

### Scripts

| Script | Command |
|--------|---------|
| `pnpm dev` | `nx run-many -t serve --projects=@kanban-ai/kanban-web,kanban-api --parallel` |
| `pnpm start` | Same as `dev` |
| `pnpm build` | Build web + API (`nx run-many -t build --projects=@kanban-ai/kanban-web,kanban-api`) |
| `pnpm build:api` | Build API only (`nx run kanban-api:build`) |

More detail: [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md). OpenCode integration: [docs/OPENCODE_SERVER.md](./docs/OPENCODE_SERVER.md).

---

<a alt="Nx logo" href="https://nx.dev" target="_blank" rel="noreferrer"><img src="https://raw.githubusercontent.com/nrwl/nx/master/images/nx-logo.png" width="45"></a>

✨ This repo is an [Nx workspace](https://nx.dev).

[Learn more about this workspace setup and its capabilities](https://nx.dev/getting-started/intro#learn-nx?utm_source=nx_project&amp;utm_medium=readme&amp;utm_campaign=nx_projects) or run `npx nx graph` to visually explore what was created. Now, let's get you up to speed!

## Run tasks

To run tasks with Nx use:

```sh
npx nx <target> <project-name>
```

For example:

```sh
npx nx build myproject
```

These targets are either [inferred automatically](https://nx.dev/concepts/inferred-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) or defined in the `project.json` or `package.json` files.

[More about running tasks in the docs &raquo;](https://nx.dev/features/run-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Add new projects

While you could add new projects to your workspace manually, you might want to leverage [Nx plugins](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) and their [code generation](https://nx.dev/features/generate-code?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) feature.

To install a new plugin you can use the `nx add` command. Here's an example of adding the React plugin:
```sh
npx nx add @nx/react
```

Use the plugin's generator to create new projects. For example, to create a new React app or library:

```sh
# Generate an app
npx nx g @nx/react:app demo

# Generate a library
npx nx g @nx/react:lib some-lib
```

You can use `npx nx list` to get a list of installed plugins. Then, run `npx nx list <plugin-name>` to learn about more specific capabilities of a particular plugin. Alternatively, [install Nx Console](https://nx.dev/getting-started/editor-setup?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) to browse plugins and generators in your IDE.

[Learn more about Nx plugins &raquo;](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) | [Browse the plugin registry &raquo;](https://nx.dev/plugin-registry?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Set up CI!

### Step 1

To connect to Nx Cloud, run the following command:

```sh
npx nx connect
```

Connecting to Nx Cloud ensures a [fast and scalable CI](https://nx.dev/ci/intro/why-nx-cloud?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) pipeline. It includes features such as:

- [Remote caching](https://nx.dev/ci/features/remote-cache?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Task distribution across multiple machines](https://nx.dev/ci/features/distribute-task-execution?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Automated e2e test splitting](https://nx.dev/ci/features/split-e2e-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Task flakiness detection and rerunning](https://nx.dev/ci/features/flaky-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

### Step 2

Use the following command to configure a CI workflow for your workspace:

```sh
npx nx g ci-workflow
```

[Learn more about Nx on CI](https://nx.dev/ci/intro/ci-with-nx#ready-get-started-with-your-provider?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Install Nx Console

Nx Console is an editor extension that enriches your developer experience. It lets you run tasks, generate code, and improves code autocompletion in your IDE. It is available for VSCode and IntelliJ.

[Install Nx Console &raquo;](https://nx.dev/getting-started/editor-setup?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Useful links

Learn more:

- [Learn more about this workspace setup](https://nx.dev/getting-started/intro#learn-nx?utm_source=nx_project&amp;utm_medium=readme&amp;utm_campaign=nx_projects)
- [Learn about Nx on CI](https://nx.dev/ci/intro/ci-with-nx?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Releasing Packages with Nx release](https://nx.dev/features/manage-releases?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [What are Nx plugins?](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

And join the Nx community:
- [Discord](https://go.nx.dev/community)
- [Follow us on X](https://twitter.com/nxdevtools) or [LinkedIn](https://www.linkedin.com/company/nrwl)
- [Our Youtube channel](https://www.youtube.com/@nxdevtools)
- [Our blog](https://nx.dev/blog?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
