import { backend } from './backend';

export type Announcement = {
  id: string;
  title: string;
  body: string;
  publishedAt: string | null;
  expiresAt: string;
  read: boolean;
};

export type AnnouncementScope = 'hostels' | 'campus';
export type AdminAnnouncement = Announcement & {
  status: 'draft' | 'published' | 'expired' | 'archived';
  scope: AnnouncementScope;
  hostelIds: string[];
  creatorId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  revision: number;
};

type Cursor = { at: string; id: string };
type Page<T> = { items: T[]; next: Cursor | null; canPublishCampus: boolean };
export type AnnouncementAction = {
  announcement_id: string;
  action: 'save' | 'publish' | 'unpublish' | 'archive';
  expected_revision?: number;
  title?: string;
  body?: string;
  expires_at?: string;
  scope?: AnnouncementScope;
  hostel_ids?: string[];
  confirmation?: string;
};

function client() {
  if (!backend) throw new Error('Announcements are unavailable in the local demo.');
  return backend;
}

export async function listAnnouncements<T extends Announcement>(
  admin: boolean,
  cursor: Cursor | null,
) {
  const { data, error } = await client().rpc('hb_announcements_v1', {
    admin_view: admin,
    before_at: cursor?.at ?? null,
    before_id: cursor?.id ?? null,
  });
  if (error) throw new Error('Could not load announcements. Check your connection and retry.');
  return data as Page<T>;
}

export async function openAnnouncement(id: string) {
  const { data, error } = await client().rpc('hb_announcement_v1', { announcement_id: id });
  if (error) throw new Error('Could not load the announcement. Check your connection and retry.');
  return data as Announcement | null;
}

export async function manageAnnouncement(action: AnnouncementAction) {
  const { data, error } = await client().rpc('hb_manage_announcement_v1', action);
  if (error)
    throw new Error(
      error.code === 'P0001'
        ? error.message
        : 'Could not confirm the change. Refresh before trying again.',
    );
  return data as AdminAnnouncement;
}

export async function announcementPreference(enabled?: boolean) {
  const { data, error } = await client().rpc(
    'hb_announcement_preferences_v1',
    enabled === undefined ? {} : { enabled },
  );
  if (error) throw new Error('Could not load or save announcement alerts. Try again.');
  return data === true;
}

export function formatExpiryInput(value: Date) {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

export function parseExpiryInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return formatExpiryInput(date) === value.trim() ? date.toISOString() : null;
}
