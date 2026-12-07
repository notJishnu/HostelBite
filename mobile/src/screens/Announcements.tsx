import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import {
  listAnnouncements,
  openAnnouncement,
  manageAnnouncement,
  formatExpiryInput,
  parseExpiryInput,
  type Announcement,
  type AdminAnnouncement,
  type AnnouncementScope,
  type AnnouncementAction,
} from '../services/announcements';
import { uid, useMe, useStore } from '../state/Store';
import { Button, Chip, Copy, Empty, Field, Heading, Notice, Page, common } from '../ui/components';
import { usePalette } from '../ui/theme';

type Nav = NativeStackNavigationProp<RootRoutes>;
const date = (value: string) => new Date(value).toLocaleString('en-IN');

function useAnnouncements<T extends Announcement>(admin: boolean, enabled: boolean) {
  const [page, setPage] = useState<Awaited<ReturnType<typeof listAnnouncements<T>>> | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const load = useCallback(
    async (cursor: { at: string; id: string } | null = null) => {
      if (!enabled) return;
      const current = ++generation.current;
      setError('');
      setLoading(true);
      if (!admin && !cursor) setPage(null);
      try {
        const result = await listAnnouncements<T>(admin, cursor);
        if (current !== generation.current) return;
        setPage((previous) => {
          if (!cursor || !previous) return result;
          const known = new Set(previous.items.map((item) => item.id));
          return {
            ...result,
            items: [...previous.items, ...result.items.filter((item) => !known.has(item.id))],
          };
        });
      } catch (reason) {
        if (current === generation.current)
          setError(reason instanceof Error ? reason.message : 'Could not load announcements.');
      } finally {
        if (current === generation.current) setLoading(false);
      }
    },
    [admin, enabled],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        generation.current++;
      };
    }, [load]),
  );
  return { page, loading, error, load };
}

function AnnouncementDates({ item }: { item: Announcement }) {
  return (
    <>
      {item.publishedAt && (
        <Copy muted size={13}>
          Published {date(item.publishedAt)}
        </Copy>
      )}
      <Copy muted size={13}>
        Expires {date(item.expiresAt)}
      </Copy>
    </>
  );
}

export function AnnouncementsScreen() {
  const { mode } = useStore();
  const nav = useNavigation<Nav>();
  const feed = useAnnouncements<Announcement>(false, mode === 'live');
  const items = feed.page?.items.filter((item) => Date.parse(item.expiresAt) > Date.now()) ?? [];
  return (
    <Page>
      <Heading title="Hostel announcements" />
      {mode === 'demo' ? (
        <Notice text="Announcements are available in the live app." />
      ) : (
        <>
          <Button
            title="Refresh announcements"
            kind="outline"
            disabled={feed.loading}
            onPress={() => feed.load()}
          />
          {feed.error && <Notice error text={feed.error} />}
          {feed.loading && !feed.page && <Copy muted>Loading announcements…</Copy>}
          {!feed.loading && !feed.error && !items.length && (
            <Empty
              title="No active announcements"
              text="Updates for your hostel will appear here."
            />
          )}
          {items.map((item) => (
            <View key={item.id} style={{ gap: 4 }}>
              <Button
                title={item.read ? item.title : `Unread: ${item.title}`}
                kind="outline"
                onPress={() => nav.navigate('Announcement', { announcementId: item.id })}
              />
              <AnnouncementDates item={item} />
            </View>
          ))}
          {feed.page?.next && (
            <Button
              title="More announcements"
              kind="outline"
              disabled={feed.loading}
              onPress={() => feed.load(feed.page!.next)}
            />
          )}
        </>
      )}
    </Page>
  );
}

export function AnnouncementScreen({ route }: { route: RouteProp<RootRoutes, 'Announcement'> }) {
  const id = route.params.announcementId;
  const [item, setItem] = useState<Announcement | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let focused = true;
      let underway = false;
      setItem(null);
      setLoading(true);
      async function refresh() {
        if (underway) return;
        underway = true;
        try {
          const result = await openAnnouncement(id);
          if (focused) {
            setItem(result);
            setError('');
          }
        } catch (reason) {
          if (focused) {
            setItem(null);
            setError(reason instanceof Error ? reason.message : 'Could not load the announcement.');
          }
        } finally {
          underway = false;
          if (focused) setLoading(false);
        }
      }
      void refresh();
      const interval = setInterval(() => void refresh(), 30000);
      return () => {
        focused = false;
        clearInterval(interval);
      };
    }, [id, retry]),
  );
  return (
    <Page>
      {loading ? (
        <Copy muted>Loading announcement…</Copy>
      ) : error ? (
        <>
          <Notice error text={error} />
          <Button title="Retry" kind="outline" onPress={() => setRetry((n) => n + 1)} />
        </>
      ) : item?.id === id && Date.parse(item.expiresAt) > Date.now() ? (
        <>
          <Heading title={item.title} />
          <Copy>{item.body}</Copy>
          <AnnouncementDates item={item} />
        </>
      ) : (
        <Empty title="Announcement unavailable" text="It may have expired or been withdrawn." />
      )}
    </Page>
  );
}

