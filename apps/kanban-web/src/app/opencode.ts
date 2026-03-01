/**
 * Frontend client for OpenCode Server API. The app talks to OpenCode directly
 * for session creation and chat (messages list/send). Base URL from
 * VITE_OPENCODE_SERVER_URL (default http://127.0.0.1:4096).
 */

const OPENCODE_BASE =
  (import.meta.env.VITE_OPENCODE_SERVER_URL as string | undefined)?.trim() ||
  'http://127.0.0.1:4096';

const base = OPENCODE_BASE.replace(/\/$/, '');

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
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json();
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

export const opencode = {
  /** POST /project/:projectID/session — create a session in a project with working directory. */
  createSessionInProject: (
    projectId: string,
    directory: string,
    title?: string | null
  ) =>
    fetchOpenCode<OpenCodeSession>(
      `/project/${encodeURIComponent(projectId)}/session`,
      {
        method: 'POST',
        body: JSON.stringify({
          directory,
          ...(title ? { title } : {}),
        }),
      }
    ),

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
