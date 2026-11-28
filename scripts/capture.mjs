import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.BASE ?? 'http://localhost:5178';

const run = async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message));

  await page.goto(`${BASE}/?reset=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.gate-card, .gate__notice.is-error', { timeout: 60_000 });
  await page.screenshot({ path: 'shots/01-gate.png' });

  if (await page.locator('.gate-card').count()) {
    await page.locator('.gate-card').first().click();
  } else {
    await page.getByRole('textbox', { name: 'Search airports' }).fill('KBOS');
    await page.locator('.gate-card[data-airport="KBOS"]').click();
  }
  await page.waitForSelector('.app', { timeout: 60_000 });
  await page.waitForSelector('.rack .strip, .bay__live-empty', { timeout: 60_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'shots/02-board.png' });

  if (await page.locator('.rack .strip').count()) {
    await page.locator('.rack .strip').first().click({ position: { x: 50, y: 28 } });
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'shots/03-selected.png' });
    await page.locator('.rack .strip').first().click({ button: 'right', position: { x: 55, y: 28 } });
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'shots/07-menu.png' });
    await page.keyboard.press('Escape');
  }

  await page.locator('.header-button', { hasText: 'VATSIM DATA' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/06-flightdata.png' });
  await page.locator('.panel__close').click();

  await page.locator('.facility-chip').click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'shots/09-facility-menu.png' });
  await page.keyboard.press('Escape');

  await page.locator('.header-button--icon').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/11-light.png' });
  await page.locator('.header-button--icon').first().click();

  await page.keyboard.press('?');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'shots/12-shortcuts.png' });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1080, height: 820 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/14-narrow.png' });

  console.log('screenshots written');
  await browser.close();
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
