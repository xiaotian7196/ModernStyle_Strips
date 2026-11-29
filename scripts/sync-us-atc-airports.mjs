import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VNAS_ARTCCS_URL = 'https://data-api.vnas.vatsim.net/api/artccs';
const VATSPY_DATA_URL = 'https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/master/VATSpy.dat';
const OURAIRPORTS_AIRPORTS_URL = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const OURAIRPORTS_RUNWAYS_URL = 'https://davidmegginson.github.io/ourairports-data/runways.csv';

const US_PREFIXES = ['K', 'PA', 'PJ', 'PH', 'PW', 'PG', 'PM', 'TJ', 'TI'];
const AIRPORT_FACILITY_TYPES = new Set(['Atct', 'AtctTracon', 'AtctRapcon']);
const POSITION_ORDER = ['DEL', 'GND', 'TWR', 'RMP', 'APP', 'DEP'];
const AIRPORT_POSITION_ROLES = new Set(POSITION_ORDER);
const SURFACE_POSITION_ROLES = new Set(['DEL', 'GND', 'TWR', 'RMP']);

/** Explicit FAA LID -> ICAO overrides for vNAS ATCTs whose VATSpy entry lacks the LID alias. */
const EXPLICIT_LID_TO_ICAO = new Map([
  ['FRN', 'PAFR'], // Bryant Army Airfield ATCT (ZAN)
]);

const isUnitedStatesIcao = (icao) => US_PREFIXES.some((prefix) => icao.startsWith(prefix));

const parseVatspy = (source) => {
  const lines = source.split(/\r?\n/);
  const start = lines.indexOf('[Airports]');
  if (start < 0) throw new Error('VATSpy [Airports] section is missing');

  const airports = new Map();
  const aliasToIcaos = new Map();

  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (line.startsWith('[')) break;
    if (!line || line.startsWith(';')) continue;
    const fields = line.split('|');
    if (fields.length < 7) continue;
    const icao = (fields[0] ?? '').toUpperCase();
    const iata = (fields[4] ?? '').toUpperCase();
    const fir = (fields[5] ?? '').toUpperCase();
    const pseudo = fields[6] === '1';
    if (!icao) continue;
    if (!pseudo) {
      airports.set(icao, { icao, name: fields[1] ?? '', iata, fir });
    }
    if (iata) {
      const set = aliasToIcaos.get(iata) ?? new Set();
      set.add(icao);
      aliasToIcaos.set(iata, set);
    }
  }

  return { airports, aliasToIcaos };
};

const parseCsvLine = (line) => {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index];
    if (inQuotes) {
      if (ch === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
};

const normalizeRunway = (raw) => {
  const clean = (raw ?? '').trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})([LRC]?)$/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 1 || num > 36) return null;
  return `${String(num).padStart(2, '0')}${match[2] ?? ''}`;
};

const compareRunways = (left, right) => {
  const leftNum = Number(left.slice(0, 2));
  const rightNum = Number(right.slice(0, 2));
  if (leftNum !== rightNum) return leftNum - rightNum;
  const sideOrder = { '': 0, L: 1, C: 2, R: 3 };
  return (sideOrder[left.slice(2)] ?? 9) - (sideOrder[right.slice(2)] ?? 9);
};

