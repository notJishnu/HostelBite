import React, { useState } from 'react';
import { View } from 'react-native';
import type { Command, Hostel } from '../domain/marketplace';
import { uid, useStore } from '../state/Store';
import { Button, Copy, Field, Notice, common } from '../ui/components';
import { usePalette } from '../ui/theme';

export function HostelDirectory() {
  const { state, run, busy } = useStore();
  const palette = usePalette();
  const [editor, setEditor] = useState<{ id: string; adding: boolean } | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();

  function openEditor(hostel?: Hostel) {
    setEditor({ id: hostel?.id ?? uid(), adding: !hostel });
    setName(hostel?.name ?? '');
    setCode(hostel?.code ?? '');
    setConfirm(null);
    setFeedback(undefined);
  }

  async function save(command: Command, success: string) {
    setFeedback(undefined);
    const result = await run(command);
    if (!result.ok) {
      setFeedback({ text: result.error, error: true });
      return;
    }
    setEditor(null);
    setConfirm(null);
    setFeedback({ text: success });
  }

  function form(hostel?: Hostel) {
    if (!editor) return null;
    return (
      <View style={{ gap: 10 }}>
        <Field label="Official hostel name" value={name} onChangeText={setName} maxLength={60} />
        <Field
          label="Verified hostel code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={30}
        />
        {feedback?.error && <Notice {...feedback} />}
        <View style={common.wrap}>
          <Button
            title={hostel ? 'Save hostel details' : 'Stage hostel'}
            disabled={busy || !name.trim() || !code.trim()}
            onPress={() =>
              save(
                { type: hostel ? 'hostelEdit' : 'hostelCreate', id: editor.id, name, code },
                hostel
                  ? 'Hostel details saved.'
                  : 'Hostel staged. Activate it when it is ready for students.',
              )
            }
          />
          <Button title="Cancel" kind="outline" disabled={busy} onPress={() => setEditor(null)} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Copy size={22} bold>
        Hostel directory
      </Copy>
      {feedback && !editor && !confirm && <Notice {...feedback} />}
      {state.hostels.map((hostel) => (
        <View
          key={hostel.id}
          style={{ gap: 10, padding: 14, borderRadius: 16, backgroundColor: palette.surface }}
        >
          <Copy bold>{hostel.name}</Copy>
          <Copy muted>
            {hostel.active ? 'Active' : hostel.staged ? 'Staged' : 'Inactive'} ·{' '}
            {hostel.code || 'No verified code'}
          </Copy>
          {editor?.id === hostel.id ? (
            form(hostel)
          ) : confirm === hostel.id ? (
            <>
              <Notice
                text={
                  hostel.active
                    ? 'Deactivate this hostel? Students can finish existing orders, but new orders and marketplace browsing will pause.'
                    : 'Activate this hostel? Students will be able to select it and use its marketplace.'
                }
              />
              {feedback?.error && <Notice {...feedback} />}
              <View style={common.wrap}>
                <Button
                  title={hostel.active ? 'Confirm deactivation' : 'Confirm activation'}
                  kind={hostel.active ? 'danger' : 'primary'}
                  disabled={busy}
                  onPress={() =>
                    save(
                      { type: 'hostelStatus', id: hostel.id, active: !hostel.active },
                      hostel.active ? `${hostel.name} is inactive.` : `${hostel.name} is active.`,
                    )
                  }
                />
                <Button
                  title="Cancel"
                  kind="outline"
                  disabled={busy}
                  onPress={() => setConfirm(null)}
                />
              </View>
            </>
          ) : (
            <View style={common.wrap}>
              <Button
                title="Edit hostel"
                kind="outline"
                disabled={busy}
                onPress={() => openEditor(hostel)}
              />
              <Button
                title={hostel.active ? 'Deactivate' : 'Activate'}
                kind={hostel.active ? 'danger' : 'outline'}
                disabled={busy || (!hostel.active && !hostel.code)}
                onPress={() => {
                  setEditor(null);
                  setConfirm(hostel.id);
                  setFeedback(undefined);
                }}
              />
            </View>
          )}
        </View>
      ))}
      {editor?.adding ? (
        form()
      ) : (
        <Button title="Add a hostel" kind="outline" disabled={busy} onPress={() => openEditor()} />
      )}
    </View>
  );
}
