import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VNAS_ARTCCS_URL = 'https://data-api.vnas.vatsim.net/api/artccs';
const VATSPY_DATA_URL = 'https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/master/VATSpy.dat';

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

const run = async () => {
  const [vnasResponse, vatspyResponse] = await Promise.all([
    fetch(VNAS_ARTCCS_URL),
    fetch(VATSPY_DATA_URL),
  ]);
  if (!vnasResponse.ok) throw new Error(`vNAS API request failed (${vnasResponse.status})`);
  if (!vatspyResponse.ok) throw new Error(`VATSpy request failed (${vatspyResponse.status})`);

  const artccs = await vnasResponse.json();
  const { airports, aliasToIcaos } = parseVatspy(await vatspyResponse.text());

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
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
