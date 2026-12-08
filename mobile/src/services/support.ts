import { backend } from './backend';
export type Ticket = {
  id: string;
  order_id: string;
  status: string;
  assigned_id: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};
export type SupportMessage = {
  id: number;
  kind: string;
  body: string;
  mine: boolean;
  created_at: string;
};
export type SupportDetail = {
  ticket: Ticket;
  messages: SupportMessage[];
  staff: boolean;
  admin: boolean;
};
export async function support<T>(
  action: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!backend) throw new Error('Support tickets require a live connection.');
  const query = backend.rpc('hb_support_v1', { action, payload });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(error.message);
  return data as T;
}
