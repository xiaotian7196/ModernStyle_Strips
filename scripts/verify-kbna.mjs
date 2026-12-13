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
  alternate: 'KMEM',
  cruise_tas: options.tas ?? '450',
  altitude: options.altitude ?? '34000',
  deptime: '1900',
  enroute_time: '0150',
  fuel_time: '0310',
  remarks: 'RMK/KBNA SOP TEST',
  route,
  revision_id: 1,
  assigned_transponder: '4312',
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
  altitude: 599,
  groundspeed: 0,
  transponder: '4312',
  heading: 200,
  qnh_i_hg: 30.02,
  qnh_mb: 1017,
  flight_plan: plan,
  logon_time: now(),
  last_updated: now(),
});

const feed = {
  general: {
    version: 3,
    update_timestamp: now(),
    connected_clients: 14,
    unique_users: 14,
  },
  pilots: [
    // 1. Valid DRW RNAV SID >= 15,000 + ZFW LOA (PARDN5 HODJS LIT BRDJE5 -> KDFW @ FL340 EVEN) => 20R (South) / 02L (North), CLIMB VIA SID, NO alert
    pilot('SWA101', 4001, 36.124, -86.678, flightPlan('KBNA', 'KDFW', 'PARDN5 HODJS LIT BRDJE5', { type: 'B738', altitude: '34000' })),
    // 2. Valid DRE RNAV SID < 15,000 + ZTL LOA (CHADM5 MUNNY CHPPR1 -> KATL @ 11000 ODD) => 20C (South) / 02R (North), CVS EXCEPT 4,000, NO alert
    pilot('DAL202', 4002, 36.125, -86.677, flightPlan('KBNA', 'KATL', 'CHADM5 MUNNY CHPPR1', { type: 'A320', altitude: '11000' })),
    // 3. Valid DRE FLAME5 (FLAME5 GENDE -> KMCO @ FL350 ODD) => 20C (South), DIXII / DTA 200 + DRE POINT OUT REQ
    pilot('SWA303', 4003, 36.126, -86.678, flightPlan('KBNA', 'KMCO', 'FLAME5 GENDE Q110', { type: 'B38M', altitude: '35000' })),
    // 4. Outdated SID (GDOGG3 -> KORD @ FL340 EVEN) => OLD SID warn (GDOGG4), DRW 20R / 02L
    pilot('UAL404', 4004, 36.123, -86.679, flightPlan('KBNA', 'KORD', 'GDOGG3 FAPER DCT', { type: 'B739', altitude: '34000' })),
    // 5. Mismatched transition (CHADM5 TPEEE -> KATL @ FL330) => BAD TRANS error
    pilot('AAL505', 4005, 36.124, -86.676, flightPlan('KBNA', 'KATL', 'CHADM5 TPEEE CHPPR1', { type: 'A321', altitude: '33000' })),
    // 6. Foreign SID (DUCKZ5 from KMEM filed at KBNA -> KDFW @ FL340) => BAD SID error
    pilot('FDX606', 4006, 36.125, -86.679, flightPlan('KBNA', 'KDFW', 'DUCKZ5 HELAR LIT BRDJE5', { type: 'B763', altitude: '34000' })),
    // 7. Jet IFR No-SID (DCT CLT -> KCLT @ FL350) => NO SID warn, Maintain 4,000
    pilot('JBU707', 4007, 36.122, -86.678, flightPlan('KBNA', 'KCLT', 'DCT CLT', { type: 'A320', altitude: '35000' })),
    // 8. PROP filing RNAV SID (CHADM5 -> KATL @ 9000) => red error PROP≠RNAV
    pilot('CFS808', 4008, 36.124, -86.675, flightPlan('KBNA', 'KATL', 'CHADM5 MUNNY', { type: 'C208', tas: '170', altitude: '9000', faa: 'L/C208/G', aircraft: 'C208/L-SDG/C' })),
    // 9. PROP filing No-SID IFR (DCT VXV -> KATL @ 9000 ODD) => VALID for KBNA PROP (2-1-2.c: maintain 4,000, NO alert!)
    pilot('FDX809', 4009, 36.123, -86.675, flightPlan('KBNA', 'KATL', 'DCT VXV V54', { type: 'AT76', tas: '240', altitude: '9000', faa: 'M/AT76/G', aircraft: 'AT76/M-SDGRY/S' })),
    // 10. Wrong odd/even altitude (CHADM5 -> KATL CHPPR1 East @ FL320 EVEN) => ODD/EVEN warn
    pilot('DAL910', 4010, 36.126, -86.676, flightPlan('KBNA', 'KATL', 'CHADM5 MUNNY CHPPR1', { type: 'B738', altitude: '32000' })),
    // 11. VFR to KJWN below 3,000 ft => SOP 2-1-2.d tower frequency, NO alert
    pilot('N172JWN', 4011, 36.122, -86.676, flightPlan('KBNA', 'KJWN', 'DCT JWN', { rules: 'V', type: 'C172', tas: '110', altitude: '2500', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 12. VFR pattern at KBNA (C172 PROP) => PAT 1,600 FT
    pilot('N172BNA', 4012, 36.122, -86.677, flightPlan('KBNA', 'KBNA', 'PATTERN', { rules: 'V', type: 'C172', tas: '105', altitude: '1600', faa: 'L/C172/G', aircraft: 'C172/L-SDG/C' })),
    // 13. International destination (CYYZ, non-US) => keeps 4-letter ICAO CYYZ in clearance
    pilot('ACA913', 4013, 36.125, -86.675, flightPlan('KBNA', 'CYYZ', 'KRSTA4 OLSIE J29', { type: 'A220', altitude: '35000' })),
    // 14. Arrival at KBNA => arrival info in RunwayPicker, RWY 13/31 coord warning
    pilot('UPS914', 4014, 36.121, -86.678, flightPlan('KSDF', 'KBNA', 'CHSNE3 BNA', { type: 'B752' })),
    // 15. ZTL LOA violation from KBNA (GLAVN instead of CHPPR + FL350 > FL330) => LOA RTE + LOA ALT
    pilot('DAL915', 4015, 36.124, -86.674, flightPlan('KBNA', 'KATL', 'CHADM5 MUNNY GLAVN2', { type: 'B738', altitude: '35000' })),
    // 16. ZID LOA compliant (KBNA -> KIND via HAGAL GIIBS4 @ FL330) => NO alert
    pilot('SWA916', 4016, 36.125, -86.674, flightPlan('KBNA', 'KIND', 'KRSTA4 OLSIE HAGAL GIIBS4', { type: 'B738', altitude: '33000' })),
    // 17. ZID LOA violation (KBNA -> KSDF missing MBELL# + FL310 > FL290) => LOA RTE + LOA ALT
    pilot('UAL917', 4017, 36.126, -86.674, flightPlan('KBNA', 'KSDF', 'KRSTA4 OLSIE DCT SDF', { type: 'A319', altitude: '31000' })),
    // 18. ZTL LOA violation (KBNA -> KCHA missing GQO) => LOA RTE
    pilot('AAL918', 4018, 36.123, -86.674, flightPlan('KBNA', 'KCHA', 'TIPPN5 DENST DCT CHA', { type: 'E175', altitude: '11000' })),
    // 19. NASHV7 + ZID LOA compliant (PROP -> KLEX via UNCKL @ 11000) => NO alert, Fly heading + Maintain 4,000
    pilot('N172NSH', 4019, 36.122, -86.674, flightPlan('KBNA', 'KLEX', 'NASHV7 UNCKL', { type: 'BE20', tas: '250', altitude: '11000', faa: 'L/BE20/G', aircraft: 'BE20/L-SDG/C' })),
  ],
  controllers: [
    {
      cid: 9101,
      name: 'Nashville Clearance',
      callsign: 'BNA_DEL',
      frequency: '126.050',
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
KBNA|Nashville Intl|36.124472|-86.678194|BNA|KZME|0
KDFW|Dallas Fort Worth Intl|32.896828|-97.037997|DFW|KZFW|0
KATL|Hartsfield Jackson Atlanta Intl|33.636719|-84.428067|ATL|KZTL|0
KCLT|Charlotte Douglas Intl|35.214000|-80.943139|CLT|KZTL|0
KCHA|Chattanooga Lovell Field|35.035278|-85.203806|CHA|KZTL|0
KMCO|Orlando Intl|28.429394|-81.308994|MCO|KZJX|0
KORD|Chicago O Hare Intl|41.978603|-87.904842|ORD|KZAU|0
KJWN|John C Tune|36.182400|-86.886700|JWN|KZME|0
KSDF|Louisville Intl|38.174086|-85.736497|SDF|KZID|0
KIND|Indianapolis Intl|39.717331|-86.294383|IND|KZID|0
KLEX|Blue Grass|38.036500|-84.605889|LEX|KZID|0
CYYZ|Toronto Pearson Intl|43.677223|-79.630556|YYZ|CZYZ|0
`;

const calmMetar = 'KBNA 291754Z 00000KT 10SM FEW050 20/08 A3002 RMK AO2';

const run = async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1520, height: 960 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.route('**/v3/vatsim-data.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(feed) }),
  );
  await page.route('**/vatspy-data-project/master/VATSpy.dat', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: vatspy }),
  );
  await page.route('**/api/v2/aip/airports/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        data: {
          icao: 'KBNA',
          iata: 'BNA',
          name: 'Nashville International Airport',
          altitude_m: 183,
          altitude_ft: 599,
          transition_alt: 18000,
          transition_level: 'FL180',
          city: 'Nashville',
          country: 'United States',
          division_id: 'USA',
          stations: [{ callsign: 'BNA_DEL', name: 'Nashville Clearance', frequency: '126.050', ctaf: false }],
        },
      }),
    }),
  );
  await page.route('https://metar.vatsim.net/*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: calmMetar }),
  );

  await page.goto(`${BASE}/?reset=1&airport=KBNA`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.kmem-bar');
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 19);

  const stripOf = (cs) => page.locator('.strip', { hasText: cs });
  const rwyOf = async (cs) => (await stripOf(cs).locator('.anno[data-anno="12"] .anno__value').innerText()).trim();
  const alertOf = async (cs) => {
    const loc = stripOf(cs).locator('.route-alert');
    return (await loc.count()) ? (await loc.innerText()).replace(/\s+/g, ' ').trim() : '';
  };

  check('KBNA SOP control bar renders without M03 pill', (await page.locator('.kmem-bar__label').innerText()).includes('KBNA SOP FLOW') && !(await page.locator('.kmem-bar').innerText()).includes('M03'));
  check('Calm wind METAR defaults KBNA to SOUTH flow (20R/20C per SOP 4-1-4.c)', (await page.locator('.kmem-bar__reason').innerText()).includes('SOUTH') && (await page.locator('.kmem-bar__reason').innerText()).includes('20R/20C'));

  check('SWA101 (PARDN5 DRW) auto-assigned RWY 20R, NO alert', (await rwyOf('SWA101')) === '20R' && (await alertOf('SWA101')) === '', `${await rwyOf('SWA101')} / ${await alertOf('SWA101')}`);
  check('DAL202 (CHADM5 DRE @ 11000) auto-assigned RWY 20C, NO alert', (await rwyOf('DAL202')) === '20C' && (await alertOf('DAL202')) === '', `${await rwyOf('DAL202')} / ${await alertOf('DAL202')}`);
  check('SWA303 (FLAME5 DRE) auto-assigned RWY 20C, NO alert', (await rwyOf('SWA303')) === '20C' && (await alertOf('SWA303')) === '', `${await rwyOf('SWA303')} / ${await alertOf('SWA303')}`);
  check('UAL404 (GDOGG3 outdated) shows OLD SID warn', (await alertOf('UAL404')).includes('OLD SID'), await alertOf('UAL404'));
  check('AAL505 (CHADM5 + TPEEE) shows BAD TRANS error', (await alertOf('AAL505')).includes('BAD TRANS') && (await stripOf('AAL505').locator('.route-alert--error').count()) === 1, await alertOf('AAL505'));
  check('FDX606 (DUCKZ5 foreign SID) shows BAD SID error', (await alertOf('FDX606')).includes('BAD SID'), await alertOf('FDX606'));
  check('JBU707 (Jet No SID) shows NO SID warn', (await alertOf('JBU707')).includes('NO SID'), await alertOf('JBU707'));
  check('CFS808 (PROP on CHADM5 RNAV) shows red error PROP≠RNAV', (await alertOf('CFS808')).includes('PROP≠RNAV') && (await stripOf('CFS808').locator('.route-alert--error').count()) === 1, await alertOf('CFS808'));
  check('FDX809 (PROP No-SID IFR) is VALID at KBNA (SOP 2-1-2.c, NO alert)', (await alertOf('FDX809')) === '' && (await rwyOf('FDX809')) === '20C', `${await alertOf('FDX809')} / ${await rwyOf('FDX809')}`);
  check('DAL910 (Eastbound CHADM5 @ FL340 EVEN) shows ODD/EVEN warn', (await alertOf('DAL910')).includes('ODD/EVEN'), await alertOf('DAL910'));
  check('N172JWN (VFR <3000 to KJWN) has NO alert', (await alertOf('N172JWN')) === '', await alertOf('N172JWN'));
  check('N172BNA (VFR PROP pattern) has NO alert', (await alertOf('N172BNA')) === '', await alertOf('N172BNA'));
  check('UPS914 (arrival) has no auto departure runway or route alert', (await rwyOf('UPS914')) === '' && (await alertOf('UPS914')) === '');

  // Check SWA101 OK popover (Climb via SID expect FL340, RNAV to BUBYY, LC1 118.600, DRW 119.350, US airport name, ZFW LOA)
  await stripOf('SWA101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const swaPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'SWA101 (PARDN5 >=15,000) shows Climb via SID expect FL340, RNAV to BUBYY (DTA 250), LC1 118.600, DRW 119.350, ZFW LOA',
    swaPop.includes('KBNA SOP CLEARANCE') &&
      swaPop.includes('cleared to Dallas Fort Worth Intl') &&
      swaPop.includes('Climb via SID, expect FL340 10 min after dep.') &&
      swaPop.includes('RNAV to BUBYY (DTA 250)') &&
      swaPop.includes('LC1 118.600') &&
      swaPop.includes('DRW 119.350') &&
      swaPop.includes('CLIMB VIA SID') &&
      swaPop.includes('ZFW LOA'),
    swaPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check DAL202 OK popover (<15,000 => Climb via SID except maintain 4,000, expect 11,000, RNAV to FIDLL, DRE 118.400, ZTL LOA CHPPR)
  await stripOf('DAL202').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const dalPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'DAL202 (CHADM5 <15,000) shows CVS EXCEPT 4,000, expect 11,000, RNAV to FIDLL (DTA 160), DRE 118.400, ZTL LOA CHPPR',
    dalPop.includes('Climb via SID except maintain 4,000, expect 11,000 10 min after dep.') &&
      dalPop.includes('CVS EXCEPT 4,000') &&
      dalPop.includes('RNAV to FIDLL (DTA 160)') &&
      dalPop.includes('DRE 118.400') &&
      dalPop.includes('ZTL LOA: CHPPR STAR'),
    dalPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify new KBNA ZME External LOA & NASHV7 checks
  check('DAL915 (KBNA->KATL GLAVN2 @ FL350) shows LOA RTE +1 (needs CHPPR & AOB FL330)', (await alertOf('DAL915')).includes('LOA RTE') && (await alertOf('DAL915')).includes('+1'), await alertOf('DAL915'));
  check('SWA916 (KBNA->KIND HAGAL GIIBS4 @ FL330) is ZID LOA compliant (NO alert)', (await alertOf('SWA916')) === '', await alertOf('SWA916'));
  check('UAL917 (KBNA->KSDF missing MBELL# @ FL310) shows LOA RTE +1 (LOA ALT)', (await alertOf('UAL917')).includes('LOA RTE') && (await alertOf('UAL917')).includes('+1'), await alertOf('UAL917'));
  check('AAL918 (KBNA->KCHA missing GQO) shows LOA RTE error', (await alertOf('AAL918')).includes('LOA RTE'), await alertOf('AAL918'));
  check('N172NSH (PROP NASHV7 UNCKL -> KLEX @ 11000) is ZID LOA compliant (NO alert)', (await alertOf('N172NSH')) === '', await alertOf('N172NSH'));

  await stripOf('N172NSH').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const nashvPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172NSH (NASHV7 UNCKL -> KLEX) shows Fly heading, Maintain 4,000, and ZID LOA UNCKL',
    nashvPop.includes('Fly heading') && nashvPop.includes('Maintain 4,000') && nashvPop.includes('ZID LOA: via UNCKL'),
    nashvPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check SWA303 OK popover (FLAME5 SOUTH => RNAV to DIXII, DTA 200, DRE POINT OUT REQ)
  await stripOf('SWA303').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const flamePop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'SWA303 (FLAME5 SOUTH) shows RNAV to DIXII (DTA 200) and DRE POINT OUT REQ',
    flamePop.includes('RNAV to DIXII (DTA 200)') && flamePop.includes('DRE POINT OUT REQ'),
    flamePop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check FDX809 (PROP No-SID) popover => 4,000 FT (PROP · PAT 1,600)
  await stripOf('FDX809').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const propPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'FDX809 (PROP No-SID) shows Maintain 4,000 and PAT 1,600',
    propPop.includes('Maintain 4,000') && propPop.includes('PAT 1,600'),
    propPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check N172JWN (VFR <3,000 to KJWN) => Tower freq 118.600 per SOP 2-1-2.d
  await stripOf('N172JWN').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const jwnPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172JWN (VFR <3,000 to KJWN) shows SOP 2-1-2.d tower frequency 118.600',
    jwnPop.includes('118.600') && jwnPop.includes('2-1-2.d'),
    jwnPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check N172BNA (VFR PROP pattern) => PAT 1,600 FT & Class Charlie / LC DEP 4000
  await stripOf('N172BNA').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const patPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'N172BNA (VFR PROP pattern) shows pattern altitude 1,600 and LC DEP 4000 / ARR 2000',
    patPop.includes('pattern altitude 1,600') && patPop.includes('PAT 1,600 FT') && patPop.includes('LC DEP 4000 / ARR 2000'),
    patPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Check ACA913 (non-US CYYZ) keeps 4-letter ICAO CYYZ
  await stripOf('ACA913').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const intlPop = await page.locator('.kmem-popover--ok').innerText();
  check('ACA913 (non-US CYYZ) keeps 4-letter ICAO CYYZ in clearance', intlPop.includes('cleared to CYYZ'), intlPop.replace(/\s+/g, ' '));
  await page.keyboard.press('Escape');

  // Switch KBNA Flow to NORTH (02L / 02R)
  await page.getByRole('button', { name: 'NORTH (02L·02R)' }).click();
  await page.waitForFunction(() => {
    const strip = Array.from(document.querySelectorAll('.strip')).find((n) => n.textContent?.includes('SWA101'));
    return strip?.querySelector('.anno[data-anno="12"] .anno__value')?.textContent?.trim() === '02L';
  });
  check('NORTH flow auto-updates DRW SWA101 to RWY 02L', (await rwyOf('SWA101')) === '02L', await rwyOf('SWA101'));
  check('NORTH flow auto-updates DRE DAL202 to RWY 02R', (await rwyOf('DAL202')) === '02R', await rwyOf('DAL202'));

  // Verify NORTH SWA101 resolves RNAV to FRNCS (DTA 345) + 345 RWY HDG TO 3NM
  await stripOf('SWA101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const northSwaPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'NORTH SWA101 (RWY 02L) resolves RNAV to FRNCS (DTA 345) and 3NM rule',
    northSwaPop.includes('RNAV to FRNCS (DTA 345)') && northSwaPop.includes('3NM'),
    northSwaPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify NORTH DAL202 (RWY 02R) resolves RNAV to SHWIT (DTA 055) and LC2 132.350
  await stripOf('DAL202').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const northDalPop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'NORTH DAL202 (RWY 02R) resolves RNAV to SHWIT (DTA 055) and LC2 132.350',
    northDalPop.includes('RNAV to SHWIT (DTA 055)') && northDalPop.includes('LC2 132.350'),
    northDalPop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Manually assign RWY 31 to SWA101 -> resolves SOP 4-1-5.d heading 1 DME 280 & ZME Ref resume fix KELLO
  await stripOf('SWA101').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  await page.locator('.rwy-picker__btn', { hasText: '31' }).click();
  await stripOf('SWA101').locator('.route-ok').click();
  await page.waitForSelector('.kmem-popover--ok');
  const rwy31Pop = await page.locator('.kmem-popover--ok').innerText();
  check(
    'Manual RWY 31 on DRW SWA101 (PARDN5) resolves heading 1 DME 280 and resume fix KELLO (ZME Ref)',
    rwy31Pop.includes('1 DME 280') && rwy31Pop.includes('KELLO'),
    rwy31Pop.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');

  // Verify KBNA arrival RunwayPicker & RWY 13 coordination warning (SOP 5-1-1.c)
  await stripOf('UPS914').locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const arrPicker = await page.locator('.rwy-picker').innerText();
  check('KBNA arrival RunwayPicker shows NORTH arrival runways & 2.5NM / 13/31 coord note', arrPicker.includes('KBNA NORTH ARRIVAL') && arrPicker.includes('2.5NM'));
  await page.locator('.rwy-picker__btn', { hasText: '13' }).click();
  check('Assigning RWY 13 to arrival in 2/20 flow flags coordination warning on Box 12', (await stripOf('UPS914').locator('.anno--rwy-mismatch').count()) === 1);

  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} KBNA checks passed`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
