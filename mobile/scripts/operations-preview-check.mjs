import { chromium, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve('artifacts/operations-preview');
const host = 'https://operations-fixture.supabase.co';
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    const mime = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf' };
    res
      .writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' })
      .end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({
  ...(process.env.CI ? {} : { channel: 'chrome' }),
  headless: true,
});
const user = { id: '00000000-0000-4000-8000-000000000001', name: 'Fixture owner' };
const ticket = {
  id: '00000000-0000-4000-8000-000000000002',
  order_id: 'fixture-order',
  status: 'open',
  revision: 0,
  assigned_id: null,
  created_at: new Date().toISOString(),
};
const messages = [{ id: 1, kind: 'create', body: 'Please help with pickup', mine: true }];
let membership = 'unverified';
const membershipRequest = {
  user_id: '00000000-0000-4000-8000-000000000003',
  hostel_id: 'a',
  name: 'Fixture student',
  hostel: 'Fixture hostel',
  status: 'pending',
  updated_at: '2026-12-09T00:00:00Z',
};
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (error) => errors.push(error.message));
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const session = {
    access_token: `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, exp: expires })}.fixture`,
    refresh_token: 'fixture',
    expires_at: expires,
    user: { ...user, app_metadata: {} },
  };
  await page.addInitScript(
    (data) => sessionStorage.setItem('sb-operations-fixture-auth-token', JSON.stringify(data)),
    session,
  );
  await page.routeWebSocket('wss://operations-fixture.supabase.co/**', () => {});
  // Deny any outbound HTTP other than this local preview and its mocked backend.
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:')) return route.continue();
    if (!url.startsWith(host + '/')) return route.abort();
    const name = url.split('/').at(-1);
    const args = route.request().method() === 'POST' ? route.request().postDataJSON() : {};
    const send = (json) => route.fulfill({ json });
    if (name === 'hb_snapshot_v2')
      return send({
        version: 1,
        currentUserId: user.id,
        onboarded: true,
        hostels: [{ id: 'a', name: 'Fixture hostel', active: true }],
        people: [{ ...user, admin: true, hostelId: 'a', room: '101', onboarded: true }],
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
      return send({ allowed: true, admin: true, userId: user.id, hostels: [] });
    if (name === 'hb_moderation_staff_v1')
      return send({ rows: [{ ...user, admin: true, hostels: null }], nextCursor: null });
    if (name === 'hb_membership_v1') {
      if (args.action === 'queue') return send([membershipRequest]);
      if (args.action === 'request') membership = 'pending';
      if (args.action === 'decide') {
        expect(args.payload.hostelId).toBe(membershipRequest.hostel_id);
        expect(args.payload.expectedUpdatedAt).toBe(membershipRequest.updated_at);
        membershipRequest.status = args.payload.status;
        return send({ status: membershipRequest.status });
      }
      return send({ status: membership });
    }
    if (name === 'hb_support_v1') {
      if (args.action === 'list') return send({ rows: [ticket] });
      if (args.action === 'metrics')
        return send({ open: 1, waiting: 0, escalated: 0, resolved: 0 });
      if (args.action === 'detail') return send({ ticket, messages, staff: true, admin: true });
      expect(args.payload.revision).toBe(ticket.revision);
      expect(args.payload.key).toMatch(/^[a-f0-9-]{36}$/);
      ticket.revision++;
      if (args.action === 'status') ticket.status = args.payload.status;
      if (args.action === 'assign') ticket.assigned_id = args.payload.assignee;
      messages.push({
        id: messages.length + 1,
        kind: args.action,
        body: args.payload.text,
        mine: true,
      });
      return send({ id: ticket.id, revision: ticket.revision });
    }
    return send(null);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('Profile', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Verify hostel membership' }).click();
  await expect(page.getByText('Your status: unverified', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Request verification' }).click();
  await expect(page.getByText('Your status: pending', { exact: true })).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Verification method or decision reason' })
    .fill('Checked the synthetic hostel register');
  await page.getByRole('button', { name: 'Mark verified', exact: true }).click();
  await expect.poll(() => membershipRequest.status).toBe('verified');
  await page.reload();
  await page.getByText('Profile', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Order support', exact: true }).click();
  await page.getByRole('button', { name: 'Order -order · open' }).click();
  await page.getByRole('button', { name: 'Assign to Fixture owner' }).click();
  await expect.poll(() => ticket.assigned_id).toBe(user.id);
  await expect(page.getByRole('button', { name: 'Assign to Fixture owner' })).toBeEnabled();
  await page
    .getByRole('textbox', { name: 'Response or reason' })
    .fill('We are reviewing your pickup');
  await page.getByRole('button', { name: 'Send response' }).click();
  await expect(page.getByText('We are reviewing your pickup', { exact: true })).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Response or reason' })
    .fill('Escalating to incident owner');
  await page.getByRole('button', { name: 'Mark escalated' }).click();
  await expect.poll(() => ticket.status).toBe('escalated');
  expect(errors).toEqual([]);
  console.log(
    'PASS local browser fixture: membership request, support list, assignment, response and escalation.',
  );
} finally {
  await browser.close();
  server.close();
}
