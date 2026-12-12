import type { VatsimAirport, VatsimController } from './vatsim';
import { distanceNm, isUnitedStatesAirport } from './vatsim';
import {
  collectCruisingAltitudeIssues,
  formatAltShort,
  initialBearingDeg,
  isTurbojetAircraft,
  parseAltitudeFeet,
  tokenizeRoute,
} from './kmem';
import type {
  KmemArrivalCrdaCheck,
  KmemCheckInput,
  KmemDepartureCheck,
  KmemFlowResolution,
  KmemLocalSector,
  KmemRouteIssue,
  KmemSector,
  KmemSide,
} from './kmem';

/* ------------------------------------------------------------------ *
 * KFSM (Fort Smith Regional) ATCT / Razorback TRACON SOP V1.2.1 —
 * Departure Route, Altitude, Corridor Heading & Runway Engine
 * (supplemented with Navigraph CIFP 2611)
 * ------------------------------------------------------------------ */

export const KFSM_ICAO = 'KFSM';
const KFSM_LAT = 35.336647;
const KFSM_LON = -94.366108;
// CIFP 2611: ILS 08 true 081.15° vs mag 080°, ILS 26 true 261.17° vs mag 260° (~1°E variation).
const KFSM_MAG_VAR_WEST = -1;

export type KfsmFlow = 'west' | 'east' | 'south' | 'north';
export type KfsmFlowMode = 'auto' | KfsmFlow;

const CORRIDOR_26 = ['240', '255', '270'] as const;
const CORRIDOR_08 = ['060', '075', '090'] as const;
const CORRIDOR_02_20 = ['170', '190', '210'] as const;

/** SOP 3-1-7.b: FSM Area airports whose IFR approaches may interfere with KFSM approaches. */
const FSM_LOCAL_SATELLITES = new Set(['KFSM', 'KJSV', '7M5', 'K7M5', 'KRKR']);

/** SOP 2-1-2.d / 3-1-4 / Appendix 4: FYV Radar Area airports (KVPT included for SOP typo VPT/VBT). */
const FYV_AREA_AIRPORTS = new Set([
  'KXNA', 'KFYV', 'KROG', 'KASG', 'KVBT', 'KVPT', 'KSLG', '5M5', 'K5M5', 'KGMJ',
]);

/** Nearby Razorback FYV-area 3-letter SIDs (CIFP 2611) to catch alongside standard 4–5 letter foreign SIDs. */
const NEARBY_THREE_LETTER_SID_RE = /^(?:RZC|ROG|ASG)\d$/;

/* ------------------------------------------------------------------ *
 * Runway, Sector, Flow & Block-Altitude Helpers
 * ------------------------------------------------------------------ */

export const normalizeKfsmRunway = (runway: string | null | undefined): string => {
  const clean = (runway ?? '').trim().toUpperCase().split('/')[0] ?? '';
  if (clean === '2' || clean === '8') return `0${clean}`;
  return clean;
};

/** SOP 2-1-1: Fort Smith Tower (FSM_TWR, symbol 1T, 118.300) owns all active runways. */
export const getKfsmLocalSector = (runway: string | null | undefined): KmemLocalSector | null => {
  const clean = normalizeKfsmRunway(runway);
  if (clean === '08' || clean === '26' || clean === '02' || clean === '20') {
    return { id: 'LC', frequency: '118.300' };
  }
  return null;
};

