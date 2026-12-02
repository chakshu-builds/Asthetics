import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_URL || 'http://127.0.0.1:3000';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

// 1. Verify SEO endpoints & HTML metadata
const [robotsRes, sitemapRes, ogRes, homeHtmlRes, loginHtmlRes, manageHtmlRes] = await Promise.all([
  fetch(`${BASE}/robots.txt`),
  fetch(`${BASE}/sitemap.xml`),
  fetch(`${BASE}/opengraph-image`),
  fetch(`${BASE}/`),
  fetch(`${BASE}/admin/login`),
  fetch(`${BASE}/reservations/manage`),
]);

assert.equal(robotsRes.status, 200);
const robotsText = await robotsRes.text();
assert.ok(robotsText.includes('Disallow: /admin'), 'robots.txt should disallow /admin');
assert.ok(robotsText.includes('Disallow: /reservations/manage'), 'robots.txt should disallow /reservations/manage');

assert.equal(sitemapRes.status, 200);
const sitemapText = await sitemapRes.text();
assert.ok(sitemapText.includes('/reserve'), 'sitemap.xml should include /reserve');

assert.equal(ogRes.status, 200);
assert.ok((ogRes.headers.get('content-type') || '').includes('image/png'));

const homeHtml = await homeHtmlRes.text();
assert.ok(homeHtml.includes('application/ld+json'), 'Home should include JSON-LD');
assert.ok(homeHtml.includes('og:title'), 'Home should include Open Graph title');
assert.ok(homeHtml.includes('rel="canonical"'), 'Home should include canonical link');

const loginHtml = await loginHtmlRes.text();
assert.ok(loginHtml.includes('noindex'), '/admin/login should have noindex');

const manageHtml = await manageHtmlRes.text();
assert.ok(manageHtml.includes('noindex'), '/reservations/manage should have noindex');

const runBrowserChecks = async (browserName, executablePath) => {
  const b = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11', '--no-sandbox'],
  });
  try {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // A. Home page + axe-core WCAG 2.2 AA
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
    await page.waitForTimeout(400);

    const homeAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    // B. Focus trap & Escape restoration on Floor Plan drawer
    await page.focus('#mapToggle');
    await page.click('#mapToggle');
    await page.waitForSelector('#map');
    await page.waitForFunction(
      () => Boolean(document.getElementById('map')?.contains(document.activeElement)),
      null,
      { timeout: 3000 },
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('map'));
    const focusRestored = await page.evaluate(() => document.activeElement?.id === 'mapToggle');
    assert.ok(focusRestored, `${browserName}: Focus should restore to #mapToggle on Escape`);

    // C. Non-WebGL /reserve page + axe-core + booking + cancellation
    await page.goto(`${BASE}/reserve`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.reserve-table-btn:not(:disabled)');
    const reserveAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    if (browserName === 'Chrome') {
      await page.screenshot({ path: path.resolve('tests/artifacts/reserve_accessible.png') });
      await page.fill('#a11y-first', 'A11y');
      await page.fill('#a11y-last', 'Tester');
      await page.fill('#a11y-email', 'a11y@test-sec.asthetics.local');
      await page.click('.reserve-btn-primary');
      await page.waitForSelector('.reserve-confirm:has-text("RESERVATION CONFIRMED")', { timeout: 10000 });
      await page.click('.reserve-confirm button:has-text("Cancel reservation")');
      await page.waitForSelector('.reserve-confirm:has-text("RESERVATION CANCELLED")', { timeout: 10000 });
    }

    // D. Admin login & dashboard axe-core
    await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
    const loginAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    let adminAxeViolations = [];
    if (browserName === 'Chrome') {
      await page.fill('#admin-email', 'e2e-admin@test-sec.asthetics.local');
      await page.fill('#admin-password', 'Asthetics#E2EAdmin!2026');
      await page.click('button[type="submit"]');
      await page.waitForURL(`${BASE}/admin`, { timeout: 10000 });
      await page.waitForSelector('text=Live Service Overview', { timeout: 10000 });
      await page.waitForTimeout(500);
      const adminAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      adminAxeViolations = adminAxe.violations;
    }

    await ctx.close();
    return {
      browser: browserName,
      homeViolations: homeAxe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      reserveViolations: reserveAxe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      loginViolations: loginAxe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      adminViolations: adminAxeViolations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
    };
  } finally {
    await b.close();
  }
};

const reports = [];
reports.push(await runBrowserChecks('Chrome', CHROME_PATH));
if (fs.existsSync(EDGE_PATH)) {
  reports.push(await runBrowserChecks('Edge', EDGE_PATH));
}

console.log(JSON.stringify({ seo: 'passed', reports }, null, 2));
