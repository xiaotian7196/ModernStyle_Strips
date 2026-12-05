import type { FlightPlan, VatsimAircraftData, VatsimFlightPlanData } from '../types';
import { US_ATC_AIRPORTS } from '../data/usAtcAirports';
import type { UsAtcRole } from '../data/usAtcAirports';
import { US_AIRPORT_RUNWAYS } from '../data/usAirportRunways';

export type { UsAtcRole };

export const getAirportRunways = (icao: string): readonly string[] =>
  US_AIRPORT_RUNWAYS[icao.toUpperCase()] ?? [];

export const VATSIM_DATA_URL = 'https://data.vatsim.net/v3/vatsim-data.json';
export const VATSPY_DATA_URL = 'https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/master/VATSpy.dat';
export const VATSIM_POLL_MS = 15_000;
export const SURFACE_RADIUS_NM = 8;

const airportInfoUrl = (icao: string): string =>
  `https://my.vatsim.net/api/v2/aip/airports/${encodeURIComponent(icao)}`;

export const metarUrl = (icao: string): string =>
  `https://metar.vatsim.net/${encodeURIComponent(icao.toUpperCase())}`;

export const METAR_POLL_MS = 300_000;

export type FlightCategory = 'VFR' | 'MVFR' | 'IFR' | 'LIFR';

export interface MetarSummary {
  flightCategory: FlightCategory | null;
  altimeter: string | null;
}

const parseVisibilitySm = (body: string): number | null => {
  if (/\bCAVOK\b/.test(body)) return 10;
  const mixed = body.match(/\b(\d+)\s+(\d+)\/(\d+)SM\b/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den > 0) return whole + num / den;
  }
  const frac = body.match(/\bM?(\d+)\/(\d+)SM\b/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return num / den;
  }
  const whole = body.match(/\bP?(\d+)SM\b/);
  if (whole) return Number(whole[1]);
  const meters = body.match(/\b(\d{4})\b/);
  if (meters && !/^\d{4}Z$/.test(meters[0])) {
    const value = Number(meters[1]);
    if (value === 9999) return 10;
    if (value <= 9000) return value / 1609.344;
  }
  return null;
};

export const parseMetarSummary = (raw: string | null): MetarSummary => {
  if (!raw) return { flightCategory: null, altimeter: null };
  const upper = raw.toUpperCase();
  const body = upper.split(/\bRMK\b/)[0] ?? upper;

  const altInHg = body.match(/\bA(\d{4})\b/);
  const altHpa = body.match(/\bQ(\d{4})\b/);
  const altimeter = altInHg ? `A${altInHg[1]}` : altHpa ? `Q${altHpa[1]}` : null;

  let ceilingFt: number | null = null;
  for (const match of body.matchAll(/\b(?:BKN|OVC|VV)(\d{3})\b/g)) {
    const feet = Number(match[1]) * 100;
    if (Number.isFinite(feet) && (ceilingFt === null || feet < ceilingFt)) {
      ceilingFt = feet;
    }
  }

  const visibilitySm = parseVisibilitySm(body);
  let flightCategory: FlightCategory | null = null;
  if (ceilingFt !== null || visibilitySm !== null) {
    if ((ceilingFt !== null && ceilingFt < 500) || (visibilitySm !== null && visibilitySm < 1)) {
      flightCategory = 'LIFR';
    } else if ((ceilingFt !== null && ceilingFt < 1000) || (visibilitySm !== null && visibilitySm < 3)) {
      flightCategory = 'IFR';
    } else if ((ceilingFt !== null && ceilingFt <= 3000) || (visibilitySm !== null && visibilitySm <= 5)) {
      flightCategory = 'MVFR';
    } else {
      flightCategory = 'VFR';
    }
  }

  return { flightCategory, altimeter };
};

export interface VatsimGeneral {
  version: number;
  reload?: number;
  update?: string;
  update_timestamp: string;
  connected_clients: number;
  unique_users: number;
}

export interface VatsimPilot {
  cid: number;
  name: string;
  callsign: string;
  server: string;
  pilot_rating: number;
  military_rating: number;
  latitude: number;
  longitude: number;
  altitude: number;
  groundspeed: number;
  transponder: string;
  heading: number;
  qnh_i_hg: number;
  qnh_mb: number;
  flight_plan: VatsimFlightPlanData | null;
  logon_time: string;
  last_updated: string;
}

