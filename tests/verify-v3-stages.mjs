import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.E2E_URL || 'http://127.0.0.1:3000';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'tests/artifacts/v3');
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
  ],
});

const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !document.getElementById('loading'), { timeout: 60000 });
  await page.waitForTimeout(800);

  // 1. Restaurant entrance
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_01_entrance.png') });

  // 2. Main dining hall (travertine floor)
  await page.click('#enter');
  await page.waitForFunction(() => document.getElementById('location')?.textContent === 'DINING HALL', { timeout: 15000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_02_dining_hall.png') });

  // 3. Bar counter
  await page.click('nav button[data-zone="bar"]');
  await page.waitForFunction(() => document.getElementById('location')?.textContent === 'THE BAR', { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_03_bar_counter.png') });

  // 4. Wine bottle inspection
  await page.click('#inspectCellarBtn');
  await page.waitForSelector('#barPanel', { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_04_bottle_inspect.png') });

  // 5. Bar seating
  await page.click('button:has-text("Take a seat at the bar")');
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_05_bar_seating.png') });
  await page.click('#barStand');
  await page.waitForTimeout(800);

  // 6. Ocean terrace
  await page.click('nav button[data-zone="terrace"]');
  await page.waitForFunction(() => document.getElementById('location')?.textContent === 'OCEAN TERRACE', { timeout: 18000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_06_terrace.png') });

  // 7. Ocean-facing seating (Table 31 on Sunset Deck)
  await page.click('#mapToggle');
  await page.waitForSelector('#floorplan .table-marker', { timeout: 5000 });
  await page.locator('#floorplan .table-marker').nth(30).click(); // Table 31
  await page.waitForSelector('#panel', { timeout: 20000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_07_ocean_seated.png') });

  // 8. Daylight, Golden Hour, Evening environments
  await page.selectOption('#lighting', 'day');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_08_day.png') });

  await page.selectOption('#lighting', 'sunset');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_09_golden.png') });

  await page.selectOption('#lighting', 'night');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v3_10_evening.png') });

  console.log(JSON.stringify({ ok: true, errors }, null, 2));
  if (errors.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
