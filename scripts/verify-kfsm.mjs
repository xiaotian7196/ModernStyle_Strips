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
  aircraft: options.aircraft ?? `${options.type ?? 'B738'}/M-SDE2E3FGHIJ2J3J4J5M1RWXY/LB1D1`,
  aircraft_faa: options.faa ?? `L/${options.type ?? 'B738'}/L`,
  aircraft_short: options.type ?? 'B738',
  departure,
  arrival,
  alternate: 'KLIT',
  cruise_tas: options.tas ?? '450',
  altitude: options.altitude ?? '34000',
  deptime: '1900',
  enroute_time: '0130',
  fuel_time: '0300',
  remarks: options.remarks ?? 'RMK/KFSM SOP TEST',
  route,
  revision_id: 1,
  assigned_transponder: '4512',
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
  altitude: 469,
  groundspeed: 0,
  transponder: '4512',
  heading: 260,
  qnh_i_hg: 30.04,
  qnh_mb: 1017,
  flight_plan: plan,
  logon_time: now(),
  last_updated: now(),
});

const feed = {
  general: {
    version: 3,
    update_timestamp: now(),
    connected_clients: 17,
    unique_users: 17,
  },
  pilots: [
    // 1. Valid IFR Jet without SID -> KDFW SW (~216°) @ FL340 EVEN => RWY 26, HDG 240 (240/255/270), Maintain 5,000, NO alert
    pilot('AAL101', 5001, 35.336, -94.366, flightPlan('KFSM', 'KDFW', 'DCT FSM V534 DFW', { type: 'B738', altitude: '34000' })),
    // 2. Valid IFR Jet without SID -> KORD NE (~029°) @ FL350 ODD => RWY 26, HDG 270 (240/255/270), Maintain 5,000, NO alert
    pilot('SWA202', 5002, 35.337, -94.365, flightPlan('KFSM', 'KORD', 'DCT TUL J24 STL', { type: 'B38M', altitude: '35000' })),
    // 3. Valid IFR PROP @ 3,000 ODD -> KLIT East (~105°) => Maintain 3,000 (SOP 2-1-2.b), NO alert
    pilot('N3000', 5003, 35.335, -94.367, flightPlan('KFSM', 'KLIT', 'DCT FSM V534 LIT', { type: 'C182', tas: '140', altitude: '3000', faa: 'L/C182/G', aircraft: 'C182/L-SDG/C' })),
    // 4. IFR below 3,000 MSL -> KTUL => LOW ALT red error (SOP 2-1-2.b coord required)
    pilot('N2500', 5004, 35.336, -94.368, flightPlan('KFSM', 'KTUL', 'DCT TUL', { type: 'C172', tas: '115', altitude: '2000', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 5. Block altitude below 5,000 starting below 3,000 (2000B4000) => SOP 2-1-2.c: assign 3,000, expect block 2,000 to 4,000, NO alert
    pilot('NBLK1', 5005, 35.335, -94.365, flightPlan('KFSM', 'KTUL', 'DCT TUL', { type: 'SR22', tas: '175', altitude: '2000B4000', faa: 'L/SR22/G', aircraft: 'SR22/L-SDG/C' })),
    // 6. Block altitude in remarks (BLOCK 3500-4500) => SOP 2-1-2.c: assign 3,500, expect block 3,500 to 4,500, NO alert
    pilot('NBLK2', 5006, 35.337, -94.367, flightPlan('KFSM', 'KLIT', 'DCT LIT', { type: 'BE36', tas: '165', altitude: '4000', remarks: 'RMK/REQ BLOCK 3500-4500', faa: 'L/BE36/G', aircraft: 'BE36/L-SDG/C' })),
    // 7. Foreign SID (KMEM DUCKZ5) => BAD SID red error
    pilot('FDX505', 5007, 35.338, -94.366, flightPlan('KFSM', 'KDFW', 'DUCKZ5 HELAR J101', { type: 'B763', altitude: '34000' })),
    // 8. Nearby KXNA SID (HIFIL9) => BAD SID red error
    pilot('SKW606', 5008, 35.334, -94.366, flightPlan('KFSM', 'KORD', 'HIFIL9 TUL', { type: 'CRJ7', altitude: '35000' })),
    // 9. Nearby KFYV 3-letter SID (RZC3) => BAD SID red error
    pilot('ENY607', 5009, 35.334, -94.365, flightPlan('KFSM', 'KDFW', 'RZC3 LIT', { type: 'E170', altitude: '34000' })),
    // 10. Wrong odd/even altitude (Eastbound to KMEM @ FL340 EVEN) => ODD/EVEN warn
    pilot('UAL707', 5010, 35.338, -94.365, flightPlan('KFSM', 'KMEM', 'DCT LIT MEM', { type: 'A320', altitude: '34000' })),
    // 11. Empty IFR route => NO RTE error
    pilot('DAL808', 5011, 35.338, -94.367, flightPlan('KFSM', 'KATL', '', { type: 'B738', altitude: '35000' })),
    // 12. VFR crossing FSM + FYV radar areas (to KXNA) => SOP 2-1-2.d vNAS VFR FP note, NO alert
    pilot('N172XNA', 5012, 35.335, -94.364, flightPlan('KFSM', 'KXNA', 'DCT XNA', { rules: 'V', type: 'C172', tas: '110', altitude: '3500', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 13. VFR pattern at KFSM (PROP) => PAT 1,500 FT, Class D / TRSA note, NO alert
    pilot('N172FSM', 5013, 35.336, -94.364, flightPlan('KFSM', 'KFSM', 'PATTERN', { rules: 'V', type: 'C172', tas: '105', altitude: '1500', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 14. VFR filing Class A altitude (18000 ft) => VFR FL180+ error (7110.65 / 91.135)
    pilot('N172CLS', 5014, 35.337, -94.364, flightPlan('KFSM', 'KDFW', 'DCT DFW', { rules: 'V', type: 'C172', tas: '110', altitude: '18000', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 15. Non-US destination (CYYZ) => keeps 4-letter ICAO CYYZ in clearance
    pilot('ACA915', 5015, 35.334, -94.367, flightPlan('KFSM', 'CYYZ', 'DCT SGF J24', { type: 'A220', altitude: '35000' })),
    // 16. Local IFR to interfering FSM satellite KJSV => NO alert + SOP 3-1-7.b note
    pilot('N7M5IFR', 5016, 35.335, -94.368, flightPlan('KFSM', 'KJSV', 'DCT JSV', { type: 'C208', tas: '170', altitude: '3000', faa: 'L/C208/G', aircraft: 'C208/L-SDG/C' })),
    // 17. Arrival at KFSM => RunwayPicker shows KFSM arrival info & opposite runway warning
    pilot('UPS917', 5017, 35.334, -94.368, flightPlan('KSDF', 'KFSM', 'DCT FSM', { type: 'B752' })),
  ],
  controllers: [
    {
      cid: 9201,
      name: 'Fort Smith Clearance',
      callsign: 'FSM_DEL',
      frequency: '133.850',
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
KFSM|Fort Smith Rgnl|35.336647|-94.366108|FSM|KZME|0
KDFW|Dallas Fort Worth Intl|32.896828|-97.037997|DFW|KZFW|0
KORD|Chicago O Hare Intl|41.978603|-87.904842|ORD|KZAU|0
KLIT|Bill and Hillary Clinton Natl|34.729444|-92.224250|LIT|KZME|0
KTUL|Tulsa Intl|36.198389|-95.888111|TUL|KZKC|0
KMEM|Memphis Intl|35.042417|-89.976667|MEM|KZME|0
KATL|Hartsfield Jackson Atlanta Intl|33.636719|-84.428067|ATL|KZTL|0
KXNA|Northwest Arkansas Natl|36.281581|-94.307767|XNA|KZME|0
KJSV|Sallisaw Muni|35.438250|-94.802917|JSV|KZME|0
KSDF|Louisville Intl|38.174086|-85.736497|SDF|KZID|0
CYYZ|Toronto Pearson Intl|43.677223|-79.630556|YYZ|CZYZ|0
`;

const calmMetar = 'KFSM 291754Z 00000KT 10SM FEW050 20/08 A3004 RMK AO2';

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
          icao: 'KFSM',
          iata: 'FSM',
          name: 'Fort Smith Regional Airport',
          altitude_m: 143,
          altitude_ft: 469,
          transition_alt: 18000,
          transition_level: 'FL180',
          city: 'Fort Smith',
          country: 'United States',
          division_id: 'USA',
          stations: [{ callsign: 'FSM_DEL', name: 'Fort Smith Clearance', frequency: '133.850', ctaf: false }],
        },
      }),
    }),
  );
  await page.route('https://metar.vatsim.net/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: calmMetar,
    }),
  );

  await page.goto(`${BASE}/?reset=1&airport=KFSM`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.kmem-bar');
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 17);

  const stripOf = (cs) => page.locator('.strip', { hasText: cs });
  const rwyOf = async (cs) => (await stripOf(cs).locator('.anno[data-anno="12"] .anno__value').innerText()).trim();
  const alertOf = async (cs) => {
    const loc = stripOf(cs).locator('.route-alert');
    return (await loc.count()) ? (await loc.innerText()).replace(/\s+/g, ' ').trim() : '';
  };

  check(
    'KFSM SOP control bar renders with 26/08/ONLY 20/ONLY 02 buttons and no M03 pill',
    (await page.locator('.kmem-bar__label').innerText()).includes('KFSM SOP FLOW') &&
      (await page.locator('.kmem-bar').innerText()).includes('WEST (26)') &&
      (await page.locator('.kmem-bar').innerText()).includes('ONLY 20') &&
      (await page.locator('.kmem-bar').innerText()).includes('ONLY 02') &&
      !(await page.locator('.kmem-bar').innerText()).includes('M03'),
  );
  check(
    'Calm wind METAR defaults KFSM to WEST (RWY 26)',
    (await page.locator('.kmem-bar__reason').innerText()).includes('RWY 26') &&
      (await page.locator('.kmem-bar__reason').innerText()).includes('DEP 26'),
    await page.locator('.kmem-bar__reason').innerText(),
  );

  check('AAL101 (IFR Jet without SID) auto-assigned RWY 26, NO alert', (await rwyOf('AAL101')) === '26' && (await alertOf('AAL101')) === '', `${await rwyOf('AAL101')} / ${await alertOf('AAL101')}`);
  check('SWA202 (IFR Jet NE) auto-assigned RWY 26, NO alert', (await rwyOf('SWA202')) === '26' && (await alertOf('SWA202')) === '');
  check('N3000 (IFR PROP @ 3,000) is VALID per SOP 2-1-2.b (NO alert)', (await alertOf('N3000')) === '', await alertOf('N3000'));
  check('N2500 (IFR @ 2,000 < 3,000) flags red error LOW ALT (SOP 2-1-2.b)', (await alertOf('N2500')).includes('LOW ALT') && (await stripOf('N2500').locator('.route-alert--error').count()) === 1, await alertOf('N2500'));
  check('NBLK1 (Block 2000B4000) is VALID per SOP 2-1-2.c (NO alert)', (await alertOf('NBLK1')) === '', await alertOf('NBLK1'));
  check('NBLK2 (Remarks BLOCK 3500-4500) is VALID per SOP 2-1-2.c (NO alert)', (await alertOf('NBLK2')) === '', await alertOf('NBLK2'));
  check('FDX505 (foreign SID DUCKZ5) flags red error BAD SID', (await alertOf('FDX505')).includes('BAD SID') && (await stripOf('FDX505').locator('.route-alert--error').count()) === 1, await alertOf('FDX505'));
  check('SKW606 (KXNA SID HIFIL9) flags red error BAD SID', (await alertOf('SKW606')).includes('BAD SID'), await alertOf('SKW606'));
  check('ENY607 (KFYV 3-letter SID RZC3) flags red error BAD SID', (await alertOf('ENY607')).includes('BAD SID'), await alertOf('ENY607'));
  check('UAL707 (Eastbound to KMEM @ FL340 EVEN) flags ODD/EVEN warn', (await alertOf('UAL707')).includes('ODD/EVEN'), await alertOf('UAL707'));
  check('DAL808 (empty IFR route) flags NO RTE error', (await alertOf('DAL808')).includes('NO RTE'), await alertOf('DAL808'));
  check('N172XNA (VFR to KXNA in FYV area) has NO alert', (await alertOf('N172XNA')) === '', await alertOf('N172XNA'));
  check('N172FSM (VFR pattern at KFSM) has NO alert', (await alertOf('N172FSM')) === '', await alertOf('N172FSM'));
  check('N172CLS (VFR @ 18000 Class A) flags VFR FL180+ error', (await alertOf('N172CLS')).includes('VFR FL180+'), await alertOf('N172CLS'));
  check('ACA915 (non-US CYYZ) has NO alert', (await alertOf('ACA915')) === '', await alertOf('ACA915'));
  check('N7M5IFR (local IFR to KJSV) has NO alert', (await alertOf('N7M5IFR')) === '', await alertOf('N7M5IFR'));
  check('UPS917 (arrival) has no auto departure runway or route alert', (await rwyOf('UPS917')) === '' && (await alertOf('UPS917')) === '');

  // Check AAL101 OK popover (US airport name, HDG 240 (240/255/270), Maintain 5,000, LC 118.300, FSM_S_APP 120.900, Rolling Report)
  await stripOf('AAL101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const aalPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'AAL101 (SW to KDFW, RWY 26) shows US name, radar vectors FSM, HDG 240 (240/255/270), Maintain 5,000, LC 118.300, FSM_S_APP 120.900, Rolling Report',
    aalPop.includes('KFSM SOP CLEARANCE') &&
      aalPop.includes('cleared to Dallas Fort Worth Intl, radar vectors FSM, then as filed') &&
      aalPop.includes('Fly heading 240') &&
      aalPop.includes('Maintain 5,000, expect FL340 10 min after dep') &&
      aalPop.includes('240 (240/255/270)') &&
      aalPop.includes('LC 118.300') &&
      aalPop.includes('FSM_S_APP 120.900') &&
      aalPop.includes('Rolling Report'),
    aalPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check SWA202 (NE to KORD, RWY 26) => picks 270 from 240/255/270
  await stripOf('SWA202').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const swaPop = await page.locator('.kmem-popover--ok').innerText();
  check('SWA202 (NE to KORD, RWY 26) picks corridor heading 270 (240/255/270)', swaPop.includes('270 (240/255/270)'), swaPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Check N3000 (@ 3,000) => Maintain 3,000 without expect
  await stripOf('N3000').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const n3000Pop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N3000 (@ 3,000) clears Maintain 3,000 without expect',
    n3000Pop.includes('Maintain 3,000.') && !n3000Pop.includes('expect') && n3000Pop.includes('3,000 FT'),
    n3000Pop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check N2500 (< 3,000) => LOW ALT + COORD <3,000
  await stripOf('N2500').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const lowPop = await page.locator('.kmem-popover').innerText();
  check(
    'N2500 (< 3,000) popover cites SOP 2-1-2.b and floors initial altitude at 3,000 (COORD <3,000)',
    lowPop.includes('LOW ALT') && lowPop.includes('2-1-2.b') && lowPop.includes('3,000 FT (COORD <3,000)'),
    lowPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check NBLK1 (2000B4000) => SOP 2-1-2.c assigns 3,000 then expect block 2,000 to 4,000
  await stripOf('NBLK1').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const blk1Pop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'NBLK1 (2000B4000) assigns 3,000 and expects block 2,000 to 4,000 (SOP 2-1-2.c)',
    blk1Pop.includes('Maintain 3,000, expect block 2,000 to 4,000 10 min after dep') &&
      blk1Pop.includes('3,000 FT (BLK 2,000–4,000)'),
    blk1Pop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check NBLK2 (BLOCK 3500-4500 in remarks) => SOP 2-1-2.c assigns 3,500 then expect block 3,500 to 4,500
  await stripOf('NBLK2').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const blk2Pop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'NBLK2 (RMK BLOCK 3500-4500) assigns 3,500 and expects block 3,500 to 4,500',
    blk2Pop.includes('Maintain 3,500, expect block 3,500 to 4,500 10 min after dep') &&
      blk2Pop.includes('3,500 FT (BLK 3,500–4,500)'),
    blk2Pop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check FDX505 (DUCKZ5 bad SID) => amend out DUCKZ5 in clearance
  await stripOf('FDX505').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const badSidPop = await page.locator('.kmem-popover').innerText();
  check('FDX505 (DUCKZ5) clearance amends out DUCKZ5 to HELAR', badSidPop.includes('radar vectors HELAR (amend out DUCKZ5)'), badSidPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Check N172XNA (VFR FSM + FYV) => SOP 2-1-2.d vNAS entry + FYV 126.600
  await stripOf('N172XNA').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const xnaPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172XNA (VFR to KXNA) displays SOP 2-1-2.d vNAS entry note and FYV 126.600',
    xnaPop.includes('2-1-2.d') && xnaPop.includes('vNAS') && xnaPop.includes('FYV 126.600'),
    xnaPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check N172FSM (VFR pattern) => PAT 1,500 FT & Class D / TRSA
  await stripOf('N172FSM').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const patPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172FSM (VFR pattern) shows PAT 1,500 FT and CLASS D SFC–3000 · TRSA SFC–7000',
    patPop.includes('PAT 1,500 FT') && patPop.includes('CLASS D SFC–3000 · TRSA SFC–7000'),
    patPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check N172CLS (VFR FL180+) => cites 7110.65 / 91.135 (not KMEM SOP 4-1-2.a)
  await stripOf('N172CLS').locator('.route-alert').click();
  await page.waitForSelector('.kmem-popover');
  const clsAPop = await page.locator('.kmem-popover').innerText();
  check('N172CLS cites 7110.65 / 91.135 instead of non-existent SOP 4-1-2.a', clsAPop.includes('7110.65 / 91.135') && !clsAPop.includes('4-1-2.a'), clsAPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Check ACA915 (non-US CYYZ) keeps 4-letter ICAO
  await stripOf('ACA915').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const intlPop = await page.locator('.kmem-popover--ok').innerText();
  check('ACA915 (non-US CYYZ) keeps 4-letter ICAO CYYZ in clearance', intlPop.includes('cleared to CYYZ'), intlPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Check N7M5IFR (local IFR to KJSV) => SOP 3-1-7.b approach interference note
  await stripOf('N7M5IFR').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const jsvPop = await page.locator('.kmem-popover--ok').innerText();
  check('N7M5IFR (local IFR to KJSV) shows SOP 3-1-7.b JSV/7M5/RKR note', jsvPop.includes('3-1-7.b') && jsvPop.includes('JSV/7M5/RKR'), jsvPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Manually assign RWY 20 to AAL101 while RWY 26 is active -> SOP 2-1-4.a row 5: use RWY 26 heading or coordinate
  await stripOf('AAL101').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  await page.locator('.rwy-picker__btn', { hasText: '20' }).click();
  await stripOf('AAL101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const cross20Pop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'Manual RWY 20 on AAL101 during WEST (26) flow enforces RWY 26 corridor heading or coord (SOP 2-1-4.a)',
    cross20Pop.includes('240 (240/255/270)') && cross20Pop.includes('2/20 (8/26 ACTIVE): USE RWY 26 HDG OR COORD'),
    cross20Pop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Switch KFSM Flow to EAST (08)
  await page.getByRole('button', { name: 'EAST (08)' }).click();
  await page.waitForFunction(() => {
    const strip = Array.from(document.querySelectorAll('.strip')).find((n) => n.textContent?.includes('SWA202'));
    return strip?.querySelector('.anno[data-anno="12"] .anno__value')?.textContent?.trim() === '08';
  });
  check('EAST (08) flow auto-updates SWA202 to RWY 08', (await rwyOf('SWA202')) === '08', await rwyOf('SWA202'));
  await stripOf('SWA202').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const eastSwaPop = await page.locator('.kmem-popover--ok').innerText();
  check('EAST (08) SWA202 (NE to KORD) resolves corridor heading 060 (060/075/090)', eastSwaPop.includes('060 (060/075/090)'), eastSwaPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  await stripOf('N3000').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const eastLitPop = await page.locator('.kmem-popover--ok').innerText();
  check('EAST (08) N3000 (SE to KLIT) resolves corridor heading 090 (060/075/090)', eastLitPop.includes('090 (060/075/090)'), eastLitPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Switch KFSM Flow to ONLY 20 and RE-ASSIGN RWY
  await page.getByRole('button', { name: 'ONLY 20' }).click();
  await page.getByRole('button', { name: 'RE-ASSIGN RWY' }).click();
  await page.waitForFunction(() => {
    const strip = Array.from(document.querySelectorAll('.strip')).find((n) => n.textContent?.includes('AAL101'));
    return strip?.querySelector('.anno[data-anno="12"] .anno__value')?.textContent?.trim() === '20';
  });
  check('ONLY 20 + RE-ASSIGN RWY assigns RWY 20 to AAL101', (await rwyOf('AAL101')) === '20', await rwyOf('AAL101'));
  await stripOf('AAL101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const only20Pop = await page.locator('.kmem-popover--ok').innerText();
  check('ONLY 20 AAL101 (SW to KDFW) resolves corridor heading 210 (170/190/210)', only20Pop.includes('210 (170/190/210)'), only20Pop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Switch KFSM Flow to ONLY 02 (per SOP 2-1-4.a table, ONLY 2 also uses 170, 190, 210)
  await page.getByRole('button', { name: 'ONLY 02' }).click();
  await page.waitForFunction(() => {
    const strip = Array.from(document.querySelectorAll('.strip')).find((n) => n.textContent?.includes('N3000'));
    return strip?.querySelector('.anno[data-anno="12"] .anno__value')?.textContent?.trim() === '02';
  });
  await stripOf('N3000').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const only02Pop = await page.locator('.kmem-popover--ok').innerText();
  check('ONLY 02 N3000 (SE to KLIT) resolves corridor heading 170 (170/190/210) per SOP 2-1-4.a', only02Pop.includes('170 (170/190/210)'), only02Pop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Test ATIS flow detection ignoring closed runway NOTAM ("RWY 8/26 CLSD. LANDING AND DEPARTING RUNWAY 20.")
  feed.atis.push({
    cid: 9202,
    name: 'Fort Smith ATIS',
    callsign: 'KFSM_ATIS',
    frequency: '126.300',
    facility: 4,
    rating: 3,
    server: 'USA-EAST',
    visual_range: 20,
    atis_code: 'F',
    text_atis: ['FSM ATIS INFO F 1754Z. 19012KT 10SM CLR. RWY 8/26 CLSD. LANDING AND DEPARTING RUNWAY 20.'],
    last_updated: now(),
    logon_time: now(),
  });
  feed.general.update_timestamp = new Date(Date.now() + 1000).toISOString();
  await page.getByRole('button', { name: 'AUTO' }).click();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => document.querySelector('.kmem-bar__reason')?.textContent?.includes('ATIS ONLY RWY 20'));
  check(
    'AUTO ATIS detects ONLY RWY 20 without being fooled by RWY 8/26 CLSD',
    (await page.locator('.kmem-bar__reason').innerText()).includes('ATIS ONLY RWY 20') && (await rwyOf('SWA202')) === '20',
    await page.locator('.kmem-bar__reason').innerText(),
  );

  // Verify KFSM arrival RunwayPicker & opposite runway warning
  await page.getByRole('button', { name: 'WEST (26)' }).click();
  await stripOf('UPS917').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const arrPicker = await page.locator('.rwy-picker').innerText();
  check(
    'KFSM arrival RunwayPicker shows WEST (26) ILS I-FSM and SOP 3-1-7 note',
    arrPicker.includes('KFSM WEST (26) ARRIVAL') && arrPicker.includes('ILS I-FSM') && arrPicker.includes('3-1-7'),
    arrPicker.replace(/\s+/g, ' '),
  );
  await page.locator('.rwy-picker__btn', { hasText: '08' }).click();
  check('Assigning opposite RWY 08 to arrival during WEST (26) flow flags warning on Box 12', (await stripOf('UPS917').locator('.anno--rwy-mismatch').count()) === 1);

  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} KFSM checks passed`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
