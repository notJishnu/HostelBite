import { pathToFileURL } from 'node:url';
import nodemailer from 'nodemailer';

export function smtpOptions(env) {
  const port = Number(env.HB_SMTP_PORT ?? 465);
  if (![465, 587].includes(port)) throw new Error('SMTP must use port 465 or 587 with TLS.');
  if (
    !/^[a-z0-9][a-z0-9.-]*$/i.test(env.HB_SMTP_HOST ?? '') ||
    !env.HB_SMTP_USER ||
    !env.HB_SMTP_PASSWORD
  )
    throw new Error('Configure SMTP host, username and password in the runner secret store.');
  return {
    host: env.HB_SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: env.HB_SMTP_USER, pass: env.HB_SMTP_PASSWORD },
    tls: { rejectUnauthorized: true },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  };
}
export async function sendIncidentEmail(failures, env, send) {
  const address = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (
    !address.test(env.HB_INCIDENT_EMAIL_TO ?? '') ||
    !address.test(env.HB_INCIDENT_EMAIL_FROM ?? '')
  )
    throw new Error('Configure a single recipient and sender email address.');
  const options = smtpOptions(env);
  const operations = new Set(['snapshot', 'push-dispatch', 'delete-account']);
  if (
    !failures.every(
      (f) =>
        operations.has(f.operation) &&
        (f.status === 'unreachable' ||
          (Number.isInteger(f.status) && f.status >= 100 && f.status <= 599)),
    )
  )
    throw new Error('Unexpected incident payload.');
  if (!failures.length) return;
  const transport = send ? null : nodemailer.createTransport(options);
  try {
    const result = await (send ?? ((message) => transport.sendMail(message)))({
      from: env.HB_INCIDENT_EMAIL_FROM,
      to: env.HB_INCIDENT_EMAIL_TO,
      subject: 'HostelBite incident: boundary check failed',
      text: `HostelBite needs attention.\n\n${failures.map((f) => `${f.operation}: ${f.status}`).join('\n')}\n\nCheck the operational runbook and preserve evidence before changing data.`,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (
      result.rejected?.length ||
      !result.accepted?.some(
        (a) => typeof a === 'string' && a.toLowerCase() === env.HB_INCIDENT_EMAIL_TO.toLowerCase(),
      )
    )
      throw new Error('Recipient was not accepted');
  } catch {
    throw new Error(
      'Incident email delivery failed. Check the monitor runner and SMTP configuration.',
    );
  } finally {
    transport?.close();
  }
}

// Exported for an offline test. Reports contain operation names and status codes only.
export async function checkBoundaries(base, key, fetcher = fetch) {
  const url = new URL(base);
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname))
    throw new Error('Use the configured Supabase HTTPS origin.');
  const failures = [];
  for (const [name, path, headers] of [
    ['snapshot', '/rest/v1/rpc/hb_snapshot', { apikey: key }],
    ['push-dispatch', '/functions/v1/push-dispatch', {}],
    ['delete-account', '/functions/v1/delete-account', {}],
  ]) {
    try {
      const result = await fetcher(`${url.origin}${path}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      if (result.status !== 401) failures.push({ operation: name, status: result.status });
      await result.body?.cancel();
    } catch {
      failures.push({ operation: name, status: 'unreachable' });
    }
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {
    HB_MONITOR_URL: url,
    HB_MONITOR_PUBLIC_KEY: key,
    HB_INCIDENT_WEBHOOK: webhook,
  } = process.env;
  const email = Boolean(process.env.HB_INCIDENT_EMAIL_TO);
  if (!url || !key || (!webhook && !email))
    throw new Error('Configure monitor URL, public key and an email or webhook destination.');
  if (email) smtpOptions(process.env);
  const target = !email && webhook ? new URL(webhook) : null;
  if (target && (target.protocol !== 'https:' || target.username || target.password))
    throw new Error('Use an HTTPS incident webhook.');
  const failures = await checkBoundaries(url, key);
  if (failures.length) {
    if (email) await sendIncidentEmail(failures, process.env);
    else {
      const response = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `HostelBite boundary incident: ${JSON.stringify(failures)}` }),
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Incident notification failed. Check the monitor runner.');
    }
    process.exitCode = 1;
  }
  console.log(failures.length ? 'Boundary incident reported to owner.' : 'Boundary checks passed.');
}
