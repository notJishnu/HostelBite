import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoundaries, sendIncidentEmail, smtpOptions } from '../scripts/incident-check.mjs';
test('incident probe detects exposure and outages without including response bodies', async () => {
  let index = 0;
  const results = await checkBoundaries(
    'https://fixture.supabase.co',
    'public-test-key',
    async () => {
      index++;
      if (index === 3) throw new Error('Sensitive provider error');
      return new Response('Sensitive response', { status: index === 1 ? 200 : 401 });
    },
  );
  assert.deepEqual(results, [
    { operation: 'snapshot', status: 200 },
    { operation: 'delete-account', status: 'unreachable' },
  ]);
  assert.deepEqual(
    await checkBoundaries(
      'https://fixture.supabase.co',
      'public-test-key',
      async () => new Response('', { status: 401 }),
    ),
    [],
  );
  await assert.rejects(
    checkBoundaries('http://localhost', 'key', async () => {
      throw new Error('Must not fetch');
    }),
  );
});

test('email alerts use the configured recipient, require TLS and omit secrets', async () => {
  const settings = {
    HB_SMTP_HOST: 'smtp.example.test',
    HB_SMTP_PORT: '587',
    HB_SMTP_USER: 'fixture-user',
    HB_SMTP_PASSWORD: 'fixture-secret',
    HB_INCIDENT_EMAIL_TO: 'owner@example.test',
    HB_INCIDENT_EMAIL_FROM: 'alerts@example.test',
  };
  const options = smtpOptions(settings);
  assert.equal(options.requireTLS, true);
  assert.equal(options.tls.rejectUnauthorized, true);
  assert.equal(options.disableFileAccess, true);
  assert.equal(options.disableUrlAccess, true);
  let mail;
  await sendIncidentEmail([{ operation: 'snapshot', status: 500 }], settings, async (message) => {
    mail = message;
    return { accepted: [settings.HB_INCIDENT_EMAIL_TO], rejected: [] };
  });
  assert.equal(mail.to, 'owner@example.test');
  assert.match(mail.text, /snapshot: 500/);
  assert.ok(!JSON.stringify(mail).includes('fixture-secret'));
  await assert.rejects(
    sendIncidentEmail([{ operation: 'snapshot', status: 500 }], settings, async () => ({
      accepted: [],
      rejected: ['owner@example.test'],
    })),
    /delivery/,
  );
  assert.throws(() => smtpOptions({ ...settings, HB_SMTP_PORT: '25' }), /465 or 587/);
  await assert.rejects(
    sendIncidentEmail(
      [{ operation: 'snapshot', status: 500 }],
      { ...settings, HB_INCIDENT_EMAIL_TO: 'owner@example.test\r\nBcc: stranger@example.test' },
      async () => {
        throw new Error('Must not send');
      },
    ),
    /email address/,
  );
});
