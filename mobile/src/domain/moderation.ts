export const moderationStatuses = {
  pending: 'Pending',
  reviewing: 'Under review',
  escalated: 'Escalated',
  resolved: 'Resolved',
  rejected: 'Rejected',
} as const;
export type ModerationStatus = keyof typeof moderationStatuses;

export function decisionOptions(
  status: ModerationStatus,
  teamAdmin: boolean,
  canDecide: boolean,
): ModerationStatus[] {
  if (status === 'resolved' || status === 'rejected') return teamAdmin ? ['pending'] : [];
  if (!teamAdmin && (!canDecide || status === 'escalated')) return [];
  const options: ModerationStatus[] = ['reviewing', 'escalated', 'resolved', 'rejected'];
  return options.filter((option) => option !== status);
}
