import { useState } from 'react';
import { Button } from '@kanban-ai/ui';
import { parseUnifiedDiff } from './diff-utils';
import type { FileDiff } from './api';

interface FileDiffViewProps {
  file: FileDiff;
  defaultOpen?: boolean;
}

export function FileDiffView({ file, defaultOpen = false }: FileDiffViewProps) {
  const [open, setOpen] = useState(defaultOpen);
  const hunks = parseUnifiedDiff(file.diff || '');

  return (
    <div className="rounded border overflow-hidden">
      <Button
        variant="ghost"
        className="w-full justify-between rounded-none h-auto py-2 px-3 font-mono text-xs font-medium bg-muted/50 hover:bg-muted"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="truncate">{file.path}</span>
        <span className="shrink-0 ml-2" aria-hidden>
          {open ? '▼' : '▶'}
        </span>
      </Button>
      {open && (
        <div className="border-t">
          {hunks.length > 0 ? (
            <div className="max-h-[400px] overflow-auto">
              {hunks.map((hunk, hi) => (
                <div key={hi} className="border-b border-muted/50 last:border-b-0">
                  <div className="px-2 py-1 text-[10px] font-mono text-muted-foreground bg-muted/30 sticky top-0">
                    {hunk.header}
                  </div>
                  <div className="grid grid-cols-[1fr_1fr] border-t border-muted/30 text-xs font-mono">
                    {hunk.rows.map((row, ri) => (
                      <div key={`${hi}-${ri}`} className="contents">
                        <div
                          className={
                            'px-2 py-0.5 border-b border-muted/20 whitespace-pre overflow-x-auto min-h-[1.25em] ' +
                            (row.type === 'deletion'
                              ? 'bg-red-500/20 text-red-800 dark:text-red-300'
                              : 'bg-red-500/5 text-muted-foreground')
                          }
                        >
                          {row.left ?? '\u00a0'}
                        </div>
                        <div
                          className={
                            'px-2 py-0.5 border-b border-muted/20 whitespace-pre overflow-x-auto min-h-[1.25em] ' +
                            (row.type === 'addition'
                              ? 'bg-green-500/20 text-green-800 dark:text-green-300'
                              : 'bg-green-500/5 text-muted-foreground')
                          }
                        >
                          {row.right ?? '\u00a0'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <pre className="p-2 text-xs overflow-x-auto bg-muted/30 whitespace-pre-wrap m-0 max-h-[300px] overflow-y-auto">
              {file.diff || '(no diff)'}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
