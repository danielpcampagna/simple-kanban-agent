import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kanban-ai/ui';
import { api, mapProjectFromApi } from './api';
import type { Project } from './types';
import { FolderBrowserDialog } from './folder-browser-dialog';

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (project: Project) => void;
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateProjectDialogProps) {
  const [name, setName] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [browserOpen, setBrowserOpen] = useState(false);

  const reset = () => {
    setName('');
    setFolderPath('');
    setDescription('');
    setError('');
    setBrowserOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    if (!folderPath.trim()) {
      setError('Folder path is required');
      return;
    }
    setLoading(true);
    try {
      const created = await api.projects.create({
        name: name.trim(),
        folderPath: folderPath.trim(),
        description: description.trim() || undefined,
      });
      onCreated(mapProjectFromApi(created as Record<string, unknown>));
      reset();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Add a project. The folder path will be created if it doesn&apos;t exist and initialized with <code className="text-xs">git init</code> (used for worktrees when tasks move to Doing).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
          <div>
            <label className="text-sm font-medium mb-1 block">Name</label>
            <input
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My project"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Folder path (created + git init)</label>
            <div className="flex gap-2">
              <input
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm font-mono"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder="/path/to/project or ./projects/my-project"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setBrowserOpen(true)}
              >
                Browse
              </Button>
            </div>
          </div>
          <FolderBrowserDialog
            open={browserOpen}
            onOpenChange={setBrowserOpen}
            onSelect={(path) => {
              setFolderPath(path);
              setBrowserOpen(false);
            }}
          />
          <div>
            <label className="text-sm font-medium mb-1 block">Description (optional)</label>
            <textarea
              className="w-full rounded-md border bg-background px-3 py-2 text-sm min-h-[80px]"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Creating…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