const extractKfsmAtisFlow = (atisList?: readonly VatsimController[]): { flow: KfsmFlow; reason: string } | null => {
  if (!atisList?.length) return null;
  const fsmAtis = atisList
    .filter((entry) => {
      const cs = entry.callsign.toUpperCase();
      return cs.startsWith('KFSM_') || cs.startsWith('FSM_');
    })
    .sort((left, right) => {
      const rank = (cs: string) =>
        cs.includes('_D_') || cs.includes('_DEP_') ? 0 : cs.includes('_A_') || cs.includes('_ARR_') ? 2 : 1;
      return rank(left.callsign.toUpperCase()) - rank(right.callsign.toUpperCase());
    });

  for (const entry of fsmAtis) {
    const text = (entry.text_atis ?? []).join(' ').toUpperCase();
    if (!text) continue;

    // Prefer explicit departing / landing clauses so closed-runway NOTAMs don't spoof flow.
    const explicitClauses = Array.from(
      text.matchAll(
        /(?:DEP(?:ARTING|ARTURE|TG|S)?|LANDING(?:\s+AND\s+DEPARTING)?|IN\s+USE)[^.\n]{0,44}/g,
      ),
    ).map((m) => m[0]);

    const scanRunways = (snippet: string): { has26: boolean; has08: boolean; has20: boolean; has02: boolean } => ({
      has26: /\b26\b/.test(snippet),
      has08: /\b0?8\b/.test(snippet),
      has20: /\b20\b/.test(snippet),
      has02: /\b0?2\b/.test(snippet),
    });

    for (const clause of explicitClauses) {
      if (/\b(?:CLSD|CLOSED)\b/.test(clause)) continue;
      const r = scanRunways(clause);
      if (r.has26) return { flow: 'west', reason: 'ATIS DEP RWY 26' };
      if (r.has08) return { flow: 'east', reason: 'ATIS DEP RWY 08' };
      if (r.has20) return { flow: 'south', reason: 'ATIS ONLY RWY 20' };
      if (r.has02) return { flow: 'north', reason: 'ATIS ONLY RWY 02' };
    }

    const generic = text.match(/\b(?:RWYS?|RUNWAYS?)\s*(26|0?8|20|0?2)\b(?!\s*(?:\/|\s+(?:CLSD|CLOSED)))/);
    if (generic?.[1]) {
      const rwy = normalizeKfsmRunway(generic[1]);
      if (rwy === '26') return { flow: 'west', reason: 'ATIS RWY 26' };
      if (rwy === '08') return { flow: 'east', reason: 'ATIS RWY 08' };
      if (rwy === '20') return { flow: 'south', reason: 'ATIS ONLY RWY 20' };
      if (rwy === '02') return { flow: 'north', reason: 'ATIS ONLY RWY 02' };
    }
  }
  return null;
};

/**
 * SOP 2-1-4.a: Primary runway is 08/26 (9,300 ft ILS); calm default is WEST (RWY 26, listed first in
 * SOP 2-1-4.a and departing away from R-2401A/B Fort Chaffee SE). ONLY 20 / ONLY 02 via ATIS or manual.
 */
