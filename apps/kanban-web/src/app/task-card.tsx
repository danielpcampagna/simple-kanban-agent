import { Draggable } from '@hello-pangea/dnd';
import { Card, CardContent, CardHeader, cn } from '@kanban-ai/ui';
import type { Task } from './types';

interface TaskCardProps {
  task: Task;
  index: number;
  onOpenDetail: (task: Task) => void;
}

export function TaskCard({ task, index, onOpenDetail }: TaskCardProps) {
  return (
    <Draggable draggableId={task.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          onClick={() => onOpenDetail(task)}
          className={cn(
            'cursor-grab active:cursor-grabbing rounded-lg transition-shadow',
            snapshot.isDragging && 'shadow-lg ring-2 ring-primary/20'
          )}
        >
          <Card
            className={cn(
              'min-h-[80px] hover:bg-accent/50 transition-colors',
              task.needsAttention && 'border-amber-500 border-l-4'
            )}
          >
            <CardHeader className="p-3 pb-0">
              <p className="font-medium text-sm truncate">{task.title}</p>
            </CardHeader>
            <CardContent className="p-3 pt-1">
              <p className="text-xs text-muted-foreground line-clamp-2">
                {task.description || 'No description'}
              </p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {task.type && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary">
                    {task.type}
                  </span>
                )}
                {task.openCodeSessionId && (
                  <span className="text-[10px] text-muted-foreground">
                    Agent active
                  </span>
                )}
                {task.needsAttention && (
                  <span className="text-[10px] text-amber-600">Needs input</span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </Draggable>
  );
}
