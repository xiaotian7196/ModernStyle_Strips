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
    // 1. Valid WEST RNAV SID + ZFW LOA (DUCKZ5 -> KDFW via LIT BRDJE5, FL340 EVEN) => 36L (North) / 18R (South), NO alert
    pilot('FDX101', 3001, 35.044, -89.976, flightPlan('KMEM', 'KDFW', 'DUCKZ5 HELAR LIT BRDJE5', { type: 'B763', altitude: '34000' })),
    // 2. Valid EAST RNAV SID + ZTL LOA (GOETZ7 -> KATL via GLAVN2, FL330 ODD AOB FL330) => 36C (North) / 18C (South), NO alert
    pilot('FDX202', 3002, 35.043, -89.975, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB GLAVN2', { type: 'MD11', altitude: '33000' })),
    // 3. M03 restricted night-window SID (GENEH7 -> KORD, FL350 ODD) => 36C (North) / 18C (South), M03 REQ outside 0200-0600 LCL
    pilot('FDX303', 3003, 35.045, -89.977, flightPlan('KMEM', 'KORD', 'GENEH7 NUYID J101', { type: 'B77L', altitude: '35000' })),
    // 4. ELVIS4.SONEI (always M03 + AOA 8000, filed 6000) => 36L (North) / 18C (South per MEM Dep Ref!), M03 REQ + AOA 8000
    pilot('FDX404', 3004, 35.042, -89.978, flightPlan('KMEM', 'KMSY', 'ELVIS4.SONEI V9', { type: 'C208', tas: '175', altitude: '6000', faa: 'L/C208/G' })),
    // 5. Outdated SID (SELPH6 -> KORD, FL350 ODD) => 36C (North) / 18C (South), OLD SID
    pilot('DAL505', 3005, 35.041, -89.974, flightPlan('KMEM', 'KORD', 'SELPH6 OHULO DCT', { type: 'B738', altitude: '35000' })),
    // 6. IFR No SID (DCT BNA -> KCLT, FL350 ODD) => 36C (North) / 18C (South), NO SID
    pilot('AAL606', 3006, 35.046, -89.979, flightPlan('KMEM', 'KCLT', 'DCT BNA J42', { type: 'A320', altitude: '35000' })),
    // 7. Direction mismatch (DUCKZ5 westbound SID filed to KCLT eastbound, FL350 ODD) => DIR ERR
    pilot('SWA707', 3007, 35.047, -89.975, flightPlan('KMEM', 'KCLT', 'DUCKZ5 HELAR DCT CLT', { type: 'B737', altitude: '35000' })),
    // 8. Arrival on the ground at KMEM (B752 = CWT E -> CRDA RWY 27 authorized)
    pilot('UPS808', 3008, 35.040, -89.976, flightPlan('KSDF', 'KMEM', 'BLUZZ4 MEM', { type: 'B752' })),
    // 9. PROP (C208) filing RNAV SID (GOETZ7 -> KATL, 9000 ODD) => hard error PROP≠RNAV, RWY 36C/18C
    pilot('CFS909', 3009, 35.044, -89.973, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB V54', { type: 'C208', tas: '170', altitude: '9000', faa: 'L/C208/G', aircraft: 'C208/L-SDG/C' })),
    // 10. PROP (AT76) filing IFR No-SID (DCT BNA -> KATL, 15000 ODD) => red error PROP→ELVIS (PROP must use ELVIS4), RWY 36C/18C
    pilot('FDX910', 3010, 35.043, -89.972, flightPlan('KMEM', 'KATL', 'DCT BNA J42', { type: 'AT76', tas: '250', altitude: '15000', faa: 'M/AT76/G', aircraft: 'AT76/M-SDGRY/S' })),
    // 11. Wrong odd/even altitude (GOETZ7 -> KATL GLAVN2 Eastbound @ FL320 EVEN) => ODD/EVEN warn
    pilot('FDX911', 3011, 35.045, -89.971, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB GLAVN2', { type: 'B763', altitude: '32000' })),
    // 12. Mismatched SID transition (DUCKZ5 with GOETZ7's DIYAB transition -> KDFW @ FL340) => BAD TRANS error
    pilot('FDX912', 3012, 35.046, -89.971, flightPlan('KMEM', 'KDFW', 'DUCKZ5 DIYAB LIT BRDJE5', { type: 'B763', altitude: '34000' })),
    // 13. VFR filing Class A altitude (18000 ft -> KDFW) => VFR FL180+ error
    pilot('N172MEM', 3013, 35.041, -89.971, flightPlan('KMEM', 'KDFW', 'DCT LIT', { rules: 'V', type: 'C172', tas: '115', altitude: '18000', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 14. Heavy arrival (B763) at KMEM => NOT authorized for CRDA RWY 27 in SOUTH flow
    pilot('FDX914', 3014, 35.040, -89.972, flightPlan('KSDF', 'KMEM', 'BLUZZ4 MEM', { type: 'B763' })),
    // 15. Valid PROP (AT76) filing ELVIS4.ETWOO -> KATL @ 15000 ODD => NO alert, RWY 36C/18C, HDG 045, INIT 3000, PAT 1300
    pilot('FDX915', 3015, 35.042, -89.970, flightPlan('KMEM', 'KATL', 'ELVIS4.ETWOO J42', { type: 'AT76', tas: '250', altitude: '15000', faa: 'M/AT76/G', aircraft: 'AT76/M-SDGRY/S' })),
    // 16. VFR PROP pattern work at KMEM => NO alert, PAT 1,300 FT
    pilot('N172PAT', 3016, 35.041, -89.970, flightPlan('KMEM', 'KMEM', 'PATTERN', { rules: 'V', type: 'C172', tas: '105', altitude: '1300', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 17. International destination (CYYZ, non-US) => clearance keeps 4-letter ICAO CYYZ
    pilot('FDX916', 3017, 35.044, -89.970, flightPlan('KMEM', 'CYYZ', 'CRSON7 HUMMS J29', { type: 'B763', altitude: '35000' })),
    // 18. ZTL LOA violation (KMEM -> KATL missing GLAVN STAR + filed FL350 > FL330) => LOA RTE + LOA ALT
    pilot('DAL917', 3018, 35.043, -89.969, flightPlan('KMEM', 'KATL', 'GOETZ7 DIYAB CHPPR1', { type: 'B738', altitude: '35000' })),
    // 19. ZKC LOA + ZME Ref Card SW EVEN (KMEM -> KSTL via BOOSH3 @ FL290 ODD > FL280) => ODD/EVEN + LOA ALT
    pilot('UAL918', 3019, 35.044, -89.969, flightPlan('KMEM', 'KSTL', 'JTEEE5 ODATE BOOSH3', { type: 'A320', altitude: '29000' })),
    // 20. OLEMS6 + ZHU LOA compliant (KMEM -> KMSY via TRSSH2 @ FL280 EVEN) => 36L (North) / 18C (South, GADEC!), M03 night-window
    pilot('AAL919', 3020, 35.045, -89.969, flightPlan('KMEM', 'KMSY', 'OLEMS6 LEYIK TRSSH2', { type: 'B738', altitude: '28000' })),
    // 21. ZID LOA violation (KMEM -> KCVG missing TERGE for TERGE.SARGO#) => LOA RTE error
    pilot('SWA920', 3021, 35.046, -89.969, flightPlan('KMEM', 'KCVG', 'CRSON7 HUMMS DAAVE SARGO5', { type: 'B737', altitude: '31000' })),
    // 22. ZTL LOA ATL satellite violation (KMEM -> KPDK using BOKRT instead of BUKHD North of J52) => LOA RTE error
    pilot('FDX921', 3022, 35.047, -89.969, flightPlan('KMEM', 'KPDK', 'GOETZ7 DIYAB BOKRT3', { type: 'B752', altitude: '35000' })),
    // 23. ZFW LOA corridor mismatch + AUTMN6 HURTN check (MLU paired with BRDJE5 instead of WHINY/BEREE) => LOA RTE error
    pilot('FDX922', 3023, 35.048, -89.969, flightPlan('KMEM', 'KDFW', 'AUTMN6 LUVEC MLU BRDJE5', { type: 'B763', altitude: '34000' })),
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
KPDK|DeKalb Peachtree|33.875611|-84.301972|PDK|KZTL|0
KCLT|Charlotte Douglas Intl|35.214000|-80.943139|CLT|KZTL|0
KORD|Chicago O Hare Intl|41.978603|-87.904842|ORD|KZAU|0
KMSY|Louis Armstrong New Orleans Intl|29.993389|-90.258028|MSY|KZHU|0
KSDF|Louisville Intl|38.174086|-85.736497|SDF|KZID|0
KCVG|Cincinnati Northern Kentucky Intl|39.048836|-84.667822|CVG|KZID|0
KSTL|St Louis Lambert Intl|38.748697|-90.370029|STL|KZKC|0
KBNA|Nashville Intl|36.124472|-86.678194|BNA|KZME|0
CYYZ|Toronto Pearson Intl|43.677223|-79.630556|YYZ|CZYZ|0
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
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 23);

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
  check('FDX910 (PROP AT76 No-SID IFR) shows red error PROP→ELVIS and auto-assigned RWY 36C', (await alertOf('FDX910')).includes('PROP→ELVIS') && (await stripOf('FDX910').locator('.route-alert--error').count()) === 1 && (await rwyOf('FDX910')) === '36C', `${await alertOf('FDX910')} / ${await rwyOf('FDX910')}`);
  check('FDX915 (PROP AT76 on ELVIS4.ETWOO) has NO route alert and auto-assigned RWY 36C', (await alertOf('FDX915')) === '' && (await rwyOf('FDX915')) === '36C', `${await alertOf('FDX915')} / ${await rwyOf('FDX915')}`);
  check('N172PAT (VFR PROP pattern at KMEM) has NO route alert', (await alertOf('N172PAT')) === '', await alertOf('N172PAT'));

  await stripOf('FDX915').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const propOkText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'FDX915 (PROP ELVIS4.ETWOO) OK popover shows ELVIS4, HDG 045, 3,000 FT and PAT 1,300',
    propOkText.includes('ELVIS4 departure, ETWOO transition') &&
      propOkText.includes('045') &&
      propOkText.includes('3,000 FT') &&
      propOkText.includes('PAT 1,300'),
    propOkText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  await stripOf('N172PAT').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const vfrPatText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172PAT (VFR PROP pattern) OK popover shows PAT 1,300 FT and pattern altitude 1,300',
    vfrPatText.includes('PAT 1,300 FT') && vfrPatText.includes('pattern altitude 1,300'),
    vfrPatText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  check('FDX911 (Eastbound GOETZ7 @ FL340 EVEN) shows ODD/EVEN warn', (await alertOf('FDX911')).includes('ODD/EVEN'), await alertOf('FDX911'));
  check('FDX912 (DUCKZ5 + DIYAB mismatched trans) shows BAD TRANS error', (await alertOf('FDX912')).includes('BAD TRANS') && (await stripOf('FDX912').locator('.route-alert--error').count()) === 1, await alertOf('FDX912'));
  check('N172MEM (VFR @ 18000ft Class A) shows VFR FL180+ error', (await alertOf('N172MEM')).includes('VFR FL180+'), await alertOf('N172MEM'));

  // Open valid strip green ✓ popover on FDX101 to verify US destination uses airport name, LC1 freq, RNAV to BEEAL (DCA 330) & ZFW LOA
  await stripOf('FDX101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const okPopText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'FDX101 valid OK popover shows US airport name, LC1 128.425, RNAV to BEEAL (DCA 330), 5,000 FT, ZFW LOA',
    okPopText.includes('cleared to Dallas Fort Worth Intl') &&
      !okPopText.includes('cleared to KDFW') &&
      okPopText.includes('DUCKZ5') &&
      okPopText.includes('LC1 128.425') &&
      okPopText.includes('RNAV to BEEAL (DCA 330)') &&
      okPopText.includes('5,000 FT') &&
      okPopText.includes('ZFW LOA'),
    okPopText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify new ZME External LOA & SW EVEN checks
  check('DAL917 (KMEM->KATL wrong CHPPR1 @ FL350) shows LOA RTE +1 (LOA ALT)', (await alertOf('DAL917')).includes('LOA RTE') && (await alertOf('DAL917')).includes('+1'), await alertOf('DAL917'));
  check('UAL918 (KMEM->KSTL BOOSH3 @ FL290) flags ODD/EVEN + LOA ALT (SW EVEN & AOB FL280)', (await alertOf('UAL918')).includes('ODD/EVEN') && (await alertOf('UAL918')).includes('+1'), await alertOf('UAL918'));
  check('SWA920 (KMEM->KCVG missing TERGE) shows LOA RTE error', (await alertOf('SWA920')).includes('LOA RTE'), await alertOf('SWA920'));
  check('FDX921 (KMEM->KPDK BOKRT instead of BUKHD North of J52) shows LOA RTE error', (await alertOf('FDX921')).includes('LOA RTE'), await alertOf('FDX921'));
  check('FDX922 (AUTMN6 + MLU paired with BRDJE5) shows M03 REQ +1 (LOA RTE) when M03 locked', (await alertOf('FDX922')).includes('M03 REQ') && (await alertOf('FDX922')).includes('+1'), await alertOf('FDX922'));
  check('AAL919 (OLEMS6 -> KMSY) auto-assigned RWY 36L in NORTH flow', (await rwyOf('AAL919')) === '36L', await rwyOf('AAL919'));

  // Verify non-US destination (CYYZ) keeps 4-letter ICAO code in clearance
  await stripOf('FDX916').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const intlPopText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'FDX916 (non-US CYYZ) OK popover keeps 4-letter ICAO CYYZ in clearance',
    intlPopText.includes('cleared to CYYZ'),
    intlPopText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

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
  check('M03 APPROVED leaves ZFW LOA RTE error on FDX922 (MLU + BRDJE5)', (await alertOf('FDX922')).includes('LOA RTE'), await alertOf('FDX922'));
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
  check('SOUTH flow auto-updates ELVIS4.SONEI (FDX404) to RWY 18C per MEM Dep Ref', (await rwyOf('FDX404')) === '18C', await rwyOf('FDX404'));
  check('SOUTH flow auto-updates OLEMS6 (AAL919) to RWY 18C per MEM Dep Ref', (await rwyOf('AAL919')) === '18C', await rwyOf('AAL919'));
  check('SOUTH flow auto-updates AUTMN6 (FDX922) to RWY 18R per MEM Dep Ref', (await rwyOf('FDX922')) === '18R', await rwyOf('FDX922'));
  check('SOUTH flow preserves manual override 36R on FDX202 (and marks mismatch)', (await rwyOf('FDX202')) === '36R' && (await stripOf('FDX202').locator('.anno--rwy-mismatch').count()) === 1);

  // Click RE-ASSIGN RWY to reset all strips to SOUTH SOP
  await page.getByRole('button', { name: 'RE-ASSIGN RWY' }).click();
  check('RE-ASSIGN RWY updates manually overridden FDX202 to 18C', (await rwyOf('FDX202')) === '18C', await rwyOf('FDX202'));

  // Verify SOUTH EAST RIBZZ heading resolves to RNAV to RIBZZ (DCA 165) on 18C & LC2 119.700 & ZTL LOA
  await stripOf('FDX202').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const southPopText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'SOUTH flow FDX202 (RWY 18C) resolves RNAV to RIBZZ (DCA 165), LC2 119.700, ZTL LOA GLAVN',
    southPopText.includes('RNAV to RIBZZ (DCA 165)') &&
      southPopText.includes('LC2 119.700') &&
      southPopText.includes('ZTL LOA: GLAVN STAR'),
    southPopText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify SOUTH OLEMS6 (AAL919, M03 approved -> OK) resolves RNAV to GADEC on 18C, EMIIT on 18R, and RWY HDG on 27
  await stripOf('AAL919').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const olems18cText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'SOUTH OLEMS6 (RWY 18C) resolves RNAV to GADEC (DCA 180) and ZHU LOA TRSSH',
    olems18cText.includes('RNAV to GADEC (DCA 180)') && olems18cText.includes('ZHU LOA: TRSSH STAR'),
    olems18cText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  await stripOf('AAL919').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  await page.locator('.rwy-picker__btn', { hasText: '18R' }).click();
  await stripOf('AAL919').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const olems18rText = await page.locator('.kmem-popover--ok').innerText();
  check(
    'SOUTH OLEMS6 manually set to RWY 18R switches initial fix to RNAV to EMIIT (DCA 180)',
    olems18rText.includes('RNAV to EMIIT (DCA 180)'),
    olems18rText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  await stripOf('AAL919').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  await page.locator('.rwy-picker__btn', { hasText: '27' }).click();
  await stripOf('AAL919').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const olems27Text = await page.locator('.kmem-popover--ok').innerText();
  check(
    'Manual RWY 27 on OLEMS6 resolves RWY HDG per ZME Ref Card / MEM Dep Ref',
    olems27Text.includes('RWY HDG') && olems27Text.includes('RWY 9/27'),
    olems27Text.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify AUTMN6 (FDX922) on RWY 18R resolves RNAV to HURTN (DCA 180)
  await stripOf('FDX922').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const autmn18rText = await page.locator('.kmem-popover').innerText();
  check(
    'SOUTH AUTMN6 (RWY 18R) resolves RNAV to HURTN (DCA 180)',
    autmn18rText.includes('RNAV to HURTN (DCA 180)'),
    autmn18rText.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify SOUTH flow CRDA RWY 27 restriction on Heavy arrival FDX914 (B763) vs B752 (UPS808)
  await stripOf('FDX914').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const heavyPickerText = await page.locator('.rwy-picker').innerText();
  check('SOUTH Heavy arrival (B763) RunwayPicker warns NO RWY 27 (HEAVY)', heavyPickerText.includes('NO RWY 27'));
  await page.locator('.rwy-picker__btn', { hasText: '27' }).click();
  check('Assigning RWY 27 to Heavy arrival in SOUTH flow flags Box 12 mismatch', (await stripOf('FDX914').locator('.anno--rwy-mismatch').count()) === 1);

  await stripOf('UPS808').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const b757PickerText = await page.locator('.rwy-picker').innerText();
  check('SOUTH B752 (CWT E) arrival RunwayPicker shows RWY 27 OK (E–I)', b757PickerText.includes('RWY 27 OK'));
  await page.locator('.rwy-picker__btn', { hasText: '27' }).click();
  check('Assigning RWY 27 to B752 (CWT E) arrival in SOUTH flow has NO mismatch', (await stripOf('UPS808').locator('.anno--rwy-mismatch').count()) === 0);

  // Test RTE ALERTS filter button (9 original + 5 new LOA alerts = 14 when M03 approved; AAL919 is clear when M03 approved)
  await page.locator('.kmem-bar__pill.is-alert').click();
  const filteredCount = await page.locator('.rack .strip').count();
  check('RTE ALERTS filter shows only strips with route alerts (14 strips when M03 approved)', filteredCount === 14, String(filteredCount));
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
