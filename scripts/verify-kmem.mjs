import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.BASE ?? 'http://localhost:5178';
const results = [];
const now = () => new Date().toISOString();

const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const flightPlan = (departure, arrival, route, options = {}) => ({
  flight_rules: options.rules ?? 'I',
  aircraft: options.aircraft ?? `${options.type ?? 'B763'}/H-SDE2E3FGHIJ2J3J4J5M1RWXY/LB1D1`,
  aircraft_faa: options.faa ?? `H/${options.type ?? 'B763'}/L`,
  aircraft_short: options.type ?? 'B763',
  departure,
  arrival,
  alternate: 'KBNA',
  cruise_tas: options.tas ?? '460',
  altitude: options.altitude ?? '34000',
  deptime: '1900',
  enroute_time: '0215',
  fuel_time: '0330',
  remarks: 'RMK/KMEM SOP TEST',
  route,
  revision_id: 1,
  assigned_transponder: '4211',
});

const pilot = (callsign, cid, lat, lon, plan) => ({
  cid,
  name: `Pilot ${callsign}`,
  callsign,
  server: 'USA-EAST',
  pilot_rating: 0,
  military_rating: 0,
  latitude: lat,
  longitude: lon,
  altitude: 341,
  groundspeed: 0,
  transponder: '4211',
  heading: 360,
  qnh_i_hg: 30.01,
  qnh_mb: 1016,
  flight_plan: plan,
  logon_time: now(),
  last_updated: now(),
});

