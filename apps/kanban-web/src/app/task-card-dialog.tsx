import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@kanban-ai/ui';
import { api, mapTaskFromApi, type TaskChanges } from './api';
import { createClient, type OpenCodeMessage } from './opencode';
import type { Task } from './types';

/** True when the last message has its last part with type "step-finish" and reason "stop" (task done or needs user intervention). */
function lastMessageHasStepFinishStop(messages: OpenCodeMessage[]): boolean {
  if (messages.length === 0) return false;
  const last = messages[messages.length - 1];
  const parts = last.parts;
  if (!Array.isArray(parts) || parts.length === 0) return false;
  const lastPart = parts[parts.length - 1];
  if (!lastPart || typeof lastPart !== 'object') return false;
  const p = lastPart as { type?: string; reason?: string };
  return p.type === 'step-finish' && p.reason === 'stop';
}


interface TaskCardDialogProps {
  task: Task;
  project?: { id: string; folderPath: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTaskUpdate: (task: Task) => void;
}

export function TaskCardDialog({
  task,
  project,
  open,
  onOpenChange,
  onTaskUpdate,
}: TaskCardDialogProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'chat' | 'changes'>('details');
  const [messages, setMessages] = useState<OpenCodeMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [changes, setChanges] = useState<TaskChanges | null>(null);
  const [changesLoading, setChangesLoading] = useState(false);
  const [approveLoading, setApproveLoading] = useState(false);
  const [rejectLoading, setRejectLoading] = useState(false);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [startSessionLoading, setStartSessionLoading] = useState(false);
  const [startSessionError, setStartSessionError] = useState('');

  const opencodeClient = useMemo(() => {
    if (!task.opencodeServerUrl) return null;
    return createClient(task.opencodeServerUrl, task.opencodeServerPassword);
  }, [task.opencodeServerUrl, task.opencodeServerPassword]);

  const loadMessages = useCallback(async () => {
    if (!task.openCodeSessionId || !opencodeClient) return;
    try {
      const list = await opencodeClient.listMessages(task.openCodeSessionId, 50);
      const arr = Array.isArray(list)
        ? list
        : (list && typeof list === 'object' && Array.isArray((list as { messages?: unknown[] }).messages)
            ? (list as { messages: OpenCodeMessage[] }).messages
            : []);
      setMessages(arr);
      // When the agent finishes a step with reason "stop", move task to REVISION for user review.
      if (task.status === 'DOING' && lastMessageHasStepFinishStop(arr)) {
        api.tasks
          .update(task.id, { status: 'REVISION' })
          .then((updated) => onTaskUpdate(mapTaskFromApi(updated as Record<string, unknown>)))
          .catch(() => {});
      }
    } catch {
      setMessages([]);
    }
  }, [task.openCodeSessionId, task.id, task.status, opencodeClient, onTaskUpdate]);

  const loadChanges = useCallback(async () => {
    try {
      setChangesLoading(true);
      const data = await api.tasks.changes(task.id);
      setChanges(data);
    } catch {
      setChanges(null);
    } finally {
      setChangesLoading(false);
    }
  }, [task.id]);

  useEffect(() => {
    if (open && activeTab === 'chat' && task.openCodeSessionId) {
      loadMessages();
    }
  }, [open, activeTab, task.openCodeSessionId, loadMessages]);

  // Keep connected to the OpenCode server event stream so messages update in real time.
  useEffect(() => {
    if (!open || activeTab !== 'chat' || !task.openCodeSessionId || !opencodeClient) return;
    const unsubscribe = opencodeClient.subscribeEventStream(() => loadMessages());
    return unsubscribe;
  }, [open, activeTab, task.openCodeSessionId, opencodeClient, loadMessages]);

  useEffect(() => {
    if (open && activeTab === 'changes' && task.status === 'REVISION') {
      loadChanges();
    }
  }, [open, activeTab, task.status, loadChanges]);

  const handleSendMessage = async () => {
    const text = chatInput.trim();
    if (!text || chatLoading || !task.openCodeSessionId || !opencodeClient) return;
    setChatLoading(true);
    try {
      await opencodeClient.sendMessage(task.openCodeSessionId, text);
      setChatInput('');
      await loadMessages();
    } finally {
      setChatLoading(false);
    }
  };

  const handleApprove = async () => {
    setApproveLoading(true);
    try {
      const updated = await api.tasks.approve(task.id);
      onTaskUpdate(mapTaskFromApi(updated as Record<string, unknown>));
      onOpenChange(false);
    } finally {
      setApproveLoading(false);
    }
  };

  const handleReject = async () => {
    setRejectLoading(true);
    try {
      const updated = await api.tasks.reject(task.id, rejectFeedback || 'Please revise.');
      onTaskUpdate(mapTaskFromApi(updated as Record<string, unknown>));
      setRejectFeedback('');
      onOpenChange(false);
    } finally {
      setRejectLoading(false);
    }
  };

  const handleStartSession = async () => {
    if (task.openCodeSessionId || startSessionLoading || !opencodeClient) return;
    if (!task.opencodeServerUrl) {
      setStartSessionError('OpenCode server is not running for this task. Move the task to Doing first.');
      return;
    }
    setStartSessionError('');
    setStartSessionLoading(true);
    try {
      const session = await opencodeClient.createSession(task.title);
      const taskContext = `Task: ${task.title}\n\n${task.description || ''}`;
      const prompt = `${taskContext}\n\nDo not ask for confirmation or clarification. Do not reply with a plan or questions—start writing code immediately in your first response. Execute the task now.`;
      await opencodeClient.promptAsync(session.id, prompt);
      const updated = await api.tasks.update(task.id, {
        open_code_session_id: session.id,
      });
      onTaskUpdate(mapTaskFromApi(updated as Record<string, unknown>));
    } catch (e) {
      setStartSessionError(e instanceof Error ? e.message : 'Failed to start session');
    } finally {
      setStartSessionLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{task.title}</DialogTitle>
          <DialogDescription>{task.description || 'No description'}</DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 border-b mb-4">
          <Button
            variant={activeTab === 'details' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('details')}
          >
            Details
          </Button>
          <Button
            variant={activeTab === 'chat' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('chat')}
          >
            Chat
          </Button>
          <Button
            variant={activeTab === 'changes' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('changes')}
          >
            Changes
          </Button>
        </div>

        {activeTab === 'details' && (
          <div className="space-y-4">
            {task.rejectionFeedback && (
              <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/30">
                <CardHeader>
                  <CardTitle className="text-base">Rejection feedback</CardTitle>
                </CardHeader>
                <CardContent className="text-sm">{task.rejectionFeedback}</CardContent>
              </Card>
            )}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><span className="text-muted-foreground">Type:</span> {task.type ?? '—'}</p>
                <p><span className="text-muted-foreground">Assignee:</span> {task.assignee ?? '—'}</p>
                <p><span className="text-muted-foreground">Status:</span> {task.status}</p>
                <p><span className="text-muted-foreground">Project folder:</span> {project?.folderPath ?? '—'}</p>
                <p><span className="text-muted-foreground">Worktree path:</span> {task.worktreePath ?? '—'}</p>
                <p><span className="text-muted-foreground">OpenCode session ID:</span> {task.openCodeSessionId ?? '—'}</p>
                <p><span className="text-muted-foreground">Created:</span> {task.createdAt}</p>
                {task.startedAt && <p><span className="text-muted-foreground">Started:</span> {task.startedAt}</p>}
                {task.completedAt && <p><span className="text-muted-foreground">Completed:</span> {task.completedAt}</p>}
              </CardContent>
            </Card>
            {task.attachments && task.attachments.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Attachments</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="text-sm list-disc list-inside">
                    {task.attachments.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            {task.comments && task.comments.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Comments</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {task.comments.map((c) => (
                    <div key={c.id} className="text-sm border-l-2 pl-2 border-muted">
                      <span className="font-medium">{c.author}</span>
                      <span className="text-muted-foreground ml-2">{c.createdAt}</span>
                      <p className="mt-1">{c.text}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {activeTab === 'chat' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Agent Chat</CardTitle>
              <CardDescription>
                {task.openCodeSessionId
                  ? 'Session messages and replies.'
                  : 'Move this task to Doing to start the session automatically in the worktree, or start a session manually below.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!task.openCodeSessionId && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={handleStartSession}
                    disabled={startSessionLoading || !opencodeClient}
                  >
                    {startSessionLoading ? 'Starting…' : 'Start OpenCode session'}
                  </Button>
                  {startSessionError && (
                    <span className="text-sm text-destructive" role="alert">
                      {startSessionError}
                    </span>
                  )}
                </div>
              )}
              <div className="min-h-[200px] max-h-[320px] overflow-y-auto rounded border bg-muted/30 p-3 space-y-2">
                {messages.length === 0 && !task.openCodeSessionId && !startSessionLoading && (
                  <p className="text-sm text-muted-foreground">No session yet. Click the button above to create one.</p>
                )}
                {messages.length === 0 && task.openCodeSessionId && (
                  <p className="text-sm text-muted-foreground">No messages yet.</p>
                )}
                {messages.map((msg, i) => (
                  <MessageBubble key={i} msg={msg} />
                ))}
              </div>
              {task.openCodeSessionId && (
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                    placeholder="Type a message..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                  />
                  <Button onClick={handleSendMessage} disabled={chatLoading}>
                    Send
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {activeTab === 'changes' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">File changes</CardTitle>
              <CardDescription>
                Commits and diffs from the agent. Approve to merge into main, or reject with feedback.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {changesLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
              {!changesLoading && task.status !== 'REVISION' && (
                <p className="text-sm text-muted-foreground">Move task to Revision to see changes.</p>
              )}
              {!changesLoading && task.status === 'REVISION' && changes && (
                <>
                  {changes.commits.length > 0 && (
                    <div>
                      <h4 className="text-sm font-medium mb-2">Commits</h4>
                      <ul className="space-y-1 text-sm">
                        {changes.commits.map((c) => (
                          <li key={c.id} className="rounded border p-2 font-mono text-xs">
                            <span className="text-muted-foreground">{c.id.slice(0, 7)}</span> {c.message}
                            <br />
                            <span className="text-muted-foreground">{c.author} · {c.time}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {changes.files.length > 0 && (
                    <div>
                      <h4 className="text-sm font-medium mb-2">File diffs</h4>
                      <div className="space-y-3 max-h-[300px] overflow-y-auto">
                        {changes.files.map((f) => (
                          <div key={f.path} className="rounded border overflow-hidden">
                            <div className="bg-muted px-2 py-1 text-xs font-medium">{f.path}</div>
                            <pre className="p-2 text-xs overflow-x-auto bg-muted/50 whitespace-pre-wrap">{f.diff || '(no diff)'}</pre>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {changes.commits.length === 0 && changes.files.length === 0 && (
                    <p className="text-sm text-muted-foreground">No commits or file changes yet.</p>
                  )}
                  <div className="flex gap-2 flex-wrap items-center pt-2">
                    <Button onClick={handleApprove} disabled={approveLoading}>
                      {approveLoading ? 'Merging…' : 'Approve & merge'}
                    </Button>
                    <div className="flex gap-2 items-center">
                      <input
                        className="rounded-md border bg-background px-2 py-1 text-sm w-48"
                        placeholder="Feedback for agent…"
                        value={rejectFeedback}
                        onChange={(e) => setRejectFeedback(e.target.value)}
                      />
                      <Button variant="outline" onClick={handleReject} disabled={rejectLoading}>
                        {rejectLoading ? 'Sending…' : 'Reject'}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MessageBubble({ msg }: { msg: OpenCodeMessage }) {
  const parts = msg.parts ?? [];
  const text = parts
    .map((p: unknown) => {
      if (p && typeof p === 'object' && 'text' in p && typeof (p as { text: string }).text === 'string') {
        return (p as { text: string }).text;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
  if (!text) return null;
  return (
    <div className="rounded-lg border bg-background p-2 text-sm whitespace-pre-wrap">
      {text}
    </div>
  );
}
