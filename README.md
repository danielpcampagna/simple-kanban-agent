# Kanban Agent

A multi-agent coding tool managed by a Kanban board. See [PRD.md](./PRD.md) for full product requirements.

## Quick start

```bash
pnpm install
pnpm dev
```

This starts three services via Nx (in parallel):

- **Frontend:** `http://localhost:4200` — `apps/kanban-web` (Vite + React + Shadcn)
- **Backend API:** `http://127.0.0.1:3000` — `apps/kanban-api` (Rust, Axum)
- **OpenCode server:** `http://127.0.0.1:4096` — `opencode serve` for agent sessions

The **web app** connects **directly** to the OpenCode server for session creation and chat (messages). The **API** connects to OpenCode when moving a card to **Doing** (creates worktree + session + initial prompt).

- **UI package:** `packages/ui` (isolated Shadcn components)

### Env (optional)

| Env | Description |
|-----|-------------|
| `KANBAN_DATA_DIR` | Directory for JSON store (default: `./data`) |
| `KANBAN_WORKTREES_DIR` | Directory for git worktrees (default: `./worktrees`) |
| `OPENCODE_SERVER_URL` | OpenCode server URL used by the API (default: `http://127.0.0.1:4096`) |
| `OPENCODE_SERVER_PORT` | Port for the OpenCode server when started by Nx (default: `4096`) |
| `OPENCODE_SERVER_HOSTNAME` | Hostname for the OpenCode server (default: `127.0.0.1`) |
| `OPENCODE_CORS` | CORS origin for the OpenCode server; set to the web app origin (e.g. `http://localhost:4200`) so the frontend can call OpenCode directly |
| `VITE_OPENCODE_SERVER_URL` | OpenCode server URL used by the **frontend** for sessions and chat (default: `http://127.0.0.1:4096`) |
| `KANBAN_BROWSE_ROOT` | Root path for the folder browser in “New project” (default: cwd, then `$HOME`). Only paths under this root can be selected. |

## Development

Services are started with **Nx** (no longer `concurrently`). The root script `pnpm dev` runs three Nx projects in parallel:

| Nx project         | Role              | Default URL              | Config |
|--------------------|-------------------|--------------------------|--------|
| `@kanban-ai/kanban-web` | Vite frontend     | `http://localhost:4200`   | `apps/kanban-web` |
| `kanban-api`       | Rust API          | `http://127.0.0.1:3000`  | `apps/kanban-api/project.json` |
| `opencode-server`  | OpenCode server   | `http://127.0.0.1:4096`  | `apps/opencode-server/project.json` + `run-serve.sh` |

- The **frontend** talks to OpenCode directly via `VITE_OPENCODE_SERVER_URL` (default `http://127.0.0.1:4096`) for creating sessions and listing/sending chat messages.
- The **API** talks to OpenCode via `OPENCODE_SERVER_URL` only when moving a card to **Doing** (worktree + session + initial prompt). It does not spawn OpenCode; Nx starts it.

### Running services

```bash
# All three (recommended)
pnpm dev

# Individual services
pnpm nx run @kanban-ai/kanban-web:serve
pnpm nx run kanban-api:serve
pnpm nx run opencode-server:serve
```

### Scripts

| Script       | Command |
|-------------|---------|
| `pnpm dev`  | `nx run-many -t serve --projects=@kanban-ai/kanban-web,kanban-api,opencode-server --parallel` |
| `pnpm start`| Same as `dev` |
| `pnpm build`| Build web + API (`nx run-many -t build --projects=@kanban-ai/kanban-web,kanban-api`) |
| `pnpm build:api` | Build API only (`nx run kanban-api:build`) |

More detail: [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).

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