const parseOurAirportsRunways = (airportsCsv, runwaysCsv, targetIcaos) => {
  const targetSet = new Set(targetIcaos);
  const identToTargets = new Map();
  const linkIdent = (ident, icao) => {
    if (!ident) return;
    const set = identToTargets.get(ident) ?? new Set();
    set.add(icao);
    identToTargets.set(ident, set);
  };

  for (const icao of targetIcaos) linkIdent(icao, icao);

  const airportLines = airportsCsv.split(/\r?\n/);
  for (let index = 1; index < airportLines.length; index += 1) {
    const line = airportLines[index];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const ident = (cols[1] ?? '').trim().toUpperCase();
    const gps = (cols[12] ?? '').trim().toUpperCase();
    const local = (cols[14] ?? '').trim().toUpperCase();
    for (const candidate of [ident, gps, local]) {
      if (candidate && targetSet.has(candidate)) linkIdent(ident, candidate);
    }
  }

  /** @type {Map<string, Set<string>>} */
  const runwaysByIcao = new Map();
  const runwayLines = runwaysCsv.split(/\r?\n/);
  for (let index = 1; index < runwayLines.length; index += 1) {
    const line = runwayLines[index];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const ident = (cols[2] ?? '').trim().toUpperCase();
    const closed = (cols[7] ?? '').trim() === '1';
    if (closed || !ident) continue;
    const targets = identToTargets.get(ident);
    if (!targets) continue;
    const ends = [normalizeRunway(cols[8]), normalizeRunway(cols[14])].filter(Boolean);
    if (!ends.length) continue;
    for (const icao of targets) {
      const set = runwaysByIcao.get(icao) ?? new Set();
      for (const end of ends) set.add(end);
      runwaysByIcao.set(icao, set);
    }
  }

  return new Map(
    [...runwaysByIcao.entries()].map(([icao, set]) => [icao, [...set].sort(compareRunways)]),
  );
};

