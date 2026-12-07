import type { Command } from '../domain/marketplace.ts';

export interface PendingCommand {
  id: string;
  intent: string;
  command: unknown;
  createdAt: number;
}
// Form-generated IDs may change after a failed submit. Preserve the original payload
// and request key until the server has definitively answered that submission.
export function commandIntent(command: Command): string {
  const value = { ...command } as Record<string, unknown>;
  if (['request', 'message', 'report', 'hostel', 'hostelCreate'].includes(command.type))
    delete value.id;
  return JSON.stringify(value);
}
export function pendingKey(userId: string): string {
  return `hostelbite.pending.${userId}`;
}
export function readPending(raw: string | null): PendingCommand | null {
  if (!raw) return null;
  const value = JSON.parse(raw) as PendingCommand;
  if (
    !value.id ||
    typeof value.intent !== 'string' ||
    !value.command ||
    !Number.isFinite(value.createdAt)
  )
    throw new Error('The saved action could not be read. Contact support before submitting again.');
  // Server receipts are retained for 30 days. Never replay beyond that window.
  if (Date.now() - value.createdAt > 29 * 86400_000)
    throw new Error(
      'An old action needs review. Check your orders and contact support before submitting again.',
    );
  return value;
}
