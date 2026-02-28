import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kanban-ai/ui';
import { api, type FsEntriesResponse } from './api';

interface FolderBrowserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (path: string) => void;
}

export function FolderBrowserDialog({
  open,
  onOpenChange,
  onSelect,
}: FolderBrowserDialogProps) {
  const [data, setData] = useState<FsEntriesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const load = useCallback(async (path?: string) => {
    setError('');
    setCreateError('');
    setLoading(true);
    try {
      const res = await api.fs.entries(path);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load folder');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const goTo = (path: string) => load(path);

  const handleSelectThisFolder = () => {
    if (data?.current_path) {
      onSelect(data.current_path);
      onOpenChange(false);
    }
  };

  const handleNewFolder = async () => {
    const name = newFolderName.trim();
    if (!name || !data?.current_path) return;
    setCreateError('');
    setCreating(true);
    try {
      const res = await api.fs.mkdir(data.current_path, name);
      setNewFolderName('');
      await load(data.current_path);
      goTo(res.path);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Failed to create folder');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose folder</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Select the folder where the project will be created (with git init).
        </p>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!loading && data && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start gap-2 font-normal"
              disabled={data.parent_path == null}
              onClick={() => data.parent_path != null && goTo(data.parent_path)}
            >
              <span aria-hidden>↑</span>
              Parent folder
            </Button>
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm font-mono break-all">
              {data.current_path}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                placeholder="New folder name"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleNewFolder()}
                disabled={creating}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleNewFolder}
                disabled={!newFolderName.trim() || creating}
              >
                {creating ? 'Creating…' : 'New folder'}
              </Button>
            </div>
            {createError && (
              <p className="text-sm text-destructive" role="alert">
                {createError}
              </p>
            )}
            <div className="flex flex-col gap-1 max-h-[240px] overflow-y-auto rounded-md border bg-background p-2">
              {data.entries.length === 0 && (
                <p className="text-sm text-muted-foreground py-2">
                  This folder is empty.
                </p>
              )}
              {data.entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => goTo(entry.path)}
                >
                  <span aria-hidden className="text-muted-foreground">
                    📁
                  </span>
                  <span className="font-medium">{entry.name}</span>
                </button>
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSelectThisFolder}>
                Select this folder
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
