/**
 * Frontend client for OpenCode Server API. The app talks to OpenCode directly
 * for session creation and chat (messages list/send). Base URL from
 * VITE_OPENCODE_SERVER_URL (default http://127.0.0.1:4096).
 */

const DEFAULT_OPENCODE_URL = 'http://127.0.0.1:4096';

const rawBase =
  (import.meta.env.VITE_OPENCODE_SERVER_URL as string | undefined)?.trim() ||
  DEFAULT_OPENCODE_URL;

// Ensure we use an absolute OpenCode URL; otherwise the request might hit the
// app origin and return HTML (e.g. SPA index), causing "is not valid JSON".
const base =
  rawBase.startsWith('http://') || rawBase.startsWith('https://')
    ? rawBase.replace(/\/$/, '')
    : DEFAULT_OPENCODE_URL;

async function fetchOpenCode<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  const contentType = res.headers.get('Content-Type') ?? '';
  const isJson =
    contentType.includes('application/json') ||
    contentType.includes('application/vnd.api+json');
  const text = await res.text();
  if (!isJson || text.trimStart().startsWith('<')) {
    if (!res.ok) {
      throw new Error(`OpenCode: ${res.status} ${res.statusText}`);
    }
    throw new Error(
      'OpenCode returned non-JSON (wrong URL or server down). Set VITE_OPENCODE_SERVER_URL to the OpenCode server URL (e.g. http://127.0.0.1:4096).'
    );
  }
  if (!res.ok) {
    try {
      const err = JSON.parse(text) as { error?: string };
      throw new Error(err.error ?? res.statusText);
    } catch (e) {
      if (e instanceof Error && e.message !== res.statusText) throw e;
      throw new Error(res.statusText);
    }
  }
  return JSON.parse(text) as T;
}

export interface OpenCodeSession {
  id: string;
  parentID?: string | null;
  title?: string | null;
}

export interface OpenCodeMessage {
  info?: unknown;
  parts?: unknown[];
}

/** Require absolute directory so OpenCode server uses it instead of its cwd. */
function requireAbsoluteDirectory(directory: string): string {
  const trimmed = directory.trim();
  if (!trimmed) {
    throw new Error('Session directory (worktree path) is required.');
  }
  const isAbsolute =
    trimmed.startsWith('/') || /^[A-Za-z]:[\\/]/.test(trimmed);
  if (!isAbsolute) {
    throw new Error(
      `Session directory must be an absolute path (e.g. /tmp/project/task/name). Got: ${trimmed}`
    );
  }
  return trimmed;
}

export const opencode = {
  /** POST /session?directory=... — create a session with working directory (OpenCode server API). Directory must be absolute. */
  createSessionInProject: (
    _projectId: string,
    directory: string,
    title?: string | null
  ) => {
    const dir = requireAbsoluteDirectory(directory);
    const query = new URLSearchParams({ directory: dir });
    const body: { title?: string; directory?: string } = title ? { title } : {};
    body.directory = dir;
    return fetchOpenCode<OpenCodeSession>(`/session?${query}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  /** GET /session/:id/message?limit=N */
  listMessages: (sessionId: string, limit?: number) => {
    const q = limit != null ? `?limit=${limit}` : '';
    return fetchOpenCode<OpenCodeMessage[]>(
      `/session/${encodeURIComponent(sessionId)}/message${q}`
    );
  },

  /** POST /session/:id/message with { parts: [{ type: "text", text }] } */
  sendMessage: (sessionId: string, text: string) =>
    fetchOpenCode<OpenCodeMessage>(
      `/session/${encodeURIComponent(sessionId)}/message`,
      {
        method: 'POST',
        body: JSON.stringify({
          parts: [{ type: 'text', text }],
        }),
      }
    ),
};
