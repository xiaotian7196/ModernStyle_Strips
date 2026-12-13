import type { VatsimAirport, VatsimController } from './vatsim';
import { distanceNm, isUnitedStatesAirport } from './vatsim';
import {
  angularDiffDeg,
  collectCruisingAltitudeIssues,
  collectZmeLoaIssues,
  formatAltShort,
  hasExplicitNonRnavEquipment,
  initialBearingDeg,
  isTurbojetAircraft,
  parseAltitudeFeet,
  tokenizeRoute,
} from './kmem';
import type {
  KmemArrivalCrdaCheck,
  KmemCheckInput,
  KmemDepartureCheck,
  KmemFlow,
  KmemFlowMode,
  KmemFlowResolution,
  KmemHeadingMode,
  KmemLocalSector,
  KmemRouteIssue,
  KmemSector,
  KmemSide,
} from './kmem';

/* ------------------------------------------------------------------ *
 * KBNA (Nashville Intl) ATCT/TRACON SOP V2.6/2.7 + ZME Reference Card
 * — Departure Route Check, External LOA & Runway Assignment Engine
 * (supplemented with CIFP 2611)
 * ------------------------------------------------------------------ */

export const KBNA_ICAO = 'KBNA';
const KBNA_LAT = 36.124472;
const KBNA_LON = -86.678194;
const KBNA_MAG_VAR_WEST = 4; // ~4°W magnetic variation at KBNA
const NASHV_CURRENT_NUMBER = 7;

interface KbnaSidSpec {
  root: string;
  currentNumber: number;
  saidCode: string;
  enrouteTransitions: readonly string[];
  bearing: number;
  sector: KmemSector;
  radar: 'DRW' | 'DRE';
  side: KmemSide;
  /** SOP 4-1-5 & CIFP 2611 initial RNAV waypoint for RWY 02L/02C/02R */
  initFix02: string;
  /** SOP 4-1-5 & CIFP 2611 initial RNAV waypoint for RWY 20L/20C/20R */
  initFix20: string;
  /** ZME Ref Card & CIFP 2611 resume waypoint after RWY 13/31 vectors */
  rwy1331Fix: string;
  /** SOP 4-1-5.b DTA heading for jets not flying RNAV SID on RWY 02L/02C/02R */
  dta02: string;
  /** SOP 4-1-5.a DTA heading for jets not flying RNAV SID on RWY 20L/20C/20R */
  dta20: string;
  northNote?: string;
  southNote?: string;
  straight31Heading?: string;
}

/** All 9 KBNA RNAV SIDs (BNA ATCT/TRACON SOP V2.6 3-1-3.d & 4-1-5 + ZME Ref Card + CIFP 2611). */
const KBNA_RNAV_SIDS: readonly KbnaSidSpec[] = [
  // DRW — Departure Radar West (119.350) -> 02L (NORTH) / 20R (SOUTH)
  {
    root: 'GDOGG',
    currentNumber: 4,
    saidCode: 'CDG',
    enrouteTransitions: ['FAPER'],
    bearing: 355,
    sector: 'NORTH',
    radar: 'DRW',
    side: 'WEST',
    initFix02: 'JATII',
    initFix20: 'BUBYY',
    rwy1331Fix: 'KNNGG',
    dta02: '020',
    dta20: '250',
    straight31Heading: '050',
  },
  {
    root: 'KRSTA',
    currentNumber: 4,
    saidCode: 'KRS',
    enrouteTransitions: ['OLSIE'],
    bearing: 20,
    sector: 'NORTH',
    radar: 'DRW',
    side: 'WEST',
    initFix02: 'JATII',
    initFix20: 'BUBYY',
    rwy1331Fix: 'CERAH',
    dta02: '020',
    dta20: '250',
    straight31Heading: '050',
  },
  {
    root: 'PARDN',
    currentNumber: 5,
    saidCode: 'PAR',
    enrouteTransitions: ['HODJS', 'NAKIY'],
    bearing: 286,
    sector: 'WEST',
    radar: 'DRW',
    side: 'WEST',
    initFix02: 'FRNCS',
    initFix20: 'BUBYY',
    rwy1331Fix: 'KELLO',
    dta02: '345',
    dta20: '250',
    northNote: '345 HDG: RWY HDG TO 3NM (4-1-5.b)',
  },
  {
    root: 'DANLS',
    currentNumber: 5,
    saidCode: 'DLS',
    enrouteTransitions: ['TPEEE'],
    bearing: 260,
    sector: 'WEST',
    radar: 'DRW',
    side: 'WEST',
    initFix02: 'FRNCS',
    initFix20: 'BUBYY',
    rwy1331Fix: 'BGDDY',
    dta02: '345',
    dta20: '250',
    northNote: '345 HDG: RWY HDG TO 3NM (4-1-5.b)',
  },
  {
    root: 'DRURY',
    currentNumber: 5,
    saidCode: 'DRU',
    enrouteTransitions: ['HAGIE', 'JALAR'],
    bearing: 219,
    sector: 'SOUTH',
    radar: 'DRW',
    side: 'WEST',
    initFix02: 'FRNCS',
    initFix20: 'DIXII',
    rwy1331Fix: 'GRCHN',
    dta02: '345',
    dta20: '200',
    northNote: '345 HDG: RWY HDG TO 3NM (4-1-5.b)',
  },

  // DRE — Departure Radar East (118.400) -> 02R (NORTH) / 20C (SOUTH)
  {
    root: 'CHADM',
    currentNumber: 5,
    saidCode: 'CDM',
    enrouteTransitions: ['MUNNY'],
    bearing: 79,
    sector: 'EAST',
    radar: 'DRE',
    side: 'EAST',
    initFix02: 'SHWIT',
    initFix20: 'FIDLL',
    rwy1331Fix: 'OZCAR',
    dta02: '055',
    dta20: '160',
  },
  {
    root: 'TAZMO',
    currentNumber: 5,
    saidCode: 'TAZ',
    enrouteTransitions: ['BURME'],
    bearing: 96,
    sector: 'EAST',
    radar: 'DRE',
    side: 'EAST',
    initFix02: 'SHWIT',
    initFix20: 'FIDLL',
    rwy1331Fix: 'SAAMY',
    dta02: '055',
    dta20: '160',
  },
  {
    root: 'TIPPN',
    currentNumber: 5,
    saidCode: 'TPN',
    enrouteTransitions: ['DENST'],
    bearing: 162,
    sector: 'SOUTH',
    radar: 'DRE',
    side: 'EAST',
    initFix02: 'SHWIT',
    initFix20: 'DIXII',
    rwy1331Fix: 'RORRY',
    dta02: '055',
    dta20: '200',
    southNote: 'DRE POINT OUT REQ (4-1-5.a.v)',
    straight31Heading: '1 DME 280',
  },
  {
    root: 'FLAME',
    currentNumber: 5,
    saidCode: 'FLA',
    enrouteTransitions: ['GENDE'],
    bearing: 188,
    sector: 'SOUTH',
    radar: 'DRE',
    side: 'EAST',
    initFix02: 'SHWIT',
    initFix20: 'DIXII',
    rwy1331Fix: 'FLAME',
    dta02: '055',
    dta20: '200',
    southNote: 'DRE POINT OUT REQ (4-1-5.a.v)',
    straight31Heading: '1 DME 280',
  },
];