export interface VatsimController {
  cid: number;
  name: string;
  callsign: string;
  frequency: string;
  facility: number;
  rating: number;
  server: string;
  visual_range: number;
  text_atis: string[];
  atis_code?: string;
  last_updated: string;
  logon_time: string;
}

export interface VatsimNetworkData {
  general: VatsimGeneral;
  pilots: VatsimPilot[];
  controllers: VatsimController[];
  atis: VatsimController[];
}

export interface VatsimAirport {
  icao: string;
  name: string;
  latitude: number;
  longitude: number;
  iata: string;
  fir: string;
  pseudo: boolean;
}

export interface VatsimAirportStation {
  callsign: string;
  name: string;
  frequency: string;
  ctaf: boolean;
}

export interface VatsimAirportInfo {
  icao: string;
  iata: string;
  name: string;
  altitude_m: number;
  altitude_ft: number;
  transition_alt: number;
  transition_level: string;
  city: string;
  country: string;
  division_id: string;
  stations: VatsimAirportStation[];
}

export interface VatsimAirportOption {
  airport: VatsimAirport;
  groundCount: number;
  controllerCount: number;
  atisCount: number;
  frequencies: string[];
  atcRoles: readonly UsAtcRole[];
}

export interface SurfaceAircraft {
  pilot: VatsimPilot;
  airport: VatsimAirport;
  distanceNm: number;
}

export interface AirportAtisInfo {
  callsign: string;
  code: string;
  role: 'ARR' | 'DEP' | null;
  frequency: string;
  text: string;
}

interface AirportIndex {
  byId: Map<string, VatsimAirport>;
  byAlias: Map<string, VatsimAirport[]>;
  cells: Map<string, VatsimAirport[]>;
}

const cellKey = (latitude: number, longitude: number): string =>
  `${Math.floor(latitude)}:${Math.floor(longitude)}`;

export const createAirportIndex = (airports: VatsimAirport[]): AirportIndex => {
  const byId = new Map<string, VatsimAirport>();
  const byAlias = new Map<string, VatsimAirport[]>();
  const cells = new Map<string, VatsimAirport[]>();
  const aliasPairs: { alias: string; icao: string }[] = [];

  for (const airport of airports) {
    const alias = airport.iata.trim().toUpperCase();
    if (alias) aliasPairs.push({ alias, icao: airport.icao });
    if (airport.pseudo) continue;
    byId.set(airport.icao, airport);
    const key = cellKey(airport.latitude, airport.longitude);
    const bucket = cells.get(key);
    if (bucket) bucket.push(airport);
    else cells.set(key, [airport]);
  }

  for (const { alias, icao } of aliasPairs) {
    const airport = byId.get(icao);
    if (!airport) continue;
    const list = byAlias.get(alias);
    if (!list) byAlias.set(alias, [airport]);
    else if (!list.some((existing) => existing.icao === airport.icao)) list.push(airport);
  }

  return { byId, byAlias, cells };
};

export const distanceNm = (
  fromLatitude: number,
  fromLongitude: number,
  toLatitude: number,
  toLongitude: number,
): number => {
  const radians = Math.PI / 180;
  const latitudeDelta = (toLatitude - fromLatitude) * radians;
  const longitudeDelta = (toLongitude - fromLongitude) * radians;
  const fromLat = fromLatitude * radians;
  const toLat = toLatitude * radians;
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(longitudeDelta / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

export const nearestAirport = (
  index: AirportIndex,
  latitude: number,
  longitude: number,
  radiusNm = SURFACE_RADIUS_NM,
): { airport: VatsimAirport; distanceNm: number } | null => {
  const latitudeRange = radiusNm / 60;
  const longitudeRange = radiusNm / (60 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180)));
  const minLatitude = Math.floor(latitude - latitudeRange);
  const maxLatitude = Math.floor(latitude + latitudeRange);
  const minLongitude = Math.floor(longitude - longitudeRange);
  const maxLongitude = Math.floor(longitude + longitudeRange);
  let nearest: { airport: VatsimAirport; distanceNm: number } | null = null;

  for (let latCell = minLatitude; latCell <= maxLatitude; latCell += 1) {
    for (let lonCell = minLongitude; lonCell <= maxLongitude; lonCell += 1) {
      const bucket = index.cells.get(`${latCell}:${lonCell}`);
      if (!bucket) continue;
      for (const airport of bucket) {
        const candidateDistance = distanceNm(latitude, longitude, airport.latitude, airport.longitude);
        if (candidateDistance > radiusNm) continue;
        if (!nearest || candidateDistance < nearest.distanceNm) {
          nearest = { airport, distanceNm: candidateDistance };
        }
      }
    }
  }
  return nearest;
};

