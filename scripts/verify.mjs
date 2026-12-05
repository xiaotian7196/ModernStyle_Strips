import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.BASE ?? 'http://localhost:5178';
const results = [];
const now = () => new Date().toISOString();

const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const flightPlan = (departure, arrival, type = 'B738') => ({
  flight_rules: 'I',
  aircraft: `${type}/H-SDE2E3FGHIJ2J3J4J5M1RWXY/LB1D1`,
  aircraft_faa: 'L/B738/L',
  aircraft_short: type,
  departure,
  arrival,
  alternate: 'KTEB',
  cruise_tas: '450',
  altitude: 'FL340',
  deptime: '1830',
  enroute_time: '0200',
  fuel_time: '0300',
  remarks: 'RMK/TEST VATSIM DATA',
  route: 'DCT TEST FIX DCT',
  revision_id: 2,
  assigned_transponder: '1234',
});

const pilot = (callsign, cid, latitude, longitude, altitude, groundspeed, plan) => ({
  cid,
  name: `Test Pilot ${callsign}`,
  callsign,
  server: 'USA-EAST',
  pilot_rating: 0,
  military_rating: 0,
  latitude,
  longitude,
  altitude,
  groundspeed,
  transponder: String(1000 + cid).slice(-4),
  heading: 270,
  qnh_i_hg: 29.92,
  qnh_mb: 1013,
  flight_plan: plan,
  logon_time: now(),
  last_updated: now(),
});

const controller = (callsign, cid, frequency) => ({
  cid,
  name: `Test Controller ${callsign}`,
  callsign,
  frequency,
  facility: 0,
  rating: 0,
  server: callsign.startsWith('EG') ? 'EUROPE' : 'USA-EAST',
  visual_range: 20,
  text_atis: [],
  last_updated: now(),
  logon_time: now(),
});

let feed = {
  general: {
    version: 3,
    update_timestamp: now(),
    connected_clients: 8,
    unique_users: 7,
  },
  pilots: [
    pilot('DAL123', 1001, 42.365, -71.005, 19, 0, flightPlan('KBOS', 'KJFK')),
    pilot('AAL456', 1002, 42.36, -71.02, 20, 18, flightPlan('KBOS', 'KDFW', 'A320')),
    pilot('UNO1', 1003, 42.37, -71.0, 19, 0, null),
    pilot('BAW789', 1004, 42.32, -70.95, 3000, 140, flightPlan('EGLL', 'KBOS', 'B789')),
    pilot('DAL9', 1005, 40.777, -73.874, 13, 0, flightPlan('KLGA', 'KBOS')),
    pilot('SWA100', 1006, 42.9325, -71.4357, 250, 12, flightPlan('KMHT', 'KBWI', 'B737')),
    pilot('ACK101', 1008, 41.2531, -70.0608, 48, 0, flightPlan('KACK', 'KBOS', 'C402')),
    pilot('N123DN', 1009, 34.7229, -84.8702, 709, 0, flightPlan('KDNN', 'KATL', 'C172')),
  ],
  controllers: [
    controller('BOS_GND', 2001, '121.900'),
    controller('BOS_CTR', 2006, '134.700'),
    controller('KMHT_TWR', 2003, '118.700'),
    controller('KJFK_TWR', 2004, '119.100'),
    controller('EGLL_TWR', 2002, '118.500'),
  ],
  atis: [controller('KLGA_ATIS', 2005, '120.800')],
};

const vatspy = `[Countries]
United States|K|
United Kingdom|EG|
[Airports]
;ICAO|Airport Name|Latitude Decimal|Longitude Decimal|IATA/LID|FIR|IsPseudo
KBOS|Boston Logan Intl MA|42.364347|-71.005189|BOS|KZBW|0
KLGA|La Guardia|40.776947|-73.874065|LGA|KZNY|0
KMHT|Manchester Boston Regional|42.932556|-71.435722|MHT|KZBW|0
KJFK|John F Kennedy International|40.641313|-73.778139|JFK|KZNY|0
KDTO|Denton Enterprise|33.201961|-97.199097|DTO|KZFW|0
KDNN|Dalton Municipal|34.722939|-84.870242|DNN|KZTL|0
EGLL|London Heathrow|51.470022|-0.454295|LHR|EGTT|0
KACK|Nantucket Memorial|41.253111|-70.060806|ACK|KZBW|0
`;