/** Additional SAID non-SID fixes (SOP 3-1-3.d). */
const KBNA_SAID_FIXES: Readonly<Record<string, { saidCode: string; radar: 'DRW' | 'DRE'; side: KmemSide; sector: KmemSector; bearing: number }>> = {
  EVVAN: { saidCode: 'EVN', radar: 'DRE', side: 'EAST', sector: 'EAST', bearing: 116 },
  HGGRD: { saidCode: 'HGG', radar: 'DRW', side: 'WEST', sector: 'WEST', bearing: 312 },
};

const KBNA_SID_BY_KEY = new Map<string, KbnaSidSpec>();
const KBNA_TRANS_BY_KEY = new Map<string, KbnaSidSpec>();
for (const spec of KBNA_RNAV_SIDS) {
  KBNA_SID_BY_KEY.set(spec.root, spec);
  KBNA_SID_BY_KEY.set(spec.saidCode, spec);
  for (const trans of spec.enrouteTransitions) KBNA_TRANS_BY_KEY.set(trans, spec);
}

/** BNA terminal satellites (SOP 2-1-2.d / 5-2-4 / 5-2-5). */
const BNA_TWR_VFR_SATELLITES = new Set(['KJWN', 'KMQY']);
const BNA_LOCAL_SATELLITES = new Set(['KBNA', 'KJWN', 'KMQY', 'KM54', 'M54', 'KXNX', 'KMBT', 'KSRB', 'KCKV']);

/* ------------------------------------------------------------------ *
 * Flow, Sectors & Runway-Specific Heading Resolution
 * ------------------------------------------------------------------ */

const extractKbnaAtisFlow = (atisList?: readonly VatsimController[]): { flow: KmemFlow; reason: string } | null => {
  if (!atisList?.length) return null;
  const bnaAtis = atisList
    .filter((entry) => {
      const cs = entry.callsign.toUpperCase();
      return cs.startsWith('KBNA_') || cs.startsWith('BNA_');
    })
    .sort((left, right) => {
      const rank = (cs: string) => (cs.includes('_D_') || cs.includes('_DEP_') ? 0 : cs.includes('_A_') || cs.includes('_ARR_') ? 2 : 1);
      return rank(left.callsign.toUpperCase()) - rank(right.callsign.toUpperCase());
    });

  for (const entry of bnaAtis) {
    const text = (entry.text_atis ?? []).join(' ').toUpperCase();
    if (!text) continue;
    const explicitDep = text.match(
      /(?:DEP(?:ARTING|ARTURE|TG|S)?|LANDING\s+AND\s+DEPARTING)[^.\n]{0,36}\b(?:RWYS?|RUNWAYS?)?\s*(20|0?2)[LCR]?\b/,
    );
    if (explicitDep) {
      if (explicitDep[1] === '20') return { flow: 'south', reason: 'ATIS DEP RWY 20' };
      return { flow: 'north', reason: 'ATIS DEP RWY 02' };
    }
    const genericRwy = text.match(/\b(?:RWYS?|RUNWAYS?)\s*(20|0?2)[LCR]\b/);
    if (genericRwy) {
      if (genericRwy[1] === '20') return { flow: 'south', reason: 'ATIS RWY 20' };
      return { flow: 'north', reason: 'ATIS RWY 02' };
    }
  }
  return null;
};