const isSurfacePilot = (
  pilot: VatsimPilot,
  distance: number,
  airportAltitudeFt: number | null,
): boolean => {
  if (distance > SURFACE_RADIUS_NM || pilot.groundspeed > 55) return false;
  if (airportAltitudeFt !== null) {
    const relativeAltitude = pilot.altitude - airportAltitudeFt;
    if (relativeAltitude < -1500 || relativeAltitude > 200) return false;
    return relativeAltitude <= 50 || pilot.groundspeed <= 35;
  }
  return (
    (pilot.groundspeed <= 35 && pilot.altitude <= 3000) ||
    (pilot.groundspeed <= 5 && pilot.altitude <= 14_000)
  );
};

export const deriveSurfaceAircraft = (
  pilots: VatsimPilot[],
  index: AirportIndex,
  airportIcao: string,
  airportAltitudeFt: number | null = null,
): SurfaceAircraft[] => {
  const aircraft: SurfaceAircraft[] = [];
  for (const pilot of pilots) {
    if (!Number.isFinite(pilot.latitude) || !Number.isFinite(pilot.longitude)) continue;
    const nearest = nearestAirport(index, pilot.latitude, pilot.longitude);
    if (!nearest || nearest.airport.icao !== airportIcao) continue;
    if (!isSurfacePilot(pilot, nearest.distanceNm, airportAltitudeFt)) continue;
    aircraft.push({ pilot, airport: nearest.airport, distanceNm: nearest.distanceNm });
  }
  return aircraft.sort((left, right) =>
    left.pilot.callsign.localeCompare(right.pilot.callsign, undefined, { numeric: true }),
  );
};

const US_AIRPORT_PREFIXES = ['K', 'PA', 'PJ', 'PH', 'PW', 'PG', 'PM', 'TJ', 'TI'] as const;
const ONLINE_ATC_POSITIONS = new Set(['DEL', 'GND', 'TWR', 'RMP', 'APP', 'DEP']);

export const isUnitedStatesAirport = (icao: string): boolean => {
  const upper = icao.toUpperCase();
  return US_AIRPORT_PREFIXES.some((prefix) => upper.startsWith(prefix));
};

export const getUsAtcRoles = (icao: string): readonly UsAtcRole[] =>
  US_ATC_AIRPORTS[icao.toUpperCase()] ?? [];

export const hasUsAtcPositions = (icao: string): boolean => getUsAtcRoles(icao).length > 0;

export const isUsAtcAirport = (
  icao: string,
  onlineControllerAirports?: ReadonlySet<string>,
): boolean => {
  const upper = icao.toUpperCase();
  return (
    isUnitedStatesAirport(upper) &&
    (hasUsAtcPositions(upper) || Boolean(onlineControllerAirports?.has(upper)))
  );
};

export const filterUsAtcAirports = (
  airports: VatsimAirport[],
  onlineControllerAirports?: ReadonlySet<string>,
): VatsimAirport[] =>
  airports.filter((airport) => !airport.pseudo && isUsAtcAirport(airport.icao, onlineControllerAirports));

