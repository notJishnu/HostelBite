import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Crypto from 'expo-crypto';
import type { RootRoutes } from '../navigation/types';
import { support, type Ticket, type SupportDetail } from '../services/support';
import {
  readModerationAccess,
  readModeratorOptions,
  type ModeratorOption,
} from '../services/moderation';
import { useMe } from '../state/Store';
import { Button, Copy, Field, Heading, Notice, Page, Chip } from '../ui/components';

export function SupportScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootRoutes, 'Support'>) {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [staff, setStaff] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [more, setMore] = useState(false);
  const [metrics, setMetrics] = useState<Record<string, number | string | null>>();
  const focused = useIsFocused();
  const me = useMe();
  const createId = useRef(Crypto.randomUUID());
  const orderId = route.params?.orderId;
  async function load(append = false, signal?: AbortSignal) {
    const last = append ? rows.at(-1) : undefined;
    const result = await support<{ rows: Ticket[] }>(
      'list',
      { staff, beforeAt: last?.created_at, beforeId: last?.id },
      signal,
    );
    if (signal?.aborted) return;
    setRows((previous) => (append ? [...previous, ...result.rows] : result.rows));
    setMore(result.rows.length === 30);
    setError('');
  }
  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    setRows([]);
    load(false, controller.signal).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    readModerationAccess(controller.signal)
      .then((a) => {
        if (!controller.signal.aborted) setAllowed(a.allowed);
      })
      .catch(() => {});
    if (me.admin)
      support<Record<string, number | string | null>>('metrics', {}, controller.signal)
        .then((m) => {
          if (!controller.signal.aborted) setMetrics(m);
        })
        .catch(() => {});
    return () => controller.abort();
  }, [focused, staff, me.id]);
  return (
    <Page>
      <Heading title="Order support" subtitle="Ask for help and follow your team's response." />
      {error ? <Notice text={error} /> : null}
      {orderId ? (
        <View style={{ gap: 12 }}>
          <Field
            label="What happened?"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
          />
          <Button
            title="Open ticket"
            disabled={text.trim().length < 3}
            onPress={async () => {
              const result = await support<{ id: string }>('create', {
                id: createId.current,
                orderId,
                text,
              });
              createId.current = Crypto.randomUUID();
              setText('');
              navigation.navigate('SupportCase', { ticketId: result.id });
            }}
          />
        </View>
      ) : null}
      {allowed ? (
        <Chip
          title={staff ? 'Staff queue' : 'My tickets'}
          selected={staff}
          onPress={() => setStaff(!staff)}
        />
      ) : null}
      {metrics ? (
        <Copy>
          Open: {metrics.open} · Waiting: {metrics.waiting} · Escalated: {metrics.escalated} ·
          Resolved: {metrics.resolved}
          {metrics.meanResolutionMinutes != null
            ? ` · Average resolution: ${metrics.meanResolutionMinutes} minutes`
            : ''}
        </Copy>
      ) : null}
      <Button title="Refresh tickets" kind="outline" onPress={() => load()} />
      {!rows.length && !error ? (
        <Copy>No tickets to show. Open an order to ask for help.</Copy>
      ) : null}
      {rows.map((t) => (
        <Button
          key={t.id}
          title={`Order ${t.order_id.slice(-6)} · ${t.status}`}
          kind="outline"
          onPress={() => navigation.navigate('SupportCase', { ticketId: t.id })}
        />
      ))}
      {more ? <Button title="Load more tickets" onPress={() => load(true)} /> : null}
    </Page>
  );
}

export function SupportCaseScreen({ route }: NativeStackScreenProps<RootRoutes, 'SupportCase'>) {
  const id = route.params.ticketId;
  const [detail, setDetail] = useState<SupportDetail>();
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [options, setOptions] = useState<ModeratorOption[]>([]);
  const [search, setSearch] = useState('');
  const [more, setMore] = useState(false);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const focused = useIsFocused();
  async function load(append = false, signal?: AbortSignal) {
    const result = await support<SupportDetail>(
      'detail',
      { id, after: append ? detail?.messages.at(-1)?.id : undefined },
      signal,
    );
    if (signal?.aborted) return;
    setDetail((previous) =>
      append && previous
        ? { ...result, messages: [...previous.messages, ...result.messages] }
        : result,
    );
    setMore(result.messages.length === 50);
    setError('');
  }
  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    setDetail(undefined);
    load(false, controller.signal).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [id, focused]);
  useEffect(() => {
    if (!detail?.admin) return;
    const controller = new AbortController();
    readModeratorOptions(null, search, null, controller.signal)
      .then((r) => {
        if (!controller.signal.aborted) setOptions(r.rows);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [detail?.admin, search]);
  async function change(action: string, extra: Record<string, unknown> = {}) {
    if (!detail) return;
    const payload = { id, revision: detail.ticket.revision, text, ...extra };
    const signature = JSON.stringify([action, payload]);
    if (pending.current?.signature !== signature)
      pending.current = { signature, key: Crypto.randomUUID() };
    await support(action, { ...payload, key: pending.current.key });
    pending.current = null;
    if (action !== 'assign') setText((current) => (current === text ? '' : current));
    await load();
  }
  return (
    <Page>
      <Heading
        title="Support ticket"
        subtitle={
          detail
            ? `Order ${detail.ticket.order_id.slice(-6)} · ${detail.ticket.status}`
            : 'Loading ticket…'
        }
      />
      {error ? <Notice text={error} /> : null}
      <Button title="Refresh ticket" kind="outline" onPress={() => load()} />
      {detail?.messages.map((m) => (
        <View key={m.id} style={{ gap: 4 }}>
          <Copy bold>
            {m.mine ? 'You' : 'Support conversation'} · {m.kind}
          </Copy>
          <Copy>{m.body || 'Assignment updated'}</Copy>
        </View>
      ))}
      {more ? <Button title="Load more messages" onPress={() => load(true)} /> : null}
      {detail ? (
        <>
          <Field
            label="Response or reason"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
          />
          <Button
            title="Send response"
            disabled={text.trim().length < 3 || detail.ticket.status === 'resolved'}
            onPress={() => change('reply')}
          />
          {detail.staff ? (
            <View style={{ gap: 8 }}>
              {['open', 'waiting', 'resolved', 'escalated'].map((status) => (
                <Button
                  key={status}
                  title={`Mark ${status}`}
                  kind="outline"
                  disabled={text.trim().length < 3}
                  onPress={() => change('status', { status })}
                />
              ))}
            </View>
          ) : null}
          {detail.admin ? (
            <View style={{ gap: 8 }}>
              <Field label="Find staff to assign" value={search} onChangeText={setSearch} />
              {options.map((o) => (
                <Button
                  key={o.id}
                  title={`Assign to ${o.name}`}
                  kind="outline"
                  onPress={() => change('assign', { assignee: o.id })}
                />
              ))}
              <Button
                title="Remove assignment"
                kind="outline"
                onPress={() => change('assign', { assignee: null })}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
