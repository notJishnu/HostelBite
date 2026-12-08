import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import * as Crypto from 'expo-crypto';
import type { RootRoutes } from '../navigation/types';
import { decisionOptions, moderationStatuses, type ModerationStatus } from '../domain/moderation';
import {
  changeModerationCase,
  moderationCategories,
  moderationPriorities,
  readModerationAccess,
  readModerationDetail,
  readModerationHistory,
  readModerationQueue,
  readModeratorOptions,
  setModeratorScope,
  type CaseAction,
  type Cursor,
  type HistoryRow,
  type HostelScope,
  type ModerationAccess,
  type ModerationDetail,
  type ModerationFilters,
  type ModerationRow,
  type ModeratorOption,
  type PageResult,
  type QueueSort,
} from '../services/moderation';
import { useMe, useStore } from '../state/Store';
import { Button, Chip, Copy, Empty, Field, Heading, Notice, Page, common } from '../ui/components';
import { design, usePalette } from '../ui/theme';

const displayTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const dateTime = (value: string) => displayTime.format(new Date(value));
const statusKeys = Object.keys(moderationStatuses) as ModerationStatus[];
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not complete this request.';

function useModerationQuery<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  enabled = true,
) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const queryKey = JSON.stringify([key, attempt]);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    if (!enabled) {
      setState(undefined);
      return;
    }
    const controller = new AbortController();
    loader.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key: queryKey, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ key: queryKey, error: errorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [queryKey, enabled]);
  const result = enabled && state?.key === queryKey ? state : undefined;
  return {
    data: result?.data,
    error: result?.error,
    retry: () => setAttempt((previous) => previous + 1),
  };
}

function QueryState({ error, retry, label }: { error?: string; retry: () => void; label: string }) {
  const c = usePalette();
  return error ? (
    <>
      <Notice error text={error} />
      <Button title={`Retry ${label}`} kind="outline" onPress={retry} />
    </>
  ) : (
    <ActivityIndicator color={c.primary} accessibilityLabel={`Loading ${label}`} />
  );
}

function Panel({ children }: React.PropsWithChildren) {
  const c = usePalette();
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: design.radius.card,
        padding: design.space.lg,
        gap: design.space.sm,
      }}
    >
      {children}
    </View>
  );
}

function Pager<C>({
  trail,
  next,
  change,
}: {
  trail: (C | null)[];
  next: C | null;
  change: (trail: (C | null)[]) => void;
}) {
  return (
    <View style={common.wrap}>
      {trail.length > 1 && (
        <Button title="Previous page" kind="outline" onPress={() => change(trail.slice(0, -1))} />
      )}
      {next !== null && (
        <Button title="Next page" kind="outline" onPress={() => change([...trail, next])} />
      )}
    </View>
  );
}

export function ModerationEntry() {
  const { mode } = useStore();
  const me = useMe();
  const focused = useIsFocused();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const access = useModerationQuery(
    me.id,
    readModerationAccess,
    focused && mode === 'live' && !me.admin,
  );
  if (mode !== 'live' || (!me.admin && !access.data?.allowed)) return null;
  return (
    <Button
      title="Open moderation queue"
      icon="shield"
      kind="outline"
      onPress={() => nav.navigate('ModerationQueue')}
    />
  );
}

function ReportSummary({ row }: { row: ModerationRow }) {
  return (
    <>
      <Copy bold>
        {row.target === 'review' ? 'Review report' : 'Listing report'} · {row.category}
      </Copy>
      <Copy>
        {moderationStatuses[row.status]} · {moderationPriorities[row.priority - 1]} priority
      </Copy>
      <Copy muted size={13}>
        {row.hostelName ?? 'Hostel not recorded'} · {dateTime(row.createdAt)} IST
      </Copy>
      <Copy muted size={13}>
        {row.assignedName ? `Assigned to ${row.assignedName}` : 'Unassigned'}
      </Copy>
    </>
  );
}