type Draft = {
  id: string;
  revision?: number;
  title: string;
  body: string;
  expiry: string;
  scope: AnnouncementScope;
  hostelIds: string[];
  published: boolean;
};
const statusNames = {
  draft: 'Draft',
  published: 'Active',
  expired: 'Expired',
  archived: 'Archived',
};

export function AdminAnnouncementsScreen() {
  const { state, mode } = useStore();
  const me = useMe();
  const palette = usePalette();
  const feed = useAnnouncements<AdminAnnouncement>(true, mode === 'live' && me.admin);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<{
    item: AdminAnnouncement;
    action: 'publish' | 'archive';
  } | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  if (!me.admin)
    return (
      <Page>
        <Empty title="Admin access required" text="Only team admins can manage announcements." />
      </Page>
    );
  if (mode === 'demo')
    return (
      <Page>
        <Notice text="Announcement management requires a live admin account." />
      </Page>
    );
  const canPublishCampus = feed.page?.canPublishCampus === true;
  const campusConfirmation = pending?.action === 'publish' && pending.item.scope === 'campus';
  const activeHostels = state.hostels.filter((h) => h.active);
  function patch(updates: Partial<Draft>) {
    setDraft((value) => value && { ...value, ...updates });
  }
  function edit(item?: AdminAnnouncement) {
    setPending(null);
    setMessage(undefined);
    setDraft(
      item
        ? {
            id: item.id,
            revision: item.revision,
            title: item.title,
            body: item.body,
            expiry: formatExpiryInput(new Date(item.expiresAt)),
            scope: item.scope,
            hostelIds: item.hostelIds,
            published: item.status === 'published',
          }
        : {
            id: uid(),
            title: '',
            body: '',
            expiry: formatExpiryInput(new Date(Date.now() + 86400000)),
            scope: 'hostels',
            hostelIds: [],
            published: false,
          },
    );
  }
  async function submit(action: AnnouncementAction) {
    if (savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    setMessage(undefined);
    try {
      await manageAnnouncement(action);
      setDraft(null);
      setPending(null);
      setMessage({
        text: {
          save: 'Announcement saved.',
          publish: 'Announcement published.',
          unpublish: 'Announcement unpublished.',
          archive: 'Announcement archived.',
        }[action.action],
      });
      await feed.load();
    } catch (reason) {
      setMessage({
        error: true,
        text: reason instanceof Error ? reason.message : 'Could not save the change.',
      });
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }
  async function saveDraft(value: Draft) {
    const expiry = parseExpiryInput(value.expiry);
    if (!expiry) {
      setMessage({
        error: true,
        text: 'Enter a valid local date and time in YYYY-MM-DD HH:mm format.',
      });
      return;
    }
    await submit({
      action: 'save',
      announcement_id: value.id,
      expected_revision: value.revision,
      title: value.title,
      body: value.body,
      expires_at: expiry,
      scope: value.scope,
      hostel_ids: value.hostelIds,
    });
  }
  return (
    <Page key={draft?.id ?? pending?.item.id ?? 'directory'}>
      <Heading title="Manage announcements" />
      {message && <Notice {...message} />}
      {feed.error && <Notice text={feed.error} error />}
      <View style={common.wrap}>
        <Button
          title="New announcement"
          onPress={() => edit()}
          disabled={saving || Boolean(draft || pending)}
        />
        <Button
          title="Refresh list"
          kind="outline"
          onPress={() => feed.load()}
          disabled={feed.loading || saving}
        />
      </View>
      {draft && (
        <View style={{ gap: 12 }}>
          <Field
            label="Announcement title"
            value={draft.title}
            maxLength={120}
            onChangeText={(title) => patch({ title })}
          />
          <Field
            label="Message"
            multiline
            value={draft.body}
            maxLength={4000}
            onChangeText={(body) => patch({ body })}
          />
          <Field
            label="Expiry in local time (YYYY-MM-DD HH:mm)"
            value={draft.expiry}
            onChangeText={(expiry) => patch({ expiry })}
            maxLength={16}
          />
          <Copy bold>Audience</Copy>
          {draft.published ? (
            <Copy muted>Unpublish to change the audience.</Copy>
          ) : (
            <>
              <View style={common.wrap}>
                <Chip
                  title="Selected hostels"
                  selected={draft.scope === 'hostels'}
                  onPress={() => {
                    if (draft.scope !== 'hostels') patch({ scope: 'hostels', hostelIds: [] });
                  }}
                />
                {canPublishCampus && (
                  <Chip
                    title="Campus-wide"
                    selected={draft.scope === 'campus'}
                    onPress={() => patch({ scope: 'campus', hostelIds: [] })}
                  />
                )}
              </View>
              {draft.scope === 'campus' ? (
                <Notice text="Includes every active hostel at the time of publication." />
              ) : (
                <View style={common.wrap}>
                  {activeHostels.map((h) => (
                    <Chip
                      key={h.id}
                      title={h.name}
                      selected={draft.hostelIds.includes(h.id)}
                      onPress={() =>
                        patch({
                          hostelIds: draft.hostelIds.includes(h.id)
                            ? draft.hostelIds.filter((id) => id !== h.id)
                            : [...draft.hostelIds, h.id],
                        })
                      }
                    />
                  ))}
                </View>
              )}
            </>
          )}
          <View style={common.wrap}>
            <Button
              title={draft.revision ? 'Save changes' : 'Save draft'}
              onPress={() => saveDraft(draft)}
              disabled={
                saving ||
                !draft.title.trim() ||
                !draft.body.trim() ||
                (draft.scope === 'hostels' && !draft.hostelIds.length)
              }
            />
            <Button
              title="Cancel edit"
              kind="outline"
              disabled={saving}
              onPress={() => setDraft(null)}
            />
          </View>
        </View>
      )}
      {pending && (
        <View style={{ gap: 8 }}>
          <Notice
            text={
              campusConfirmation
                ? 'This will publish to every active hostel. Type PUBLISH CAMPUS-WIDE to confirm.'
                : `${pending.action === 'publish' ? 'Publish' : 'Archive'} “${pending.item.title}”?`
            }
          />
          {campusConfirmation && (
            <Field
              label="Campus-wide confirmation"
              value={confirmation}
              onChangeText={setConfirmation}
              autoCapitalize="characters"
            />
          )}
          <View style={common.wrap}>
            <Button
              title={pending.action === 'publish' ? 'Confirm publish' : 'Confirm archive'}
              disabled={saving || (campusConfirmation && confirmation !== 'PUBLISH CAMPUS-WIDE')}
              onPress={() =>
                submit({
                  action: pending.action,
                  announcement_id: pending.item.id,
                  expected_revision: pending.item.revision,
                  confirmation: campusConfirmation ? confirmation : undefined,
                })
              }
            />
            <Button
              title="Cancel"
              kind="outline"
              disabled={saving}
              onPress={() => setPending(null)}
            />
          </View>
        </View>
      )}
      {feed.loading && !feed.page && <Copy muted>Loading announcements…</Copy>}
      {!feed.loading && !feed.error && !feed.page?.items.length && (
        <Empty
          title="No announcements yet"
          text="Create a draft and select its audience to get started."
        />
      )}
      {feed.page?.items.map((item) => (
        <View
          key={item.id}
          style={{ gap: 8, borderRadius: 16, padding: 14, backgroundColor: palette.surface }}
        >
          <Copy bold>{item.title}</Copy>
          <Copy muted>
            {statusNames[item.status]} ·{' '}
            {item.scope === 'campus'
              ? 'Campus-wide'
              : item.hostelIds
                  .map((id) => state.hostels.find((h) => h.id === id)?.name ?? id)
                  .join(', ')}
          </Copy>
          <Copy>{item.body}</Copy>
          <AnnouncementDates item={item} />
          <Copy muted size={13}>
            Created {date(item.createdAt)} · Updated {date(item.updatedAt)}
          </Copy>
          {item.archivedAt && (
            <Copy muted size={13}>
              Archived {date(item.archivedAt)}
            </Copy>
          )}
          {item.status !== 'archived' && (
            <View style={common.wrap}>
              {item.status !== 'expired' && (item.scope !== 'campus' || canPublishCampus) && (
                <Button
                  title="Edit"
                  kind="outline"
                  disabled={saving || Boolean(draft || pending)}
                  onPress={() => edit(item)}
                />
              )}
              {item.status === 'draft' && (item.scope !== 'campus' || canPublishCampus) && (
                <Button
                  title="Publish"
                  disabled={
                    saving || Boolean(draft || pending) || Date.parse(item.expiresAt) <= Date.now()
                  }
                  onPress={() => {
                    setConfirmation('');
                    setPending({ item, action: 'publish' });
                  }}
                />
              )}
              {(item.status === 'published' || item.status === 'expired') && (
                <Button
                  title="Unpublish"
                  kind="outline"
                  disabled={saving || Boolean(draft || pending)}
                  onPress={() =>
                    submit({
                      action: 'unpublish',
                      announcement_id: item.id,
                      expected_revision: item.revision,
                    })
                  }
                />
              )}
              <Button
                title="Archive"
                kind="outline"
                disabled={saving || Boolean(draft || pending)}
                onPress={() => setPending({ item, action: 'archive' })}
              />
            </View>
          )}
        </View>
      ))}
      {feed.page?.next && (
        <Button
          title="More announcements"
          kind="outline"
          disabled={feed.loading || saving}
          onPress={() => feed.load(feed.page!.next)}
        />
      )}
    </Page>
  );
}
