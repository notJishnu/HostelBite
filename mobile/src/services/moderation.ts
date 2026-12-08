import { backend } from './backend';
import type { ModerationStatus } from '../domain/moderation';

export const moderationPriorities = ['Low', 'Normal', 'High', 'Urgent'] as const;
export const moderationCategories = [
  'Food or packaging',
  'Misleading listing',
  'Abusive content',
  'Other',
] as const;
export type HostelScope = { id: string; name: string };
export type ModerationAccess =
  | { allowed: false }
  | {
      allowed: true;
      admin: boolean;
      userId: string;
      hostels: HostelScope[];
    };
export type ModerationFilters = {
  hostelId?: string;
  status?: ModerationStatus;
  category?: string;
  target?: string;
  priority?: number;
  assignment?: string;
  startDay?: string;
  endDay?: string;
};
export type QueueSort = 'newest' | 'priority';
export type Cursor = Record<string, unknown>;
export type PageResult<T, C = Cursor> = { rows: T[]; nextCursor: C | null };
export type ModerationRow = {
  id: string;
  hostelId: string | null;
  hostelName: string | null;
  status: ModerationStatus;
  category: string;
  target: 'listing' | 'review';
  priority: number;
  createdAt: string;
  revision: number;
  assignedId: string | null;
  assignedName: string | null;
  assignedAt: string | null;
  assignedBy: string | null;
  reporterResponse: string;
};
export type ModerationDetail = ModerationRow & {
  reason: string;
  assigneeEligible: boolean;
  content: {
    title: string;
    text: string;
    hidden: boolean;
    published?: boolean;
    stars?: number;
    reply?: string;
  } | null;
  actions: { admin: boolean; editDecision: boolean; addNote: boolean };
};
export type HistoryRow = {
  id: string;
  kind: 'assign' | 'decision' | 'note' | 'priority' | 'hide';
  actor: string;
  text: string | null;
  value: string | null;
  reason: string | null;
  response: string | null;
  createdAt: string;
};
export type ModeratorOption = {
  id: string;
  name: string;
  admin: boolean;
  hostels: string[] | null;
};
export type CaseAction = {
  action: HistoryRow['kind'];
  value?: string | null;
  reason?: string;
  response?: string;
};

async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  if (!backend) throw new Error('Moderation requires a live connection.');
  const query = backend.rpc(name, args);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(error.message);
  return data as T;
}
export function readModerationAccess(signal?: AbortSignal) {
  return rpc<ModerationAccess>('hb_moderation_access_v1', {}, signal);
}
export function readModerationQueue(
  filters: ModerationFilters,
  sort: QueueSort,
  cursor: Cursor | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<ModerationRow>>(
    'hb_moderation_queue_v1',
    { filters, sort_by: sort, after_cursor: cursor },
    signal,
  );
}
export function readModerationDetail(id: string, signal: AbortSignal) {
  return rpc<ModerationDetail>('hb_moderation_detail_v1', { report_id: id }, signal);
}
export function readModerationHistory(
  id: string,
  section: 'activity' | 'notes',
  cursor: Cursor | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<HistoryRow>>(
    'hb_moderation_history_v1',
    { report_id: id, section, after_cursor: cursor },
    signal,
  );
}
export function readModeratorOptions(
  id: string | null,
  name: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<ModeratorOption, string>>(
    'hb_moderation_staff_v1',
    {
      report_id: id,
      search_name: name,
      after_id: cursor,
    },
    signal,
  );
}
export function setModeratorScope(userId: string, hostelId: string, enabled: boolean) {
  return rpc<void>('hb_moderation_grant_v1', { user_id: userId, hostel_id: hostelId, enabled });
}
export function changeModerationCase(
  id: string,
  revision: number,
  key: string,
  change: CaseAction,
) {
  return rpc<{ revision: number }>('hb_moderation_action_v1', {
    report_id: id,
    expected_revision: revision,
    request_id: key,
    ...change,
  });
}
