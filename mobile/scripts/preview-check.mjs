import { chromium, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
const root = path.resolve('dist');
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, `.${url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)}`);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const mime = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(10000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await mkdir('artifacts', { recursive: true });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill('Test student');
  await page.getByRole('button', { name: 'Enter the demo', exact: true }).click();
  const chips = page.getByRole('button', { name: /^Classic salted chips,/ }).first();
  await chips.waitFor();
  await page.screenshot({ path: 'artifacts/explore-phone.png', fullPage: true });
  await chips.click();
  await page.getByRole('button', { name: 'Add to bag', exact: true }).click();
  await page.getByRole('button', { name: 'View bag (1)', exact: true }).click();
  await page.getByRole('button', { name: 'Request order', exact: true }).click();
  await expect(page.getByText('Waiting for seller', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Please keep this ready.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  async function switchAccount(name) {
    await page.reload();
    await page.getByText('Profile', { exact: true }).last().click();
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByText('Profile', { exact: true }).last().click();
  }
  async function openOrder(selling, historical = false) {
    await page.getByText('Orders', { exact: true }).last().click();
    await page.getByRole('button', { name: selling ? 'Selling' : 'Buying', exact: true }).click();
    if (historical) await page.getByRole('button', { name: 'All orders', exact: true }).click();
    await page.getByText('1 × Classic salted chips', { exact: true }).click();
  }
  await switchAccount('Aarav');
  await openOrder(true);
  await expect(page.getByText('Please keep this ready.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Accept full order', exact: true }).click();
  await expect(page.getByText('Ready for pickup', { exact: true }).last()).toBeVisible();
  await page.screenshot({ path: 'artifacts/accepted-order.png', fullPage: true });
  await page.getByRole('button', { name: 'Record pickup & payment', exact: true }).click();
  await page.getByRole('button', { name: 'Payment received · complete order', exact: true }).click();
  await expect(page.getByText('Picked up', { exact: true }).last()).toBeVisible();
  await switchAccount('Test student');
  await openOrder(false, true);
  await page.getByRole('button', { name: '5 stars', exact: true }).click();
  await page.getByRole('textbox', { name: 'Written review (optional)', exact: true }).fill('Quick pickup!');
  await page.getByRole('button', { name: 'Submit review', exact: true }).click();
  await expect(page.getByText('Quick pickup!', { exact: true })).toBeVisible();
  await expect(page.getByText('5/5', { exact: true })).toBeVisible();
  await switchAccount('Team admin (admin)');
  await page.getByRole('button', { name: 'Open team admin', exact: true }).click();
  await page.getByRole('button', { name: 'Add a hostel', exact: true }).click();
  const nameField = page.getByRole('textbox', { name: 'Official hostel name', exact: true });
  const codeField = page.getByRole('textbox', { name: 'Verified hostel code', exact: true });
  const hostelCard = (name) => page.getByText(name, { exact: true }).locator('..').filter({
    has: page.getByRole('button', { name: 'Edit hostel', exact: true }),
  });
  await nameField.fill('Pilot hostel');
  await codeField.fill('KP-PILOT');
  await page.getByRole('button', { name: 'Stage hostel', exact: true }).click();
  await expect(hostelCard('Pilot hostel')).toContainText('Staged');
  await hostelCard('Pilot hostel').getByRole('button', { name: 'Edit hostel' }).click();
  await nameField.fill('Pilot East');
  await page.getByRole('button', { name: 'Save hostel details' }).click();
  await hostelCard('Pilot East').getByRole('button', { name: 'Activate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm activation' }).click();
  await expect(hostelCard('Pilot East')).toContainText('Active');
  await hostelCard('Demo hostel A').getByRole('button', { name: 'Edit hostel' }).click();
  await codeField.fill('DEMO-A');
  await page.getByRole('button', { name: 'Save hostel details' }).click();
  await hostelCard('Demo hostel A').getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deactivation' }).click();
  await expect(hostelCard('Demo hostel A')).toContainText('Inactive');
  await switchAccount('Aarav');
  await page.getByText('Sell', { exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'List a food item' })).toBeDisabled();
  for (const edit of await page.getByRole('button', { name: 'Edit', exact: true }).all()) {
    await expect(edit).toBeDisabled();
  }
  await switchAccount('Test student');
  await page.getByText('Explore', { exact: true }).last().click();
  await expect(page.getByText('Marketplace paused', { exact: true })).toBeVisible();
  await openOrder(false, true);
  await expect(page.getByText('Picked up', { exact: true }).last()).toBeVisible();
  await switchAccount('Team admin (admin)');
  await page.getByRole('button', { name: 'Open team admin', exact: true }).click();
  await hostelCard('Demo hostel A').getByRole('button', { name: 'Activate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm activation' }).click();
  await expect(hostelCard('Demo hostel A')).toContainText('Active');
  await page.getByRole('button', { name: 'Suspend', exact: true }).nth(1).click();
  await expect(page.getByText('Selling suspended · buying allowed', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'artifacts/admin-phone.png', fullPage: true });
  await switchAccount('Test student');
  await page.getByText('Explore', { exact: true }).last().click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'artifacts/explore-dark.png', fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.screenshot({ path: 'artifacts/explore-small.png', fullPage: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: 'artifacts/explore-wide.png', fullPage: true });
  expect(errors).toEqual([]);
  console.log('PASS: onboarding, purchase and review, hostel staging/editing/activation/deactivation, order history during a pause, seller suspension, and responsive preview.');
} catch (error) {
  console.log(await page.locator('body').innerText());
  await page.screenshot({ path: 'artifacts/failure.png', fullPage: true });
  throw error;
} finally { await browser.close(); server.close(); }