const controllerAirport = (
  callsign: string,
  index: AirportIndex,
  isAtis: boolean,
): VatsimAirport | null => {
  const parts = callsign.toUpperCase().split('_');
  const position = parts[parts.length - 1] ?? '';
  if (isAtis) {
    if (position !== 'ATIS') return null;
  } else if (!ONLINE_ATC_POSITIONS.has(position)) {
    return null;
  }
  const code = parts[0] ?? '';
  if (!code) return null;
  const exact = index.byId.get(code);
  if (exact) return exact;
  if (code.length === 3) {
    const continental = index.byId.get(`K${code}`);
    if (continental) return continental;
  }
  const aliases = index.byAlias.get(code);
  if (!aliases?.length) return null;
  return aliases.find((candidate) => isUnitedStatesAirport(candidate.icao)) ?? aliases[0] ?? null;
};

const parseAtisCode = (station: VatsimController): string | null => {
  const direct = station.atis_code?.trim().toUpperCase() ?? '';
  if (/^[A-Z]$/.test(direct)) return direct;
  const text = (station.text_atis ?? []).join(' ');
  const match = text.match(/\bINFO(?:RMATION)?\s+([A-Z])\b/i);
  return match?.[1] ? match[1].toUpperCase() : null;
};

const parseAtisRole = (callsign: string): 'ARR' | 'DEP' | null => {
  const mid = callsign.toUpperCase().split('_').slice(1, -1);
  if (mid.includes('D') || mid.includes('DEP')) return 'DEP';
  if (mid.includes('A') || mid.includes('ARR')) return 'ARR';
  return null;
};