const feed = {
  general: {
    version: 3,
    update_timestamp: now(),
    connected_clients: 10,
    unique_users: 10,
  },
  pilots: [
    // 1. Valid WEST RNAV SID (DUCKZ5 -> KDFW) => 36L (North) / 18R (South), NO alert
    pilot('FDX101', 3001, 35.044, -89.976, flightPlan('KMEM', 'KDFW', 'DUCKZ5 HELAR J101 LIT', { type: 'B763' })),
    // 2. Valid EAST RNAV SID (GOETZ7 -> KATL) => 36C (North) / 18C (South), NO alert
    pilot('FDX202', 3002, 35.043, -89.975, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB Q110 BNA', { type: 'MD11' })),
    // 3. M03 restricted night-window SID (GENEH7 -> KORD) => 36C (North) / 18C (South), M03 REQ outside 0200-0600 LCL
    pilot('FDX303', 3003, 35.045, -89.977, flightPlan('KMEM', 'KORD', 'GENEH7 NUYID J101', { type: 'B77L' })),
    // 4. ELVIS4.SONEI (always M03 + AOA 8000, filed 6000) => 36L (North) / 18R (South), M03 REQ + AOA 8000
    pilot('FDX404', 3004, 35.042, -89.978, flightPlan('KMEM', 'KMSY', 'ELVIS4.SONEI V9', { type: 'C208', tas: '175', altitude: '6000', faa: 'L/C208/G' })),
    // 5. Outdated SID (SELPH6 -> KORD) => 36C (North) / 18C (South), OLD SID
    pilot('DAL505', 3005, 35.041, -89.974, flightPlan('KMEM', 'KORD', 'SELPH6 OHULO DCT', { type: 'B738' })),
    // 6. IFR No SID (DCT BNA -> KATL) => 36C (North) / 18C (South), NO SID
    pilot('AAL606', 3006, 35.046, -89.979, flightPlan('KMEM', 'KATL', 'DCT BNA J42', { type: 'A320' })),
    // 7. Direction mismatch (DUCKZ5 westbound SID filed to KATL eastbound) => DIR ERR
    pilot('SWA707', 3007, 35.047, -89.975, flightPlan('KMEM', 'KATL', 'DUCKZ5 HELAR DCT ATL', { type: 'B737' })),
    // 8. Arrival on the ground at KMEM => no departure runway auto-assigned, no route alert
    pilot('UPS808', 3008, 35.040, -89.976, flightPlan('KSDF', 'KMEM', 'BLUZZ3 MEM', { type: 'B752' })),
    // 9. PROP (C208) filing RNAV SID (GOETZ7 -> KATL) => hard error PROP≠RNAV, RWY 36C/18C
    pilot('CFS909', 3009, 35.044, -89.973, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB V54', { type: 'C208', tas: '170', altitude: '9000', faa: 'L/C208/G', aircraft: 'C208/L-SDG/C' })),
    // 10. PROP (AT76) filing IFR No-SID (DCT BNA -> KATL) => valid for PROP (no NO SID alert), RWY 36C/18C
    pilot('FDX910', 3010, 35.043, -89.972, flightPlan('KMEM', 'KATL', 'DCT BNA J42', { type: 'AT76', tas: '250', altitude: '15000', faa: 'M/AT76/G', aircraft: 'AT76/M-SDGRY/S' })),
  ],
  controllers: [
    {
      cid: 9001,
      name: 'Memphis Clearance',
      callsign: 'MEM_DEL',
      frequency: '125.200',
      facility: 2,
      rating: 3,
      server: 'USA-EAST',
      visual_range: 20,
      text_atis: [],
      last_updated: now(),
      logon_time: now(),
    },
  ],
  atis: [],
};

const vatspy = `[Countries]
United States|K|
[Airports]
KMEM|Memphis Intl|35.042417|-89.976667|MEM|KZME|0
KDFW|Dallas Fort Worth Intl|32.896828|-97.037997|DFW|KZFW|0
KATL|Hartsfield Jackson Atlanta Intl|33.636719|-84.428067|ATL|KZTL|0
KORD|Chicago O Hare Intl|41.978603|-87.904842|ORD|KZAU|0
KMSY|Louis Armstrong New Orleans Intl|29.993389|-90.258028|MSY|KZHU|0
KSDF|Louisville Intl|38.174086|-85.736497|SDF|KZID|0
KBNA|Nashville Intl|36.124472|-86.678194|BNA|KZME|0
`;

let currentMetar = 'KMEM 291754Z 35010KT 10SM FEW050 18/06 A3001 RMK AO2';

const run = async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1520, height: 960 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.route('**/v3/vatsim-data.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(feed),
    }),
  );
  await page.route('**/vatspy-data-project/master/VATSpy.dat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: vatspy,
    }),
  );
  await page.route('**/api/v2/aip/airports/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        data: {
          icao: 'KMEM',
          iata: 'MEM',
          name: 'Memphis International Airport',
          altitude_m: 104,
          altitude_ft: 341,
          transition_alt: 18000,
          transition_level: 'FL180',
          city: 'Memphis',
          country: 'United States',
          division_id: 'USA',
          stations: [{ callsign: 'MEM_DEL', name: 'Memphis Clearance', frequency: '125.200', ctaf: false }],
        },
      }),
    }),
  );
  await page.route('https://metar.vatsim.net/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: currentMetar,
    }),
  );

  await page.goto(`${BASE}/?reset=1&airport=KMEM`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.kmem-bar');
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 10);

  const stripOf = (cs) => page.locator('.strip', { hasText: cs });
  const rwyOf = async (cs) => (await stripOf(cs).locator('.anno[data-anno="12"] .anno__value').innerText()).trim();
  const alertOf = async (cs) => {
    const loc = stripOf(cs).locator('.route-alert');
    return (await loc.count()) ? (await loc.innerText()).replace(/\s+/g, ' ').trim() : '';
  };

  // Lock M03 to CLOSED to deterministically test outside-0200-0600 behavior regardless of wall clock
  const m03Pill = page.locator('.kmem-bar__pill').first();
  if ((await m03Pill.innerText()).includes('0200-0600 OPEN')) {
    await m03Pill.click(); // -> open
    await m03Pill.click(); // -> closed
  }

  check('KMEM SOP control bar renders', await page.locator('.kmem-bar').isVisible());
  check('NORTH flow auto-detected from 35010KT METAR', (await page.locator('.kmem-bar__reason').innerText()).includes('NORTH'));

  check('FDX101 (DUCKZ5 WEST) auto-assigned RWY 36L', (await rwyOf('FDX101')) === '36L', await rwyOf('FDX101'));
  check('FDX101 valid route has no route alert', (await alertOf('FDX101')) === '', await alertOf('FDX101'));

  check('FDX202 (GOETZ7 EAST) auto-assigned RWY 36C', (await rwyOf('FDX202')) === '36C', await rwyOf('FDX202'));
  check('FDX202 valid route has no route alert', (await alertOf('FDX202')) === '', await alertOf('FDX202'));

  check('FDX303 (GENEH7 M03 restricted) auto-assigned RWY 36C', (await rwyOf('FDX303')) === '36C', await rwyOf('FDX303'));
  check('FDX303 shows M03 REQ alert to the right of route', (await alertOf('FDX303')).includes('M03 REQ'), await alertOf('FDX303'));

  check('FDX404 (ELVIS4.SONEI @ 6000ft) auto-assigned RWY 36L', (await rwyOf('FDX404')) === '36L', await rwyOf('FDX404'));
  check('FDX404 shows M03 REQ +1 (AOA 8000) alert', (await alertOf('FDX404')).includes('M03 REQ') && (await alertOf('FDX404')).includes('+1'), await alertOf('FDX404'));

  check('DAL505 (SELPH6 outdated) auto-assigned RWY 36C', (await rwyOf('DAL505')) === '36C', await rwyOf('DAL505'));
  check('DAL505 shows OLD SID alert', (await alertOf('DAL505')).includes('OLD SID'), await alertOf('DAL505'));

  check('AAL606 (No SID -> KATL East) auto-assigned RWY 36C', (await rwyOf('AAL606')) === '36C', await rwyOf('AAL606'));
  check('AAL606 shows NO SID alert', (await alertOf('AAL606')).includes('NO SID'), await alertOf('AAL606'));

  check('SWA707 (DUCKZ5 -> KATL) shows DIR ERR alert', (await alertOf('SWA707')).includes('DIR ERR'), await alertOf('SWA707'));

  check('UPS808 (arrival) has no auto departure runway or route alert', (await rwyOf('UPS808')) === '' && (await alertOf('UPS808')) === '');

  check('CFS909 (PROP C208 on RNAV GOETZ7) shows red error PROP≠RNAV', (await alertOf('CFS909')).includes('PROP≠RNAV') && (await stripOf('CFS909').locator('.route-alert--error').count()) === 1, await alertOf('CFS909'));
  check('CFS909 (PROP C208 EAST) still auto-assigned RWY 36C', (await rwyOf('CFS909')) === '36C', await rwyOf('CFS909'));
  check('FDX910 (PROP AT76 No-SID IFR) has NO route alert and auto-assigned RWY 36C', (await alertOf('FDX910')) === '' && (await rwyOf('FDX910')) === '36C', `${await alertOf('FDX910')} / ${await rwyOf('FDX910')}`);

  // Verify alert badge is positioned to the RIGHT of route text on the same row
  const alertGeometry = await stripOf('FDX303').evaluate((node) => {
    const rte = node.querySelector('.strip__meta--route dd')?.getBoundingClientRect();
    const badge = node.querySelector('.strip__meta--route .route-alert')?.getBoundingClientRect();
    return { rte, badge };
  });
  check(
    'route alert badge sits strictly to the right of RTE text on the same line',
    Boolean(
      alertGeometry.rte &&
        alertGeometry.badge &&
        alertGeometry.badge.left >= alertGeometry.rte.right - 2 &&
        Math.abs(alertGeometry.badge.top - alertGeometry.rte.top) < 12,
    ),
    JSON.stringify(alertGeometry),
  );

  await page.screenshot({ path: 'shots/31-kmem-north.png' });

  // Open route alert popover on FDX404 (ELVIS4.SONEI C208 @ 6000ft)
  await stripOf('FDX404').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const popText = await page.locator('.kmem-popover').innerText();
  check(
    'route alert popover displays M03 REQ, AOA 8000, SOP RWY 36L, HDG 315, INIT 3000 FT (PROP)',
    popText.includes('M03 REQ') &&
      popText.includes('AOA 8000') &&
      popText.includes('36L') &&
      popText.includes('315') &&
      popText.includes('3,000 FT') &&
      popText.includes('PROP'),
    popText.replace(/\s+/g, ' '),
  );
  await page.screenshot({ path: 'shots/32-kmem-popover.png' });
  await page.keyboard.press('Escape');

  // Open route alert popover on CFS909 (PROP C208 on RNAV GOETZ7)
  await stripOf('CFS909').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const propPopText = await page.locator('.kmem-popover').innerText();
  check(
    'PROP RNAV popover prohibits RNAV SID and recommends ELVIS4 / HDG 045 / 3,000 FT',
    propPopText.includes('PROP≠RNAV') &&
      propPopText.includes('禁止使用 RNAV') &&
      propPopText.includes('ELVIS4') &&
      propPopText.includes('045') &&
      propPopText.includes('3,000 FT'),
    propPopText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Switch M03 mode to OPEN (simulating 0200-0600 LCL or M03 approval)
  await m03Pill.click();
  if (!(await m03Pill.innerText()).includes('M03 APPROVED')) {
    await m03Pill.click();
  }
  check('M03 APPROVED clears M03 REQ on GENEH7 (FDX303)', (await alertOf('FDX303')) === '', await alertOf('FDX303'));
  check('M03 APPROVED STILL requires M03 on ELVIS4.SONEI (FDX404 per 2-1-3.a)', (await alertOf('FDX404')).includes('M03 REQ'), await alertOf('FDX404'));

  // Manually override FDX202 runway to 36R (high-volume East), then switch flow to SOUTH
  await stripOf('FDX202').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const pickerText = await page.locator('.rwy-picker').innerText();
  check('KMEM RunwayPicker shows SOP assignment hint', pickerText.includes('SOP ASSIGN') && pickerText.includes('RWY 36C'));
  await page.screenshot({ path: 'shots/33-kmem-rwy-picker.png' });
  await page.locator('.rwy-picker__btn', { hasText: '36R' }).click();
  check('manual override to 36R succeeds', (await rwyOf('FDX202')) === '36R');

  // Switch KMEM Flow to SOUTH (18R / 18C)
  await page.getByRole('button', { name: 'SOUTH (18R·18C)' }).click();
  await page.waitForFunction(() => {
    const strip = Array.from(document.querySelectorAll('.strip')).find((n) => n.textContent?.includes('FDX101'));
    return strip?.querySelector('.anno[data-anno="12"] .anno__value')?.textContent?.trim() === '18R';
  });
  check('SOUTH flow auto-updates WEST FDX101 to RWY 18R', (await rwyOf('FDX101')) === '18R', await rwyOf('FDX101'));
  check('SOUTH flow auto-updates EAST FDX303 to RWY 18C', (await rwyOf('FDX303')) === '18C', await rwyOf('FDX303'));
  check('SOUTH flow auto-updates SOUTH-WEST FDX404 to RWY 18R', (await rwyOf('FDX404')) === '18R', await rwyOf('FDX404'));
  check('SOUTH flow preserves manual override 36R on FDX202 (and marks mismatch)', (await rwyOf('FDX202')) === '36R' && (await stripOf('FDX202').locator('.anno--rwy-mismatch').count()) === 1);

  // Click RE-ASSIGN RWY to reset all strips to SOUTH SOP
  await page.getByRole('button', { name: 'RE-ASSIGN RWY' }).click();
  check('RE-ASSIGN RWY updates manually overridden FDX202 to 18C', (await rwyOf('FDX202')) === '18C', await rwyOf('FDX202'));

  // Test RTE ALERTS filter button
  await page.locator('.kmem-bar__pill.is-alert').click();
  const filteredCount = await page.locator('.rack .strip').count();
  check('RTE ALERTS filter shows only strips with route alerts (5 strips when M03 approved)', filteredCount === 5, String(filteredCount));
  await page.locator('.kmem-bar__pill.is-alert').click();

  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} KMEM checks passed`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
