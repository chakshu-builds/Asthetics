import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.E2E_URL || 'http://127.0.0.1:3000';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'tests/artifacts');
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

async function measureFps(page, durationMs = 2000) {
  return page.evaluate((ms) => {
    return new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      function tick() {
        frames++;
        const elapsed = performance.now() - start;
        if (elapsed >= ms) {
          resolve(Math.round(((frames * 1000) / elapsed) * 10) / 10);
        } else {
          requestAnimationFrame(tick);
        }
      }
      requestAnimationFrame(tick);
    });
  }, durationMs);
}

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

const results = { desktop: {}, mobile: {}, errors: [], failedRequests: [] };

try {
  // ---------------- DESKTOP 1440x900 ----------------
  const desktopCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await desktopCtx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') results.errors.push(`desktop console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => results.errors.push(`desktop pageerror: ${err.message}`));
  page.on('requestfailed', (req) =>
    results.failedRequests.push(`desktop ${req.url()} (${req.failure()?.errorText})`),
  );

  const t0 = Date.now();
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !document.getElementById('loading'), { timeout: 60000 });
  const loadMs = Date.now() - t0;

  const glInfo = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!gl) return { ok: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      ok: true,
      width: canvas.width,
      height: canvas.height,
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext
        ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER),
    };
  });

  await page.waitForTimeout(500);
  const arrivalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  const fpsHighArrival = await measureFps(page, 2000);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_arrival_sunset.png') });

  // Step inside -> Dining Hall
  await page.click('#enter');
  await page.waitForFunction(
    () => document.getElementById('location')?.textContent === 'DINING HALL',
    { timeout: 15000 },
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_hall.png') });

  // Drag to look on canvas center
  await page.mouse.move(720, 450);
  await page.mouse.down();
  await page.mouse.move(860, 420, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);

  // WASD movement
  await page.keyboard.down('w');
  await page.waitForTimeout(350);
  await page.keyboard.up('w');

  // Click-to-walk on unobstructed center floor
  await page.mouse.click(720, 560);
  await page.waitForTimeout(450);

  // Navigate to all four dining areas
  const visitedZones = [];
  for (const [zoneKey, expectedLabel] of [
    ['bar', 'THE BAR'],
    ['terrace', 'OCEAN TERRACE'],
    ['sunset', 'SUNSET DECK'],
    ['hall', 'DINING HALL'],
  ]) {
    await page.click(`nav button[data-zone="${zoneKey}"]`);
    await page.waitForFunction(
      (label) => document.getElementById('location')?.textContent === label,
      expectedLabel,
      { timeout: 20000 },
    );
    await page.waitForTimeout(500);
    visitedZones.push(expectedLabel);
    if (zoneKey === 'bar' || zoneKey === 'sunset') {
      await page.screenshot({ path: path.join(ARTIFACTS_DIR, `desktop_${zoneKey}.png`) });
    }
  }

  // Return to entrance (BrandMark) & test Guided Tour + Stop Tour cancellation
  await page.click('header .brand');
  await page.waitForFunction(
    () => Boolean(document.getElementById('hero')) &&
      document.getElementById('location')?.textContent === 'ARRIVAL',
    { timeout: 20000 },
  );
  await page.click('#tour');
  await page.waitForSelector('#stopTour', { timeout: 5000 });
  await page.waitForTimeout(1200);
  await page.click('#stopTour');
  await page.waitForFunction(() => !document.getElementById('stopTour'), { timeout: 5000 });

  // Open Floor Plan -> verify 36 tables -> select Table 05
  await page.click('#mapToggle');
  await page.waitForSelector('#floorplan .table-marker', { timeout: 5000 });
  const mapTableCount = await page.locator('#floorplan .table-marker').count();
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_floorplan.png') });

  await page.locator('#floorplan .table-marker').nth(4).click(); // Table 05
  await page.waitForSelector('#panel', { timeout: 20000 });
  await page.waitForTimeout(450);
  const tableTitle = await page.locator('#table').textContent();
  const seatCount = await page.locator('#seats button').count();
  const hasGuestNameField = (await page.locator('#guestName').count()) > 0;

  // Set custom date/time/party size & submit live reservation, then cancel to restore form
  await page.selectOption('#guests', '4');
  await page.fill('#time', '20:30');
  const continueBtn = page.locator('#continue-details');
  if (await continueBtn.isVisible()) {
    await continueBtn.click();
  }
  await page.fill('#firstName', 'E2E');
  await page.fill('#lastName', 'Verifier');
  await page.fill('#email', 'e2e@test-phase2.asthetics.local');
  await page.click('#book button[type="submit"]');
  await page.waitForSelector('#result', { timeout: 15000 });
  const previewText1 = await page.locator('#result').textContent();

  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_seated_t05.png') });

  // Cancel the E2E test booking and return to form so Seat 02 switch & preserved inputs can be checked
  const cancelBtn = page.locator('#result button:has-text("Cancel reservation")');
  if ((await cancelBtn.count()) > 0) {
    await cancelBtn.click();
    await page.waitForSelector('#result:has-text("Cancelled")', { timeout: 10000 });
  }
  await page.click('#result button:has-text("Book another")');
  await page.waitForSelector('#book', { timeout: 5000 });

  // Switch to Seat 02 and verify walk + seated update + preserved reservation inputs
  await page.locator('#seats button').nth(1).click();
  await page.waitForFunction(
    () => document.getElementById('seatLabel')?.textContent === 'Seat 02',
    { timeout: 15000 },
  );
  const preservedGuests = await page.locator('#guests').inputValue();
  const preservedTime = await page.locator('#time').inputValue();

  // Test Lighting modes (Daylight, After dark, Golden hour)
  await page.selectOption('#lighting', 'day');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_daylight.png') });

  await page.selectOption('#lighting', 'night');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_night.png') });

  await page.selectOption('#lighting', 'sunset');
  await page.waitForTimeout(400);

  // Stand up via Escape
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('panel'), { timeout: 10000 });

  // Measure FPS in High vs Low quality in Dining Hall
  await page.click('nav button[data-zone="hall"]');
  await page.waitForFunction(
    () => document.getElementById('location')?.textContent === 'DINING HALL',
    { timeout: 15000 },
  );
  await page.waitForTimeout(400);
  const fpsHighHall = await measureFps(page, 2000);

  await page.click('#help');
  await page.waitForSelector('#helpBox', { timeout: 5000 });
  await page.click('#quality');
  await page.waitForFunction(
    () => document.getElementById('quality')?.getAttribute('aria-pressed') === 'false',
    { timeout: 5000 },
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('helpBox'), { timeout: 5000 });
  await page.waitForTimeout(750);
  const fpsLowHall = await measureFps(page, 2000);
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'desktop_hall_low.png') });

  // Restore High quality & test Help panel
  await page.click('#help');
  await page.waitForSelector('#helpBox', { timeout: 5000 });
  await page.click('#quality');
  await page.waitForFunction(
    () => document.getElementById('quality')?.getAttribute('aria-pressed') === 'true',
    { timeout: 5000 },
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('helpBox'), { timeout: 5000 });

  results.desktop = {
    loadMs,
    glInfo,
    arrivalOverflow,
    fpsHighArrival,
    fpsHighHall,
    fpsLowHall,
    visitedZones,
    mapTableCount,
    tableTitle,
    seatCount,
    hasGuestNameField,
    previewText1,
    preservedGuests,
    preservedTime,
  };
  await desktopCtx.close();

  // ---------------- MOBILE 390x844 ----------------
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const mPage = await mobileCtx.newPage();
  mPage.on('console', (msg) => {
    if (msg.type() === 'error') results.errors.push(`mobile console.error: ${msg.text()}`);
  });
  mPage.on('pageerror', (err) => results.errors.push(`mobile pageerror: ${err.message}`));
  mPage.on('requestfailed', (req) =>
    results.failedRequests.push(`mobile ${req.url()} (${req.failure()?.errorText})`),
  );

  await mPage.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await mPage.waitForFunction(() => !document.getElementById('loading'), { timeout: 60000 });
  await mPage.waitForTimeout(750);

  const mobileArrivalOverflow = await mPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  await mPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'mobile_arrival.png') });

  await mPage.click('#enter');
  await mPage.waitForFunction(
    () => document.getElementById('location')?.textContent === 'DINING HALL',
    { timeout: 15000 },
  );
  const joystickVisible = await mPage.locator('#joystick').isVisible();

  await mPage.click('#mapToggle');
  await mPage.waitForSelector('#map', { timeout: 5000 });
  await mPage.waitForTimeout(350);
  const mobileMapOverflow = await mPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  const mapBounds = await mPage.locator('#map').boundingBox();
  await mPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'mobile_floorplan.png') });

  // Pick Ocean Sunset table 31
  await mPage.locator('#floorplan .table-marker').nth(30).click();
  await mPage.waitForSelector('#panel', { timeout: 25000 });
  await mPage.waitForTimeout(350);
  const mobilePanelBounds = await mPage.locator('#panel').boundingBox();
  await mPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'mobile_seated.png') });

  // Narrow 320x640 overflow check
  await mPage.setViewportSize({ width: 320, height: 640 });
  await mPage.waitForTimeout(300);
  const narrowOverflow = await mPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );

  results.mobile = {
    mobileArrivalOverflow,
    joystickVisible,
    mobileMapOverflow,
    mapBounds,
    mobilePanelBounds,
    narrowOverflow,
  };
  await mobileCtx.close();
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
if (results.errors.length || results.failedRequests.length) {
  process.exitCode = 1;
}
