import { chromium, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Use an export configured for the fixture host below. Intercept all of that host's requests.
const root = path.resolve('artifacts/analytics-preview');
const fixtureHost = 'https://analytics-fixture.supabase.co';
const admin = { id: '00000000-0000-4000-8000-000000000001', app_metadata: {} };
const expires = Math.floor(Date.now() / 1000) + 3600;
const tokenPart = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const session = {
  access_token: `${tokenPart({ alg: 'HS256' })}.${tokenPart({ sub: admin.id, exp: expires })}.fixture`,
  refresh_token: 'fixture',
  expires_at: expires,
  user: admin,
};
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    const content = await readFile(file);
    res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
    res.end(content);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
  });
  const errors = [];
  const timings = [];
  const routeTimings = [];
  let failOnce = true;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfinished', (request) => {
    if (request.url().endsWith('/hb_admin_analytics_v1')) {
      const time = request.timing();
      if (time.responseEnd >= 0) routeTimings.push(time.responseEnd);
    }
  });
  await page.addInitScript(
    (value) => sessionStorage.setItem('sb-analytics-fixture-auth-token', JSON.stringify(value)),
    session,
  );
  await page.routeWebSocket('wss://analytics-fixture.supabase.co/**', () => {});
  await page.route(`${fixtureHost}/**`, async (route) => {
    const req = route.request();
    const name = req.url().split('/').at(-1);
    const args = req.method() === 'POST' ? req.postDataJSON() : {};
    if (name === 'hb_snapshot_v2')
      return route.fulfill({
        json: {
          version: 1,
          currentUserId: admin.id,
          onboarded: true,
          hostels: [{ id: 'a', name: 'Fixture Alpha', active: true }],
          people: [
            {
              id: admin.id,
              name: 'Fixture admin',
              admin: true,
              hostelId: 'a',
              room: '101',
              onboarded: true,
            },
          ],
          listings: [],
          orders: [],
          reviews: [],
          messages: [],
          reports: [],
          follows: [],
          notifications: [],
        },
      });
    if (name === 'hb_admin_analytics_hostels_v1') {
      const name = args.after_id ? 'Fixture Beta' : 'Fixture Alpha';
      return route.fulfill({
        json: {
          rows: [
            {
              id: args.after_id ? 'b' : 'a',
              name,
              active: true,
              staged: false,
              requests: 8,
              completed: null,
              expired: 0,
              activeSellers: null,
            },
          ],
          nextCursor: args.after_id ? null : 'a',
        },
      });
    }
    if (name === 'hb_admin_analytics_v1') {
      if (args.preset === 'today' && failOnce) {
        failOnce = false;
        return route.fulfill({ status: 503, json: { message: 'Fixture failure' } });
      }
      const start = args.start_day ?? '2025-12-01';
      const end = args.end_day ?? '2025-12-03';
      const day = {
        requests: args.hostel_id ? null : 8,
        accepted: 6,
        expired: 0,
        repeated: null,
        completed: null,
      };
      return route.fulfill({
        json: {
          zone: 'Asia/Kolkata',
          startDay: start,
          endDay: end,
          asOf: '2025-12-05T12:00:00Z',
          pickupSince: '2025-12-04T12:00:00Z',
          minimumHostelCount: 5,
          hostelName: args.hostel_id === 'b' ? 'Fixture Beta' : null,
          totals: {
            ...day,
            reports: 0,
            support: null,
            activeHostels: 2,
            activeSellers: 0,
            registered: 9,
          },
          trends: [
            { ...day, day: start },
            { ...day, day: end },
          ],
        },
      });
    }
    if (name === 'hb_page_v2') return route.fulfill({ json: { items: [], nextCursor: null } });
    return route.fulfill({ json: null });
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('Profile', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Open team admin' }).click();
  const initial = performance.now();
  await page.getByRole('button', { name: 'Marketplace analytics' }).click();
  await expect(page.getByText('Registered accounts now')).toBeVisible();
  timings.push(performance.now() - initial);
  await expect(page.getByText(/Pickup times were first recorded/)).toBeVisible();
  await page.getByRole('button', { name: 'Show daily values' }).click();
  await expect(page.getByText('2025-12-01 · 8')).toBeVisible();
  await page.getByRole('button', { name: 'Next hostels' }).click();
  await page.getByRole('button', { name: 'View Fixture Beta' }).click();
  await expect(page.getByText('Hostel filter · Fixture Beta')).toBeVisible();
  await expect(page.getByText('No displayable counts for this period.')).toBeVisible();
  await page.getByRole('button', { name: 'Previous hostels' }).click();
  await expect(page.getByRole('button', { name: 'View Fixture Alpha' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all hostels' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByText(/Could not load analytics/)).toBeVisible();
  await page.getByRole('button', { name: 'Retry overview' }).click();
  await expect(page.getByText('Registered accounts now')).toBeVisible();
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme });
    for (const preset of ['Last 90 days', 'Last 7 days', 'Last 30 days']) {
      const start = performance.now();
      await page.getByRole('button', { name: preset, exact: true }).click();
      await expect(page.getByText('Registered accounts now')).toBeVisible();
      timings.push(performance.now() - start);
    }
  }
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await expect(page.getByText(/Enter valid dates/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Start date (YYYY-MM-DD)' }).fill('2025-11-01');
  await page.getByRole('textbox', { name: 'End date (YYYY-MM-DD)' }).fill('2025-11-03');
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await expect(page.getByText(/2025-11-01 to 2025-11-03/)).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    `PASS analytics browser fixture. Open/filter to visible KPIs (ms): ${timings.map((value) => value.toFixed(1)).join(', ')}.`,
  );
  console.log(
    `Intercepted overview HTTP durations (ms): ${routeTimings.map((value) => value.toFixed(1)).join(', ')}.`,
  );
} finally {
  await browser.close();
  server.close();
}
