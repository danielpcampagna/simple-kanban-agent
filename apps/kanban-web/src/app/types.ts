export type LaneStatus = 'TODO' | 'DOING' | 'REVISION' | 'COMPLETED';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: LaneStatus;
  projectId?: string;
  type?: string;
  assignee?: string;
  attachments?: string[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  openCodeSessionId?: string | null;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  rejectionFeedback?: string | null;
  /** OpenCode server base URL for this task (backend starts one per task in worktree). */
  opencodeServerUrl?: string | null;
  /** OpenCode server HTTP basic auth password (username: opencode). */
  opencodeServerPassword?: string | null;
  needsAttention?: boolean;
  comments?: Comment[];
  history?: HistoryEntry[];
}

export interface Comment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  action: string;
  at: string;
  by?: string;
}

export interface Project {
  id: string;
  name: string;
  folderPath: string;
  description?: string;
}

export const LANES: LaneStatus[] = ['TODO', 'DOING', 'REVISION', 'COMPLETED'];