function QueueFilters({
  scopes,
  team,
  filters,
  change,
  sort,
  changeSort,
}: {
  scopes: HostelScope[];
  team: boolean;
  filters: ModerationFilters;
  change: (value: ModerationFilters) => void;
  sort: QueueSort;
  changeSort: (value: QueueSort) => void;
}) {
  const [dates, setDates] = useState({ start: filters.startDay ?? '', end: filters.endDay ?? '' });
  const [dateError, setDateError] = useState('');
  function filter<K extends keyof ModerationFilters>(key: K, value: ModerationFilters[K]) {
    change({ ...filters, [key]: filters[key] === value ? undefined : value });
  }
  function applyDates() {
    const valid = (day: string) =>
      !day ||
      (/^\d{4}-\d{2}-\d{2}$/.test(day) &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day);
    if (
      !valid(dates.start) ||
      !valid(dates.end) ||
      (dates.start && dates.end && dates.start > dates.end)
    ) {
      setDateError('Enter valid dates in YYYY-MM-DD order.');
      return;
    }
    setDateError('');
    change({ ...filters, startDay: dates.start || undefined, endDay: dates.end || undefined });
  }
  return (
    <Panel>
      <Copy bold>Hostel</Copy>
      <View style={common.wrap}>
        <Chip
          title="All accessible hostels"
          selected={filters.hostelId === undefined}
          onPress={() => filter('hostelId', undefined)}
        />
        {team && (
          <Chip
            title="Hostel not recorded"
            selected={filters.hostelId === ''}
            onPress={() => filter('hostelId', '')}
          />
        )}
        {scopes.map((h) => (
          <Chip
            key={h.id}
            title={h.name}
            selected={filters.hostelId === h.id}
            onPress={() => filter('hostelId', h.id)}
          />
        ))}
      </View>
      <Copy bold>Status</Copy>
      <View style={common.wrap}>
        {statusKeys.map((status) => (
          <Chip
            key={status}
            title={moderationStatuses[status]}
            selected={filters.status === status}
            onPress={() => filter('status', status)}
          />
        ))}
      </View>
      <Copy bold>Report type and category</Copy>
      <View style={common.wrap}>
        {['listing', 'review'].map((target) => (
          <Chip
            key={target}
            title={target === 'listing' ? 'Listings' : 'Reviews'}
            selected={filters.target === target}
            onPress={() => filter('target', target)}
          />
        ))}
        {moderationCategories.map((category) => (
          <Chip
            key={category}
            title={category}
            selected={filters.category === category}
            onPress={() => filter('category', category)}
          />
        ))}
      </View>
      <Copy bold>Priority and assignment</Copy>
      <View style={common.wrap}>
        {moderationPriorities.map((priority, i) => (
          <Chip
            key={priority}
            title={priority}
            selected={filters.priority === i + 1}
            onPress={() => filter('priority', i + 1)}
          />
        ))}
        <Chip
          title="Assigned to me"
          selected={filters.assignment === 'mine'}
          onPress={() => filter('assignment', 'mine')}
        />
        <Chip
          title="Unassigned"
          selected={filters.assignment === 'unassigned'}
          onPress={() => filter('assignment', 'unassigned')}
        />
      </View>
      <Copy bold>Submission dates (India time)</Copy>
      <Field
        label="From (YYYY-MM-DD)"
        value={dates.start}
        onChangeText={(start) => setDates({ ...dates, start })}
      />
      <Field
        label="Through (YYYY-MM-DD)"
        value={dates.end}
        onChangeText={(end) => setDates({ ...dates, end })}
      />
      {dateError && <Notice error text={dateError} />}
      <Button title="Apply dates" kind="outline" onPress={applyDates} />
      <Copy bold>Sort</Copy>
      <View style={common.wrap}>
        <Chip
          title="Newest first"
          selected={sort === 'newest'}
          onPress={() => changeSort('newest')}
        />
        <Chip
          title="Priority first"
          selected={sort === 'priority'}
          onPress={() => changeSort('priority')}
        />
      </View>
    </Panel>
  );
}

function Queue({ access }: { access: Extract<ModerationAccess, { allowed: true }> }) {
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const focused = useIsFocused();
  const [filters, setFilters] = useState<ModerationFilters>({});
  const [sort, setSort] = useState<QueueSort>('newest');
  const [trail, setTrail] = useState<(Cursor | null)[]>([null]);
  const [showFilters, setShowFilters] = useState(false);
  const cursor = trail.at(-1) ?? null;
  const query = useModerationQuery(
    JSON.stringify([access.userId, filters, sort, cursor]),
    (signal) => readModerationQueue(filters, sort, cursor, signal),
    focused,
  );
  return (
    <>
      {access.admin && (
        <Button
          title="Manage moderator access"
          kind="outline"
          onPress={() => nav.navigate('ModerationRoles')}
        />
      )}
      <View style={common.wrap}>
        <Button
          title={showFilters ? 'Hide filters' : 'Show filters'}
          kind="outline"
          onPress={() => setShowFilters(!showFilters)}
        />
        <Button title="Refresh queue" kind="outline" onPress={query.retry} />
      </View>
      {showFilters && (
        <QueueFilters
          scopes={access.hostels}
          team={access.admin}
          filters={filters}
          sort={sort}
          change={(value) => {
            setFilters(value);
            setTrail([null]);
          }}
          changeSort={(value) => {
            setSort(value);
            setTrail([null]);
          }}
        />
      )}
      {!query.data ? (
        <QueryState error={query.error} retry={query.retry} label="queue" />
      ) : (
        <>
          {query.data.rows.length === 0 && (
            <Empty
              icon="shield"
              title="No matching reports"
              text="Change the filters or check again later."
            />
          )}
          {query.data.rows.map((row) => (
            <Panel key={row.id}>
              <ReportSummary row={row} />
              <Button
                title="Open report"
                kind="outline"
                onPress={() => nav.navigate('ModerationCase', { reportId: row.id })}
              />
            </Panel>
          ))}
          <Pager trail={trail} next={query.data.nextCursor} change={setTrail} />
        </>
      )}
    </>
  );
}

