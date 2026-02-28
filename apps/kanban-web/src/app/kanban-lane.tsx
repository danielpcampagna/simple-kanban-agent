import { Droppable } from '@hello-pangea/dnd';
import { cn } from '@kanban-ai/ui';
import { TaskCard } from './task-card';
import type { Task, LaneStatus } from './types';

interface KanbanLaneProps {
  laneId: LaneStatus;
  title: string;
  tasks: Task[];
  onOpenTaskDetail: (task: Task) => void;
}

export function KanbanLane({
  laneId,
  title,
  tasks,
  onOpenTaskDetail,
}: KanbanLaneProps) {
  return (
    <div className="flex flex-col w-72 shrink-0 rounded-lg border bg-muted/30">
      <div className="p-3 border-b">
        <h3 className="font-semibold text-sm">{title}</h3>
        <span className="text-xs text-muted-foreground">{tasks.length} cards</span>
      </div>
      <Droppable droppableId={laneId}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={cn(
              'flex-1 p-2 min-h-[200px] transition-colors',
              snapshot.isDraggingOver && 'bg-accent/50'
            )}
          >
            {tasks.map((task, index) => (
              <div key={task.id} className="mb-2">
                <TaskCard
                  task={task}
                  index={index}
                  onOpenDetail={onOpenTaskDetail}
                />
              </div>
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </div>
  );
}

