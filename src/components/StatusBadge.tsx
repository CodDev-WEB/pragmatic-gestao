import { Badge } from './ui';
import { DOC_STATUS, PRIORITY, TASK_STATUS } from '@/lib/labels';
import type { DocumentStatus, TaskPriority, TaskStatus } from '@/lib/types';

export function DocStatusBadge({ status }: { status: DocumentStatus }) {
  const s = DOC_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const s = TASK_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const s = PRIORITY[priority];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
