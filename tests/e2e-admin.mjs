import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const BASE_URL = process.env.E2E_URL || 'http://127.0.0.1:3000';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be set.');
  process.exit(1);
}

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox'],
});

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  // 1. Unauthenticated /admin redirects to /admin/login
  await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/admin/login');
  assert.ok(page.url().includes('/admin/login'), 'Should redirect to /admin/login');

  // 2. Invalid credentials show error alert and stay on login page
  await page.fill('#admin-email', ADMIN_EMAIL);
  await page.fill('#admin-password', 'invalid-password-123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('[role="alert"]', { timeout: 5000 });

  // 3. Valid credentials sign in and load /admin Hospitality Console
  await page.fill('#admin-password', ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE_URL}/admin`, { timeout: 10000 });
  await page.waitForSelector('text=Live Service Overview', { timeout: 10000 });

  // 4. Switch across admin tabs (Reservations, Floor Plan, Notifications, Audit Logs)
  await page.click('button:has-text("Reservations")');
  await page.waitForSelector('text=Reservation Management', { timeout: 5000 });

  await page.click('button:has-text("Live Floor Plan")');
  await page.waitForSelector('text=36-Table Live Floor Plan', { timeout: 5000 });

  await page.click('button:has-text("Notifications")');
  await page.waitForSelector('text=Notification Outbox & Delivery', { timeout: 5000 });

  await page.click('button:has-text("Audit Logs")');
  await page.waitForSelector('text=ADMIN_LOGIN_SUCCESS', { timeout: 5000 });

  // 5. Sign Out revokes session and redirects to /admin/login
  await page.click('button:has-text("Sign Out")');
  await page.waitForURL('**/admin/login', { timeout: 10000 });

  // 6. Visiting /admin again stays on /admin/login
  await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/admin/login');

  console.log(JSON.stringify({ ok: true, adminAuthE2E: 'passed' }));
  await ctx.close();
} finally {
  await browser.close();
}
