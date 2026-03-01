/**
 * Frontend client for OpenCode Server API. The backend starts one OpenCode server
 * per task (in that task's worktree). Use createClient(task.opencodeServerUrl, task.opencodeServerPassword)
 * when the task has a server; otherwise no OpenCode calls.
 */

const DEFAULT_OPENCODE_URL = 'http://127.0.0.1:4096';

const rawBase =
  (import.meta.env.VITE_OPENCODE_SERVER_URL as string | undefined)?.trim() ||
  DEFAULT_OPENCODE_URL;

const defaultBase =
  rawBase.startsWith('http://') || rawBase.startsWith('https://')
    ? rawBase.replace(/\/$/, '')
    : DEFAULT_OPENCODE_URL;

export interface OpenCodeSession {
  id: string;
  parentID?: string | null;
  title?: string | null;
}

export interface OpenCodeMessage {
  info?: unknown;
  parts?: unknown[];
}

export interface OpenCodeClient {
  /** Create a session. On a task server (backend-started) no directory is needed; server runs in worktree. */
  createSession: (title?: string | null) => Promise<OpenCodeSession>;
  listMessages: (sessionId: string, limit?: number) => Promise<OpenCodeMessage[]>;
  sendMessage: (sessionId: string, text: string) => Promise<OpenCodeMessage>;
  /** Send a message without waiting for the agent response (204 No Content). Use for initial prompt so UI stays responsive. */
  promptAsync: (sessionId: string, text: string) => Promise<void>;
  /**
   * Subscribe to the server event stream (SSE) for real-time updates.
   * Calls onEvent on each event. Returns an unsubscribe function.
   * Uses GET /event with Basic auth (EventSource does not support headers, so we use fetch + stream).
   */
  subscribeEventStream: (onEvent: () => void) => () => void;
}

function authHeaders(password?: string | null): Record<string, string> {
  if (password == null || password === '') return {};
  return { Authorization: `Basic ${btoa(`opencode:${password}`)}` };
}

function makeFetch(baseUrl: string, password?: string | null) {
  const base = baseUrl.replace(/\/$/, '');
  const authHeader = authHeaders(password);
  return async function fetchOpenCode<T>(
    path: string,
    options?: RequestInit
  ): Promise<T> {
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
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
        'OpenCode returned non-JSON (wrong URL or server down).'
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
  };
}

/** POST and expect 204 No Content (e.g. prompt_async). No response body. */
function makeFetch204(baseUrl: string, password?: string | null) {
  const base = baseUrl.replace(/\/$/, '');
  const authHeader = authHeaders(password);
  return async function fetchOpenCode204(
    path: string,
    options: RequestInit & { body: string }
  ): Promise<void> {
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
        ...options?.headers,
      },
    });
    if (res.status === 204) return;
    const text = await res.text();
    if (!res.ok) {
      try {
        const err = JSON.parse(text) as { error?: string };
        throw new Error(err.error ?? res.statusText);
      } catch (e) {
        if (e instanceof Error && e.message !== res.statusText) throw e;
        throw new Error(res.statusText);
      }
    }
  };
}

/** Parse SSE stream: on each event (data line(s)), call onEvent. Runs until stream ends or abort. */
function streamSSE(
  baseUrl: string,
  password: string | null | undefined,
  onEvent: () => void,
  signal: AbortSignal
): void {
  const base = baseUrl.replace(/\/$/, '');
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    ...authHeaders(password),
  };
  fetch(`${base}/event`, { headers, signal })
    .then((res) => {
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buffer = '';
      function pump(): Promise<void> {
        return reader.read().then(({ done, value }) => {
          if (done) return;
          buffer += dec.decode(value, { stream: true });
          const parts = buffer.split(/\n\n+/);
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            const dataLines = part.split('\n').filter((l) => l.startsWith('data:'));
            const payload = dataLines.map((l) => l.slice(5).trim()).join('\n');
            if (payload && payload !== '[DONE]') onEvent();
          }
          return pump();
        });
      }
      return pump();
    })
    .catch(() => {});
}

/**
 * Create a client for a task's OpenCode server (backend starts one per task in worktree).
 * Use this when task.opencodeServerUrl is set. Session is created without directory (server is already in worktree).
 */
export function createClient(
  baseUrl: string,
  password?: string | null
): OpenCodeClient {
  const fetch = makeFetch(baseUrl, password);
  const fetch204 = makeFetch204(baseUrl, password);
  return {
    createSession: (title?: string | null) =>
      fetch<OpenCodeSession>('/session', {
        method: 'POST',
        body: JSON.stringify(title ? { title } : {}),
      }),
    listMessages: (sessionId: string, limit?: number) => {
      const q = limit != null ? `?limit=${limit}` : '';
      return fetch<OpenCodeMessage[]>(
        `/session/${encodeURIComponent(sessionId)}/message${q}`
      );
    },
    sendMessage: (sessionId: string, text: string) =>
      fetch<OpenCodeMessage>(
        `/session/${encodeURIComponent(sessionId)}/message`,
        {
          method: 'POST',
          body: JSON.stringify({
            parts: [{ type: 'text', text }],
          }),
        }
      ),
    promptAsync: (sessionId: string, text: string) =>
      fetch204(
        `/session/${encodeURIComponent(sessionId)}/prompt_async`,
        {
          method: 'POST',
          body: JSON.stringify({
            parts: [{ type: 'text', text }],
          }),
        }
      ),
    subscribeEventStream: (onEvent: () => void) => {
      const ac = new AbortController();
      streamSSE(baseUrl, password, onEvent, ac.signal);
      return () => ac.abort();
    },
  };
}

/** Default client (single global URL from env). Use createClient(task.opencodeServerUrl, …) when task has its own server. */
const defaultFetch = makeFetch(defaultBase, null);

export const opencode: OpenCodeClient = {
  createSession: (title?: string | null) =>
    defaultFetch<OpenCodeSession>('/session', {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    }),
  listMessages: (sessionId: string, limit?: number) => {
    const q = limit != null ? `?limit=${limit}` : '';
    return defaultFetch<OpenCodeMessage[]>(
      `/session/${encodeURIComponent(sessionId)}/message${q}`
    );
  },
  sendMessage: (sessionId: string, text: string) =>
    defaultFetch<OpenCodeMessage>(
      `/session/${encodeURIComponent(sessionId)}/message`,
      {
        method: 'POST',
        body: JSON.stringify({
          parts: [{ type: 'text', text }],
        }),
      }
    ),
  promptAsync: (sessionId: string, text: string) =>
    makeFetch204(defaultBase, null)(
      `/session/${encodeURIComponent(sessionId)}/prompt_async`,
      {
        method: 'POST',
        body: JSON.stringify({
          parts: [{ type: 'text', text }],
        }),
      }
    ),
  subscribeEventStream: (onEvent: () => void) => {
    const ac = new AbortController();
    streamSSE(defaultBase, null, onEvent, ac.signal);
    return () => ac.abort();
  },
};
