import { chromium, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('artifacts/moderation-preview');
const host = 'https://moderation-fixture.supabase.co';
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    const mime = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf' };
    const content = await readFile(file);
    return res
      .writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' })
      .end(content);
  } catch {
    return res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const storageKey = 'sb-moderation-fixture-auth-token';
const staff = { id: '00000000-0000-4000-8000-000000000002', name: 'Fixture moderator' };
const team = { id: '00000000-0000-4000-8000-000000000001', name: 'Fixture admin' };
const hostel = { id: 'a', name: 'Fixture Hostel', active: true };
const createdAt = '2026-12-08T05:00:00Z';
const report = {
  id: 'fixture-report',
  target: 'listing',
  hostelId: hostel.id,
  hostelName: hostel.name,
  status: 'pending',
  category: 'Misleading listing',
  priority: 2,
  revision: 0,
  createdAt,
  assignedId: null,
  assignedName: null,
  assignedAt: null,
  assignedBy: null,
  reporterResponse: '',
  reason: 'Fixture report reason',
  content: { title: 'Reported snack', hidden: false, text: 'Package description' },
};
const events = [];
const errors = [];
let granted = false;
let failQueue = true;
let lastFilters;

async function openProfile(user, admin) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: admin ? 'light' : 'dark',
  });
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => errors.push(error.message));
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const session = {
    access_token: `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, exp: expires })}.fixture`,
    refresh_token: 'fixture',
    expires_at: expires,
    user: { ...user, app_metadata: {} },
  };
  await page.addInitScript(({ key, data }) => sessionStorage.setItem(key, JSON.stringify(data)), {
    key: storageKey,
    data: session,
  });
  await page.routeWebSocket('wss://moderation-fixture.supabase.co/**', () => {});
  await page.route(`${host}/**`, async (route) => {
    const req = route.request();
    const name = req.url().split('/').at(-1);
    const args = req.method() === 'POST' ? req.postDataJSON() : {};
    const send = (json) => route.fulfill({ json });
    if (name === 'hb_snapshot_v2')
      return send({
        version: 1,
        currentUserId: user.id,
        onboarded: true,
        hostels: [hostel],
        people: [{ ...user, admin, hostelId: 'a', room: '101', enrolled: true }],
        listings: [],
        orders: [],
        messages: [],
        reviews: [],
        reports: [],
        follows: [],
        notifications: [],
      });
    if (name === 'hb_page_v2') return send({ items: [], nextCursor: null });
    if (name === 'hb_moderation_access_v1')
      return send({ allowed: admin || granted, admin, userId: user.id, hostels: [hostel] });
    if (name === 'hb_moderation_queue_v1') {
      if (failQueue) {
        failQueue = false;
        return route.fulfill({ status: 503, json: { message: 'Fixture connection error' } });
      }
      lastFilters = args.filters;
      return send({ rows: [report], nextCursor: null });
    }
    if (name === 'hb_moderation_staff_v1')
      return send({
        rows: [{ ...staff, admin: false, hostels: granted ? ['a'] : [] }],
        nextCursor: null,
      });
    if (name === 'hb_moderation_grant_v1') {
      granted = args.enabled;
      return send(null);
    }
    if (name === 'hb_moderation_detail_v1')
      return send({
        ...report,
        assigneeEligible: granted,
        actions: {
          admin,
          editDecision: admin || (report.assignedId === user.id && report.status !== 'escalated'),
          addNote: admin || report.status !== 'escalated',
        },
      });
    if (name === 'hb_moderation_history_v1')
      return send({
        rows: events.filter((event) => (event.kind === 'note') === (args.section === 'notes')),
        nextCursor: null,
      });
    if (name === 'hb_moderation_action_v1') {
      if (args.expected_revision !== report.revision)
        return route.fulfill({ status: 409, json: { message: 'Stale fixture revision' } });
      report.revision++;
      const event = {
        id: String(report.revision),
        kind: args.action,
        actor: user.name,
        createdAt,
        reason: args.reason,
        value: args.value,
      };
      if (args.action === 'assign') {
        Object.assign(report, {
          assignedId: staff.id,
          assignedName: staff.name,
          assignedBy: user.name,
          assignedAt: createdAt,
        });
        event.value = staff.name;
      } else if (args.action === 'decision') {
        report.status = args.value;
      } else if (args.action === 'note') {
        event.text = args.value;
      }
      events.unshift(event);
      return send({ revision: report.revision });
    }
    return send(null);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('Profile', { exact: true }).last().click();
  return page;
}

try {
  const admin = await openProfile(team, true);
  await admin.getByRole('button', { name: 'Open moderation queue' }).click();
  await admin.getByRole('button', { name: 'Retry queue' }).click();
  await admin.getByRole('button', { name: 'Show filters' }).click();
  await admin.getByRole('button', { name: 'Pending', exact: true }).click();
  await expect(admin.getByRole('button', { name: 'Open report' })).toBeVisible();
  expect(lastFilters).toMatchObject({ status: 'pending' });
  await admin.getByRole('button', { name: 'Manage moderator access' }).click();
  await admin.getByRole('button', { name: 'Manage access for Fixture moderator' }).click();
  await admin.getByRole('button', { name: 'Grant Fixture Hostel' }).click();
  await expect(admin.getByText('Hostel access granted.')).toBeVisible();
  await admin.reload();
  await admin.getByText('Profile', { exact: true }).last().click();
  await admin.getByRole('button', { name: 'Open moderation queue' }).click();
  await admin.getByRole('button', { name: 'Open report' }).click();
  await admin.getByRole('button', { name: 'Assign report' }).click();
  await admin.getByRole('button', { name: 'Assign to Fixture moderator' }).click();
  await expect(
    admin.getByText('Assigned to Fixture moderator', { exact: true }).first(),
  ).toBeVisible();

  const moderator = await openProfile(staff, false);
  await expect(moderator.getByRole('button', { name: 'Open team admin' })).toHaveCount(0);
  await moderator.getByRole('button', { name: 'Open moderation queue' }).click();
  await moderator.getByRole('button', { name: 'Open report' }).click();
  await expect(moderator.getByRole('button', { name: 'Assign report' })).toHaveCount(0);
  await moderator.getByRole('textbox', { name: 'Private note' }).fill('Fixture internal note');
  await moderator.getByRole('button', { name: 'Save private note' }).click();
  await moderator.getByRole('button', { name: 'Internal notes' }).click();
  await expect(moderator.getByText('Fixture internal note')).toBeVisible();
  await moderator.getByRole('button', { name: 'Escalated', exact: true }).click();
  await moderator
    .getByRole('textbox', { name: 'Private decision reason' })
    .fill('Please review this case');
  await moderator.getByRole('button', { name: 'Save decision' }).click();
  await expect(moderator.getByText('Escalated · Normal priority')).toBeVisible();
  await expect(moderator.getByRole('button', { name: 'Save decision' })).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    'PASS moderation browser fixture: queue retry, filters, grant, assignment, notes and moderator escalation.',
  );
} finally {
  await browser.close();
  server.close();
}