export function ModerationQueueScreen() {
  const me = useMe();
  const focused = useIsFocused();
  const query = useModerationQuery(me.id, readModerationAccess, focused);
  return (
    <Page>
      <Heading
        title="Moderation queue"
        subtitle="Review listing and review reports across the hostels you manage."
      />
      {!query.data ? (
        <QueryState error={query.error} retry={query.retry} label="access" />
      ) : query.data.allowed ? (
        <Queue key={me.id} access={query.data} />
      ) : (
        <Empty
          icon="lock"
          title="Moderation access required"
          text="Contact Team Admin for hostel access."
        />
      )}
    </Page>
  );
}

function StaffPicker({
  reportId,
  select,
  label,
}: {
  reportId: string | null;
  select: (option: ModeratorOption) => unknown;
  label: string;
}) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [trail, setTrail] = useState<(string | null)[]>([null]);
  const cursor = trail.at(-1) ?? null;
  const query = useModerationQuery(JSON.stringify([reportId, search, cursor]), (signal) =>
    readModeratorOptions(reportId, search, cursor, signal),
  );
  return (
    <>
      <Field label="Find by profile name" value={draft} onChangeText={setDraft} maxLength={60} />
      <Button
        title="Search accounts"
        kind="outline"
        onPress={() => {
          setSearch(draft.trim());
          setTrail([null]);
        }}
      />
      {!query.data ? (
        <QueryState error={query.error} retry={query.retry} label="staff list" />
      ) : (
        <>
          {!query.data.rows.length && <Copy muted>No matching accounts.</Copy>}
          {query.data.rows.map((option) => (
            <Button
              key={option.id}
              kind="outline"
              title={`${label} ${option.name || 'Unnamed account'}${option.admin ? ' (Team Admin)' : ''}`}
              onPress={() => select(option)}
            />
          ))}
          <Pager trail={trail} next={query.data.nextCursor} change={setTrail} />
        </>
      )}
    </>
  );
}

function History({ id, version }: { id: string; version: number }) {
  const [section, setSection] = useState<'activity' | 'notes'>('activity');
  const [trail, setTrail] = useState<(Cursor | null)[]>([null]);
  const cursor = trail.at(-1) ?? null;
  const query = useModerationQuery<PageResult<HistoryRow>>(
    JSON.stringify([id, version, section, cursor]),
    (signal) => readModerationHistory(id, section, cursor, signal),
  );
  return (
    <>
      <View style={common.wrap}>
        <Chip
          title="Decision history"
          selected={section === 'activity'}
          onPress={() => {
            setTrail([null]);
            setSection('activity');
          }}
        />
        <Chip
          title="Internal notes"
          selected={section === 'notes'}
          onPress={() => {
            setTrail([null]);
            setSection('notes');
          }}
        />
      </View>
      {!query.data ? (
        <QueryState error={query.error} retry={query.retry} label="history" />
      ) : (
        <>
          {!query.data.rows.length && (
            <Copy muted>
              {section === 'notes'
                ? 'No private notes yet.'
                : 'No recorded decisions or assignment changes.'}
            </Copy>
          )}
          {query.data.rows.map((event) => {
            const label =
              event.kind === 'decision'
                ? (moderationStatuses[event.value as ModerationStatus] ?? 'Decision')
                : event.kind === 'assign'
                  ? event.value
                    ? `Assigned to ${event.value}`
                    : 'Assignment cleared'
                  : event.kind === 'priority'
                    ? `Priority changed to ${moderationPriorities[Number(event.value) - 1]}`
                    : event.kind === 'hide'
                      ? 'Reported content hidden'
                      : 'Private note';
            return (
              <Panel key={event.id}>
                <Copy bold>{label}</Copy>
                <Copy muted size={13}>
                  {event.actor} · {dateTime(event.createdAt)} IST
                </Copy>
                {event.text && <Copy>{event.text}</Copy>}
                {event.reason ? (
                  <Copy>{event.reason}</Copy>
                ) : (
                  event.kind === 'decision' && <Copy muted>Historical reason unavailable.</Copy>
                )}
                {event.response && <Copy muted>Reporter response: {event.response}</Copy>}
              </Panel>
            );
          })}
          <Pager trail={trail} next={query.data.nextCursor} change={setTrail} />
        </>
      )}
    </>
  );
}

