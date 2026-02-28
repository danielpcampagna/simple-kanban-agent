import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Button,
} from '@kanban-ai/ui';
import type { Task } from './types';
import { getTheme, setTheme, type Theme } from './theme';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
}

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Night' },
  { value: 'system', label: 'System' },
];

export function SettingsDialog({ open, onOpenChange, tasks }: SettingsDialogProps) {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  useEffect(() => {
    if (open) setThemeState(getTheme());
  }, [open]);

  const sessions = tasks.filter(
    (t): t is Task & { openCodeSessionId: string } =>
      !!t.openCodeSessionId && t.openCodeSessionId.length > 0
  );

  const handleThemeChange = (value: Theme) => {
    setTheme(value);
    setThemeState(value);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-2">
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <Tabs defaultValue="geral" orientation="vertical" className="flex flex-row flex-1 min-h-[320px]">
          <TabsList className="flex flex-col h-auto w-36 shrink-0 rounded-none rounded-l-lg border-r bg-muted/50 p-1.5 gap-0.5 self-stretch justify-start">
            <TabsTrigger
              value="geral"
              className="justify-start w-full rounded-md px-3 py-2 data-[state=active]:shadow"
            >
              Geral
            </TabsTrigger>
            <TabsTrigger
              value="sessions"
              className="justify-start w-full rounded-md px-3 py-2 data-[state=active]:shadow"
            >
              OpenCode sessions
            </TabsTrigger>
          </TabsList>
          <div className="flex-1 min-w-0 overflow-auto px-6 pb-6 pt-2">
            <TabsContent value="geral" className="mt-0 focus-visible:outline-none">
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium mb-2">Theme</p>
                  <p className="text-sm text-muted-foreground mb-3">
                    Choose light, night, or follow system preference.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {THEME_OPTIONS.map((opt) => (
                      <Button
                        key={opt.value}
                        variant={theme === opt.value ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => handleThemeChange(opt.value)}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>
            <TabsContent value="sessions" className="mt-0 focus-visible:outline-none">
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Session IDs for tasks that have an active agent session (DOING with OpenCode).
                </p>
                {sessions.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">No OpenCode sessions yet.</p>
                ) : (
                  <ul className="rounded-md border bg-muted/30 divide-y max-h-[260px] overflow-y-auto">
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
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
