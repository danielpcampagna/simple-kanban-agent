const API_BASE = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3000';

async function fetchApi<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json();
}

/** Map API snake_case project to frontend Project */
export function mapProjectFromApi(p: Record<string, unknown>): import('./types').Project {
  return {
    id: p.id as string,
    name: p.name as string,
    folderPath: (p.folder_path as string) ?? '',
    description: p.description as string | undefined,
  };
}

/** Map API snake_case task to frontend Task */
export function mapTaskFromApi(t: Record<string, unknown>): import('./types').Task {
  return {
    id: t.id as string,
    title: t.title as string,
    description: (t.description as string) ?? '',
    status: t.status as import('./types').LaneStatus,
    projectId: t.project_id as string | undefined,
    createdAt: (t.created_at as string) ?? new Date().toISOString(),
    startedAt: t.started_at as string | undefined,
    completedAt: t.completed_at as string | undefined,
    openCodeSessionId: t.open_code_session_id as string | null | undefined,
    worktreePath: t.worktree_path as string | null | undefined,
    worktreeBranch: t.worktree_branch as string | null | undefined,
    rejectionFeedback: t.rejection_feedback as string | null | undefined,
  };
}

export interface TaskMessage {
  info?: unknown;
  parts?: unknown[];
}

export interface CommitInfo {
  id: string;
  message: string;
  author: string;
  time: string;
}

export interface FileDiff {
  path: string;
  diff: string;
}

export interface TaskChanges {
  commits: CommitInfo[];
  files: FileDiff[];
}

export interface FsEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export interface FsEntriesResponse {
  current_path: string;
  parent_path: string | null;
  entries: FsEntry[];
}

export const api = {
  fs: {
    entries: (path?: string) =>
      fetchApi<FsEntriesResponse>(
        path
          ? `/api/fs/entries?path=${encodeURIComponent(path)}`
          : '/api/fs/entries'
      ),
    mkdir: (parentPath: string, name: string) =>
      fetchApi<{ path: string }>('/api/fs/mkdir', {
        method: 'POST',
        body: JSON.stringify({ parent_path: parentPath, name }),
      }),
  },
  tasks: {
    list: (projectId?: string) =>
      fetchApi<Record<string, unknown>[]>(
        projectId ? `/api/tasks?project_id=${encodeURIComponent(projectId)}` : '/api/tasks'
      ),
    create: (body: { title: string; description: string; projectId: string }) =>
      fetchApi<Record<string, unknown>>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          id: crypto.randomUUID(),
          title: body.title,
          description: body.description,
          status: 'TODO',
          project_id: body.projectId,
        }),
      }),
    get: (id: string) => fetchApi<Record<string, unknown>>(`/api/tasks/${id}`),
    update: (id: string, patch: Record<string, unknown>) =>
      fetchApi<Record<string, unknown>>(`/api/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    messages: (taskId: string, limit?: number) =>
      fetchApi<TaskMessage[]>(
        limit
          ? `/api/tasks/${taskId}/messages?limit=${limit}`
          : `/api/tasks/${taskId}/messages`
      ),
    sendMessage: (taskId: string, text: string) =>
      fetchApi<TaskMessage>(`/api/tasks/${taskId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    changes: (taskId: string) =>
      fetchApi<TaskChanges>(`/api/tasks/${taskId}/changes`),
    approve: (taskId: string) =>
      fetchApi<Record<string, unknown>>(`/api/tasks/${taskId}/approve`, {
        method: 'POST',
      }),
    reject: (taskId: string, feedback: string) =>
      fetchApi<Record<string, unknown>>(`/api/tasks/${taskId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ feedback }),
      }),
    startSession: (taskId: string) =>
      fetchApi<Record<string, unknown>>(`/api/tasks/${taskId}/start-session`, {
        method: 'POST',
      }),
  },
  projects: {
    list: () => fetchApi<Record<string, unknown>[]>('/api/projects'),
    create: (p: { name: string; folderPath: string; description?: string }) =>
      fetchApi<Record<string, unknown>>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          id: crypto.randomUUID(),
          name: p.name,
          folder_path: p.folderPath,
          description: p.description ?? null,
        }),
      }),
  },
};
