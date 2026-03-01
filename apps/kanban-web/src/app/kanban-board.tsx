import { useCallback, useState } from 'react';
import { DragDropContext, type DropResult } from '@hello-pangea/dnd';
import { KanbanLane } from './kanban-lane';
import { TaskCardDialog } from './task-card-dialog';
import type { Task, LaneStatus } from './types';
import { LANES } from './types';
import type { OpenCodeMessage } from './opencode';

const LANE_TITLES: Record<LaneStatus, string> = {
  TODO: 'To Do',
  DOING: 'Doing',
  REVISION: 'Revision',
  COMPLETED: 'Completed',
};

interface KanbanBoardProps {
  tasks: Task[];
  onTasksChange: (tasks: Task[]) => void;
  /** When set, lane changes are persisted via API and the returned task updates state. */
  onTaskStatusChange?: (taskId: string, newStatus: LaneStatus) => Promise<Task | void>;
  /** Cache of OpenCode session messages (background polling). */
  sessionMessages?: Record<string, OpenCodeMessage[]>;
  refreshSessionMessages?: (sessionId: string) => void;
}

export function KanbanBoard({
  tasks,
  onTasksChange,
  onTaskStatusChange,
  sessionMessages = {},
  refreshSessionMessages,
}: KanbanBoardProps) {
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const tasksByLane = LANES.reduce(
    (acc, status) => {
      acc[status] = tasks.filter((t) => t.status === status);
      return acc;
    },
    {} as Record<LaneStatus, Task[]>
  );

  const onDragEnd = useCallback(
    async (result: DropResult) => {
      if (!result.destination) return;
      const sourceLane = result.source.droppableId as LaneStatus;
      const destLane = result.destination.droppableId as LaneStatus;
      if (sourceLane === destLane && result.source.index === result.destination.index) return;

      const sourceTasks = [...tasksByLane[sourceLane]];
      const [removed] = sourceTasks.splice(result.source.index, 1);
      const taskId = removed.id;

      if (onTaskStatusChange) {
        try {
          const updated = await onTaskStatusChange(taskId, destLane);
          if (updated) {
            onTasksChange(tasks.map((t) => (t.id === taskId ? updated : t)));
            if (selectedTask?.id === taskId) setSelectedTask(updated);
          }
        } catch {
            const next = tasks.map((t) =>
              t.id === taskId ? { ...t, status: destLane } : t
            );
            onTasksChange(next);
        }
      } else {
        const next = tasks.map((t) =>
          t.id === taskId ? { ...t, status: destLane } : t
        );
        onTasksChange(next);
      }
    },
    [tasks, tasksByLane, onTasksChange, onTaskStatusChange, selectedTask?.id]
  );

  return (
    <>
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex gap-4 overflow-x-auto p-4 min-h-[calc(100vh-8rem)]">
          {LANES.map((laneId) => (
            <KanbanLane
              key={laneId}
              laneId={laneId}
              title={LANE_TITLES[laneId]}
              tasks={tasksByLane[laneId]}
              onOpenTaskDetail={setSelectedTask}
            />
          ))}
        </div>
      </DragDropContext>
      {selectedTask && (
        <TaskCardDialog
          task={selectedTask}
          open={!!selectedTask}
          onOpenChange={(open) => !open && setSelectedTask(null)}
          onTaskUpdate={(updated) => {
            onTasksChange(
              tasks.map((t) => (t.id === updated.id ? updated : t))
            );
            setSelectedTask(updated);
          }}
          sessionMessages={
            selectedTask.openCodeSessionId
              ? sessionMessages[selectedTask.openCodeSessionId] ?? []
              : undefined
          }
          onRefreshSession={
            selectedTask.openCodeSessionId && refreshSessionMessages
              ? () => refreshSessionMessages(selectedTask.openCodeSessionId!)
              : undefined
          }
          refreshSessionMessages={refreshSessionMessages}
        />
      )}
    </>
  );
}
