import { Badge } from './ui';
import { CLIENT_DOC_STATUS, DOC_STATUS, PRIORITY, REQUEST_STATUS, TASK_STATUS } from '@/lib/labels';
import type { DocumentStatus, RequestStatus, TaskPriority, TaskStatus } from '@/lib/types';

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
export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const s = REQUEST_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
export function ClientDocStatusBadge({ status }: { status: DocumentStatus }) {
  const s = CLIENT_DOC_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
