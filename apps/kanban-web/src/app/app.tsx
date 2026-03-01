import { useCallback, useEffect, useState } from 'react';
import { KanbanBoard } from './kanban-board';
import { CreateProjectDialog } from './create-project-dialog';
import { CreateTaskDialog } from './create-task-dialog';
import { SettingsDialog } from './settings-dialog';
import { api, mapTaskFromApi, mapProjectFromApi } from './api';
import { createClient } from './opencode';
import type { Task, Project } from './types';
import { Button } from '@kanban-ai/ui';

const FALLBACK_TASKS: Task[] = [
  {
    id: '1',
    title: 'Set up API client',
    description: 'Create typed client for OpenCode Server API',
    status: 'TODO',
    type: 'feature',
    createdAt: new Date().toISOString(),
  },
  {
    id: '2',
    title: 'Implement git worktree creation',
    description: 'Backend: create worktree when task moves to DOING',
    status: 'TODO',
    type: 'feature',
    createdAt: new Date().toISOString(),
  },
  {
    id: '3',
    title: 'Wire Chat tab to session messages',
    description: 'GET /session/:id/message and send POST for user messages',
    status: 'DOING',
    type: 'feature',
    openCodeSessionId: 'session-abc',
    needsAttention: true,
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
  },
];

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>(FALLBACK_TASKS);
  const [apiReady, setApiReady] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    api.projects
      .list()
      .then((list) => {
        const mapped = (list as Record<string, unknown>[]).map(mapProjectFromApi);
        setProjects(mapped);
        if (mapped.length > 0 && !selectedProjectId) {
          setSelectedProjectId(mapped[0].id);
        }
        setApiReady(true);
      })
      .catch(() => setApiReady(true));
  }, []);

  useEffect(() => {
    if (apiReady) {
      api.tasks
        .list(selectedProjectId ?? undefined)
        .then((list) => {
          setTasks((list as Record<string, unknown>[]).map(mapTaskFromApi));
        })
        .catch(() => setTasks([]));
    }
  }, [apiReady, selectedProjectId]);

  const handleTasksChange = useCallback((next: Task[]) => {
    setTasks(next);
  }, []);

  const handleTaskStatusChange = useCallback(
    async (taskId: string, newStatus: Task['status']) => {
      const updated = await api.tasks.update(taskId, { status: newStatus });
      let mapped = mapTaskFromApi(updated as Record<string, unknown>);
      // When moving to DOING: backend started OpenCode server in worktree; frontend connects, creates session, sends prompt (async so UI stays responsive).
      if (
        newStatus === 'DOING' &&
        mapped.opencodeServerUrl &&
        !mapped.openCodeSessionId
      ) {
        try {
          const project = projects.find((p) => p.id === mapped.projectId);
          const taskContext = [
            `Task: ${mapped.title}`,
            '',
            mapped.description || '',
            project?.description ? `\n\nProject context: ${project.description}` : '',
          ].join('\n').trim();
          const prompt = [
            taskContext,
            '',
            'Do not ask for confirmation or clarification. Do not reply with a plan or questions—start writing code immediately in your first response. Execute the task now.',
          ].join('\n');
          const client = createClient(
            mapped.opencodeServerUrl,
            mapped.opencodeServerPassword
          );
          const session = await client.createSession(mapped.title);
          await client.promptAsync(session.id, prompt);
          const withSession = await api.tasks.update(taskId, {
            open_code_session_id: session.id,
          });
          mapped = mapTaskFromApi(withSession as Record<string, unknown>);
        } catch {
          // Leave task in DOING; session can be started manually from the chat tab
        }
      }
      return mapped;
    },
    [projects]
  );

  const handleProjectCreated = useCallback((project: Project) => {
    setProjects((prev) => [...prev, project]);
    setSelectedProjectId(project.id);
  }, []);

  const handleTaskCreated = useCallback((task: Task) => {
    setTasks((prev) => [...prev, task]);
  }, []);

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Kanban Agent</h1>
            <p className="text-sm text-muted-foreground">
              Manage projects and AI coding agents
              {apiReady && ' · Backend connected'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              className="rounded-md border bg-background px-3 py-2 text-sm min-w-[180px]"
              value={selectedProjectId ?? ''}
              onChange={(e) => setSelectedProjectId(e.target.value || null)}
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={() => setCreateProjectOpen(true)}>
              New project
            </Button>
            {selectedProject && (
              <Button size="sm" onClick={() => setCreateTaskOpen(true)}>
                Add task
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
              Settings
            </Button>
          </div>
        </div>
      </header>
      <main>
        {!apiReady && (
          <div className="p-8 text-center text-muted-foreground">
            Connecting to backend…
          </div>
        )}
        {apiReady && projects.length === 0 && (
          <div className="p-8 max-w-md mx-auto text-center space-y-4">
            <p className="text-muted-foreground">No projects yet. Create one to add tasks and use the Kanban board.</p>
            <Button onClick={() => setCreateProjectOpen(true)}>Create project</Button>
          </div>
        )}
        {apiReady && projects.length > 0 && (
          <>
            {tasks.length === 0 && (
              <div className="p-4 border-b bg-muted/30 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {selectedProjectId
                    ? `No tasks in ${selectedProject?.name ?? 'this project'}.`
                    : 'No tasks. Select a project or add tasks to a project.'}
                </p>
                {selectedProject && (
                  <Button size="sm" variant="outline" onClick={() => setCreateTaskOpen(true)}>
                    Add first task
                  </Button>
                )}
              </div>
            )}
            <KanbanBoard
              tasks={tasks}
              projects={projects}
              onTasksChange={handleTasksChange}
              onTaskStatusChange={apiReady ? handleTaskStatusChange : undefined}
            />
          </>
        )}
      </main>
      <CreateProjectDialog
        open={createProjectOpen}
        onOpenChange={setCreateProjectOpen}
        onCreated={handleProjectCreated}
      />
      {selectedProject && (
        <CreateTaskDialog
          open={createTaskOpen}
          onOpenChange={setCreateTaskOpen}
          project={selectedProject}
          onCreated={handleTaskCreated}
        />
      )}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        tasks={tasks}
      />
    </div>
  );
}

export default App;
