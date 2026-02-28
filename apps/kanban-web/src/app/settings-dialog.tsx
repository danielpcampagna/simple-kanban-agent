import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@kanban-ai/ui';
import type { Task } from './types';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
}

export function SettingsDialog({ open, onOpenChange, tasks }: SettingsDialogProps) {
  const sessions = tasks.filter(
    (t): t is Task & { openCodeSessionId: string } =>
      !!t.openCodeSessionId && t.openCodeSessionId.length > 0
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <Tabs defaultValue="sessions" className="w-full">
          <TabsList className="grid w-full grid-cols-1">
            <TabsTrigger value="sessions">OpenCode sessions</TabsTrigger>
          </TabsList>
          <TabsContent value="sessions" className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Session IDs for tasks that have an active agent session (DOING with OpenCode).
            </p>
            {sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No OpenCode sessions yet.</p>
            ) : (
              <ul className="rounded-md border bg-muted/30 divide-y max-h-[280px] overflow-y-auto">
                {sessions.map((t) => (
                  <li
                    key={t.id}
                    className="px-3 py-2 flex flex-col gap-0.5 text-sm"
                  >
                    <span className="font-mono text-foreground break-all" title={t.openCodeSessionId}>
                      {t.openCodeSessionId}
                    </span>
                    <span className="text-muted-foreground truncate" title={t.title}>
                      Task: {t.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