function Controls({ detail, reload }: { detail: ModerationDetail; reload: () => void }) {
  const { actions } = detail;
  const closed = detail.status === 'resolved' || detail.status === 'rejected';
  const [decision, setDecision] = useState<ModerationStatus | null>(null);
  const [reason, setReason] = useState('');
  const [response, setResponse] = useState('');
  const [note, setNote] = useState('');
  const [showAssignment, setShowAssignment] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  async function submit(action: CaseAction) {
    if (running.current) return;
    const signature = JSON.stringify([detail.id, detail.revision, action]);
    if (pending.current?.signature !== signature)
      pending.current = { key: Crypto.randomUUID(), signature };
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await changeModerationCase(detail.id, detail.revision, pending.current.key, action);
      pending.current = null;
      reload();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const options = decisionOptions(detail.status, actions.admin, actions.editDecision);
  const closing = decision === 'resolved' || decision === 'rejected';
  return (
    <>
      {error && <Notice error text={error} />}
      {actions.admin && (
        <Panel>
          <Copy bold>Assignment and priority</Copy>
          {detail.assignedAt && (
            <Copy muted size={13}>
              Changed by {detail.assignedBy ?? 'Team Admin'} · {dateTime(detail.assignedAt)} IST
            </Copy>
          )}
          {detail.assignedId && !detail.assigneeEligible && (
            <Notice text="The previous assignee no longer has access. Reassign this report to continue." />
          )}
          {!closed && (
            <>
              <Button
                title={
                  showAssignment
                    ? 'Close assignment picker'
                    : detail.assignedId
                      ? 'Reassign report'
                      : 'Assign report'
                }
                kind="outline"
                disabled={busy}
                onPress={() => setShowAssignment(!showAssignment)}
              />
              {showAssignment && (
                <StaffPicker
                  reportId={detail.id}
                  label="Assign to"
                  select={(option) => submit({ action: 'assign', value: option.id })}
                />
              )}
              {detail.assignedId && (
                <Button
                  title="Clear assignment"
                  kind="outline"
                  disabled={busy}
                  onPress={() => submit({ action: 'assign' })}
                />
              )}
            </>
          )}
          <View style={common.wrap}>
            {moderationPriorities.map((name, index) => (
              <Button
                key={name}
                title={name}
                kind={detail.priority === index + 1 ? 'soft' : 'outline'}
                disabled={busy || detail.priority === index + 1}
                onPress={() => submit({ action: 'priority', value: String(index + 1) })}
              />
            ))}
          </View>
        </Panel>
      )}
      {options.length > 0 && (
        <Panel>
          <Copy bold>Decision</Copy>
          <View style={common.wrap}>
            {options.map((status) => (
              <Chip
                key={status}
                title={status === 'pending' ? 'Reopen' : moderationStatuses[status]}
                selected={decision === status}
                onPress={() => setDecision(status)}
              />
            ))}
          </View>
          <Field
            label="Private decision reason"
            value={reason}
            onChangeText={setReason}
            maxLength={1000}
            multiline
          />
          {closing && (
            <Field
              label="Response visible to reporter"
              value={response}
              onChangeText={setResponse}
              maxLength={500}
              multiline
            />
          )}
          <Button
            title="Save decision"
            disabled={
              busy ||
              !decision ||
              reason.trim().length < 3 ||
              (closing && response.trim().length < 3)
            }
            onPress={() =>
              decision &&
              submit({
                action: 'decision',
                value: decision,
                reason,
                response: closing ? response : undefined,
              })
            }
          />
          {actions.admin && detail.content && !detail.content.hidden && (
            <Button
              title="Hide reported content"
              kind="danger"
              disabled={busy || reason.trim().length < 3}
              onPress={() => submit({ action: 'hide', reason })}
            />
          )}
        </Panel>
      )}
      {actions.addNote && (
        <Panel>
          <Copy bold>Add an internal note</Copy>
          <Field
            label="Private note"
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            multiline
          />
          <Button
            title="Save private note"
            kind="outline"
            disabled={busy || !note.trim()}
            onPress={() => submit({ action: 'note', value: note })}
          />
        </Panel>
      )}
    </>
  );
}

export function ModerationCaseScreen({
  route,
}: NativeStackScreenProps<RootRoutes, 'ModerationCase'>) {
  const { reportId } = route.params;
  const me = useMe();
  const focused = useIsFocused();
  const query = useModerationQuery(
    JSON.stringify([me.id, reportId]),
    (signal) => readModerationDetail(reportId, signal),
    focused,
  );
  const detail = query.data;
  return (
    <Page>
      <Heading title="Report details" />
      {!detail ? (
        <QueryState error={query.error} retry={query.retry} label="report" />
      ) : (
        <>
          <Panel>
            <ReportSummary row={detail} />
            <Copy>{detail.reason}</Copy>
            {detail.reporterResponse && (
              <Notice text={`Reporter response: ${detail.reporterResponse}`} />
            )}
          </Panel>
          <Panel>
            <Copy bold>{detail.content?.title ?? 'Reported content unavailable'}</Copy>
            {detail.content && (
              <>
                <Copy muted size={13}>
                  {detail.content.hidden
                    ? 'Hidden by moderation'
                    : detail.content.published === false
                      ? 'Unpublished'
                      : 'Not hidden'}
                </Copy>
                {detail.content.stars !== undefined && <Copy>{detail.content.stars}/5 stars</Copy>}
                <Copy>{detail.content.text || 'No written content.'}</Copy>
                {detail.content.reply && <Copy>Seller reply: {detail.content.reply}</Copy>}
              </>
            )}
          </Panel>
          <Button title="Reload report" kind="outline" onPress={query.retry} />
          <Controls
            key={JSON.stringify([me.id, reportId, detail.revision])}
            detail={detail}
            reload={query.retry}
          />
          <History
            key={JSON.stringify([me.id, reportId, detail.revision])}
            id={reportId}
            version={detail.revision}
          />
        </>
      )}
    </Page>
  );
}

function RoleEditor({ scopes }: { scopes: HostelScope[] }) {
  const [selected, setSelected] = useState<ModeratorOption | null>(null);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(hostel: HostelScope) {
    if (busy || !selected) return;
    const enabled = !selected.hostels?.includes(hostel.id);
    setBusy(true);
    setFeedback('');
    try {
      await setModeratorScope(selected.id, hostel.id, enabled);
      setSelected({
        ...selected,
        hostels: enabled
          ? [...(selected.hostels ?? []), hostel.id]
          : (selected.hostels?.filter((id) => id !== hostel.id) ?? []),
      });
      setFeedback(enabled ? 'Hostel access granted.' : 'Hostel access revoked.');
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return selected ? (
    <Panel>
      <Copy bold>{selected.name || 'Unnamed account'}</Copy>
      {selected.admin ? (
        <Notice text="Team Admin has campus-wide moderation access." />
      ) : (
        scopes.map((hostel) => (
          <Button
            key={hostel.id}
            title={`${selected.hostels?.includes(hostel.id) ? 'Revoke' : 'Grant'} ${hostel.name}`}
            disabled={busy}
            kind="outline"
            onPress={() => change(hostel)}
          />
        ))
      )}
      {feedback && <Notice text={feedback} />}
      <Button
        title="Choose another account"
        disabled={busy}
        kind="outline"
        onPress={() => {
          setSelected(null);
          setFeedback('');
        }}
      />
    </Panel>
  ) : (
    <StaffPicker reportId={null} label="Manage access for" select={setSelected} />
  );
}

export function ModerationRolesScreen() {
  const me = useMe();
  const focused = useIsFocused();
  const query = useModerationQuery(me.id, readModerationAccess, focused);
  return (
    <Page>
      <Heading
        title="Moderator access"
        subtitle="Choose an account, then grant or revoke access by hostel."
      />
      {!query.data ? (
        <QueryState error={query.error} retry={query.retry} label="staff access" />
      ) : query.data.allowed && query.data.admin ? (
        <RoleEditor key={me.id} scopes={query.data.hostels} />
      ) : (
        <Empty
          icon="lock"
          title="Team Admin access required"
          text="Only Team Admin can manage moderator access."
        />
      )}
    </Page>
  );
}