export const extractAirportAtis = (
  atisList: readonly VatsimController[] | undefined,
  index: AirportIndex,
  icao: string,
): AirportAtisInfo[] => {
  if (!atisList?.length || !icao) return [];
  const upperIcao = icao.toUpperCase();
  const seen = new Set<string>();
  const results: AirportAtisInfo[] = [];

  for (const station of atisList) {
    const airport = controllerAirport(station.callsign, index, true);
    if (!airport || airport.icao !== upperIcao) continue;
    const code = parseAtisCode(station);
    if (!code) continue;
    const role = parseAtisRole(station.callsign);
    const dedupeKey = `${role ?? ''}:${code}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push({
      callsign: station.callsign.toUpperCase(),
      code,
      role,
      frequency: station.frequency,
      text: (station.text_atis ?? []).join(' ').trim(),
    });
  }

  const order = (role: AirportAtisInfo['role']): number => (role === null ? 0 : role === 'DEP' ? 1 : 2);
  return results.sort((left, right) => order(left.role) - order(right.role) || left.callsign.localeCompare(right.callsign));
};

export const buildAirportOptions = (
  airports: VatsimAirport[],
  data: VatsimNetworkData | null,
): VatsimAirportOption[] => {
  const index = createAirportIndex(airports);
  if (!data) return [];
  const stats = new Map<string, { groundCount: number; controllerCount: number; atisCount: number; frequencies: Set<string> }>();
  const ensure = (icao: string) => {
    let current = stats.get(icao);
    if (!current) {
      current = { groundCount: 0, controllerCount: 0, atisCount: 0, frequencies: new Set<string>() };
      stats.set(icao, current);
    }
    return current;
  };

  for (const pilot of data.pilots) {
    if (!Number.isFinite(pilot.latitude) || !Number.isFinite(pilot.longitude)) continue;
    if (pilot.groundspeed > 55 || pilot.altitude > 14_000) continue;
    const nearest = nearestAirport(index, pilot.latitude, pilot.longitude);
    if (!nearest || !isSurfacePilot(pilot, nearest.distanceNm, null)) continue;
    ensure(nearest.airport.icao).groundCount += 1;
  }

  const onlineControllerAirports = new Set<string>();

  for (const controller of data.controllers) {
    const airport = controllerAirport(controller.callsign, index, false);
    if (!airport) continue;
    const current = ensure(airport.icao);
    current.controllerCount += 1;
    onlineControllerAirports.add(airport.icao);
    if (controller.frequency) current.frequencies.add(controller.frequency);
  }

  for (const atis of data.atis) {
    const airport = controllerAirport(atis.callsign, index, true);
    if (!airport) continue;
    const current = ensure(airport.icao);
    current.atisCount += 1;
    if (atis.frequency) current.frequencies.add(atis.frequency);
  }

  const options: VatsimAirportOption[] = [];
  for (const airport of index.byId.values()) {
    if (!isUsAtcAirport(airport.icao, onlineControllerAirports)) continue;
    const current = stats.get(airport.icao);
    options.push({
      airport,
      groundCount: current?.groundCount ?? 0,
      controllerCount: current?.controllerCount ?? 0,
      atisCount: current?.atisCount ?? 0,
      frequencies: current ? Array.from(current.frequencies).sort() : [],
      atcRoles: getUsAtcRoles(airport.icao),
    });
  }

  return options.sort(
    (left, right) =>
      right.groundCount - left.groundCount ||
      right.controllerCount + right.atisCount - (left.controllerCount + left.atisCount) ||
      left.airport.icao.localeCompare(right.airport.icao),
  );
};

export const searchAirports = (
  airports: VatsimAirport[],
  query: string,
  limit = 80,
): VatsimAirport[] => {
  const needle = query.trim().toUpperCase();
  if (!needle) return [];
  const score = (airport: VatsimAirport): number => {
    if (airport.icao === needle || airport.iata.toUpperCase() === needle) return 0;
    if (airport.icao.startsWith(needle) || airport.iata.toUpperCase().startsWith(needle)) return 1;
    if (airport.icao.includes(needle) || airport.iata.toUpperCase().includes(needle)) return 2;
    return 3;
  };
  return airports
    .filter(
      (airport) =>
        !airport.pseudo &&
        (airport.icao.includes(needle) ||
          airport.iata.toUpperCase().includes(needle) ||
          airport.name.toUpperCase().includes(needle) ||
          airport.fir.toUpperCase().includes(needle)),
    )
    .sort((left, right) => score(left) - score(right) || left.icao.localeCompare(right.icao))
    .slice(0, limit);
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

export const parseVatsimNetwork = (value: unknown): VatsimNetworkData => {
  if (!value || typeof value !== 'object') throw new Error('Invalid VATSIM network response');
  const candidate = value as Partial<VatsimNetworkData>;
  if (!candidate.general || !Array.isArray(candidate.pilots) || !Array.isArray(candidate.controllers)) {
    throw new Error('VATSIM network response is missing required data');
  }
  if (typeof candidate.general.update_timestamp !== 'string') {
    throw new Error('VATSIM network response is missing its update timestamp');
  }
  return {
    general: candidate.general,
    pilots: candidate.pilots,
    controllers: candidate.controllers,
    atis: Array.isArray(candidate.atis) ? candidate.atis : [],
  };
};

export const parseVatspyAirports = (source: string): VatsimAirport[] => {
  const lines = source.split(/\r?\n/);
  const start = lines.indexOf('[Airports]');
  if (start < 0) throw new Error('VATSpy airport section is missing');
  const airports: VatsimAirport[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (line.startsWith('[')) break;
    if (!line || line.startsWith(';')) continue;
    const fields = line.split('|');
    if (fields.length < 7) continue;
    const latitude = Number(fields[2]);
    const longitude = Number(fields[3]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    airports.push({
      icao: fields[0]?.toUpperCase() ?? '',
      name: fields[1] ?? '',
      latitude,
      longitude,
      iata: fields[4] ?? '',
      fir: fields[5] ?? '',
      pseudo: fields[6] === '1',
    });
  }
  if (!airports.length) throw new Error('VATSpy airport data is empty');
  return airports;
};

export const formatFiledAltitude = (value: string): string => {
  const clean = value.trim().toUpperCase();
  if (!/^\d+$/.test(clean)) return clean;
  const feet = Number(clean);
  if (feet >= 18_000 && feet % 1000 === 0) return `FL${feet / 100}`;
  return String(feet);
};

const parseTime = (value: string): number => {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : Date.now();
};

export const adaptVatsimAircraft = (
  surface: SurfaceAircraft,
  airport: VatsimAirport,
  airportAltitudeFt: number | null,
): FlightPlan => {
  const { pilot } = surface;
  const flightPlan = pilot.flight_plan;
  const departure = flightPlan?.departure.toUpperCase() ?? '';
  const arrival = flightPlan?.arrival.toUpperCase() ?? '';
  const aircraftParts = flightPlan?.aircraft.split('/') ?? [];
  const faaCategory = flightPlan?.aircraft_faa.split('/')[0]?.toUpperCase() ?? '';
  const cwt = faaCategory === 'H' ? 'C' : faaCategory === 'L' ? 'F' : faaCategory === 'M' ? 'H' : 'I';

  return {
    id: `vatsim-${pilot.cid}-${pilot.callsign.toUpperCase()}`,
    kind: departure === airport.icao || arrival !== airport.icao ? 'departure' : 'arrival',
    callsign: pilot.callsign.toUpperCase(),
    aircraftType: flightPlan?.aircraft_short ?? '',
    equipmentSuffix: aircraftParts[1] ?? '',
    cwt,
    cid: String(pilot.cid),
    beacon: flightPlan?.assigned_transponder || pilot.transponder,
    departureAirport: departure,
    destination: arrival,
    pdt: flightPlan?.deptime ?? '',
    requestedAlt: formatFiledAltitude(flightPlan?.altitude ?? ''),
    route: flightPlan?.route ?? '',
    remarks: flightPlan?.remarks ?? '',
    previousFix: '',
    coordinationFix: '',
    eta: '',
    flightRules: flightPlan ? (flightPlan.flight_rules === 'V' ? 'VFR' : 'IFR') : '',
    revision: flightPlan?.revision_id ?? 0,
    connected: Date.now() - parseTime(pilot.last_updated) < 180_000,
    minutesOut: 0,
    arrivalPrinted: false,
    facilityId: airport.icao,
    filedAt: parseTime(pilot.logon_time),
    vatsim: vatsimSnapshotData(surface, airportAltitudeFt),
  };
};

export const vatsimSnapshotData = (
  surface: SurfaceAircraft,
  airportAltitudeFt: number | null,
): VatsimAircraftData => {
  const { pilot } = surface;
  return {
    cid: pilot.cid,
    name: pilot.name,
    server: pilot.server,
    latitude: pilot.latitude,
    longitude: pilot.longitude,
    altitude: pilot.altitude,
    groundspeed: pilot.groundspeed,
    heading: pilot.heading,
    transponder: pilot.transponder,
    qnh_i_hg: pilot.qnh_i_hg,
    qnh_mb: pilot.qnh_mb,
    logon_time: pilot.logon_time,
    last_updated: pilot.last_updated,
    flight_plan: pilot.flight_plan,
    distance_nm: Number(surface.distanceNm.toFixed(2)),
    airport_altitude_ft: airportAltitudeFt,
  };
};

export const fetchVatsimNetwork = async (url: string, signal: AbortSignal): Promise<VatsimNetworkData> => {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`VATSIM data request failed (${response.status})`);
  return parseVatsimNetwork(await response.json());
};

export const fetchVatspyAirports = async (url: string, signal: AbortSignal): Promise<VatsimAirport[]> => {
  const response = await fetch(url, { signal, cache: 'force-cache' });
  if (!response.ok) throw new Error(`VATSpy request failed (${response.status})`);
  return parseVatspyAirports(await response.text());
};

export const fetchVatsimAirportInfo = async (icao: string, signal: AbortSignal): Promise<VatsimAirportInfo> => {
  const response = await fetch(airportInfoUrl(icao), { signal, cache: 'force-cache' });
  if (!response.ok) throw new Error(`Airport information request failed (${response.status})`);
  const payload = (await response.json()) as { data?: Partial<VatsimAirportInfo> };
  if (!payload.data || !payload.data.icao || !Array.isArray(payload.data.stations)) {
    throw new Error('Airport information response is invalid');
  }
  return {
    icao: text(payload.data.icao),
    iata: text(payload.data.iata),
    name: text(payload.data.name),
    altitude_m: number(payload.data.altitude_m),
    altitude_ft: number(payload.data.altitude_ft),
    transition_alt: number(payload.data.transition_alt),
    transition_level: text(payload.data.transition_level),
    city: text(payload.data.city),
    country: text(payload.data.country),
    division_id: text(payload.data.division_id),
    stations: payload.data.stations,
  };
};

export const fetchVatsimMetar = async (icao: string, signal: AbortSignal): Promise<string | null> => {
  const response = await fetch(metarUrl(icao), { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`METAR request failed (${response.status})`);
  const line = (await response.text())
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find(Boolean);
  return line ?? null;
};