const run = async () => {
  const [vnasResponse, vatspyResponse, oaAirportsResponse, oaRunwaysResponse] = await Promise.all([
    fetch(VNAS_ARTCCS_URL),
    fetch(VATSPY_DATA_URL),
    fetch(OURAIRPORTS_AIRPORTS_URL),
    fetch(OURAIRPORTS_RUNWAYS_URL),
  ]);
  if (!vnasResponse.ok) throw new Error(`vNAS API request failed (${vnasResponse.status})`);
  if (!vatspyResponse.ok) throw new Error(`VATSpy request failed (${vatspyResponse.status})`);
  if (!oaAirportsResponse.ok) throw new Error(`OurAirports airports request failed (${oaAirportsResponse.status})`);
  if (!oaRunwaysResponse.ok) throw new Error(`OurAirports runways request failed (${oaRunwaysResponse.status})`);

  const artccs = await vnasResponse.json();
  const { airports, aliasToIcaos } = parseVatspy(await vatspyResponse.text());
  const [oaAirportsCsv, oaRunwaysCsv] = await Promise.all([
    oaAirportsResponse.text(),
    oaRunwaysResponse.text(),
  ]);

  const resolveIcao = (rawCode, artccId) => {
    const code = (rawCode ?? '').toUpperCase().trim();
    if (!code) return null;
    const explicit = EXPLICIT_LID_TO_ICAO.get(code);
    if (explicit && airports.has(explicit)) return explicit;
    if (airports.has(code) && isUnitedStatesIcao(code)) return code;
    if (code.length === 3 && airports.has(`K${code}`)) return `K${code}`;

    const aliases = [...(aliasToIcaos.get(code) ?? [])].filter(
      (icao) => airports.has(icao) && isUnitedStatesIcao(icao),
    );
    if (aliases.length === 1) return aliases[0];
    if (aliases.length > 1) {
      const sameFir = aliases.find((icao) => airports.get(icao)?.fir.includes(artccId));
      return sameFir ?? aliases[0];
    }
    return null;
  };

  /** @type {Map<string, Set<string>>} */
  const airportRoles = new Map();

  const recordRole = (icao, role) => {
    if (!icao || !isUnitedStatesIcao(icao) || !AIRPORT_POSITION_ROLES.has(role)) return;
    const roles = airportRoles.get(icao) ?? new Set();
    roles.add(role);
    airportRoles.set(icao, roles);
  };

  const walk = (facility, artccId) => {
    const positions = Array.isArray(facility.positions) ? facility.positions : [];
    const isAirportFacility = AIRPORT_FACILITY_TYPES.has(facility.type);
    const facilityIcao = isAirportFacility ? resolveIcao(facility.id, artccId) : null;

    if (isAirportFacility && positions.length > 0) {
      if (facilityIcao) {
        for (const position of positions) {
          const parts = String(position.callsign ?? '').toUpperCase().split('_');
          const role = parts[parts.length - 1] ?? '';
          recordRole(facilityIcao, role);
        }
      } else {
        for (const position of positions) {
          const parts = String(position.callsign ?? '').toUpperCase().split('_');
          const role = parts[parts.length - 1] ?? '';
          const resolved = resolveIcao(parts[0], artccId);
          if (resolved) recordRole(resolved, role);
        }
      }
    }

    // Satellite airport surface positions hosted under a parent ATCT/TRACON (e.g. LHD_TWR under ANC)
    for (const position of positions) {
      const parts = String(position.callsign ?? '').toUpperCase().split('_');
      const role = parts[parts.length - 1] ?? '';
      if (!SURFACE_POSITION_ROLES.has(role)) continue;
      const resolved = resolveIcao(parts[0], artccId);
      if (resolved) recordRole(resolved, role);
    }

    for (const child of facility.childFacilities ?? []) {
      walk(child, artccId);
    }
  };

  for (const artcc of artccs) {
    if (artcc.facility) walk(artcc.facility, String(artcc.id ?? '').toUpperCase());
  }

  const entries = [...airportRoles.entries()]
    .map(([icao, roleSet]) => [
      icao,
      POSITION_ORDER.filter((role) => roleSet.has(role)),
    ])
    .filter(([, roles]) => roles.length > 0)
    .sort(([left], [right]) => left.localeCompare(right));

  const lines = [
    '/*',
    ' * Official VATSIM vNAS U.S. airports with defined ATC control positions.',
    ` * Generated from ${VNAS_ARTCCS_URL} + VATSpy.dat.`,
    ` * Total U.S. ATC-positioned airports: ${entries.length}.`,
    ' * Run `node scripts/sync-us-atc-airports.mjs` to refresh.',
    ' */',
    '',
    "export type UsAtcRole = 'DEL' | 'GND' | 'TWR' | 'RMP' | 'APP' | 'DEP';",
    '',
    'export const US_ATC_AIRPORTS: Readonly<Record<string, readonly UsAtcRole[]>> = {',
    ...entries.map(([icao, roles]) => `  ${icao}: [${roles.map((role) => `'${role}'`).join(', ')}],`),
    '};',
    '',
  ];

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const outPath = path.resolve(__dirname, '../src/data/usAtcAirports.ts');
  await fs.writeFile(outPath, lines.join('\n'), 'utf8');
  console.log(`Wrote ${entries.length} U.S. ATC-positioned airports to ${outPath}`);

  const targetIcaos = entries.map(([icao]) => icao);
  const runwaysByIcao = parseOurAirportsRunways(oaAirportsCsv, oaRunwaysCsv, targetIcaos);
  const runwayEntries = targetIcaos
    .map((icao) => [icao, runwaysByIcao.get(icao) ?? []])
    .filter(([, runways]) => runways.length > 0);

  const runwayLines = [
    '/*',
    ' * Active runway designators for U.S. ATC-positioned airports.',
    ` * Generated from ${OURAIRPORTS_RUNWAYS_URL} (Public Domain).`,
    ` * Total airports with active runways: ${runwayEntries.length}/${targetIcaos.length}.`,
    ' * Run `pnpm sync:us-airports` to refresh.',
    ' */',
    '',
    'export const US_AIRPORT_RUNWAYS: Readonly<Record<string, readonly string[]>> = {',
    ...runwayEntries.map(([icao, runways]) => `  ${icao}: [${runways.map((rwy) => `'${rwy}'`).join(', ')}],`),
    '};',
    '',
  ];
  const runwaysOutPath = path.resolve(__dirname, '../src/data/usAirportRunways.ts');
  await fs.writeFile(runwaysOutPath, runwayLines.join('\n'), 'utf8');
  console.log(`Wrote ${runwayEntries.length}/${targetIcaos.length} U.S. airport runway lists to ${runwaysOutPath}`);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