export const resolveKfsmFlow = (
  mode: KfsmFlowMode,
  metarRaw: string | null,
  atisList?: readonly VatsimController[],
): KmemFlowResolution => {
  const make = (
    flow: KfsmFlow,
    source: KmemFlowResolution['source'],
    reason: string,
  ): KmemFlowResolution => {
    const rwy = flow === 'west' ? '26' : flow === 'east' ? '08' : flow === 'south' ? '20' : '02';
    return {
      flow,
      source,
      reason,
      departingRunways: [rwy],
      arrivingRunways: [rwy],
    };
  };

  if (mode === 'west') return make('west', 'manual', 'MANUAL WEST (RWY 26)');
  if (mode === 'east') return make('east', 'manual', 'MANUAL EAST (RWY 08)');
  if (mode === 'south') return make('south', 'manual', 'MANUAL ONLY RWY 20');
  if (mode === 'north') return make('north', 'manual', 'MANUAL ONLY RWY 02');

  const atisFlow = extractKfsmAtisFlow(atisList);
  if (atisFlow) return make(atisFlow.flow, 'atis', atisFlow.reason);

  if (metarRaw) {
    const body = metarRaw.toUpperCase().split(/\bRMK\b/)[0] ?? metarRaw.toUpperCase();
    const wind = body.match(/\b(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?KT\b/);
    if (wind) {
      const token = wind[0];
      const dirRaw = wind[1] ?? '';
      const speed = Number(wind[2] ?? '0');
      if (dirRaw === 'VRB' || dirRaw === '000' || speed <= 5) {
        return make('west', 'calm-default', `WIND ${token} · CALM → RWY 26`);
      }
      const dir = Number(dirRaw);
      // RWY 080° / 260° perpendiculars are 170° and 350°.
      if (Number.isFinite(dir) && dir >= 170 && dir < 350) {
        return make('west', 'metar', `METAR ${token} → WEST (26)`);
      }
      return make('east', 'metar', `METAR ${token} → EAST (08)`);
    }
  }

  return make('west', 'calm-default', 'CALM DEFAULT → RWY 26');
};

export interface BlockAltitudeRange {
  lowFt: number;
  highFt: number;
}

/** SOP 2-1-2.c: Parse block altitudes from filed altitude (e.g. 2000B4000, 020B040) or remarks (BLOCK 2000-4000). */
export const parseBlockAltitudeFeet = (
  altRaw: string | undefined | null,
  remarksRaw?: string | undefined | null,
): BlockAltitudeRange | null => {
  const buildRange = (rawLow: string, rawHigh: string): BlockAltitudeRange | null => {
    const lowFt = parseAltitudeFeet(rawLow);
    const highFt = parseAltitudeFeet(rawHigh);
    if (lowFt === null || highFt === null) return null;
    if (lowFt < 500 || highFt > 60_000 || lowFt >= highFt) return null;
    return { lowFt, highFt };
  };

  const alt = (altRaw ?? '').trim().toUpperCase();
  if (alt) {
    const match = alt.match(/^(?:FL?|A)?(\d{2,5})\s*(?:B|-|\/)\s*(?:FL?|A)?(\d{2,5})$/);
    if (match?.[1] && match[2]) {
      const parsed = buildRange(match[1], match[2]);
      if (parsed) return parsed;
    }
  }

  const rmk = (remarksRaw ?? '').trim().toUpperCase();
  if (rmk) {
    const match = rmk.match(
      /\b(?:BLOCK|BLK)\s+(?:ALT(?:ITUDE)?\s+)?((?:FL?|A)?\d{2,5})\s*(?:B|-|\/|TO)\s*((?:FL?|A)?\d{2,5})\b/,
    );
    if (match?.[1] && match[2]) {
      const parsed = buildRange(match[1], match[2]);
      if (parsed) return parsed;
    }
  }

  return null;
};

const pickSingleCorridorHeading = (
  corridor: readonly [string, string, string],
  destBearing: number | null | undefined,
): string | null => {
  if (destBearing === null || destBearing === undefined) return null;
  if (corridor === CORRIDOR_26) {
    if (destBearing >= 80 && destBearing < 248) return '240';
    if (destBearing >= 248 && destBearing < 263) return '255';
    return '270';
  }
  if (corridor === CORRIDOR_08) {
    if (destBearing >= 260 || destBearing < 68) return '060';
    if (destBearing >= 68 && destBearing < 83) return '075';
    return '090';
  }
  // CORRIDOR_02_20 (170, 190, 210)
  if (destBearing >= 10 && destBearing < 180) return '170';
  if (destBearing >= 180 && destBearing < 200) return '190';
  return '210';
};

const formatCorridorHeading = (
  corridor: readonly [string, string, string],
  destBearing: number | null | undefined,
): string => {
  const recommended = pickSingleCorridorHeading(corridor, destBearing);
  return recommended ? `${recommended} (${corridor.join('/')})` : corridor.join(' / ');
};

/**
 * SOP 2-1-4.a: Dynamically resolve KFSM Departure Corridor heading when Box 12 changes:
 * - RWY 26 -> 240, 255, 270
 * - RWY 08 -> 060, 075, 090
 * - ONLY 20 active / ONLY 02 active -> 170, 190, 210
 * - 02/20 when 08/26 is active -> Approved heading for 08/26 or as coordinated
 */
export const resolveKfsmHeading = (
  check: KmemDepartureCheck,
  activeRunway?: string | null,
): { heading: string | null; note: string | null } => {
  if (check.procedureKind === 'vfr' && !check.initialHeading) {
    return { heading: null, note: check.proceduralNote ?? null };
  }

  const rwy = normalizeKfsmRunway(activeRunway || check.assignedRunway);
  const flow = check.flow;
  const bearing = check.destBearing;

  if (flow === 'west') {
    if (rwy === '02' || rwy === '20') {
      return {
        heading: formatCorridorHeading(CORRIDOR_26, bearing),
        note: '2/20 (8/26 ACTIVE): USE RWY 26 HDG OR COORD (2-1-4.a)',
      };
    }
    if (rwy === '08') {
      return {
        heading: formatCorridorHeading(CORRIDOR_08, bearing),
        note: 'OPPOSITE FLOW RWY 08 (COORD)',
      };
    }
    return {
      heading: formatCorridorHeading(CORRIDOR_26, bearing),
      note: check.proceduralNote ?? null,
    };
  }

  if (flow === 'east') {
    if (rwy === '02' || rwy === '20') {
      return {
        heading: formatCorridorHeading(CORRIDOR_08, bearing),
        note: '2/20 (8/26 ACTIVE): USE RWY 08 HDG OR COORD (2-1-4.a)',
      };
    }
    if (rwy === '26') {
      return {
        heading: formatCorridorHeading(CORRIDOR_26, bearing),
        note: 'OPPOSITE FLOW RWY 26 (COORD)',
      };
    }
    return {
      heading: formatCorridorHeading(CORRIDOR_08, bearing),
      note: check.proceduralNote ?? null,
    };
  }

  // ONLY 20 ('south') or ONLY 02 ('north'): SOP 2-1-4.a specifies 170, 190, 210 for both.
  if (rwy === '26') {
    return { heading: formatCorridorHeading(CORRIDOR_26, bearing), note: 'NON-ACTIVE RWY 26 (COORD)' };
  }
  if (rwy === '08') {
    return { heading: formatCorridorHeading(CORRIDOR_08, bearing), note: 'NON-ACTIVE RWY 08 (COORD)' };
  }
  return {
    heading: formatCorridorHeading(CORRIDOR_02_20, bearing),
    note: check.proceduralNote ?? null,
  };
};

/** SOP 3-1-1 / 3-1-7 arrival reference for KFSM arrivals. */
export const analyzeKfsmArrival = (flow: KfsmFlow): KmemArrivalCrdaCheck => {
  const meta: Record<KfsmFlow, { label: string; status: string; warn: readonly string[] }> = {
    west: { label: 'WEST (26)', status: 'RWY 26 (ILS I-FSM)', warn: ['08'] },
    east: { label: 'EAST (08)', status: 'RWY 08 (ILS I-GKV)', warn: ['26'] },
    south: { label: 'ONLY 20', status: 'RWY 20 (VIS)', warn: ['02'] },
    north: { label: 'ONLY 02', status: 'RWY 02 (RNAV 02)', warn: ['20'] },
  };
  const info = meta[flow];
  return {
    applicable: true,
    flow,
    authorizedRwy27: true,
    headerLabel: `KFSM ${info.label} ARRIVAL`,
    statusLabel: info.status,
    reason:
      'FSM_A_APP 128.150 · FSM_S_APP 120.900 · 低于起始进近高度无雷达覆盖，须保护复飞并核查 JSV/7M5/RKR 冲突 (3-1-7)',
    warnRunways: info.warn,
  };
};

const sectorFromBearing = (bearing: number): KmemSector => {
  if (bearing >= 315 || bearing < 45) return 'NORTH';
  if (bearing >= 45 && bearing < 135) return 'EAST';
  if (bearing >= 135 && bearing < 225) return 'SOUTH';
  return 'WEST';
};

const sideFromBearing = (bearing: number): KmemSide =>
  bearing < 180 ? 'EAST' : 'WEST';

const buildKfsmClearanceText = (params: {
  callsign: string;
  destIcao: string;
  destLabel: string;
  beacon: string;
  isVfr: boolean;
  isFyvCrossAreaVfr: boolean;
  isLocalIfr: boolean;
  isTurbojet: boolean;
  firstToken: string;
  badSidToken: string | null;
  nextFixAfterBadSid: string;
  recommendedHeading: string | null;
  blockAlt: BlockAltitudeRange | null;
  below3000Coord: boolean;
  initialAltitudeFt: number;
  patternAltitudeFt: number;
  filedAltFt: number | null;
}): string => {
  const cs = params.callsign || 'AIRCRAFT';
  const sqk = params.beacon ? `Squawk ${params.beacon}.` : 'Squawk assigned.';

  if (params.isVfr) {
    if (!params.destIcao || params.destIcao === KFSM_ICAO) {
      return `${cs}, cleared for VFR pattern work, maintain pattern altitude ${params.patternAltitudeFt.toLocaleString()} (${params.isTurbojet ? 'JET' : 'PROP'}). ${sqk}`;
    }
    const vfrAlt =
      params.filedAltFt !== null && params.filedAltFt < 18_000
        ? `maintain VFR at or below ${formatAltShort(params.filedAltFt)}`
        : 'maintain VFR';
    if (params.isFyvCrossAreaVfr) {
      return `${cs}, VFR to ${params.destLabel} (enter VFR FP in vNAS for FSM+FYV per 2-1-2.d), ${vfrAlt}. Departure 120.9. ${sqk}`;
    }
    return `${cs}, cleared out of Fort Smith Class Delta airspace, TRSA service available, ${vfrAlt}. Departure 120.9. ${sqk}`;
  }

  const dest = params.destLabel || 'DESTINATION';
  const hdgPart = params.recommendedHeading ? `Fly heading ${params.recommendedHeading}, ` : '';

  if (params.isLocalIfr) {
    const limit = !params.destIcao || params.destIcao === KFSM_ICAO ? 'FSM VORTAC' : dest;
    const coordTag = params.below3000Coord ? ' (COORD <3,000 w/ RADAR)' : '';
    return `${cs}, cleared to ${limit}, radar vectors, ${hdgPart}maintain ${params.initialAltitudeFt.toLocaleString()}${coordTag}. Departure 120.9. ${sqk}`;
  }

  const isAirway = (token: string) => /^[VJQT]\d{1,3}$/.test(token);
  const routePart = params.badSidToken
    ? params.nextFixAfterBadSid && !isAirway(params.nextFixAfterBadSid)
      ? `radar vectors ${params.nextFixAfterBadSid} (amend out ${params.badSidToken}), then as filed`
      : `as filed (amend out ${params.badSidToken})`
    : params.firstToken && !isAirway(params.firstToken)
      ? `radar vectors ${params.firstToken}, then as filed`
      : 'as filed';

  if (params.blockAlt) {
    const low = formatAltShort(params.blockAlt.lowFt);
    const high = formatAltShort(params.blockAlt.highFt);
    return `${cs}, cleared to ${dest}, ${routePart}. ${hdgPart}Maintain ${params.initialAltitudeFt.toLocaleString()}, expect block ${low} to ${high} 10 min after dep. Departure 120.9. ${sqk}`;
  }

  const expectPart =
    !params.below3000Coord && params.filedAltFt !== null && params.filedAltFt > params.initialAltitudeFt
      ? `, expect ${formatAltShort(params.filedAltFt)} 10 min after dep`
      : '';
  const coordTag = params.below3000Coord ? ' (COORD <3,000 w/ RADAR)' : '';

  return `${cs}, cleared to ${dest}, ${routePart}. ${hdgPart}Maintain ${params.initialAltitudeFt.toLocaleString()}${expectPart}${coordTag}. Departure 120.9. ${sqk}`;
};

/* ------------------------------------------------------------------ *
 * Main KFSM Analyzer
 * ------------------------------------------------------------------ */

export const analyzeKfsmDeparture = (
  input: KmemCheckInput,
  flow: KfsmFlow,
  airportsById?: ReadonlyMap<string, VatsimAirport>,
): KmemDepartureCheck => {
  const empty = (applicable = false): KmemDepartureCheck => ({
    airportIcao: KFSM_ICAO,
    applicable,
    hasFlightPlan: false,
    flow,
    procedureKind: 'no-fp',
    filedProcedure: null,
    currentProcedure: null,
    transition: null,
    isTurbojet: true,
    sector: null,
    side: null,
    destBearing: null,
    gateGroup: null,
    assignedRunway: null,
    eligibleRunways: [],
    localSector: null,
    departureRadar: 'FSM_S_APP 120.900',
    initialHeading: null,
    headingMode: null,
    rnavInitialFix: null,
    initialAltitudeFt: 5000,
    initialAltitudeLabel: null,
    patternAltitudeFt: 2000,
    airspaceNote: 'CLASS D SFC–3000 · TRSA SFC–7000',
    pdcRef: '2-1-2 DEL 133.850',
    proceduralNote: null,
    clearanceText: null,
    issues: [],
    highestSeverity: null,
    primaryBadge: null,
  });

  if (input.facilityId.toUpperCase() !== KFSM_ICAO || input.kind !== 'departure') {
    return empty(false);
  }

  const filing = input.vatsimFlightPlan;
  const rawAlt = filing?.altitude || input.requestedAlt;
  const rawRemarks = filing?.remarks || input.remarks || '';
  const blockAlt = parseBlockAltitudeFeet(rawAlt, rawRemarks);
  const filedAltFt = blockAlt ? blockAlt.highFt : parseAltitudeFeet(rawAlt);
  const isTurbojet = isTurbojetAircraft(input.aircraftType, filing, filedAltFt);
  // Standard FAA TPA (field elev 469 ft -> 1,500 ft PROP / 2,000 ft JET).
  const patternAltitudeFt = isTurbojet ? 2000 : 1500;

  if (!input.hasFlightPlan) {
    return {
      ...empty(true),
      isTurbojet,
      initialAltitudeFt: 5000,
      patternAltitudeFt,
    };
  }

  const issues: KmemRouteIssue[] = [];
  const addIssue = (issue: KmemRouteIssue) => {
    if (!issues.some((existing) => existing.code === issue.code)) issues.push(issue);
  };

  const depIcao = input.departureAirport.trim().toUpperCase();
  const destIcao = input.destination.trim().toUpperCase();
  const isVfr =
    input.flightRules.toUpperCase() === 'VFR' ||
    filing?.flight_rules.toUpperCase() === 'V';

  if (depIcao && depIcao !== KFSM_ICAO) {
    addIssue({
      code: 'DEP ERR',
      severity: 'error',
      title: `起飞机场错误 (${depIcao})`,
      detail: `当前飞机位于 KFSM 地面，但飞行计划申报的起飞机场为 ${depIcao}，需确认是否未更新航段。`,
      sopRef: 'SOP 2-1-2',
    });
  }

  const destAirport = destIcao ? airportsById?.get(destIcao) : undefined;
  const destDistNm = destAirport
    ? distanceNm(KFSM_LAT, KFSM_LON, destAirport.latitude, destAirport.longitude)
    : null;
  const destBearing =
    destAirport && destIcao !== KFSM_ICAO
      ? initialBearingDeg(KFSM_LAT, KFSM_LON, destAirport.latitude, destAirport.longitude)
      : null;

  const isLocalIfr =
    !isVfr &&
    Boolean(
      destIcao &&
        (FSM_LOCAL_SATELLITES.has(destIcao) || (destDistNm !== null && destDistNm <= 25)),
    );
  const isFyvCrossAreaVfr = isVfr && Boolean(destIcao && FYV_AREA_AIRPORTS.has(destIcao));

  // Strip only KFSM (not FSM, since FSM VORTAC is an off-field enroute navaid 5.6 NM NE).
  const tokens = tokenizeRoute(input.route, ['KFSM']);
  const firstToken = tokens[0] ?? '';

  const procedureKind: KmemDepartureCheck['procedureKind'] = isVfr
    ? 'vfr'
    : isLocalIfr
      ? 'local'
      : 'no-sid';

  // 1. Route & Foreign SID check (CIFP 2611: KFSM has NO published SIDs)
  let badSidToken: string | null = null;
  let nextFixAfterBadSid = '';
  if (!isVfr && !tokens.length) {
    if (!isLocalIfr) {
      addIssue({
        code: 'NO RTE',
        severity: 'error',
        title: '缺少 IFR 离场航路',
        detail: 'IFR 飞行计划航路为空，请核实放行航路并按 SOP 2-1-4.a 分配离场走廊航向。',
        sopRef: 'SOP 2-1-2.a',
      });
    }
  } else if (!isVfr && firstToken) {
    if (/^[A-Z]{4,5}\d$/.test(firstToken) || NEARBY_THREE_LETTER_SID_RE.test(firstToken)) {
      badSidToken = firstToken;
      nextFixAfterBadSid = tokens.slice(1).find((token) => token !== 'DCT' && token !== 'DIRECT') ?? '';
      addIssue({
        code: 'BAD SID',
        severity: 'error',
        title: `KFSM 无此离场程序 (${firstToken})`,
        detail: `KFSM 无已发布的标准离场程序（CIFP 2611）；${firstToken} 为其他机场 SID，请删去并按 SOP 2-1-4.a 使用离场走廊航向与雷达引导离场。`,
        sopRef: 'SOP 2-1-4.a / CIFP 2611',
      });
    }
  }

  // 2. SOP 2-1-2.b / 2-1-2.c Initial Altitude & Block Altitude rules
  let initialAltitudeFt = 5000;
  let initialAltitudeLabel: string | null = null;
  let below3000Coord = false;

  if (!isVfr) {
    if (blockAlt) {
      if (blockAlt.highFt < 5000) {
        // SOP 2-1-2.c: lowest block altitude requested or 3,000', whichever is higher
        initialAltitudeFt = Math.max(blockAlt.lowFt, 3000);
      } else {
        initialAltitudeFt = blockAlt.lowFt >= 5000 ? 5000 : Math.max(blockAlt.lowFt, 3000);
      }
      initialAltitudeLabel = `${initialAltitudeFt.toLocaleString()} FT (BLK ${formatAltShort(blockAlt.lowFt)}–${formatAltShort(blockAlt.highFt)})`;
    } else if (filedAltFt !== null) {
      if (filedAltFt < 3000) {
        below3000Coord = true;
        initialAltitudeFt = 3000;
        initialAltitudeLabel = '3,000 FT (COORD <3,000)';
        addIssue({
          code: 'LOW ALT',
          severity: 'error',
          title: `IFR 高度低于 3,000 ft 须雷达协调 (${filedAltFt.toLocaleString()} ft)`,
          detail: `SOP 2-1-2.b：未经对应雷达席位（South Radar 120.900）事先协调，禁止分配低于 3,000 ft MSL 的 IFR 高度；请先协调雷达或改批至少 3,000 ft。`,
          sopRef: 'SOP 2-1-2.b',
        });
      } else if (filedAltFt < 5000) {
        initialAltitudeFt = filedAltFt;
      } else {
        initialAltitudeFt = 5000;
      }
    }
  }

  // 3. FAA 7110.65 / 14 CFR 91.179 & 91.159 Cruising Altitude & Hemispherical Rule (skip for block altitudes)
  if (!blockAlt) {
    collectCruisingAltitudeIssues({
      filedAltFt,
      isVfr,
      isLocalIfr,
      destIcao,
      destBearing,
      destDistNm,
      magVarWestDeg: KFSM_MAG_VAR_WEST,
      vfrMinAglRefFt: 3500, // Field elev 469 ft + 3,000 ft AGL
      vfrSopRefPrefix: '7110.65 / ',
      addIssue,
    });
  }

  // 4. Active Runway, Corridor Heading, Local Control & Razorback Radar
  const assignedRunway = flow === 'west' ? '26' : flow === 'east' ? '08' : flow === 'south' ? '20' : '02';
  const eligibleRunways: readonly string[] = [assignedRunway];
  const localSector = getKfsmLocalSector(assignedRunway);
  const corridor = flow === 'west' ? CORRIDOR_26 : flow === 'east' ? CORRIDOR_08 : CORRIDOR_02_20;

  const sector = destBearing !== null ? sectorFromBearing(destBearing) : null;
  const side = destBearing !== null ? sideFromBearing(destBearing) : null;
  const isVfrPattern = isVfr && (!destIcao || destIcao === KFSM_ICAO);

  const recommendedSingle = isVfrPattern ? null : pickSingleCorridorHeading(corridor, destBearing);
  const initialHeading = isVfrPattern ? null : formatCorridorHeading(corridor, destBearing);
  const headingMode = initialHeading ? 'assigned' : null;
  const gateGroup = `CORRIDOR ${corridor.join('/')} · 8NM/5000`;
  const departureRadar = isFyvCrossAreaVfr ? 'FSM_S_APP 120.900 → FYV 126.600' : 'FSM_S_APP 120.900';

  let proceduralNote: string;
  if (isFyvCrossAreaVfr) {
    proceduralNote = 'SOP 2-1-2.d: VFR 跨 FSM+FYV 雷达区，须在 vNAS 录入 VFR 飞行计划';
  } else if (isVfrPattern) {
    proceduralNote = 'SOP 2-1-4.b/c: Class D SFC–3000 · TWY E (8/26以南) 归 LC';
  } else if (isVfr) {
    proceduralNote = 'SOP 2-1-4.b.2: 提供 TRSA 服务 (SFC–7000) · 走廊 8NM/5000ft';
  } else if (blockAlt && blockAlt.highFt < 5000) {
    proceduralNote = 'SOP 2-1-2.c: 块高度 <5,000，初始不低于 3,000 ft · 离场须报 Rolling Report (3-1-2)';
  } else if (isLocalIfr && destIcao && destIcao !== KFSM_ICAO) {
    proceduralNote = 'SOP 3-1-7.b/e: 核查 JSV/7M5/RKR 进近冲突 · 离场须报 Rolling Report (3-1-2)';
  } else {
    proceduralNote = 'SOP 3-1-2.a: IFR 离场须报 Rolling Report · 走廊 8NM/5000ft (2-1-4.a)';
  }

  const destLabel =
    destIcao && isUnitedStatesAirport(destIcao) && destAirport?.name.trim()
      ? destAirport.name.trim()
      : destIcao;

  const clearanceText = buildKfsmClearanceText({
    callsign: (input.callsign ?? '').trim().toUpperCase(),
    destIcao,
    destLabel,
    beacon: (input.beacon ?? '').trim(),
    isVfr,
    isFyvCrossAreaVfr,
    isLocalIfr,
    isTurbojet,
    firstToken,
    badSidToken,
    nextFixAfterBadSid,
    recommendedHeading: recommendedSingle ?? corridor[1],
    blockAlt,
    below3000Coord,
    initialAltitudeFt,
    patternAltitudeFt,
    filedAltFt,
  });

  issues.sort((left, right) => {
    if (left.severity === right.severity) return 0;
    return left.severity === 'error' ? -1 : 1;
  });

  return {
    airportIcao: KFSM_ICAO,
    applicable: true,
    hasFlightPlan: true,
    flow,
    procedureKind,
    filedProcedure: null,
    currentProcedure: null,
    transition: null,
    isTurbojet,
    sector,
    side,
    destBearing,
    gateGroup,
    assignedRunway,
    eligibleRunways,
    localSector,
    departureRadar,
    initialHeading,
    headingMode,
    rnavInitialFix: null,
    initialAltitudeFt,
    initialAltitudeLabel,
    patternAltitudeFt,
    airspaceNote: 'CLASS D SFC–3000 · TRSA SFC–7000',
    pdcRef: '2-1-2 DEL 133.850',
    proceduralNote,
    clearanceText,
    issues,
    highestSeverity: issues[0]?.severity ?? null,
    primaryBadge: issues[0]?.code ?? null,
  };
};
