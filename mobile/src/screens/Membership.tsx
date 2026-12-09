import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { backend } from '../services/backend';
import { useMe } from '../state/Store';
import { Button, Copy, Field, Heading, Notice, Page } from '../ui/components';
type Member = {
  user_id: string;
  hostel_id: string;
  updated_at: string;
  name: string;
  hostel: string;
  status: string;
};
async function membership<T>(
  action: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!backend) throw new Error('Membership verification requires a live connection.');
  const query = backend.rpc('hb_membership_v1', { action, payload });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(error.message);
  return data as T;
}
export function MembershipScreen() {
  const me = useMe();
  const [status, setStatus] = useState('Loading…');
  const [rows, setRows] = useState<Member[]>([]);
  const [more, setMore] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  async function load(append = false, signal?: AbortSignal) {
    const result = await membership<{ status: string }>('state', {}, signal);
    if (signal?.aborted) return;
    setStatus(result.status);
    setError('');
    if (me.admin) {
      const list = await membership<Member[]>(
        'queue',
        { after: append ? rows.at(-1)?.user_id : undefined },
        signal,
      );
      if (signal?.aborted) return;
      setRows((previous) => (append ? [...previous, ...list] : list));
      setMore(list.length === 30);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    load(false, controller.signal).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [me.id, me.hostelId]);
  return (
    <Page>
      <Heading title="Hostel membership" subtitle="Ask the team to verify your current hostel." />
      <Copy bold>Your status: {status}</Copy>
      <Copy>
        Verification records a team check of your hostel membership. Changing hostel removes
        verification. Do not submit identity documents or passwords here.
      </Copy>
      {error ? <Notice text={error} /> : null}
      <Button
        title="Request verification"
        disabled={status === 'verified' || status === 'pending'}
        onPress={async () => {
          await membership('request');
          await load();
        }}
      />
      <Button title="Refresh" kind="outline" onPress={() => load()} />
      {me.admin ? (
        <>
          <Field
            label="Verification method or decision reason"
            value={reason}
            onChangeText={setReason}
            maxLength={300}
          />
          {rows.map((member) => (
            <View key={member.user_id} style={{ gap: 8 }}>
              <Copy bold>
                {member.name} · {member.hostel} · {member.status}
              </Copy>
              {['verified', 'rejected', 'revoked'].map((decision) => (
                <Button
                  key={decision}
                  title={`Mark ${decision}`}
                  kind="outline"
                  disabled={reason.trim().length < 3 || member.user_id === me.id}
                  onPress={async () => {
                    await membership('decide', {
                      userId: member.user_id,
                      hostelId: member.hostel_id,
                      expectedUpdatedAt: member.updated_at,
                      status: decision,
                      reason,
                    });
                    setReason('');
                    await load();
                  }}
                />
              ))}
            </View>
          ))}
          {more ? <Button title="More membership requests" onPress={() => load(true)} /> : null}
        </>
      ) : null}
    </Page>
  );
}
