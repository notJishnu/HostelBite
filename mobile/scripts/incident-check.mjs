import { pathToFileURL } from 'node:url';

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
  if (!url || !key || !webhook)
    throw new Error('Configure monitor URL, public key and owner incident webhook.');
  const target = new URL(webhook);
  if (target.protocol !== 'https:' || target.username || target.password)
    throw new Error('Use an HTTPS incident webhook.');
  const failures = await checkBoundaries(url, key);
  if (failures.length) {
    const response = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `HostelBite boundary incident: ${JSON.stringify(failures)}` }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Incident notification failed. Check the monitor runner.');
    process.exitCode = 1;
  }
  console.log(failures.length ? 'Boundary incident reported to owner.' : 'Boundary checks passed.');
}