/** SOP 4-1-4: NORTH departs 02L & 02R; SOUTH departs 20R & 20C; calm wind default is SOUTH. */
export const resolveKbnaFlow = (
  mode: KmemFlowMode,
  metarRaw: string | null,
  atisList?: readonly VatsimController[],
): KmemFlowResolution => {
  const make = (
    flow: KmemFlow,
    source: KmemFlowResolution['source'],
    reason: string,
  ): KmemFlowResolution => ({
    flow,
    source,
    reason,
    departingRunways: flow === 'north' ? ['02L', '02R'] : ['20R', '20C'],
    arrivingRunways: flow === 'north' ? ['02L', '02C', '02R'] : ['20R', '20L'],
  });

  if (mode === 'north') return make('north', 'manual', 'MANUAL NORTH');
  if (mode === 'south') return make('south', 'manual', 'MANUAL SOUTH');

  const atisFlow = extractKbnaAtisFlow(atisList);
  if (atisFlow) return make(atisFlow.flow, 'atis', atisFlow.reason);

  if (metarRaw) {
    const body = metarRaw.toUpperCase().split(/\bRMK\b/)[0] ?? metarRaw.toUpperCase();
    const wind = body.match(/\b(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?KT\b/);
    if (wind) {
      const token = wind[0];
      const dirRaw = wind[1] ?? '';
      const speed = Number(wind[2] ?? '0');
      if (dirRaw === 'VRB' || dirRaw === '000' || speed <= 5) {
        return make('south', 'calm-default', `WIND ${token} · CALM → SOUTH`);
      }
      const dir = Number(dirRaw);
      // RWY 021° / 201° perpendiculars are 111° and 291°.
      if (Number.isFinite(dir) && dir > 111 && dir < 291) {
        return make('south', 'metar', `METAR ${token} → SOUTH`);
      }
      return make('north', 'metar', `METAR ${token} → NORTH`);
    }
  }

  return make('south', 'calm-default', 'CALM DEFAULT → SOUTH');
};

/** SOP 2-1-1 & Appendix 5: LC1 (118.600) owns 02L/20R, 02C/20C, 13/31; LC2* (132.350) owns 02R/20L. */
export const getKbnaLocalSector = (runway: string | null | undefined): KmemLocalSector | null => {
  const clean = normalizeKbnaRunway(runway);
  if (!clean) return null;
  if (clean === '02R' || clean === '20L') return { id: 'LC2', frequency: '132.350' };
  if (clean === '02L' || clean === '02C' || clean === '20R' || clean === '20C' || clean === '13' || clean === '31') {
    return { id: 'LC1', frequency: '118.600' };
  }
  return null;
};

export const normalizeKbnaRunway = (runway: string | null | undefined): string => {
  const clean = (runway ?? '').trim().toUpperCase().split('/')[0] ?? '';
  if (clean === '2L' || clean === '2C' || clean === '2R') return `0${clean}`;
  return clean;
};

/** SOP 4-1-5 + ZME Ref Card: Resolve KBNA heading & RWY 13/31 resume fix dynamically. */
export const resolveKbnaHeading = (
  check: KmemDepartureCheck,
  activeRunway?: string | null,
): { heading: string | null; rnavInitialFix: string | null; note: string | null } => {
  const rwy = normalizeKbnaRunway(activeRunway || check.assignedRunway);
  const spec = check.currentProcedure
    ? KBNA_SID_BY_KEY.get(check.currentProcedure.replace(/\d$/, '')) ?? null
    : null;
  const isEast = check.side === 'EAST';

  if (rwy === '13') {
    // SOP 4-1-5.c + ZME Ref Card: RWY 13 -> DRE 110/150/180, DRW 260 (RH / vectors to resume waypoint)
    return {
      heading: isEast ? '110 / 150 / 180' : '260',
      rnavInitialFix: null,
      note: spec ? `RWY 13: RH/引导接入 ${spec.rwy1331Fix} (ZME Ref)` : null,
    };
  }
  if (rwy === '31') {
    // SOP 4-1-5.d/e + ZME Ref Card: RWY 31 -> DRW 1 DME 280, DRE 050 (RH / vectors to resume waypoint)
    const base = isEast ? '050' : '1 DME 280';
    const heading =
      spec?.straight31Heading && spec.straight31Heading !== base
        ? `${base} (S31: ${spec.straight31Heading})`
        : base;
    return {
      heading,
      rnavInitialFix: null,
      note: spec ? `RWY 31: RH/引导接入 ${spec.rwy1331Fix} (ZME Ref)` : null,
    };
  }
  if (rwy.startsWith('02')) {
    return {
      heading: spec ? spec.dta02 : isEast ? '055' : check.sector === 'NORTH' ? '020' : '345',
      rnavInitialFix: check.headingMode === 'rnav' && spec ? spec.initFix02 : null,
      note: null,
    };
  }
  if (rwy.startsWith('20')) {
    return {
      heading: spec ? spec.dta20 : isEast ? '160' : '250',
      rnavInitialFix: check.headingMode === 'rnav' && spec ? spec.initFix20 : null,
      note: null,
    };
  }
  return {
    heading: check.initialHeading,
    rnavInitialFix: check.rnavInitialFix ?? null,
    note: null,
  };
};

/** SOP 4-1-4 / 4-2-1.c / 5-1-1.c / 5-2-2.c / 5-2-6 + ZME Ref Card arrival reference for KBNA arrivals. */
export const analyzeKbnaArrival = (flow: KmemFlow): KmemArrivalCrdaCheck => ({
  applicable: true,
  flow,
  authorizedRwy27: true,
  headerLabel: `KBNA ${flow.toUpperCase()} ARRIVAL`,
  statusLabel: flow === 'north' ? '02L/02C/02R (2.5NM)' : '20R/20L (2.5NM)',
  reason:
    flow === 'north'
      ? 'FRW 133.0: 02L/02C · FRE 124.75: 02R · 2.5NM 间隔批准 · 13/31 落场需协调塔台 (5-1-1.c) · ZME Ref: 喷气 DESCEND VIA (CHSNE3/PASLY5/RYYMN3/SWFFT3), 涡桨 DCT KBNA @ 7000/8000, 活塞 @ 5000/6000'
      : 'FRW 133.0: 20R · FRE 124.75: 20L (CALM) · 2.5NM 间隔批准 · 13/31 落场需协调塔台 (5-1-1.c) · ZME Ref: 喷气 DESCEND VIA (CHSNE3/PASLY5/RYYMN3/SWFFT3), 涡桨 DCT KBNA @ 7000/8000, 活塞 @ 5000/6000',
  warnRunways: ['13', '31'],
});

const sectorFromBearing = (bearing: number): KmemSector => {
  if (bearing >= 315 || bearing < 45) return 'NORTH';
  if (bearing >= 45 && bearing < 135) return 'EAST';
  if (bearing >= 135 && bearing < 225) return 'SOUTH';
  return 'WEST';
};

// KBNA DRW/DRE split: GDOGG (355°) & KRSTA (020°) are DRW (West); CHADM (079°) through FLAME (188°) are DRE (East).
const sideFromBearing = (bearing: number): KmemSide =>
  bearing >= 40 && bearing < 200 ? 'EAST' : 'WEST';

const buildKbnaClearanceText = (params: {
  callsign: string;
  destIcao: string;
  destLabel: string;
  beacon: string;
  isVfr: boolean;
  isJwnMqyLowVfr: boolean;
  isLocalIfr: boolean;
  isTurbojet: boolean;
  procedureKind: KmemDepartureCheck['procedureKind'];
  currentProcedure: string | null;
  transition: string | null;
  firstToken: string;
  initialHeading: string | null;
  rnavInitialFix: string | null;
  climbViaSid: 'full' | 'except-4000' | 'maintain';
  initialAltitudeFt: number;
  patternAltitudeFt: number;
  filedAltFt: number | null;
}): string => {
  const cs = params.callsign || 'AIRCRAFT';
  const sqk = params.beacon ? `Squawk ${params.beacon}.` : 'Squawk assigned.';

  if (params.isVfr) {
    if (!params.destIcao || params.destIcao === KBNA_ICAO) {
      return `${cs}, cleared for VFR pattern work, maintain pattern altitude ${params.patternAltitudeFt.toLocaleString()} (${params.isTurbojet ? 'JET' : 'PROP'}). ${sqk}`;
    }
    if (params.isJwnMqyLowVfr) {
      const twrFreq = params.destIcao === 'KJWN' ? '118.600' : '118.600 / 132.350';
      return `${cs}, VFR to ${params.destLabel} below 3,000, remain on Nashville Tower ${twrFreq} (SOP 2-1-2.d). ${sqk}`;
    }
    const vfrAlt =
      params.filedAltFt !== null && params.filedAltFt < 18_000
        ? `maintain VFR at or below ${formatAltShort(params.filedAltFt)}`
        : 'maintain VFR at or below 3,000';
    return `${cs}, cleared out of Nashville Class Charlie airspace, ${vfrAlt}. ${sqk}`;
  }

  const dest = params.destLabel || 'DESTINATION';
  if (params.isLocalIfr) {
    const limit = !params.destIcao || params.destIcao === KBNA_ICAO ? 'BNA VORTAC' : dest;
    return `${cs}, cleared to ${limit}, radar vectors, maintain ${params.initialAltitudeFt.toLocaleString()}. ${sqk}`;
  }

  let routePart = 'as filed';
  if (params.procedureKind === 'rnav-sid' && params.currentProcedure && params.isTurbojet) {
    routePart = params.transition
      ? `${params.currentProcedure} departure, ${params.transition} transition, then as filed`
      : `${params.currentProcedure} departure, then as filed`;
  } else if (params.procedureKind === 'rnav-sid' && !params.isTurbojet) {
    routePart = `NASHV${NASHV_CURRENT_NUMBER} departure (amend from ${params.currentProcedure ?? params.firstToken}), then as filed`;
  } else if (params.procedureKind === 'nashv') {
    routePart = `NASHV${NASHV_CURRENT_NUMBER} departure, then as filed`;
  } else if (params.firstToken) {
    routePart = `radar vectors ${params.firstToken}, then as filed`;
  }

  let altPart: string;
  if (params.climbViaSid === 'full') {
    const expectPart =
      params.filedAltFt !== null && params.filedAltFt > 15_000
        ? `, expect ${formatAltShort(params.filedAltFt)} 10 min after dep`
        : '';
    altPart = `Climb via SID${expectPart}`;
  } else if (params.climbViaSid === 'except-4000') {
    const expectPart =
      params.filedAltFt !== null && params.filedAltFt > 4000
        ? `, expect ${formatAltShort(params.filedAltFt)} 10 min after dep`
        : '';
    altPart = `Climb via SID except maintain 4,000${expectPart}`;
  } else {
    const hdgPrefix =
      params.procedureKind === 'nashv'
        ? params.initialHeading
          ? `Fly heading ${params.initialHeading}, `
          : 'Fly assigned heading, '
        : '';
    const expectPart =
      params.filedAltFt !== null && params.filedAltFt > params.initialAltitudeFt
        ? `, expect ${formatAltShort(params.filedAltFt)} 10 min after dep`
        : '';
    altPart = `${hdgPrefix}Maintain ${params.initialAltitudeFt.toLocaleString()}${expectPart}`;
  }

  const takeoffCue =
    params.climbViaSid !== 'maintain' && params.rnavInitialFix
      ? ` (TWR: RNAV to ${params.rnavInitialFix})`
      : params.climbViaSid === 'maintain' && params.initialHeading
        ? ` (HDG ${params.initialHeading})`
        : '';

  return `${cs}, cleared to ${dest}, ${routePart}. ${altPart}. ${sqk}${takeoffCue}`;
};

/* ------------------------------------------------------------------ *
 * Main KBNA Analyzer
 * ------------------------------------------------------------------ */

export const analyzeKbnaDeparture = (
  input: KmemCheckInput,
  flow: KmemFlow,
  airportsById?: ReadonlyMap<string, VatsimAirport>,
): KmemDepartureCheck => {
  const empty = (applicable = false): KmemDepartureCheck => ({
    airportIcao: KBNA_ICAO,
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
    gateGroup: null,
    assignedRunway: null,
    eligibleRunways: [],
    localSector: null,
    departureRadar: null,
    initialHeading: null,
    headingMode: null,
    rnavInitialFix: null,
    initialAltitudeFt: 4000,
    initialAltitudeLabel: null,
    patternAltitudeFt: 2100,
    airspaceNote: 'LC DEP 4000 / ARR 2000',
    pdcRef: '2-1-3 vTDLS',
    proceduralNote: null,
    clearanceText: null,
    issues: [],
    highestSeverity: null,
    primaryBadge: null,
  });

  if (input.facilityId.toUpperCase() !== KBNA_ICAO || input.kind !== 'departure') {
    return empty(false);
  }

  const filing = input.vatsimFlightPlan;
  const filedAltFt = parseAltitudeFeet(filing?.altitude || input.requestedAlt);
  const isTurbojet = isTurbojetAircraft(input.aircraftType, filing, filedAltFt);
  const patternAltitudeFt = isTurbojet ? 2100 : 1600; // SOP 4-1-2.b
  const baseMaintainAltFt = filedAltFt !== null ? Math.min(4000, filedAltFt) : 4000; // SOP 2-1-2.c

  if (!input.hasFlightPlan) {
    return {
      ...empty(true),
      isTurbojet,
      initialAltitudeFt: baseMaintainAltFt,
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

  if (depIcao && depIcao !== KBNA_ICAO) {
    addIssue({
      code: 'DEP ERR',
      severity: 'error',
      title: `起飞机场错误 (${depIcao})`,
      detail: `当前飞机位于 KBNA 地面，但飞行计划申报的起飞机场为 ${depIcao}，需确认是否未更新航段。`,
      sopRef: 'KBNA DEL',
    });
  }

  const destAirport = destIcao ? airportsById?.get(destIcao) : undefined;
  const destDistNm = destAirport
    ? distanceNm(KBNA_LAT, KBNA_LON, destAirport.latitude, destAirport.longitude)
    : null;
  const destBearing =
    destAirport && destIcao !== KBNA_ICAO
      ? initialBearingDeg(KBNA_LAT, KBNA_LON, destAirport.latitude, destAirport.longitude)
      : null;

  const isLocalIfr =
    !isVfr &&
    Boolean(
      destIcao &&
        (BNA_LOCAL_SATELLITES.has(destIcao) || (destDistNm !== null && destDistNm <= 30)),
    );
  const isJwnMqyLowVfr =
    isVfr && BNA_TWR_VFR_SATELLITES.has(destIcao) && (filedAltFt === null || filedAltFt < 3000);

  const tokens = tokenizeRoute(input.route, ['KBNA', 'BNA']);
  const firstToken = tokens[0] ?? '';

  let procedureKind: KmemDepartureCheck['procedureKind'] = isVfr
    ? 'vfr'
    : isLocalIfr
      ? 'local'
      : 'no-sid';
  let filedProcedure: string | null = null;
  let currentProcedure: string | null = null;
  let transition: string | null = null;
  let matchedSpec: KbnaSidSpec | null = null;
  let matchedSaidFix: (typeof KBNA_SAID_FIXES)[string] | null = null;

  if (!isVfr && !tokens.length) {
    if (!isLocalIfr) {
      addIssue({
        code: 'NO RTE',
        severity: 'error',
        title: '缺少 IFR 离场航路',
        detail: 'IFR 飞行计划航路为空，请核实完整放行航路或按 KBNA SOP 发放标准离场程序。',
        sopRef: 'SOP 2-1-2',
      });
    }
  } else if (firstToken) {
    // 1. Check conventional NASHV7 radar-vectors SID
    const nashvMatch = firstToken.match(/^NASHV(\d)?$/);
    if (nashvMatch) {
      procedureKind = 'nashv';
      const filedNum = nashvMatch[1] ? Number(nashvMatch[1]) : null;
      currentProcedure = `NASHV${NASHV_CURRENT_NUMBER}`;
      filedProcedure = firstToken;

      if (filedNum === null) {
        addIssue({
          code: 'SID #',
          severity: 'warn',
          title: `NASHV 离场缺少版本号 (${firstToken})`,
          detail: `当前有效导航数据版本为 NASHV${NASHV_CURRENT_NUMBER}，建议补全版本号。`,
          sopRef: 'CIFP 2611',
        });
      } else if (filedNum !== NASHV_CURRENT_NUMBER) {
        addIssue({
          code: 'OLD SID',
          severity: 'warn',
          title: `旧版 NASHV 离场 (${firstToken})`,
          detail: `当前有效导航数据版本为 NASHV${NASHV_CURRENT_NUMBER}（申报为 ${firstToken}）。`,
          sopRef: 'CIFP 2611',
        });
      }

      const nextToken = tokens.slice(1).find((token) => token !== 'DCT' && token !== 'DIRECT') ?? '';
      if (nextToken) {
        const nextRoot = nextToken.match(/^([A-Z]{3,6})\d?$/)?.[1] ?? nextToken;
        const conflictRnav = KBNA_SID_BY_KEY.get(nextRoot) ?? null;
        if (conflictRnav) {
          addIssue({
            code: 'BAD TRANS',
            severity: 'error',
            title: `混用离场程序 (${firstToken} + ${nextToken})`,
            detail: `${nextToken} 为 KBNA RNAV SID（${conflictRnav.root}${conflictRnav.currentNumber}），请勿与 NASHV${NASHV_CURRENT_NUMBER} 同时申报。`,
            sopRef: 'SOP 2-1-2 / CIFP 2611',
          });
        } else if (KBNA_SAID_FIXES[nextToken]) {
          matchedSaidFix = KBNA_SAID_FIXES[nextToken] ?? null;
        }
      }
    } else {
      // 2. Check 9 KBNA RNAV SIDs
      const sidMatch = firstToken.match(/^([A-Z]{3,6})(\d)$/);
      const rootKey = sidMatch ? sidMatch[1] ?? '' : firstToken;
      const filedNum = sidMatch ? Number(sidMatch[2]) : null;
      const rnavSpec = KBNA_SID_BY_KEY.get(rootKey) ?? null;

      if (rnavSpec) {
        procedureKind = 'rnav-sid';
        matchedSpec = rnavSpec;
        currentProcedure = `${rnavSpec.root}${rnavSpec.currentNumber}`;
        filedProcedure = firstToken;
        const nextToken = tokens.slice(1).find((token) => token !== 'DCT' && token !== 'DIRECT') ?? '';
        if (nextToken && rnavSpec.enrouteTransitions.includes(nextToken)) {
          transition = nextToken;
        } else if (nextToken) {
          const otherSid = KBNA_TRANS_BY_KEY.get(nextToken);
          if (otherSid && otherSid.root !== rnavSpec.root) {
            addIssue({
              code: 'BAD TRANS',
              severity: 'error',
              title: `离场过渡点不匹配 (${nextToken})`,
              detail: `${nextToken} 属于 ${otherSid.root}${otherSid.currentNumber}，而 ${currentProcedure} 的发布过渡点为 ${rnavSpec.enrouteTransitions.join('/')}，请核实航路。`,
              sopRef: 'CIFP 2611',
            });
          } else if (/^NASHV\d?$/.test(nextToken)) {
            addIssue({
              code: 'BAD TRANS',
              severity: 'error',
              title: `重复/混用离场程序 (${firstToken} + ${nextToken})`,
              detail: `航路同时包含 RNAV SID ${currentProcedure} 与 ${nextToken}，请仅保留一条离场程序。`,
              sopRef: 'SOP 2-1-2',
            });
          }
        }

        if (!isTurbojet) {
          const typeLabel = input.aircraftType.trim().toUpperCase() || 'PROP';
          addIssue({
            code: 'PROP≠RNAV',
            severity: 'error',
            title: `PROP 机型禁止使用 RNAV 离场 (${currentProcedure})`,
            detail: `识别为螺旋桨/涡桨机型（${typeLabel}），不可放行 KBNA 喷气机 RNAV SID ${currentProcedure}。请改用 NASHV${NASHV_CURRENT_NUMBER} 或无 SID 雷达引导离场，保持 4,000 ft（SOP 2-1-2.c），由塔台给航向进入 ${rnavSpec.radar}（SOP 4-1-5.f），起落航线 1,600 ft（SOP 4-1-2.b）。`,
            sopRef: 'SOP 2-1-2.c / 4-1-5.f',
          });
        } else {
          if (filedNum === null) {
            addIssue({
              code: 'SID #',
              severity: 'warn',
              title: `离场程序缺少版本号 (${firstToken})`,
              detail: `航路首点 ${firstToken} 对应 RNAV SID ${currentProcedure}，建议核实是否遗漏 SID 版本号。`,
              sopRef: 'CIFP 2611',
            });
          } else if (filedNum !== rnavSpec.currentNumber) {
            addIssue({
              code: 'OLD SID',
              severity: 'warn',
              title: `旧版离场程序 (${firstToken})`,
              detail: `当前有效版本为 ${currentProcedure}，飞行计划申报的是旧版 ${firstToken}。`,
              sopRef: 'CIFP 2611',
            });
          }

          if (hasExplicitNonRnavEquipment(filing)) {
            addIssue({
              code: 'NO RNAV',
              severity: 'error',
              title: '设备后缀不支持 RNAV SID',
              detail: `申报的设备能力不包含 RNAV/GNSS，无法执行 ${currentProcedure}，请改用 NASHV${NASHV_CURRENT_NUMBER} 或雷达引导（保持 4,000 ft）。`,
              sopRef: 'SOP 2-1-2.c',
            });
          }
        }
      } else {
        // 3. Check SAID non-SID fixes (EVVAN / HGGRD) or foreign SID / No SID
        if (KBNA_SAID_FIXES[firstToken]) {
          matchedSaidFix = KBNA_SAID_FIXES[firstToken] ?? null;
        }
        if (!isVfr && !isLocalIfr) {
          if (/^[A-Z]{4,5}\d$/.test(firstToken)) {
            addIssue({
              code: 'BAD SID',
              severity: 'error',
              title: `非 KBNA 有效离场程序 (${firstToken})`,
              detail: `${firstToken} 不属于 KBNA 已发布的 9 条 RNAV SID 或 NASHV${NASHV_CURRENT_NUMBER}，请核实修正航路。`,
              sopRef: 'SOP 2-1-2 / CIFP 2611',
            });
          } else if (isTurbojet) {
            addIssue({
              code: 'NO SID',
              severity: 'warn',
              title: '未申报 KBNA 标准离场程序',
              detail: `IFR 喷气机未申报 KBNA RNAV SID（首点 ${firstToken}）；若按无 SID 放行，须指示保持 4,000 ft（SOP 2-1-2.c）并按 SOP 4-1-5 分配 DTA 初始航向。`,
              sopRef: 'SOP 2-1-2.c / 4-1-5',
            });
          }
        }
      }
    }
  }

  // 4. Direction vs Destination Bearing Sanity Check (for destinations > 40 NM away)
  if (matchedSpec && !(procedureKind === 'rnav-sid' && !isTurbojet)) {
    if (destBearing !== null && (destDistNm === null || destDistNm > 40)) {
      const procName = `${matchedSpec.root}${matchedSpec.currentNumber}`;
      const diff = angularDiffDeg(matchedSpec.bearing, destBearing);
      if (diff > 115) {
        addIssue({
          code: 'DIR ERR',
          severity: 'warn',
          title: `离场方向与目的地 ${destIcao} 相反`,
          detail: `${procName} 离场方位约 ${String(Math.round(matchedSpec.bearing)).padStart(3, '0')}°（${matchedSpec.radar}），但目的地 ${destIcao} 位于 ${String(Math.round(destBearing)).padStart(3, '0')}°（夹角 ${Math.round(diff)}°），请核实是否选错离场。`,
          sopRef: 'SOP 4-1-5',
        });
      }
    }
  }

  // 5. FAA 7110.65 / 14 CFR 91.179 & 91.159 / SOP 4-1-2 Cruising Altitude & ZME External LOAs
  collectCruisingAltitudeIssues({
    filedAltFt,
    isVfr,
    isLocalIfr,
    destIcao,
    destBearing,
    destDistNm,
    magVarWestDeg: KBNA_MAG_VAR_WEST,
    vfrMinAglRefFt: 3600,
    addIssue,
  });

  const loaNote = collectZmeLoaIssues({
    originIcao: KBNA_ICAO,
    destIcao,
    tokens,
    filedAltFt,
    isVfr,
    isLocalIfr,
    isTurbojet,
    isNonRnav: hasExplicitNonRnavEquipment(filing),
    addIssue,
  });

  // 6. Determine DRW/DRE Sector, Runway, Heading, Initial Waypoint & Climb Clearance
  let sector: KmemSector | null = matchedSpec?.sector ?? matchedSaidFix?.sector ?? null;
  let side: KmemSide | null = matchedSpec?.side ?? matchedSaidFix?.side ?? null;
  let radar: 'DRW' | 'DRE' | null = matchedSpec?.radar ?? matchedSaidFix?.radar ?? null;

  if (!side && destBearing !== null) {
    sector = sectorFromBearing(destBearing);
    side = sideFromBearing(destBearing);
    radar = side === 'EAST' ? 'DRE' : 'DRW';
  } else if (!side && isLocalIfr) {
    sector = 'NORTH';
    side = 'WEST';
    radar = 'DRW';
  }

  // SOP 4-1-4: NORTH departs 02L (DRW/West) & 02R (DRE/East); SOUTH departs 20R (DRW/West) & 20C (DRE/East).
  let assignedRunway: string | null = null;
  let eligibleRunways: readonly string[] = [];
  if (side) {
    if (flow === 'north') {
      assignedRunway = side === 'WEST' ? '02L' : '02R';
      eligibleRunways = side === 'WEST' ? ['02L', '02R'] : ['02R', '02L'];
    } else {
      assignedRunway = side === 'WEST' ? '20R' : '20C';
      eligibleRunways = side === 'WEST' ? ['20R', '20C'] : ['20C', '20R'];
    }
  }

  const localSector = getKbnaLocalSector(assignedRunway);
  const departureRadar = radar === 'DRE' ? 'DRE 118.400' : radar === 'DRW' ? 'DRW 119.350' : null;
  const gateGroup = matchedSpec
    ? `${matchedSpec.radar} · ${matchedSpec.saidCode}`
    : matchedSaidFix
      ? `${matchedSaidFix.radar} · ${matchedSaidFix.saidCode}`
      : radar;

  const isRnavJet = procedureKind === 'rnav-sid' && isTurbojet;
  const rnavInitialFix = isRnavJet && matchedSpec
    ? flow === 'north'
      ? matchedSpec.initFix02
      : matchedSpec.initFix20
    : null;

  let initialHeading: string | null = null;
  if (isLocalIfr) {
    initialHeading = 'RWY HDG';
  } else if (matchedSpec) {
    initialHeading = flow === 'north' ? matchedSpec.dta02 : matchedSpec.dta20;
  } else if (side) {
    if (flow === 'north') {
      initialHeading = side === 'EAST' ? '055' : sector === 'NORTH' ? '020' : '345';
    } else {
      initialHeading = side === 'EAST' ? '160' : '250';
    }
  }

  const headingMode: KmemHeadingMode | null = !initialHeading
    ? null
    : isLocalIfr
      ? 'rwy-hdg'
      : isRnavJet
        ? 'rnav'
        : 'assigned';

  // SOP 2-1-2: RNAV SID >= 15,000 => "climb via SID"; < 15,000 => "climb via SID except maintain 4,000";
  // Prop or No SID or NASHV7 => maintain 4,000.
  let climbViaSid: 'full' | 'except-4000' | 'maintain' = 'maintain';
  let initialAltitudeLabel: string | null = null;
  if (!isVfr && !isLocalIfr && isRnavJet) {
    if (filedAltFt !== null && filedAltFt < 15_000) {
      climbViaSid = 'except-4000';
      initialAltitudeLabel = 'CVS EXCEPT 4,000';
    } else {
      climbViaSid = 'full';
      initialAltitudeLabel = 'CLIMB VIA SID';
    }
  }

  const proceduralNote = isJwnMqyLowVfr
    ? `SOP 2-1-2.d: VFR <3,000 去 ${destIcao} 分配塔台频率`
    : matchedSpec
      ? flow === 'north'
        ? matchedSpec.northNote ?? null
        : matchedSpec.southNote ?? null
      : initialHeading === '345'
        ? '345 HDG: RWY HDG TO 3NM (4-1-5.b)'
        : null;

  const destLabel =
    destIcao && isUnitedStatesAirport(destIcao) && destAirport?.name.trim()
      ? destAirport.name.trim()
      : destIcao;

  const clearanceText = buildKbnaClearanceText({
    callsign: (input.callsign ?? '').trim().toUpperCase(),
    destIcao,
    destLabel,
    beacon: (input.beacon ?? '').trim(),
    isVfr,
    isJwnMqyLowVfr,
    isLocalIfr,
    isTurbojet,
    procedureKind,
    currentProcedure,
    transition,
    firstToken,
    initialHeading,
    rnavInitialFix,
    climbViaSid,
    initialAltitudeFt: baseMaintainAltFt,
    patternAltitudeFt,
    filedAltFt,
  });

  issues.sort((left, right) => {
    if (left.severity === right.severity) return 0;
    return left.severity === 'error' ? -1 : 1;
  });

  return {
    airportIcao: KBNA_ICAO,
    applicable: true,
    hasFlightPlan: true,
    flow,
    procedureKind,
    filedProcedure,
    currentProcedure,
    transition,
    isTurbojet,
    sector,
    side,
    gateGroup,
    assignedRunway,
    eligibleRunways,
    localSector,
    departureRadar,
    initialHeading,
    headingMode,
    rnavInitialFix,
    initialAltitudeFt: baseMaintainAltFt,
    initialAltitudeLabel,
    patternAltitudeFt,
    airspaceNote: 'LC DEP 4000 / ARR 2000',
    pdcRef: '2-1-3 vTDLS',
    proceduralNote,
    loaNote,
    clearanceText,
    issues,
    highestSeverity: issues[0]?.severity ?? null,
    primaryBadge: issues[0]?.code ?? null,
  };
};