let failFeed = false;

const run = async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.route('**/v3/vatsim-data.json', async (route) => {
    if (failFeed) {
      await route.abort('failed');
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(feed),
    });
  });
  await page.route('**/vatspy-data-project/master/VATSpy.dat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: vatspy,
    }),
  );
  await page.route('**/api/v2/aip/airports/*', async (route) => {
    const icao = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
    const elevations = { KBOS: 19, KLGA: 13, KMHT: 200, KJFK: 13, KDTO: 643, KDNN: 709, EGLL: 83, KACK: 48 };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        data: {
          icao,
          iata: icao.slice(1),
          name: `${icao} Test International Airport`,
          altitude_m: Math.round((elevations[icao] ?? 0) * 0.3048),
          altitude_ft: elevations[icao] ?? 0,
          transition_alt: 18000,
          transition_level: 'FL180',
          city: icao,
          country: 'Test',
          division_id: 'TEST',
          stations: [{ callsign: `${icao.slice(1)}_TWR`, name: 'Tower', frequency: '118.000', ctaf: true }],
        },
      }),
    });
  });
  await page.route('https://metar.vatsim.net/*', async (route) => {
    const icao = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() || '').toUpperCase();
    const metars = {
      KBOS: 'KBOS 290754Z 27012G20KT 10SM BKN044 09/03 A2974 RMK AO2',
      KMHT: 'KMHT 290753Z 29008KT 4SM BR OVC018 07/05 A2981 RMK AO2',
      KDTO: 'KDTO 290753Z AUTO 32017G26KT 10SM CLR 18/06 A2962 RMK AO2',
    };
    await route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: metars[icao] ?? '',
    });
  });

  await page.goto(`${BASE}/?reset=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.gate__top .network-state--live');
  check('airport gate loads live feed', await page.locator('.gate').isVisible());
  check('only U.S. airports with ATC positions are listed', (await page.locator('.gate-card').count()) === 6);
  check('U.S. ATC airport KBOS is listed', (await page.locator('.gate-card[data-airport="KBOS"]').count()) === 1);
  check('non-U.S. airport is excluded', (await page.locator('.gate-card[data-airport="EGLL"]').count()) === 0);
  check('U.S. airport without ATC positions is excluded even with traffic', (await page.locator('.gate-card[data-airport="KDNN"]').count()) === 0);
  check('U.S. ATC airport with no online ATC and traffic remains listed', (await page.locator('.gate-card[data-airport="KACK"]').count()) === 1);
  check('U.S. ATC airport with no online ATC and no traffic remains listed', (await page.locator('.gate-card[data-airport="KDTO"]').count()) === 1);
  check('ATIS-only U.S. ATC airport remains listed with ATC ONLINE', (await page.locator('.gate-card[data-airport="KLGA"]').innerText()).includes('ATC ONLINE'));

  const airportSearch = page.getByRole('textbox', { name: 'Search airports' });
  await airportSearch.fill('EGLL');
  check('airport search cannot bypass U.S. filter', (await page.locator('.gate-card').count()) === 0);
  await airportSearch.fill('KDNN');
  check('airport search excludes U.S. airport without ATC positions', (await page.locator('.gate-card').count()) === 0);
  await airportSearch.fill('KACK');
  check('airport search includes offline-ATC U.S. airport', (await page.locator('.gate-card').count()) === 1);
  await airportSearch.fill('KDTO');
  check('airport search includes inactive offline-ATC U.S. airport', (await page.locator('.gate-card').count()) === 1);
  await airportSearch.fill('KBOS');
  check('airport search finds U.S. ATC airport', (await page.locator('.gate-card').count()) === 1);
  await page.locator('.gate-card[data-airport="KBOS"]').click();
  await page.waitForSelector('.facility-chip__id');
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 3);

  const callsigns = await page.locator('.strip__callsign').allInnerTexts();
  check('KBOS shows only three surface aircraft', callsigns.join(',') === 'AAL456,DAL123,UNO1', callsigns.join(','));
  check('airborne arrival is excluded', !callsigns.includes('BAW789'));
  check('nearby airport aircraft is excluded', !callsigns.includes('DAL9'));
  check('pilot without flight plan is retained', callsigns.includes('UNO1'));
  check('strip uses official equipment block', (await page.locator('.strip', { hasText: 'DAL123' }).locator('.strip__equip').innerText()).includes('B738/H-SDE'));
  const filedStripText = await page.locator('.strip', { hasText: 'DAL123' }).innerText();
  const stripLabels = await page.locator('.strip', { hasText: 'DAL123' }).locator('dt').allInnerTexts();
  check('strip omits CID and live surface fields', !['CID', 'GS', 'ALT', 'HDG', 'POS'].some((label) => stripLabels.includes(label)), stripLabels.join(','));
  check('strip fills filed flight rules', filedStripText.includes('IFR'));
  check('strip fills filed alternate', filedStripText.includes('ALTN') && filedStripText.includes('KTEB'));
  check('strip fills cruise TAS', filedStripText.includes('TAS') && filedStripText.includes('450KT'));
  check('strip fills enroute time', filedStripText.includes('ETE') && filedStripText.includes('02:00'));
  check('strip fills fuel time', filedStripText.includes('FUEL') && filedStripText.includes('03:00'));
  check('strip uses assigned transponder', filedStripText.includes('1234'));
  check('no-flight-plan strip has no invented filing row', (await page.locator('.strip', { hasText: 'UNO1' }).locator('.strip__filing').count()) === 0);
  const headerHeight = await page.locator('.header').evaluate((node) => Math.round(node.getBoundingClientRect().height));
  check('top header bar is compact (half height)', headerHeight <= 54, `${headerHeight}px`);
  await page.waitForFunction(() => document.querySelector('.metar-bar__raw')?.textContent?.includes('KBOS 290754Z'));
  const metarBarText = await page.locator('.metar-bar').innerText();
  check(
    'header replaces ground selector with live METAR bar',
    (await page.locator('.bay-zone').count()) === 0 &&
      metarBarText.includes('KBOS 290754Z 27012G20KT') &&
      metarBarText.includes('VFR') &&
      metarBarText.includes('A2974'),
    metarBarText.replace(/\s+/g, ' '),
  );
  check('METAR bar omits ATIS badge when airport has no active ATIS', (await page.locator('.metar-bar__atis').count()) === 0);

  // Verify ATIS INFO letter display in the weather bar (combined, split DEP/ARR, and text fallback)
  feed.atis.push({
    ...controller('KBOS_ATIS', 2010, '135.000'),
    atis_code: 'K',
    text_atis: ['BOS ATIS INFO K 0754Z. 27012G20KT 10SM BKN044 09/03 A2974.'],
  });
  feed.general.update_timestamp = new Date(Date.now() + 500).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForSelector('.metar-bar__atis');
  const combinedAtisText = (await page.locator('.metar-bar__atis').innerText()).replace(/\s+/g, ' ').trim();
  check('METAR bar displays active ATIS INFO letter', combinedAtisText === 'ATIS K', combinedAtisText);

  feed.atis = feed.atis.filter((station) => station.callsign !== 'KBOS_ATIS');
  feed.atis.push(
    { ...controller('KBOS_D_ATIS', 2011, '135.000'), atis_code: 'M', text_atis: ['BOS DEP ATIS INFO M'] },
    { ...controller('KBOS_A_ATIS', 2012, '135.050'), atis_code: '', text_atis: ['BOS ARR ATIS INFO N'] },
  );
  feed.general.update_timestamp = new Date(Date.now() + 900).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => document.querySelector('.metar-bar__atis')?.textContent?.includes('M'));
  const splitAtisText = (await page.locator('.metar-bar__atis').innerText()).replace(/\s+/g, ' ').trim();
  check(
    'METAR bar displays split DEP/ARR ATIS letters including text_atis fallback',
    splitAtisText.includes('DEP') && splitAtisText.includes('M') && splitAtisText.includes('ARR') && splitAtisText.includes('N'),
    splitAtisText,
  );
  feed.atis = feed.atis.filter((station) => !station.callsign.startsWith('KBOS_'));
  feed.general.update_timestamp = new Date(Date.now() + 1200).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => !document.querySelector('.metar-bar__atis'));
  const rackScrollInfo = await page.evaluate(() => {
    const bayScroll = document.querySelector('.bay__scroll');
    const racks = Array.from(document.querySelectorAll('.rack__items'));
    const bayStyle = bayScroll ? getComputedStyle(bayScroll) : null;
    const rackStyles = racks.map((node) => getComputedStyle(node).overflowY);
    return { bayOverflowY: bayStyle?.overflowY, rackStyles };
  });
  check(
    'each rack scrolls vertically independently',
    rackScrollInfo.bayOverflowY === 'hidden' &&
      rackScrollInfo.rackStyles.length === 4 &&
      rackScrollInfo.rackStyles.every((value) => value === 'auto'),
    JSON.stringify(rackScrollInfo),
  );
  await page.screenshot({ path: 'shots/24-vatsim-kbos.png' });

  const crewSearch = page.getByRole('textbox', { name: 'Search aircraft in bay' });
  check('bay header has crew search box', await crewSearch.isVisible());
  await crewSearch.fill('DAL123');
  check('crew search filters by callsign', (await page.locator('.rack .strip').count()) === 1 && (await page.locator('.strip__callsign').innerText()) === 'DAL123');
  await crewSearch.fill('KDFW');
  check('crew search filters by destination', (await page.locator('.rack .strip').count()) === 1 && (await page.locator('.strip__callsign').innerText()) === 'AAL456');
  await crewSearch.fill('ZZZZ999');
  check('crew search shows no-match empty state', (await page.locator('.bay__live-empty').innerText()).includes('NO MATCHING CREW'));
  await page.locator('.bay__live-empty').getByRole('button', { name: 'CLEAR SEARCH' }).click();
  check('clearing crew search restores all strips', (await page.locator('.rack .strip').count()) === 3);

  const dal = page.locator('.strip', { hasText: 'DAL123' });
  await dal.locator('.anno[data-anno="10"]').click();
  await dal.locator('.anno[data-anno="10"] input').fill('TAXI');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.strip .anno[data-anno="11"] input');
  check('pressing Tab in box 10 switches directly to box 11', (await dal.locator('.anno[data-anno="11"] input').count()) === 1);
  check('pressing Tab in box input does not open printer', (await page.locator('.panel--printer').count()) === 0);
  await dal.locator('.anno[data-anno="11"] input').fill('B12');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.rwy-picker');
  check('annotation editing works', (await dal.locator('.anno[data-anno="10"]').innerText()).includes('TAXI'));
  check('box 11 retains value after Tab to box 12', (await dal.locator('.anno[data-anno="11"]').innerText()).includes('B12'));
  const kbosRunways = await page.locator('.rwy-picker__btn').allInnerTexts();
  check(
    'Box 12 opens airport runway picker with KBOS runways',
    kbosRunways.includes('04R') && kbosRunways.includes('22R') && kbosRunways.includes('33L'),
    kbosRunways.join(','),
  );
  await page.screenshot({ path: 'shots/30-rwy-picker.png' });
  await page.locator('.rwy-picker__btn', { hasText: '22R' }).click();
  check('selecting departure runway updates Box 12', (await dal.locator('.anno[data-anno="12"]').innerText()).includes('22R'));

  const rack1Remark = page.getByRole('textbox', { name: 'Remark for rack 1' });
  const rack2Remark = page.getByRole('textbox', { name: 'Remark for rack 2' });
  check('each rack has a custom remark input', (await page.locator('.rack__remark').count()) === 4);
  await rack1Remark.fill('RWY 22R 离场');
  await rack1Remark.press('Enter');
  await rack2Remark.fill('HOLD SHORT A');
  await rack2Remark.press('Enter');

  feed.pilots = feed.pilots.filter((candidate) => candidate.callsign !== 'AAL456');
  feed.pilots.push(pilot('CPA321', 1007, 42.366, -71.004, 19, 8, flightPlan('KBOS', 'KORD', 'CRJ9')));
  feed.general.update_timestamp = new Date(Date.now() + 2000).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => document.querySelector('.strip__callsign')?.textContent === 'CPA321' || Array.from(document.querySelectorAll('.strip__callsign')).some((node) => node.textContent === 'CPA321'));
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('.strip__callsign')).some((node) => node.textContent === 'AAL456'));
  check('refresh removes departed surface aircraft', (await page.locator('.strip', { hasText: 'AAL456' }).count()) === 0);
  check('refresh adds new surface aircraft', (await page.locator('.strip', { hasText: 'CPA321' }).count()) === 1);
  check('refresh preserves local annotations', (await dal.locator('.anno[data-anno="10"]').innerText()).includes('TAXI'));
  check('refresh preserves Box 12 departure runway', (await dal.locator('.anno[data-anno="12"]').innerText()).includes('22R'));
  check(
    'refresh preserves custom rack remarks',
    (await rack1Remark.inputValue()) === 'RWY 22R 离场' && (await rack2Remark.inputValue()) === 'HOLD SHORT A',
  );

  // Simulate CPA321 taking off (remains in VATSIM feed as airborne)
  const cpa = feed.pilots.find((candidate) => candidate.callsign === 'CPA321');
  if (cpa) {
    cpa.altitude = 1850;
    cpa.groundspeed = 152;
    cpa.heading = 225;
  }
  feed.general.update_timestamp = new Date(Date.now() + 3000).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('.strip__callsign')).some((node) => node.textContent === 'CPA321'));
  await page.locator('.header-button', { hasText: 'HISTORY' }).click();
  await page.waitForSelector('.panel--history');
  const historyText = await page.locator('.panel--history').innerText();
  check(
    'history records airborne departed aircraft with telemetry',
    historyText.includes('CPA321') &&
      historyText.includes('DEPARTED') &&
      historyText.includes('1850FT') &&
      historyText.includes('152KT'),
  );
  check(
    'history records aircraft removed from surface feed',
    historyText.includes('AAL456') && historyText.includes('OFFLINE'),
  );
  await page.waitForTimeout(220);
  const storageCheck = await page.evaluate(() => {
    const localRaw = window.localStorage.getItem('modern-strips.state.v2');
    const localHistory = localRaw ? JSON.parse(localRaw)?.state?.history ?? [] : [];
    return { localCount: localHistory.length, sessionKeys: window.sessionStorage.length };
  });
  check(
    'history is kept purely in memory (neither localStorage nor sessionStorage)',
    storageCheck.localCount === 0 && storageCheck.sessionKeys === 0,
    JSON.stringify(storageCheck),
  );
  await page.locator('.panel__close').click();

  // Right-click strip -> Delete strip, persists across refresh, and can be restored from History
  await dal.click({ button: 'right' });
  await page.waitForSelector('.menu');
  await page.locator('.menu__item', { hasText: 'Delete strip' }).click();
  check('right-click Delete strip removes aircraft from bay', (await page.locator('.strip', { hasText: 'DAL123' }).count()) === 0);
  feed.general.update_timestamp = new Date(Date.now() + 3500).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForTimeout(250);
  check('deleted strip stays hidden after VATSIM refresh', (await page.locator('.strip', { hasText: 'DAL123' }).count()) === 0);
  await page.locator('.header-button', { hasText: 'HISTORY' }).click();
  await page.waitForSelector('.panel--history');
  await page.getByRole('tab', { name: /DELETED/ }).click();
  const deletedRow = page.locator('.history-row', { hasText: 'DAL123' });
  check(
    'deleted strip appears in History DELETED tab with annotations',
    (await deletedRow.count()) === 1 &&
      (await deletedRow.innerText()).includes('TAXI') &&
      (await deletedRow.innerText()).includes('22R'),
  );
  await deletedRow.getByRole('button', { name: 'RESTORE TO BAY' }).click();
  check('restoring deleted strip returns it to bay with annotations', (await dal.locator('.anno[data-anno="10"]').innerText()).includes('TAXI'));
  await page.locator('.panel__close').click();

  // Re-add CPA321 on ground so remaining checks see 3 strips (DAL123, UNO1, CPA321)
  if (cpa) {
    cpa.altitude = 19;
    cpa.groundspeed = 8;
  }
  feed.general.update_timestamp = new Date(Date.now() + 3800).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 3);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForSelector('[aria-label="Settings"]');
  await page.getByRole('button', { name: 'Single rack only for new aircraft' }).click();
  await page.getByRole('button', { name: 'RACK 4' }).click();
  const baseCallsignPx = await page.locator('.strip__callsign').first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  await page.getByRole('button', { name: 'XL · 130%' }).click();
  const largeCallsignPx = await page.locator('.strip__callsign').first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  check(
    'font size setting scales strip typography live (100% -> 130%)',
    largeCallsignPx > baseCallsignPx * 1.25 &&
      (await page.locator('.font-scale__badge').innerText()).trim() === '130%',
    `${baseCallsignPx.toFixed(1)}px -> ${largeCallsignPx.toFixed(1)}px`,
  );
  await page.screenshot({ path: 'shots/29-settings.png' });
  await page.getByRole('button', { name: 'M · 100%' }).click();
  const resetCallsignPx = await page.locator('.strip__callsign').first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  check('font size preset M resets strip typography to 100%', Math.abs(resetCallsignPx - baseCallsignPx) < 0.2, `${resetCallsignPx.toFixed(1)}px`);
  await page.keyboard.press('Escape');
  feed.pilots.push(pilot('UAL888', 1010, 42.363, -71.007, 19, 4, flightPlan('KBOS', 'KSFO', 'B739')));
  feed.pilots.push(pilot('JBU999', 1011, 42.364, -71.008, 19, 2, flightPlan('KBOS', 'KMIA', 'A321')));
  feed.general.update_timestamp = new Date(Date.now() + 4000).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.strip__callsign')).some((node) => node.textContent === 'JBU999'));
  const rack4Callsigns = await page.locator('.rack').nth(3).locator('.strip__callsign').allInnerTexts();
  check(
    'single-rack setting sends all new aircraft to chosen RACK 4',
    rack4Callsigns.includes('UAL888') && rack4Callsigns.includes('JBU999'),
    rack4Callsigns.join(','),
  );
  feed.pilots = feed.pilots.filter((candidate) => candidate.callsign !== 'UAL888' && candidate.callsign !== 'JBU999');
  feed.general.update_timestamp = new Date(Date.now() + 6000).toISOString();
  await page.locator('.network-chip').click();
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 3);

  await page.locator('.header-button', { hasText: 'VATSIM DATA' }).click();
  await page.waitForSelector('.panel--data');
  check('VATSIM data panel is read-only', (await page.locator('.plan-form').count()) === 0);
  check('data panel lists current surface aircraft', (await page.locator('.plan-row').count()) === 3);
  check('raw source details are available', (await page.locator('.vatsim-details').count()) === 3);
  const dalDetails = page.locator('.plan-row', { hasText: 'DAL123' }).locator('.vatsim-details');
  await dalDetails.locator('summary').click();
  const rawFilingText = await dalDetails.innerText();
  check('raw panel exposes complete filed aircraft data', rawFilingText.includes('AIRCRAFT FAA') && rawFilingText.includes('L/B738/L'));
  check('raw panel exposes complete filed times', rawFilingText.includes('ENROUTE TIME') && rawFilingText.includes('FUEL TIME'));
  await page.locator('.plan-row', { hasText: 'DAL123' }).getByRole('button', { name: 'PRINT' }).click();
  await page.locator('.panel__close').click();
  await page.locator('.printer-button').click();
  check('live strip can be reprinted', (await page.locator('.printer-strip .strip__callsign').innerText()) === 'DAL123');
  check('reprinted strip retains filed data', (await page.locator('.printer-strip .strip').innerText()).includes('ALTN') && (await page.locator('.printer-strip .strip').innerText()).includes('KTEB'));
  check('blank strip printing is removed', (await page.getByRole('button', { name: 'PRINT BLANK STRIP' }).count()) === 0);
  await page.keyboard.press('Escape');

  const beforeDelete = await page.locator('.rack .strip').count();
  await dal.click();
  await page.keyboard.press('Delete');
  await dal.click({ modifiers: ['Alt'] });
  check('live aircraft cannot be deleted locally', (await page.locator('.rack .strip').count()) === beforeDelete);

  await page.locator('.facility-chip').click();
  await page.locator('.facility-option', { hasText: 'KMHT' }).click();
  await page.waitForFunction(() => document.querySelector('.facility-chip__id')?.textContent === 'KMHT');
  await page.waitForFunction(() => document.querySelectorAll('.rack .strip').length === 1);
  await page.waitForFunction(() => document.querySelector('.metar-bar__raw')?.textContent?.includes('KMHT 290753Z'));
  check(
    'METAR updates when switching airports',
    (await page.locator('.metar-bar').innerText()).includes('MVFR') &&
      (await page.locator('.metar-bar').innerText()).includes('A2981'),
  );
  check('airport switching loads its own traffic', (await page.locator('.strip__callsign').innerText()) === 'SWA100');
  check('high-elevation U.S. airport traffic is included', (await page.locator('.strip', { hasText: 'SWA100' }).count()) === 1);
  await page.locator('.strip', { hasText: 'SWA100' }).locator('.anno[data-anno="12"]').click();
  await page.waitForSelector('.rwy-picker');
  const kmhtRunways = await page.locator('.rwy-picker__btn').allInnerTexts();
  check(
    'Box 12 loads runways for switched airport KMHT',
    kmhtRunways.join(',') === '06,17,24,35',
    kmhtRunways.join(','),
  );
  await page.keyboard.type('35/B');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.strip .anno[data-anno="8A"] input');
  check(
    'Box 12 supports direct keyboard runway entry and Tab advances to 8A',
    (await page.locator('.strip', { hasText: 'SWA100' }).locator('.anno[data-anno="12"]').innerText()).includes('35/B') &&
      (await page.locator('.strip', { hasText: 'SWA100' }).locator('.anno[data-anno="8A"] input').count()) === 1,
  );
  await page.keyboard.press('Shift+Tab');
  await page.waitForSelector('.rwy-picker');
  check('Shift+Tab in 8A steps back to Box 12', (await page.locator('.rwy-picker__input').inputValue()) === '35/B');
  await page.keyboard.press('Escape');

  // Wait for debounced localStorage save, then verify a brand-new tab starts with empty history
  // and does not archive stale strips (SWA100) left over from the previous tab.
  await page.waitForTimeout(250);
  const freshTab = await context.newPage();
  await freshTab.route('**/v3/vatsim-data.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        ...feed,
        general: { ...feed.general, update_timestamp: new Date(Date.now() + 9000).toISOString() },
        pilots: feed.pilots.filter((candidate) => candidate.callsign !== 'SWA100'),
      }),
    }),
  );
  await freshTab.route('**/vatspy-data-project/master/VATSpy.dat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: vatspy,
    }),
  );
  await freshTab.route('**/api/v2/aip/airports/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        data: {
          icao: 'KMHT',
          iata: 'MHT',
          name: 'KMHT Test International Airport',
          altitude_m: 61,
          altitude_ft: 200,
          transition_alt: 18000,
          transition_level: 'FL180',
          city: 'KMHT',
          country: 'Test',
          division_id: 'TEST',
          stations: [],
        },
      }),
    }),
  );
  await freshTab.route('https://metar.vatsim.net/*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: '' }),
  );
  await freshTab.goto(BASE, { waitUntil: 'networkidle' });
  await freshTab.waitForSelector('.facility-chip__id');
  await freshTab.waitForSelector('.bay__live-empty');
  await freshTab.locator('.header-button', { hasText: 'HISTORY' }).click();
  await freshTab.waitForSelector('.panel--history');
  check(
    'new tab clears history and ignores stale strips from closed tab',
    (await freshTab.locator('.history-row').count()) === 0,
  );
  await freshTab.close();

  await page.locator('.facility-chip').click();
  await page.getByRole('button', { name: 'FULL AIRPORT LIST' }).click();
  await page.getByRole('textbox', { name: 'Search airports' }).fill('KDTO');
  await page.locator('.gate-card[data-airport="KDTO"]').click();
  await page.waitForSelector('.bay__live-empty');
  check('empty offline-ATC airport has a clear live state', (await page.locator('.bay__live-empty').innerText()).includes('NO GROUND AIRCRAFT'));
  check('empty airport has no fake strips', (await page.locator('.rack .strip').count()) === 0);

  failFeed = true;
  await page.locator('.network-chip').click();
  await page.waitForSelector('.network-chip--stale');
  check('feed failure is visible without fake fallback', (await page.locator('.network-chip').innerText()).includes('STALE'));
  failFeed = false;
  await page.locator('.network-chip').click();
  await page.waitForSelector('.network-chip--live');

  await page.locator('.header-button--icon').first().click();
  check('light theme still works', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await page.keyboard.press('?');
  check('shortcuts dialog opens', await page.locator('.shortcut-grid').isVisible());
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1080, height: 820 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'shots/25-vatsim-narrow.png' });
  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

  failFeed = true;
  await page.goto(`${BASE}/?reset=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.gate__notice.is-error');
  check('initial feed failure shows retry state', (await page.locator('.gate__notice').innerText()).includes('RETRY'));

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
