import type { FlightPlan, StripSnapshot, VatsimFlightPlanData } from '../types';
import type { VatsimAirport, VatsimController } from './vatsim';
import { distanceNm, isUnitedStatesAirport } from './vatsim';

/* ------------------------------------------------------------------ *
 * KMEM (Memphis Intl) ATCT SOP V2.2 + ZME Reference Card & MEM
 * Departure Reference — Departure Route Check, LOA & Runway Engine
 * (supplemented with Navigraph CIFP 2611)
 * ------------------------------------------------------------------ */

export const KMEM_ICAO = 'KMEM';
const KMEM_LAT = 35.042417;
const KMEM_LON = -89.976667;

export type SopAirportIcao = 'KMEM' | 'KBNA' | 'KFSM';
export type KmemFlow = 'north' | 'south';
export type KmemFlowMode = 'auto' | 'north' | 'south';
export type SopFlow = 'north' | 'south' | 'east' | 'west';
export type SopFlowMode = 'auto' | SopFlow;
export type KmemM03Mode = 'auto' | 'open' | 'closed';
export type KmemSector = 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
export type KmemSide = 'WEST' | 'EAST';
export type KmemIssueSeverity = 'error' | 'warn';
export type KmemM03Rule = 'none' | 'night-window' | 'always';
export type KmemHeadingMode = 'rnav' | 'assigned' | 'rwy-hdg';

export interface KmemLocalSector {
  id: 'LC' | 'LC1' | 'LC2' | 'LC3';
  frequency: string;
}

export interface KmemArrivalCrdaCheck {
  applicable: boolean;
  flow: SopFlow;
  authorizedRwy27: boolean;
  reason: string;
  headerLabel?: string;
  statusLabel?: string;
  warnRunways?: readonly string[];
}

export interface KmemRouteIssue {
  code: string;
  severity: KmemIssueSeverity;
  title: string;
  detail: string;
  sopRef: string;
}

export interface KmemFlowResolution {
  flow: SopFlow;
  source: 'manual' | 'atis' | 'metar' | 'calm-default';
  reason: string;
  departingRunways: readonly string[];
  arrivingRunways: readonly string[];
}

export interface KmemM03WindowStatus {
  localTime: string;
  inNightWindow: boolean;
  nightSidsOpen: boolean;
  mode: KmemM03Mode;
}

export interface KmemDepartureCheck {
  airportIcao?: SopAirportIcao;
  applicable: boolean;
  hasFlightPlan: boolean;
  flow: SopFlow;
  procedureKind: 'rnav-sid' | 'elvis' | 'nashv' | 'no-sid' | 'vfr' | 'local' | 'no-fp';
  filedProcedure: string | null;
  currentProcedure: string | null;
  transition: string | null;
  isTurbojet: boolean;
  sector: KmemSector | null;
  side: KmemSide | null;
  destBearing?: number | null;
  gateGroup: string | null;
  assignedRunway: string | null;
  eligibleRunways: readonly string[];
  localSector: KmemLocalSector | null;
  departureRadar?: string | null;
  initialHeading: string | null;
  headingMode: KmemHeadingMode | null;
  rnavInitialFix?: string | null;
  initialAltitudeFt: number;
  initialAltitudeLabel?: string | null;
  patternAltitudeFt: number;
  airspaceNote?: string;
  pdcRef?: string;
  proceduralNote?: string | null;
  loaNote?: string | null;
  clearanceText: string | null;
  issues: KmemRouteIssue[];
  highestSeverity: KmemIssueSeverity | null;
  primaryBadge: string | null;
}

interface ProcedureSpec {
  root: string;
  currentNumber?: number;
  aliases: readonly string[];
  enrouteTransition?: string;
  bearing: number;
  sector: KmemSector;
  side: KmemSide;
  northGroup: 'BEEAL' | 'DLONG' | 'SLONN' | 'JAAXX';
  northHeading: string;
  /** Initial RNAV fix on RWY 18L / 18C (ZME Ref Card & MEM Departure Ref) */
  southFix18LC: 'CHETO' | 'RIBZZ' | 'GADEC';
  /** Initial RNAV fix on RWY 18R (ZME Ref Card & MEM Departure Ref) */
  southFix18R: 'CHETO' | 'RIBZZ' | 'EMIIT' | 'HURTN';
  southHeading: string;
  /** MEM Departure Reference Page 2: OLEMS# / SONEI prefers 18C in South ops. */
  preferredSouthRunway?: '18C' | '18R';
  m03Rule: KmemM03Rule;
  minAltitudeFt?: number;
}

const ELVIS_CURRENT_NUMBER = 4;

/**
 * All 18 KMEM RNAV SIDs (CIFP 2611 + ZME MEM ATCT SOP V2.2 2-1-3 & 4-1-5).
 * Includes known SOP spelling variants (NIKIE/NIKEI, CHLDER/CHLDR) and 3-letter codes.
 */
const RNAV_SIDS: readonly ProcedureSpec[] = [
  // WEST — BEEAL (North HDG 330) / GADEC(18L/C) or EMIIT/HURTN(18R) (South HDG 180) — SOUTH sector
  {
    root: 'PIEPE',
    currentNumber: 6,
    aliases: [],
    enrouteTransition: 'IBUFY',
    bearing: 189,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'EMIIT',
    southHeading: '180',
    m03Rule: 'none',
  },
  {
    root: 'OLEMS',
    currentNumber: 6,
    aliases: ['OMS'],
    enrouteTransition: 'LEYIK',
    bearing: 156,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'EMIIT',
    southHeading: '180',
    preferredSouthRunway: '18C',
    m03Rule: 'night-window',
  },
  {
    root: 'BINKY',
    currentNumber: 6,
    aliases: ['BNK'],
    enrouteTransition: 'BASBE',
    bearing: 217,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'HURTN',
    southHeading: '180',
    m03Rule: 'night-window',
  },
  {
    root: 'AUTMN',
    currentNumber: 6,
    aliases: ['AUT'],
    enrouteTransition: 'LUVEC',
    bearing: 231,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'HURTN',
    southHeading: '180',
    m03Rule: 'night-window',
  },

  // WEST — BEEAL (North HDG 330) / CHETO (South HDG 200) — WEST sector
  {
    root: 'CHLDR',
    currentNumber: 5,
    aliases: ['CHLDER'],
    enrouteTransition: 'ANSWA',
    bearing: 258,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'DUCKZ',
    currentNumber: 5,
    aliases: [],
    enrouteTransition: 'HELAR',
    bearing: 268,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'ZUMIT',
    currentNumber: 5,
    aliases: [],
    enrouteTransition: 'FOXOM',
    bearing: 282,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'NIKEI',
    currentNumber: 5,
    aliases: ['NIKIE', 'NKE'],
    enrouteTransition: 'INAYO',
    bearing: 302,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'night-window',
  },
  {
    root: 'HOTRD',
    currentNumber: 5,
    aliases: ['HRD'],
    enrouteTransition: 'TOMKE',
    bearing: 318,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'night-window',
  },

  // WEST — DLONG (North HDG 350) / CHETO (South HDG 200) — NORTH sector
  {
    root: 'GRRIZ',
    currentNumber: 5,
    aliases: ['GRZ'],
    enrouteTransition: 'MIEDZ',
    bearing: 337,
    sector: 'NORTH',
    side: 'WEST',
    northGroup: 'DLONG',
    northHeading: '350',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'night-window',
  },
  {
    root: 'JTEEE',
    currentNumber: 5,
    aliases: [],
    enrouteTransition: 'ODATE',
    bearing: 355,
    sector: 'NORTH',
    side: 'WEST',
    northGroup: 'DLONG',
    northHeading: '350',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },

  // EAST — SLONN (North HDG 015) / RIBZZ (South HDG 165/160) — NORTH sector
  {
    root: 'SELPH',
    currentNumber: 7,
    aliases: [],
    enrouteTransition: 'OHULO',
    bearing: 11,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'CRSON',
    currentNumber: 7,
    aliases: [],
    enrouteTransition: 'HUMMS',
    bearing: 32,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'GENEH',
    currentNumber: 7,
    aliases: ['GEN'],
    enrouteTransition: 'NUYID',
    bearing: 47,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'night-window',
  },

  // EAST — JAAXX (North HDG 030) / RIBZZ (South HDG 165/160) — EAST sector
  {
    root: 'GOETZ',
    currentNumber: 7,
    aliases: [],
    enrouteTransition: 'DIYAB',
    bearing: 74,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'AZONE',
    currentNumber: 7,
    aliases: [],
    enrouteTransition: 'PITEW',
    bearing: 91,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'BBKNG',
    currentNumber: 7,
    aliases: [],
    enrouteTransition: 'KERMI',
    bearing: 102,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'GMBUD',
    currentNumber: 7,
    aliases: ['GMB'],
    enrouteTransition: 'JADET',
    bearing: 120,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'night-window',
  },
];

/**
 * All 18 ELVIS4 transitions (CIFP 2611 + ZME MEM ATCT SOP V2.2 2-1-3 & 4-1-5 + MEM Departure Ref).
 */
const ELVIS_TRANSITIONS: readonly ProcedureSpec[] = [
  // WEST — SOUTH sector (BEEAL / GADEC·EMIIT·HURTN)
  {
    root: 'SONEI',
    aliases: ['TS1'],
    bearing: 156,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'EMIIT',
    southHeading: '180',
    preferredSouthRunway: '18C',
    m03Rule: 'always',
    minAltitudeFt: 8000,
  },
  {
    root: 'STWOO',
    aliases: ['TS2'],
    bearing: 189,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'EMIIT',
    southHeading: '180',
    m03Rule: 'none',
  },
  {
    root: 'STREE',
    aliases: ['TS3'],
    bearing: 217,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'HURTN',
    southHeading: '180',
    m03Rule: 'night-window',
  },
  {
    root: 'SFOUR',
    aliases: ['TS4'],
    bearing: 231,
    sector: 'SOUTH',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'GADEC',
    southFix18R: 'HURTN',
    southHeading: '180',
    m03Rule: 'night-window',
  },

  // WEST — WEST sector (BEEAL / CHETO)
  {
    root: 'WONEE',
    aliases: ['TW1'],
    bearing: 258,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'WTWOO',
    aliases: ['TW2'],
    bearing: 268,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'WTREE',
    aliases: ['TW3'],
    bearing: 282,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },
  {
    root: 'WFOUR',
    aliases: ['TW4'],
    bearing: 302,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'night-window',
  },
  {
    root: 'WFIVE',
    aliases: ['TW5'],
    bearing: 318,
    sector: 'WEST',
    side: 'WEST',
    northGroup: 'BEEAL',
    northHeading: '330',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'night-window',
  },

  // WEST — NORTH sector (DLONG / CHETO)
  {
    root: 'NRONE',
    aliases: ['TN1'],
    bearing: 337,
    sector: 'NORTH',
    side: 'WEST',
    northGroup: 'DLONG',
    northHeading: '350',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'always',
    minAltitudeFt: 15000,
  },
  {
    root: 'NTWOO',
    aliases: ['NWTOO', 'TN2'],
    bearing: 355,
    sector: 'NORTH',
    side: 'WEST',
    northGroup: 'DLONG',
    northHeading: '350',
    southFix18LC: 'CHETO',
    southFix18R: 'CHETO',
    southHeading: '200',
    m03Rule: 'none',
  },

  // EAST — NORTH sector (SLONN / RIBZZ)
  {
    root: 'NTREE',
    aliases: ['TN3'],
    bearing: 11,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'NFOUR',
    aliases: ['TN4'],
    bearing: 32,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'NFIVE',
    aliases: ['TN5'],
    bearing: 47,
    sector: 'NORTH',
    side: 'EAST',
    northGroup: 'SLONN',
    northHeading: '015',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'night-window',
  },

  // EAST — EAST sector (JAAXX / RIBZZ)
  {
    root: 'EONEE',
    aliases: ['TE1'],
    bearing: 74,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'ETWOO',
    aliases: ['TE2'],
    bearing: 92,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'ETREE',
    aliases: ['TE3'],
    bearing: 102,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'none',
  },
  {
    root: 'EFOUR',
    aliases: ['TE4'],
    bearing: 120,
    sector: 'EAST',
    side: 'EAST',
    northGroup: 'JAAXX',
    northHeading: '030',
    southFix18LC: 'RIBZZ',
    southFix18R: 'RIBZZ',
    southHeading: '165 (18C) / 160 (18L)',
    m03Rule: 'night-window',
  },
];

const RNAV_SID_BY_KEY = new Map<string, ProcedureSpec>();
const RNAV_TRANS_BY_KEY = new Map<string, ProcedureSpec>();
for (const spec of RNAV_SIDS) {
  RNAV_SID_BY_KEY.set(spec.root, spec);
  for (const alias of spec.aliases) RNAV_SID_BY_KEY.set(alias, spec);
  if (spec.enrouteTransition) RNAV_TRANS_BY_KEY.set(spec.enrouteTransition, spec);
}

const ELVIS_TRANS_BY_KEY = new Map<string, ProcedureSpec>();
for (const spec of ELVIS_TRANSITIONS) {
  ELVIS_TRANS_BY_KEY.set(spec.root, spec);
  for (const alias of spec.aliases) ELVIS_TRANS_BY_KEY.set(alias, spec);
}

/** Common piston and turboprop (PROP) ICAO designators (including FedEx Feeders C208/C408/AT45/AT76). */
const NON_TURBOJET_TYPES = new Set([
  'C140', 'C150', 'C152', 'C162', 'C170', 'C172', 'C175', 'C177', 'C180', 'C182',
  'C185', 'C188', 'C195', 'C206', 'C207', 'C208', 'C210', 'C303', 'C310', 'C320',
  'C335', 'C336', 'C337', 'C340', 'C401', 'C402', 'C404', 'C408', 'C411', 'C414',
  'C421', 'C425', 'C441',
  'J3', 'PA11', 'PA12', 'PA14', 'PA18', 'PA20', 'PA22', 'PA23', 'PA24', 'PA25',
  'PA27', 'PA28', 'P28A', 'P28B', 'P28R', 'P28S', 'P28T', 'P28U', 'PA30', 'PA31',
  'PA32', 'P32R', 'P32T', 'PA34', 'PA36', 'PA38', 'PA44', 'PA46', 'P46T',
  'M500', 'M600', 'PAY1', 'PAY2', 'PAY3', 'PAY4',
  'SR20', 'SR22', 'S22T', 'DA20', 'DA40', 'DA42', 'DA50', 'DA62', 'DV20',
  'M20J', 'M20K', 'M20P', 'M20R', 'M20S', 'M20T', 'M20U', 'TB10', 'TB20', 'TB21', 'TBM7', 'TBM8', 'TBM9',
  'BE17', 'BE18', 'BE19', 'BE23', 'BE24', 'BE33', 'BE35', 'BE36', 'B36T', 'BE50', 'BE55',
  'BE58', 'BE60', 'BE76', 'BE77', 'BE95', 'BE99', 'BE9L', 'BE9T', 'BE10', 'BE20',
  'BE30', 'B350', 'B190', 'B18T', 'B60T',
  'PC6T', 'PC7', 'PC9', 'PC12', 'PC21', 'KODI', 'EPIC', 'EVOT', 'E350',
  'AT42', 'AT43', 'AT44', 'AT45', 'AT46', 'AT72', 'AT73', 'AT75', 'AT76',
  'DHC1', 'DHC2', 'DHC3', 'DHC4', 'DHC5', 'DHC6', 'DHC7', 'DH8A', 'DH8B', 'DH8C', 'DH8D',
  'SF34', 'SB20', 'SW2', 'SW3', 'SW4', 'E110', 'E120', 'E314',
  'JS31', 'JS32', 'JS41', 'ATP', 'P180', 'MU2',
  'AC11', 'AC50', 'AC56', 'AC68', 'AC6L', 'AC80', 'AC90', 'AC95',
  'F27', 'F50', 'D228', 'D328', 'L410', 'SH33', 'SH36', 'SC7', 'BN2P', 'BN2T', 'TRIS',
  'AN2', 'AN12', 'AN24', 'AN26', 'AN32',
  'C130', 'C30J', 'L100', 'C160', 'C212', 'C295', 'CN35', 'A400', 'DC3', 'DC4', 'DC6', 'CONI',
  'RV3', 'RV4', 'RV6', 'RV7', 'RV8', 'RV9', 'RV10', 'RV12', 'RV14',
  'AA1', 'AA5', 'M6', 'M7', 'P06T', 'P208', 'P202', 'P212', 'P68', 'P750', 'GA8',
  'CC19', 'CH7A', 'CH7B', 'DR40', 'HUSK', 'XL2', 'G115', 'G120', 'CTLS', 'VL3',
  'LNC2', 'LNC4', 'LNCE', 'LEG2', 'GLST', 'COZY', 'VEZE', 'LEZE',
  'B17', 'B25', 'P51', 'P38', 'P40', 'P47', 'F4U', 'SPIT', 'T6', 'T28', 'T34', 'T34P', 'T34T', 'TEX2',
  'R22', 'R44', 'R66', 'B06', 'B407', 'B412', 'EC35', 'EC45', 'AS50', 'S76', 'H60', 'UH60', 'A109', 'A139',
]);

const NON_RNAV_FAA_SUFFIXES = new Set(['X', 'T', 'U', 'D', 'B', 'A', 'M', 'N', 'P']);

/** Memphis terminal satellite airports (Appendix 1 local IFR clearances). */
const MEM_SATELLITE_AIRPORTS = new Set(['KMEM', 'KNQA', 'KOLV', 'KAWM', 'KMKL', 'KTUN', 'KFYE', 'KUTA', 'M01', 'M54']);

/* ------------------------------------------------------------------ *
 * Time, Wind, Flow & Geometry Helpers
 * ------------------------------------------------------------------ */

export const getKmemM03Window = (mode: KmemM03Mode, now = new Date()): KmemM03WindowStatus => {
  let hour = now.getUTCHours();
  let minute = now.getUTCMinutes();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((part) => part.type === 'hour')?.value);
    const m = Number(parts.find((part) => part.type === 'minute')?.value);
    if (Number.isFinite(h) && Number.isFinite(m)) {
      hour = h === 24 ? 0 : h;
      minute = m;
    }
  } catch {
    /* fallback to UTC if Intl timeZone is unavailable */
  }
  const localTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const inNightWindow = hour >= 2 && hour < 6;
  const nightSidsOpen = mode === 'open' ? true : mode === 'closed' ? false : inNightWindow;
  return { localTime, inNightWindow, nightSidsOpen, mode };
};

const extractAtisFlow = (atisList?: readonly VatsimController[]): { flow: KmemFlow; reason: string } | null => {
  if (!atisList?.length) return null;
  const kmemAtis = atisList
    .filter((entry) => {
      const cs = entry.callsign.toUpperCase();
      return cs.startsWith('KMEM_') || cs.startsWith('MEM_');
    })
    .sort((left, right) => {
      const rank = (cs: string) => (cs.includes('_D_') || cs.includes('_DEP_') ? 0 : cs.includes('_A_') || cs.includes('_ARR_') ? 2 : 1);
      return rank(left.callsign.toUpperCase()) - rank(right.callsign.toUpperCase());
    });

  for (const entry of kmemAtis) {
    const text = (entry.text_atis ?? []).join(' ').toUpperCase();
    if (!text) continue;
    const explicitDep = text.match(
      /(?:DEP(?:ARTING|ARTURE|TG|S)?|LANDING\s+AND\s+DEPARTING)[^.\n]{0,36}\b(?:RWYS?|RUNWAYS?)?\s*(18|36)[LCR]?\b/,
    );
    if (explicitDep) {
      const rwyGroup = explicitDep[1];
      if (rwyGroup === '18') return { flow: 'south', reason: 'ATIS DEP RWY 18' };
      if (rwyGroup === '36') return { flow: 'north', reason: 'ATIS DEP RWY 36' };
    }
    const genericRwy = text.match(/\b(?:RWYS?|RUNWAYS?)\s*(18|36)[LCR]\b/);
    if (genericRwy) {
      if (genericRwy[1] === '18') return { flow: 'south', reason: 'ATIS RWY 18' };
      if (genericRwy[1] === '36') return { flow: 'north', reason: 'ATIS RWY 36' };
    }
  }
  return null;
};

export const resolveKmemFlow = (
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
    departingRunways: flow === 'north' ? ['36L', '36C'] : ['18R', '18C'],
    arrivingRunways: flow === 'north' ? ['36L', '36R'] : ['18L', '18R'],
  });

  if (mode === 'north') return make('north', 'manual', 'MANUAL NORTH');
  if (mode === 'south') return make('south', 'manual', 'MANUAL SOUTH');

  const atisFlow = extractAtisFlow(atisList);
  if (atisFlow) return make(atisFlow.flow, 'atis', atisFlow.reason);

  if (metarRaw) {
    const body = metarRaw.toUpperCase().split(/\bRMK\b/)[0] ?? metarRaw.toUpperCase();
    const wind = body.match(/\b(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?KT\b/);
    if (wind) {
      const token = wind[0];
      const dirRaw = wind[1] ?? '';
      const speed = Number(wind[2] ?? '0');
      if (dirRaw === 'VRB' || dirRaw === '000' || speed <= 5) {
        return make('north', 'calm-default', `WIND ${token} · CALM → NORTH`);
      }
      const dir = Number(dirRaw);
      if (Number.isFinite(dir) && dir > 90 && dir < 270) {
        return make('south', 'metar', `METAR ${token} → SOUTH`);
      }
      return make('north', 'metar', `METAR ${token} → NORTH`);
    }
  }

  return make('north', 'calm-default', 'CALM DEFAULT → NORTH');
};

export const initialBearingDeg = (fromLat: number, fromLon: number, toLat: number, toLon: number): number => {
  const rad = Math.PI / 180;
  const lat1 = fromLat * rad;
  const lat2 = toLat * rad;
  const dLon = (toLon - fromLon) * rad;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};

export const angularDiffDeg = (a: number, b: number): number => {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
};

const sectorFromBearing = (bearing: number): KmemSector => {
  if (bearing >= 315 || bearing < 45) return 'NORTH';
  if (bearing >= 45 && bearing < 135) return 'EAST';
  if (bearing >= 135 && bearing < 225) return 'SOUTH';
  return 'WEST';
};

const sideFromBearing = (bearing: number): KmemSide =>
  bearing >= 10 && bearing < 150 ? 'EAST' : 'WEST';

export const parseAltitudeFeet = (raw: string | undefined | null): number | null => {
  if (!raw) return null;
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  const fl = clean.match(/^FL(\d{2,3})$/);
  if (fl) return Number(fl[1]) * 100;
  const f = clean.match(/^F(\d{2,3})$/);
  if (f) return Number(f[1]) * 100;
  const a = clean.match(/^A(\d{2,3})$/);
  if (a) return Number(a[1]) * 100;
  if (/^\d+$/.test(clean)) {
    const num = Number(clean);
    if (!Number.isFinite(num) || num <= 0) return null;
    return num <= 600 ? num * 100 : num;
  }
  return null;
};

export const isTurbojetAircraft = (
  aircraftType: string,
  filing: VatsimFlightPlanData | null,
  filedAltFt: number | null,
): boolean => {
  const rawCode =
    aircraftType.trim() ||
    filing?.aircraft_short?.trim() ||
    filing?.aircraft?.split('/')[0]?.trim() ||
    filing?.aircraft_faa?.replace(/^[A-Z]\//i, '').split('/')[0]?.trim() ||
    '';
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code && NON_TURBOJET_TYPES.has(code)) return false;
  if (code) {
    if (/^(B7|A3|A2\d|A19|A124|BCS|MD1|MD8|MD9|DC[89]|DC10|B3[789X]M|CRJ|E1[3479]|E75|E29|C25|C5[01256M]|C6[58]|C7[05]|CL3|CL6|GL[57EF]|GLF|G28|GA[567]|F2T|F90|FA[12578]|LJ\d|H25|HA4|HDJ|E5[045]|PRM|BE40|EA50|SF50|PC24|F70|F100|RJ\d|B46|C17|KC10|K35)/.test(code)) {
      return true;
    }
  }
  const tas = Number(filing?.cruise_tas ?? '');
  if (Number.isFinite(tas) && tas > 0) {
    if (tas < 270) return false;
    if (tas >= 300) return true;
  }
  const isLightWake =
    Boolean(filing?.aircraft.toUpperCase().includes('/L-')) ||
    Boolean(filing?.aircraft_faa.toUpperCase().startsWith('L/'));
  if (isLightWake && (filedAltFt === null || filedAltFt < 25_000)) return false;
  if (filedAltFt !== null && filedAltFt >= 25_000) return true;
  if (filing?.flight_rules === 'V') return false;
  return true;
};

export const hasExplicitNonRnavEquipment = (filing: VatsimFlightPlanData | null): boolean => {
  if (!filing) return false;
  const faa = filing.aircraft_faa.trim().toUpperCase();
  if (faa) {
    const parts = faa.split('/');
    const suffix = parts[parts.length - 1] ?? '';
    if (suffix.length === 1 && NON_RNAV_FAA_SUFFIXES.has(suffix)) return true;
  }
  const icao = filing.aircraft.trim().toUpperCase();
  const match = icao.match(/^[A-Z0-9]+\/[LMHJ]-([A-Z0-9]+)\//);
  if (match) {
    const eq = match[1] ?? '';
    // ICAO PBN/RNAV uses 'R' or 'G' (GNSS)
    if (eq && !eq.includes('R') && !eq.includes('G')) return true;
  }
  return false;
};

export const tokenizeRoute = (
  rawRoute: string,
  stripAirportTokens: readonly string[] = ['KMEM', 'MEM'],
): string[] => {
  const out: string[] = [];
  const rawTokens = rawRoute
    .toUpperCase()
    .replace(/[,;()]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const raw of rawTokens) {
    const clean = raw.replace(/^\++/, '').split('/')[0] ?? '';
    if (!clean) continue;
    // Skip ICAO speed/altitude markers like N0450F340, M082F370
    if (/^[NMK]\d{3,4}[FA]\d{3}$/.test(clean)) continue;
    if (clean.includes('.')) {
      for (const piece of clean.split('.')) {
        if (piece) out.push(piece);
      }
    } else {
      out.push(clean);
    }
  }

  // Strip leading departure airport / DCT / SID markers
  let start = 0;
  while (start < out.length) {
    const token = out[start];
    if (
      (token && stripAirportTokens.includes(token)) ||
      token === 'DCT' ||
      token === 'DIRECT' ||
      token === 'SID'
    ) {
      start += 1;
      continue;
    }
    break;
  }
  return out.slice(start);
};

const KMEM_MAG_VAR_WEST = 3; // ~3°W variation at KMEM -> magnetic ≈ true + 3°

/** SOP 2-1-1 & 4-2-1: Local Control sector & tower frequency by runway. */
export const getKmemLocalSector = (runway: string | null | undefined): KmemLocalSector | null => {
  const clean = (runway ?? '').trim().toUpperCase().split('/')[0] ?? '';
  if (clean === '36L' || clean === '18R') return { id: 'LC1', frequency: '128.425' };
  if (clean === '36C' || clean === '18C' || clean === '36R' || clean === '18L') {
    return { id: 'LC2', frequency: '119.700' };
  }
  if (clean === '9' || clean === '09' || clean === '27') return { id: 'LC3', frequency: '118.300' };
  return null;
};

/**
 * SOP 4-1-5 + ZME Ref Card + MEM Departure Ref:
 * Resolve KMEM heading & initial RNAV waypoint dynamically for 36s, 18L/18C, 18R, and 9/27.
 */
export const resolveKmemHeading = (
  check: KmemDepartureCheck,
  activeRunway?: string | null,
): { heading: string | null; rnavInitialFix: string | null; note: string | null } => {
  const rwy = (activeRunway || check.assignedRunway || '').trim().toUpperCase().split('/')[0] ?? '';
  const isRnavJet = check.headingMode === 'rnav';
  const spec =
    check.procedureKind === 'rnav-sid' && check.currentProcedure
      ? RNAV_SID_BY_KEY.get(check.currentProcedure.replace(/\d$/, '')) ?? null
      : check.procedureKind === 'elvis' && check.transition
        ? ELVIS_TRANS_BY_KEY.get(check.transition) ?? null
        : null;

  if (rwy === '9' || rwy === '09' || rwy === '27') {
    return {
      heading: 'RWY HDG',
      rnavInitialFix: null,
      note: isRnavJet
        ? 'RWY 9/27: 跑道航向，等待雷达引导接入 RNAV 离场 (ZME Ref)'
        : 'RWY 9/27: 全部离场分配跑道航向 (MEM Dep Ref)',
    };
  }

  const resolveSouthHeading = (raw: string | null): string | null => {
    if (!raw) return null;
    if (raw.includes('18C') && raw.includes('18L')) {
      if (rwy === '18C') return '165';
      if (rwy === '18L') return '160';
    }
    return raw;
  };

  if (rwy.startsWith('36')) {
    const heading =
      check.headingMode === 'rwy-hdg'
        ? 'RWY HDG'
        : !check.isTurbojet && check.side
          ? check.side === 'WEST'
            ? '315'
            : '045'
          : spec
            ? spec.northHeading
            : check.initialHeading;
    return {
      heading,
      rnavInitialFix: isRnavJet && spec ? spec.northGroup : null,
      note: null,
    };
  }

  if (rwy.startsWith('18')) {
    const heading =
      check.headingMode === 'rwy-hdg'
        ? 'RWY HDG'
        : !check.isTurbojet && check.side
          ? check.side === 'WEST'
            ? '220'
            : '140'
          : resolveSouthHeading(spec ? spec.southHeading : check.initialHeading);
    return {
      heading,
      rnavInitialFix: isRnavJet && spec ? (rwy === '18R' ? spec.southFix18R : spec.southFix18LC) : null,
      note: null,
    };
  }

  return {
    heading: resolveSouthHeading(check.initialHeading),
    rnavInitialFix: check.rnavInitialFix ?? null,
    note: null,
  };
};

/**
 * SOP 4-1-4.b.1: CRDA Runway 27 authorization (SOUTH flow).
 * FAA JO 7110.65 CWT weight categories E (B757), F, G, H, I are authorized;
 * Heavy / Super categories A, B, C, D are NOT authorized for RWY 27 CRDA.
 */
export const isKmemRwy27CrdaAuthorized = (
  aircraftType: string,
  filing: VatsimFlightPlanData | null,
): boolean => {
  const rawCode =
    aircraftType.trim() ||
    filing?.aircraft_short?.trim() ||
    filing?.aircraft?.split('/')[0]?.trim() ||
    filing?.aircraft_faa?.replace(/^[A-Z]\//i, '').split('/')[0]?.trim() ||
    '';
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^B75[23]$/.test(code)) return true; // CWT Category E (B757) is explicitly authorized
  if (/^(A38|A225|A124|B74|B76|B77|B78|A30|A310|A33|A34|A35|MD11|DC10|DC8|L101|C17|C5M?|KC10|IL76)/.test(code)) {
    return false;
  }
  const faa = filing?.aircraft_faa.trim().toUpperCase() ?? '';
  if (faa.startsWith('H/') || faa.startsWith('J/')) return false;
  const icao = filing?.aircraft.trim().toUpperCase() ?? '';
  if (/^[A-Z0-9]+\/[HJ]-/.test(icao)) return false;
  return true;
};

export const analyzeKmemArrivalCrda = (
  aircraftType: string,
  filing: VatsimFlightPlanData | null,
  flow: KmemFlow,
): KmemArrivalCrdaCheck => {
  if (flow !== 'south') {
    return {
      applicable: true,
      flow,
      authorizedRwy27: true,
      headerLabel: 'KMEM NORTH ARRIVAL',
      statusLabel: '36L/36R (CALM)',
      reason:
        'ZME Ref: 喷气机 DESCEND VIA (BLUZZ4/BRBBQ3/HOBRK3/VANZE3) · 涡桨直飞进场点直飞 MEM 过 TCP 8,000',
    };
  }
  const authorizedRwy27 = isKmemRwy27CrdaAuthorized(aircraftType, filing);
  return {
    applicable: true,
    flow,
    authorizedRwy27,
    reason: authorizedRwy27
      ? 'SOP 4-1-4.b.1 CRDA: CWT E–I 可用 RWY 27 · 喷气机 DESCEND VIA · 涡桨直飞进场点 @ 8,000'
      : 'SOP 4-1-4.b.1 CRDA: 重型/超重型 (A–D) 禁止使用 RWY 27，请分配 18L/18R',
  };
};

export const formatAltShort = (feet: number): string =>
  feet >= 18_000 && feet % 1000 === 0 ? `FL${feet / 100}` : feet.toLocaleString();

/** ZME Reference Card: INITIAL HEADING FROM MEM (SW EVEN vs NE ODD). */
const KMEM_HEMISPHERE_OVERRIDES: Readonly<Record<string, { eastbound: boolean; heading: string }>> = {
  // SW EVEN
  KSTL: { eastbound: false, heading: '355' },
  KDFW: { eastbound: false, heading: '250' },
  KMSY: { eastbound: false, heading: '184' },
  KNEW: { eastbound: false, heading: '184' },
  KSGF: { eastbound: false, heading: '309' },
  KMCI: { eastbound: false, heading: '319' },
  KMKC: { eastbound: false, heading: '319' },
  KMSP: { eastbound: false, heading: '345' },
  KJAN: { eastbound: false, heading: '183' },
  // NE ODD
  KCLT: { eastbound: true, heading: '086' },
  KIND: { eastbound: true, heading: '030' },
  KCMI: { eastbound: true, heading: '016' },
  KJAX: { eastbound: true, heading: '120' },
  KORD: { eastbound: true, heading: '014' },
  KATL: { eastbound: true, heading: '105' },
  KMOB: { eastbound: true, heading: '161' },
};

/** Shared FAA 7110.65 / 14 CFR 91.179 & 91.159 cruising altitude & hemispherical odd/even checker. */
export const collectCruisingAltitudeIssues = (params: {
  filedAltFt: number | null;
  isVfr: boolean;
  isLocalIfr: boolean;
  destIcao: string;
  destBearing: number | null;
  destDistNm: number | null;
  magVarWestDeg: number;
  forcedEastbound?: boolean | null;
  vfrMinAglRefFt?: number;
  vfrSopRefPrefix?: string;
  addIssue: (issue: KmemRouteIssue) => void;
}): void => {
  const { filedAltFt, isVfr, isLocalIfr, destIcao, destBearing, destDistNm, magVarWestDeg, forcedEastbound, addIssue } = params;
  const vfrRefPrefix = params.vfrSopRefPrefix ?? 'SOP 4-1-2.a / ';
  if (filedAltFt === null) return;
  const magCourse = destBearing !== null ? ((destBearing + magVarWestDeg) % 360 + 360) % 360 : null;
  // Leave an ±8° deadband around 000°/180° magnetic unless an explicit ZME Reference Card hemisphere applies.
  const hasClearHemisphere =
    forcedEastbound !== undefined && forcedEastbound !== null
      ? true
      : magCourse !== null &&
        (destDistNm === null || destDistNm > 35) &&
        !(magCourse < 8 || magCourse > 352 || Math.abs(magCourse - 180) < 8);
  const eastbound =
    forcedEastbound !== undefined && forcedEastbound !== null
      ? forcedEastbound
      : magCourse !== null && magCourse < 180;
  const courseLabel =
    magCourse !== null ? `磁航迹约 ${String(Math.round(magCourse)).padStart(3, '0')}°` : 'ZME 参考卡航向';

  if (isVfr) {
    if (filedAltFt >= 18_000) {
      addIssue({
        code: 'VFR FL180+',
        severity: 'error',
        title: `VFR 禁止申请 A 类空域高度 (${formatAltShort(filedAltFt)})`,
        detail: `18,000 ft MSL 及以上为 A 类空域，仅允许 IFR 飞行；请修正为合适的 VFR 高度。`,
        sopRef: `${vfrRefPrefix}91.135`,
      });
    } else if (filedAltFt > (params.vfrMinAglRefFt ?? 3500)) {
      const endsIn500 = filedAltFt % 1000 === 500;
      const thousands = Math.floor(filedAltFt / 1000);
      const dirOk = !hasClearHemisphere || (eastbound ? thousands % 2 === 1 : thousands % 2 === 0);
      if (!endsIn500 || !dirOk) {
        addIssue({
          code: 'VFR ALT',
          severity: 'warn',
          title: `VFR 巡航高度不符合半球规则 (${filedAltFt.toLocaleString()} ft)`,
          detail: hasClearHemisphere
            ? `目的地 ${destIcao} ${courseLabel}（${eastbound ? '东行 000°–179° 应选奇数+500 ft' : '西行 180°–359° 应选偶数+500 ft'}），3,000 ft AGL 以上 VFR 高度建议修正。`
            : `3,000 ft AGL 以上 VFR 巡航高度应为整千英尺 + 500 ft（东行奇数+500，西行偶数+500）。`,
          sopRef: `${vfrRefPrefix}91.159`,
        });
      }
    }
  } else if (!isLocalIfr) {
    if (filedAltFt % 1000 !== 0) {
      addIssue({
        code: 'IFR ALT',
        severity: 'error',
        title: `IFR 巡航高度非整千英尺 (${filedAltFt.toLocaleString()} ft)`,
        detail: `IFR 飞行计划申报了 ${filedAltFt.toLocaleString()} ft（含 500 ft 尾数），请修正为合规的整千英尺 IFR 高度。`,
        sopRef: '7110.65 / 91.179',
      });
    } else if (filedAltFt > 41_000 && (filedAltFt - 41_000) % 2000 !== 0) {
      addIssue({
        code: 'RVSM ALT',
        severity: 'error',
        title: `FL410 以上无效高度层 (${formatAltShort(filedAltFt)})`,
        detail: `RVSM 上限为 FL410，以上按 2,000 ft 间隔使用 FL430（西）/ FL450（东）/ FL470（西）/ FL490（东）。`,
        sopRef: '7110.65 / 91.179',
      });
    } else if (hasClearHemisphere) {
      const thousands = filedAltFt / 1000;
      const valid =
        filedAltFt <= 41_000
          ? eastbound
            ? thousands % 2 === 1
            : thousands % 2 === 0
          : eastbound
            ? (thousands - 41) % 4 === 0
            : (thousands - 43) % 4 === 0;
      if (!valid) {
        const lowerSug = filedAltFt <= 41_000 ? filedAltFt - 1000 : filedAltFt - 2000;
        const upperSug = filedAltFt <= 41_000 ? filedAltFt + 1000 : filedAltFt + 2000;
        addIssue({
          code: 'ODD/EVEN',
          severity: 'warn',
          title: `巡航高度与航向奇偶层不符 (${formatAltShort(filedAltFt)})`,
          detail: `目的地 ${destIcao} ${courseLabel}（${eastbound ? '东行 000°–179° 应选奇数层' : '西行 180°–359° 应选偶数层'}），建议改批 ${formatAltShort(lowerSug)} 或 ${formatAltShort(upperSug)}。`,
          sopRef: '7110.65 / 91.179',
        });
      }
    }
  }
};

/** Atlanta satellite airports publishing the BUKHD STAR (North of J52 per ZME-ZTL LOA). */
const ZTL_ATL_SATELLITES = new Set([
  'KPDK', 'KFTY', 'KRYY', 'KLZU', 'KMGE', 'KCCO', 'KFFC', 'KHMP', 'KPUJ', 'KVPC', 'KCVC',
]);

/** Pensacola / Eglin terminal area airports covered by ZME-ZHU PNS area LOA. */
const ZHU_PNS_AREA = new Set([
  'KPNS', 'KNPA', 'KNSE', 'KNDZ', 'KJKA', 'KVPS', 'KDTS', 'KHRT', 'KEGI', 'KCEW',
]);

const routeHasStar = (tokens: readonly string[], root: string): boolean =>
  tokens.some(
    (token) =>
      token === root ||
      (token.startsWith(root) && token.length === root.length + 1 && token[root.length]! >= '0' && token[root.length]! <= '9'),
  );

/**
 * Shared ZME Reference Card External Letters of Agreement (ZTL, ZHU, ZID, ZKC, ZFW)
 * route & altitude checker for KMEM and KBNA IFR departures.
 * Both KMEM and KBNA lie North of J52 (ZTL) and East of J180 (ZKC).
 */
export const collectZmeLoaIssues = (params: {
  originIcao: 'KMEM' | 'KBNA';
  destIcao: string;
  tokens: readonly string[];
  filedAltFt: number | null;
  isVfr: boolean;
  isLocalIfr: boolean;
  isTurbojet: boolean;
  isNonRnav: boolean;
  addIssue: (issue: KmemRouteIssue) => void;
}): string | null => {
  const { originIcao, destIcao, tokens, filedAltFt, isVfr, isLocalIfr, isTurbojet, isNonRnav, addIssue } = params;
  if (isVfr || isLocalIfr || !destIcao) return null;

  const hasRoute = tokens.length > 0;
  const canFlyRnavStar = isTurbojet && !isNonRnav;
  const hasFix = (fix: string) => tokens.includes(fix);
  const hasStar = (root: string) => routeHasStar(tokens, root);

  const checkAltCap = (maxFt: number, sopRef: string, label: string) => {
    if (filedAltFt !== null && filedAltFt > maxFt) {
      addIssue({
        code: 'LOA ALT',
        severity: 'warn',
        title: `高于 ${sopRef} 高度限制 (${label})`,
        detail: `${sopRef}：飞往 ${destIcao} 要求 ${label}，当前申报 ${formatAltShort(filedAltFt)}，请核实改批合规高度层。`,
        sopRef,
      });
    }
  };

  // --- ATLANTA (ZTL) ---
  if (destIcao === 'KATL') {
    const reqStar = originIcao === 'KMEM' ? 'GLAVN' : 'CHPPR';
    const originName = originIcao === 'KMEM' ? 'MEM' : 'BNA';
    if (canFlyRnavStar && hasRoute && !hasStar(reqStar)) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: `KATL 缺少 ZTL LOA 进场 (${reqStar} STAR)`,
        detail: `ZME-ZTL LOA：经 ${originName} 方向飞往 KATL 须使用 ${reqStar} STAR，且高度 AOB FL330。`,
        sopRef: 'ZME-ZTL LOA',
      });
    }
    checkAltCap(33_000, 'ZME-ZTL LOA', 'AOB FL330');
    return `ZTL LOA: ${reqStar} STAR · AOB FL330`;
  }

  if (ZTL_ATL_SATELLITES.has(destIcao)) {
    if (canFlyRnavStar && hasRoute && !hasStar('BUKHD')) {
      const wrongBokrt = hasStar('BOKRT');
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: `${destIcao} 缺少 ZTL LOA 进场 (BUKHD STAR)`,
        detail: wrongBokrt
          ? `ZME-ZTL LOA：${originIcao} 位于 J52 以北，飞往 ATL 卫星机场 ${destIcao} 须使用 BUKHD STAR（非 J52 以南的 BOKRT STAR），AOB FL350。`
          : `ZME-ZTL LOA：J52 以北飞往 ATL 卫星机场 ${destIcao} 须使用 BUKHD STAR，且高度 AOB FL350。`,
        sopRef: 'ZME-ZTL LOA',
      });
    }
    checkAltCap(35_000, 'ZME-ZTL LOA', 'AOB FL350');
    return 'ZTL LOA: BUKHD STAR (North of J52) · AOB FL350';
  }

  if (destIcao === 'KTYS') {
    checkAltCap(21_000, 'ZME-ZTL LOA', 'at FL210');
    return 'ZTL LOA: TYS at FL210';
  }

  if (destIcao === 'KCHA') {
    if (hasRoute && !hasFix('GQO')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KCHA 缺少 ZTL LOA 必经点 (GQO)',
        detail: 'ZME-ZTL LOA：飞往 KCHA 须经 GQO，并在 GQO 30 DME 过点高度 11,000 ft。',
        sopRef: 'ZME-ZTL LOA',
      });
    }
    return 'ZTL LOA: via GQO · GQO 30 DME @ 11,000';
  }

  if (destIcao === 'KBHM') {
    return 'ZTL LOA: 经进场点 (via arrival fix) · 核查 LOA 高度';
  }

  // --- HOUSTON (ZHU) ---
  if (destIcao === 'KMSY' || destIcao === 'KNEW') {
    if (canFlyRnavStar && hasRoute && !hasStar('TRSSH')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: `${destIcao} 缺少 ZHU LOA 进场 (TRSSH STAR)`,
        detail: `ZME-ZHU LOA：飞往 ${destIcao} 须使用 TRSSH STAR，并过界 AOB FL290。`,
        sopRef: 'ZME-ZHU LOA',
      });
    }
    checkAltCap(29_000, 'ZME-ZHU LOA', '过界 AOB FL290');
    return 'ZHU LOA: TRSSH STAR · 过界 AOB FL290';
  }

  if (destIcao === 'KMOB') {
    checkAltCap(23_000, 'ZME-ZHU LOA', '过界 AOB FL230 ↓ 11,000');
    return 'ZHU LOA: 过界 AOB FL230 ↓ 11,000';
  }

  if (destIcao === 'KGPT' || destIcao === 'KBTR') {
    checkAltCap(29_000, 'ZME-ZHU LOA', '过界 AOB FL290');
    return 'ZHU LOA: 过界 AOB FL290';
  }

  if (destIcao === 'KAEX' || destIcao === 'KESF') {
    checkAltCap(23_000, 'ZME-ZHU LOA', '过界 AOB FL230 ↓ 13,000');
    return 'ZHU LOA: 过界 AOB FL230 ↓ 13,000';
  }

  if (ZHU_PNS_AREA.has(destIcao)) {
    checkAltCap(27_000, 'ZME-ZHU LOA', 'PNS 区域过界 AOB FL270');
    return 'ZHU LOA: PNS 区域过界 AOB FL270';
  }

  // --- INDIANAPOLIS (ZID) ---
  if (destIcao === 'KCVG') {
    if (hasRoute && !(hasFix('TERGE') && hasStar('SARGO'))) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KCVG 缺少 ZID LOA 航路 (TERGE.SARGO#)',
        detail: 'ZME-ZID LOA：飞往 KCVG 须经 TERGE.SARGO#（或 TERGE..HEREE..SARGO），且高度 ≤ FL310。',
        sopRef: 'ZME-ZID LOA',
      });
    }
    checkAltCap(31_000, 'ZME-ZID LOA', '≤ FL310');
    return 'ZID LOA: TERGE.SARGO# (或 TERGE..HEREE..SARGO) · ≤ FL310';
  }

  if (destIcao === 'KEVV') {
    checkAltCap(23_000, 'ZME-ZID LOA', '≤ FL230 ↓ 14,000');
    return 'ZID LOA: ≤ FL230 ↓ 14,000';
  }

  if (destIcao === 'KIND') {
    if (
      canFlyRnavStar &&
      hasRoute &&
      !((hasFix('TERGE') && hasStar('SMUKE')) || (hasFix('HAGAL') && hasStar('GIIBS')))
    ) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KIND 缺少 ZID LOA 进场 (SMUKE# / GIIBS#)',
        detail: 'ZME-ZID LOA：飞往 KIND 须经 TERGE.SMUKE# 或 HAGAL.GIIBS#，且高度 ≤ FL330。',
        sopRef: 'ZME-ZID LOA',
      });
    }
    checkAltCap(33_000, 'ZME-ZID LOA', '≤ FL330');
    return 'ZID LOA: TERGE.SMUKE# 或 HAGAL.GIIBS# · ≤ FL330';
  }

  if (destIcao === 'KLEX') {
    if (hasRoute && !hasFix('UNCKL')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KLEX 缺少 ZID LOA 必经点 (UNCKL)',
        detail: 'ZME-ZID LOA：飞往 KLEX 须经 UNCKL，且高度 ≤ FL270 ↓ FL240。',
        sopRef: 'ZME-ZID LOA',
      });
    }
    checkAltCap(27_000, 'ZME-ZID LOA', '≤ FL270 ↓ FL240');
    return 'ZID LOA: via UNCKL · ≤ FL270 ↓ FL240';
  }

  if (destIcao === 'KSDF') {
    if (canFlyRnavStar && hasRoute && !hasStar('MBELL')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KSDF 缺少 ZID LOA 进场 (MBELL# STAR)',
        detail: 'ZME-ZID LOA：飞往 KSDF 须使用 MBELL# STAR，且高度 ≤ FL290。',
        sopRef: 'ZME-ZID LOA',
      });
    }
    checkAltCap(29_000, 'ZME-ZID LOA', '≤ FL290');
    return 'ZID LOA: MBELL# STAR · ≤ FL290';
  }

  // --- KANSAS CITY (ZKC) ---
  if (destIcao === 'KSTL') {
    if (canFlyRnavStar && hasRoute && !hasStar('BOOSH')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KSTL 缺少 ZKC LOA 进场 (BOOSH STAR)',
        detail: `ZME-ZKC LOA：${originIcao} 位于 J180 以东，飞往 KSTL 须使用 BOOSH STAR（非 J180 以西的 SGF.KAYLA），且 AOB FL280。`,
        sopRef: 'ZME-ZKC LOA',
      });
    }
    checkAltCap(28_000, 'ZME-ZKC LOA', 'AOB FL280');
    return 'ZKC LOA: BOOSH STAR (East of J180) · AOB FL280';
  }

  if (destIcao === 'KMCI') {
    if (canFlyRnavStar && hasRoute && !((hasFix('KRTNY') || hasFix('NELVY')) && hasStar('MHOMS'))) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KMCI 缺少 ZKC LOA 进场 (KRTNY/NELVY.MHOMS)',
        detail: 'ZME-ZKC LOA：飞往 KMCI 须经 KRTNY 或 NELVY 过渡点进 MHOMS STAR。',
        sopRef: 'ZME-ZKC LOA',
      });
    }
    return 'ZKC LOA: KRTNY/NELVY.MHOMS STAR';
  }

  if (destIcao === 'KMKC') {
    if (hasRoute && !((hasFix('SGF') || hasFix('KRAZO')) && hasStar('TYGER'))) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KMKC 缺少 ZKC LOA 进场 (SGF/KRAZO.TYGER)',
        detail: 'ZME-ZKC LOA：飞往 KMKC 须经 SGF 或 KRAZO 过渡点进 TYGER STAR。',
        sopRef: 'ZME-ZKC LOA',
      });
    }
    return 'ZKC LOA: SGF/KRAZO.TYGER STAR';
  }

  if (destIcao === 'KTUL') {
    return 'ZKC LOA: TUL 30 DME @ 11,000（或经 ATA @ 6,000）';
  }

  if (destIcao === 'KBBG') {
    if (hasRoute && !hasFix('CADAN')) {
      addIssue({
        code: 'LOA RTE',
        severity: 'error',
        title: 'KBBG 缺少 ZKC LOA 必经点 (CADAN)',
        detail: 'ZME-ZKC LOA：飞往 KBBG 须经 DCT CADAN，交接高度 6,000 ft。',
        sopRef: 'ZME-ZKC LOA',
      });
    }
    return 'ZKC LOA: DCT CADAN @ 6,000';
  }

  // --- FORT WORTH (ZFW) ---
  if (destIcao === 'KDFW') {
    if (canFlyRnavStar && hasRoute) {
      const hasNorthStar = hasStar('BRDJE') || hasStar('SEEVR');
      const hasSouthStar = hasStar('WHINY') || hasStar('BEREE');
      const hasLitRzc = hasFix('LIT') || hasFix('RZC');
      const hasMlu = hasFix('MLU');
      if (!hasNorthStar && !hasSouthStar) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDFW 缺少 ZFW LOA 进场 (BRDJE/SEEVR 或 WHINY/BEREE)',
          detail: 'ZME-ZFW LOA：飞往 KDFW 须经 LIT/RZC 进 BRDJE#(北)/SEEVR#(南) STAR，或经 MLU 进 WHINY#(北)/BEREE#(南) STAR。',
          sopRef: 'ZME-ZFW LOA',
        });
      } else if (hasNorthStar && hasMlu && !hasLitRzc) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDFW 航路走廊与 STAR 不匹配 (MLU)',
          detail: 'ZME-ZFW LOA：经 MLU 走廊飞往 KDFW 须使用 WHINY#(北) 或 BEREE#(南) STAR，而非 BRDJE#/SEEVR#。',
          sopRef: 'ZME-ZFW LOA',
        });
      } else if (hasSouthStar && hasLitRzc && !hasMlu) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDFW 航路走廊与 STAR 不匹配 (LIT/RZC)',
          detail: 'ZME-ZFW LOA：经 LIT/RZC 走廊飞往 KDFW 须使用 BRDJE#(北) 或 SEEVR#(南) STAR，而非 WHINY#/BEREE#。',
          sopRef: 'ZME-ZFW LOA',
        });
      }
    }
    return 'ZFW LOA: LIT/RZC → BRDJE(N)/SEEVR(S) · MLU → WHINY(N)/BEREE(S)';
  }

  if (destIcao === 'KDAL') {
    if (canFlyRnavStar && hasRoute) {
      const hasNorthStar = hasStar('CRIKT') || hasStar('HIBIL');
      const hasSouthStar = hasStar('MNNDO') || hasStar('REDDN');
      const hasLitRzc = hasFix('LIT') || hasFix('RZC');
      const hasMlu = hasFix('MLU');
      if (!hasNorthStar && !hasSouthStar) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDAL 缺少 ZFW LOA 进场 (CRIKT/HIBIL 或 MNNDO/REDDN)',
          detail: 'ZME-ZFW LOA：飞往 KDAL 须经 LIT/RZC 进 CRIKT#(北)/HIBIL#(南) STAR，或经 MLU 进 MNNDO#(北)/REDDN#(南) STAR。',
          sopRef: 'ZME-ZFW LOA',
        });
      } else if (hasNorthStar && hasMlu && !hasLitRzc) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDAL 航路走廊与 STAR 不匹配 (MLU)',
          detail: 'ZME-ZFW LOA：经 MLU 走廊飞往 KDAL 须使用 MNNDO#(北) 或 REDDN#(南) STAR，而非 CRIKT#/HIBIL#。',
          sopRef: 'ZME-ZFW LOA',
        });
      } else if (hasSouthStar && hasLitRzc && !hasMlu) {
        addIssue({
          code: 'LOA RTE',
          severity: 'error',
          title: 'KDAL 航路走廊与 STAR 不匹配 (LIT/RZC)',
          detail: 'ZME-ZFW LOA：经 LIT/RZC 走廊飞往 KDAL 须使用 CRIKT#(北) 或 HIBIL#(南) STAR，而非 MNNDO#/REDDN#。',
          sopRef: 'ZME-ZFW LOA',
        });
      }
    }
    return 'ZFW LOA: LIT/RZC → CRIKT(N)/HIBIL(S) · MLU → MNNDO(N)/REDDN(S)';
  }

  if (destIcao === 'KMLU') {
    return 'ZFW LOA: MLU 31 DME AOB 13,000';
  }

  if (destIcao === 'KTXK') {
    return 'ZFW LOA: 过界 @ 6,000';
  }

  if (destIcao === 'KSHV' || destIcao === 'KDTN') {
    checkAltCap(28_000, 'ZME-ZFW LOA', '过界 @ FL280');
    return 'ZFW LOA: 过界 @ FL280';
  }

  return null;
};

/**
 * SOP 3-1-1.b + 4-1-4 + 4-1-5 + MEM Departure Reference runway selection.
 * Standard active departing runways (4-1-4):
 *  - NORTH: 36L (WEST side) & 36C (EAST side)
 *  - SOUTH: 18R (WEST side) & 18C (EAST side + OLEMS#/SONEI per MEM Departure Ref Page 2)
 * High-volume eligible runways by direction of flight (3-1-1.b):
 *  - NORTH: 36L/18R, 36C, 36R/18L
 *  - SOUTH: 36L/18R, 18C, 36R/18L
 *  - EAST:  36C/18C, 36R/18L
 *  - WEST:  36L/18R
 */
const runwaysForDirection = (
  flow: KmemFlow,
  side: KmemSide,
  sector: KmemSector,
  preferredSouthRunway?: '18C' | '18R',
): { assigned: string; eligible: readonly string[] } => {
  if (flow === 'north') {
    const assigned = side === 'WEST' ? '36L' : '36C';
    if (sector === 'WEST') return { assigned, eligible: ['36L'] };
    if (sector === 'EAST') return { assigned, eligible: ['36C', '36R'] };
    if (sector === 'NORTH') return { assigned, eligible: side === 'WEST' ? ['36L', '36C', '36R'] : ['36C', '36R', '36L'] };
    return { assigned, eligible: ['36L', '36R'] };
  }
  const assigned = preferredSouthRunway ?? (side === 'WEST' ? '18R' : '18C');
  if (sector === 'WEST') return { assigned, eligible: ['18R'] };
  if (sector === 'EAST') return { assigned, eligible: ['18C', '18L'] };
  // 3-1-1.b.i lists 18R & 18L for NORTH in SOUTH flow; 4-1-4.b & 4-1-5 also depart EAST-side RIBZZ from 18C.
  if (sector === 'NORTH') return { assigned, eligible: side === 'WEST' ? ['18R', '18L'] : ['18C', '18L', '18R'] };
  return {
    assigned,
    eligible: assigned === '18C' ? ['18C', '18R', '18L'] : ['18R', '18C', '18L'],
  };
};

export interface KmemCheckInput {
  kind: 'departure' | 'arrival' | 'blank';
  facilityId: string;
  callsign?: string;
  beacon?: string;
  departureAirport: string;
  destination: string;
  aircraftType: string;
  flightRules: string;
  requestedAlt: string;
  route: string;
  remarks?: string;
  vatsimFlightPlan: VatsimFlightPlanData | null;
  hasFlightPlan: boolean;
}

export const inputFromPlan = (plan: FlightPlan): KmemCheckInput => ({
  kind: plan.kind,
  facilityId: plan.facilityId,
  callsign: plan.callsign,
  beacon: plan.beacon,
  departureAirport: plan.departureAirport,
  destination: plan.destination,
  aircraftType: plan.aircraftType,
  flightRules: plan.flightRules,
  requestedAlt: plan.requestedAlt,
  route: plan.route,
  remarks: plan.remarks,
  vatsimFlightPlan: plan.vatsim?.flight_plan ?? null,
  hasFlightPlan: Boolean(plan.vatsim ? plan.vatsim.flight_plan : plan.route || plan.destination),
});

export const inputFromSnapshot = (data: StripSnapshot): KmemCheckInput => ({
  kind: data.kind,
  facilityId: data.facilityId,
  callsign: data.callsign,
  beacon: data.beacon,
  departureAirport: data.departureAirport,
  destination: data.destination,
  aircraftType: data.vatsim?.flight_plan?.aircraft_short || data.equipment.split('/')[0] || '',
  flightRules: data.flightRules,
  requestedAlt: data.requestedAlt,
  route: data.route,
  remarks: data.remarks,
  vatsimFlightPlan: data.vatsim?.flight_plan ?? null,
  hasFlightPlan: Boolean(data.vatsim ? data.vatsim.flight_plan : data.route || data.destination),
});

const buildClearanceText = (params: {
  callsign: string;
  destIcao: string;
  destLabel: string;
  beacon: string;
  isVfr: boolean;
  isLocalIfr: boolean;
  isTurbojet: boolean;
  procedureKind: KmemDepartureCheck['procedureKind'];
  currentProcedure: string | null;
  transition: string | null;
  firstToken: string;
  initialHeading: string | null;
  headingMode: KmemHeadingMode | null;
  rnavInitialFix: string | null;
  initialAltitudeFt: number;
  patternAltitudeFt: number;
  filedAltFt: number | null;
}): string => {
  const cs = params.callsign || 'AIRCRAFT';
  const sqk = params.beacon ? `Squawk ${params.beacon}.` : 'Squawk assigned.';

  if (params.isVfr) {
    if (!params.destIcao || params.destIcao === KMEM_ICAO) {
      return `${cs}, cleared for VFR pattern work, maintain pattern altitude ${params.patternAltitudeFt.toLocaleString()} (${params.isTurbojet ? 'JET' : 'PROP'}). ${sqk}`;
    }
    const hdg = params.initialHeading ? `fly heading ${params.initialHeading}, ` : '';
    const vfrAlt =
      params.filedAltFt !== null && params.filedAltFt < 18_000
        ? `maintain VFR at or below ${formatAltShort(params.filedAltFt)}`
        : 'maintain VFR at or below 3,000';
    return `${cs}, cleared out of Memphis Class Bravo airspace, ${hdg}${vfrAlt}. ${sqk}`;
  }

  if (params.isLocalIfr) {
    const limit = !params.destIcao || params.destIcao === KMEM_ICAO ? 'MEM VORTAC' : params.destLabel;
    return `${cs}, cleared to ${limit}, radar vectors, fly runway heading, maintain ${params.initialAltitudeFt.toLocaleString()}. ${sqk}`;
  }

  const dest = params.destLabel || 'DESTINATION';
  let routePart = 'as filed';
  if (params.procedureKind === 'rnav-sid' && params.currentProcedure && params.isTurbojet) {
    routePart = params.transition
      ? `${params.currentProcedure} departure, ${params.transition} transition, then as filed`
      : `${params.currentProcedure} departure, then as filed`;
  } else if (params.procedureKind === 'rnav-sid' && !params.isTurbojet) {
    routePart = `ELVIS${ELVIS_CURRENT_NUMBER} departure (amend from ${params.currentProcedure ?? params.firstToken}), then as filed`;
  } else if (params.procedureKind === 'elvis') {
    const elvisProc = `ELVIS${ELVIS_CURRENT_NUMBER}`;
    routePart = params.transition
      ? `${elvisProc} departure, ${params.transition} transition, then as filed`
      : `${elvisProc} departure, then as filed`;
  } else if (!params.isTurbojet) {
    routePart = `ELVIS${ELVIS_CURRENT_NUMBER} departure, then as filed`;
  } else if (params.firstToken) {
    routePart = `radar vectors ${params.firstToken}, then as filed`;
  }

  const hdgPart =
    params.headingMode === 'assigned' && params.initialHeading
      ? `Fly heading ${params.initialHeading}, `
      : params.headingMode === 'rwy-hdg'
        ? 'Fly runway heading, '
        : '';

  const expectPart =
    params.filedAltFt !== null && params.filedAltFt > params.initialAltitudeFt
      ? `, expect ${formatAltShort(params.filedAltFt)} 10 min after dep`
      : '';

  const takeoffCue =
    params.headingMode === 'rnav' && params.rnavInitialFix
      ? ` (TWR: RNAV to ${params.rnavInitialFix})`
      : '';

  return `${cs}, cleared to ${dest}, ${routePart}. ${hdgPart}Maintain ${params.initialAltitudeFt.toLocaleString()}${expectPart}. ${sqk}${takeoffCue}`;
};

/* ------------------------------------------------------------------ *
 * Main Analyzer
 * ------------------------------------------------------------------ */

export const analyzeKmemDeparture = (
  input: KmemCheckInput,
  flow: KmemFlow,
  m03Window: KmemM03WindowStatus,
  airportsById?: ReadonlyMap<string, VatsimAirport>,
): KmemDepartureCheck => {
  const empty = (applicable = false): KmemDepartureCheck => ({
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
    initialHeading: null,
    headingMode: null,
    initialAltitudeFt: 5000,
    patternAltitudeFt: 1800,
    clearanceText: null,
    issues: [],
    highestSeverity: null,
    primaryBadge: null,
  });

  if (input.facilityId.toUpperCase() !== KMEM_ICAO || input.kind !== 'departure') {
    return empty(false);
  }

  const filing = input.vatsimFlightPlan;
  const filedAltFt = parseAltitudeFeet(filing?.altitude || input.requestedAlt);
  const isTurbojet = isTurbojetAircraft(input.aircraftType, filing, filedAltFt);
  const sopMaxInitAlt = isTurbojet ? 5000 : 3000;
  const initialAltitudeFt = filedAltFt !== null ? Math.min(sopMaxInitAlt, filedAltFt) : sopMaxInitAlt;
  const patternAltitudeFt = isTurbojet ? 1800 : 1300; // SOP 4-1-2.b

  if (!input.hasFlightPlan) {
    return {
      ...empty(true),
      isTurbojet,
      initialAltitudeFt,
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

  if (depIcao && depIcao !== KMEM_ICAO) {
    addIssue({
      code: 'DEP ERR',
      severity: 'error',
      title: `起飞机场错误 (${depIcao})`,
      detail: `当前飞机位于 KMEM 地面，但飞行计划申报的起飞机场为 ${depIcao}，需确认是否未更新航段。`,
      sopRef: 'KMEM DEL',
    });
  }

  // Destination bearing & distance (used for fallback direction, odd/even & direction sanity check)
  const destAirport = destIcao ? airportsById?.get(destIcao) : undefined;
  const destDistNm = destAirport
    ? distanceNm(KMEM_LAT, KMEM_LON, destAirport.latitude, destAirport.longitude)
    : null;
  const destBearing =
    destAirport && destIcao !== KMEM_ICAO
      ? initialBearingDeg(KMEM_LAT, KMEM_LON, destAirport.latitude, destAirport.longitude)
      : null;

  const isLocalIfr =
    !isVfr &&
    Boolean(
      destIcao &&
        (MEM_SATELLITE_AIRPORTS.has(destIcao) || (destDistNm !== null && destDistNm <= 35)),
    );

  const tokens = tokenizeRoute(input.route);
  const firstToken = tokens[0] ?? '';

  let procedureKind: KmemDepartureCheck['procedureKind'] = isVfr
    ? 'vfr'
    : isLocalIfr
      ? 'local'
      : 'no-sid';
  let filedProcedure: string | null = null;
  let currentProcedure: string | null = null;
  let transition: string | null = null;
  let matchedSpec: ProcedureSpec | null = null;

  if (!isVfr && !tokens.length) {
    if (!isLocalIfr) {
      addIssue({
        code: 'NO RTE',
        severity: 'error',
        title: '缺少 IFR 离场航路',
        detail: isTurbojet
          ? 'IFR 飞行计划航路为空，请核实完整放行航路或按 KMEM SOP 发放标准离场程序。'
          : `IFR 飞行计划航路为空，PROP 机型仅允许放行 ELVIS${ELVIS_CURRENT_NUMBER}，请补全放行航路。`,
        sopRef: 'SOP 2-1-3',
      });
    }
  } else if (firstToken) {
    // 1. Check ELVIS SID (ELVIS4, ELVIS3, ELVIS...)
    const elvisMatch = firstToken.match(/^ELVIS(\d)?$/);
    if (elvisMatch) {
      procedureKind = 'elvis';
      const filedNum = elvisMatch[1] ? Number(elvisMatch[1]) : null;
      currentProcedure = `ELVIS${ELVIS_CURRENT_NUMBER}`;
      filedProcedure = firstToken;

      if (filedNum === null) {
        addIssue({
          code: 'SID #',
          severity: 'warn',
          title: `ELVIS 离场缺少版本号 (${firstToken})`,
          detail: `当前有效导航数据版本为 ELVIS${ELVIS_CURRENT_NUMBER}，建议补全版本号。`,
          sopRef: 'CIFP 2611',
        });
      } else if (filedNum !== ELVIS_CURRENT_NUMBER) {
        addIssue({
          code: 'OLD SID',
          severity: 'warn',
          title: `旧版 ELVIS 离场 (${firstToken})`,
          detail: `当前有效导航数据版本为 ELVIS${ELVIS_CURRENT_NUMBER}（申报为 ${firstToken}）。`,
          sopRef: 'CIFP 2611',
        });
      }

      // Inspect next non-DCT token for ELVIS transition
      const nextToken = tokens.slice(1).find((token) => token !== 'DCT' && token !== 'DIRECT') ?? '';
      const transSpec = nextToken ? ELVIS_TRANS_BY_KEY.get(nextToken) ?? null : null;
      if (transSpec) {
        matchedSpec = transSpec;
        transition = transSpec.root;
        filedProcedure = `${firstToken}.${transSpec.root}`;
      } else if (nextToken) {
        const nextRoot = nextToken.match(/^([A-Z]{3,6})\d?$/)?.[1] ?? nextToken;
        const conflictingRnav = RNAV_SID_BY_KEY.get(nextRoot) ?? null;
        if (conflictingRnav) {
          addIssue({
            code: 'BAD TRANS',
            severity: 'error',
            title: `ELVIS 过渡点无效 (${nextToken})`,
            detail: `${nextToken} 是 KMEM RNAV SID（${conflictingRnav.root}${conflictingRnav.currentNumber}），并非 ELVIS${ELVIS_CURRENT_NUMBER} 的有效过渡点，请勿混用。`,
            sopRef: 'SOP 2-1-3 / CIFP 2611',
          });
        }
      }
    } else {
      // 2. Check KMEM RNAV SID (e.g. AUTMN6, GENEH7, NIKIE5, AUTMN)
      const sidMatch = firstToken.match(/^([A-Z]{3,6})(\d)$/);
      const rootKey = sidMatch ? sidMatch[1] ?? '' : firstToken;
      const filedNum = sidMatch ? Number(sidMatch[2]) : null;
      const rnavSpec = RNAV_SID_BY_KEY.get(rootKey) ?? null;

      if (rnavSpec) {
        procedureKind = 'rnav-sid';
        matchedSpec = rnavSpec;
        currentProcedure = `${rnavSpec.root}${rnavSpec.currentNumber}`;
        filedProcedure = firstToken;
        const nextToken = tokens.slice(1).find((token) => token !== 'DCT' && token !== 'DIRECT') ?? '';
        if (nextToken && nextToken === rnavSpec.enrouteTransition) {
          transition = nextToken;
        } else if (nextToken) {
          const otherSidTrans = RNAV_TRANS_BY_KEY.get(nextToken);
          if (otherSidTrans && otherSidTrans.root !== rnavSpec.root) {
            addIssue({
              code: 'BAD TRANS',
              severity: 'error',
              title: `离场过渡点不匹配 (${nextToken})`,
              detail: `${nextToken} 属于 ${otherSidTrans.root}${otherSidTrans.currentNumber}，而 ${currentProcedure} 的发布过渡点为 ${rnavSpec.enrouteTransition ?? '无'}，请核实航路。`,
              sopRef: 'CIFP 2611',
            });
          } else if (/^ELVIS\d?$/.test(nextToken)) {
            addIssue({
              code: 'BAD TRANS',
              severity: 'error',
              title: `重复/混用离场程序 (${firstToken} + ${nextToken})`,
              detail: `航路同时包含 RNAV SID ${currentProcedure} 与 ${nextToken}，请仅保留一条离场程序。`,
              sopRef: 'SOP 2-1-3',
            });
          }
        }

        if (!isTurbojet) {
          const propHeading =
            flow === 'north'
              ? rnavSpec.side === 'WEST'
                ? '315'
                : '045'
              : rnavSpec.side === 'WEST'
                ? '220'
                : '140';
          const typeLabel = input.aircraftType.trim().toUpperCase() || 'PROP';
          addIssue({
            code: 'PROP≠RNAV',
            severity: 'error',
            title: `PROP 机型禁止使用 RNAV 离场 (${currentProcedure})`,
            detail: `识别为螺旋桨/涡桨机型（${typeLabel}），PROP 仅允许放行 ELVIS${ELVIS_CURRENT_NUMBER}，禁止使用 RNAV 离场 ${currentProcedure}。请改为 ELVIS${ELVIS_CURRENT_NUMBER}，初始航向 ${propHeading}°（SOP 4-1-5），初始高度 ${initialAltitudeFt.toLocaleString()} ft（SOP 2-1-2），起落航线高度 1,300 ft（SOP 4-1-2）。`,
            sopRef: 'SOP 2-1-2 / 4-1-5',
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
              detail: `申报的设备能力不包含 RNAV/GNSS，无法执行 ${currentProcedure}，请改用 ELVIS${ELVIS_CURRENT_NUMBER} 或雷达引导。`,
              sopRef: 'SOP 2-1-3',
            });
          }
        }
      } else {
        // 3. Check bare ELVIS transition fix filed without ELVIS4 (e.g., SONEI / EFOUR / TS1)
        const bareElvisTrans = ELVIS_TRANS_BY_KEY.get(firstToken) ?? null;
        if (bareElvisTrans) {
          procedureKind = 'elvis';
          matchedSpec = bareElvisTrans;
          transition = bareElvisTrans.root;
          currentProcedure = `ELVIS${ELVIS_CURRENT_NUMBER}.${bareElvisTrans.root}`;
          filedProcedure = firstToken;
          addIssue({
            code: 'NO ELVIS',
            severity: 'warn',
            title: `使用 ELVIS 过渡点 ${bareElvisTrans.root} 但缺少 ELVIS${ELVIS_CURRENT_NUMBER}`,
            detail: `航路以 ELVIS 过渡点 ${firstToken} 起头，建议明确写为 ELVIS${ELVIS_CURRENT_NUMBER}.${bareElvisTrans.root}。`,
            sopRef: 'SOP 2-1-3',
          });
        } else if (!isVfr && !isLocalIfr) {
          // 4. Check if first token looks like a SID from another airport (4-5 letters + 1 digit)
          if (/^[A-Z]{4,5}\d$/.test(firstToken)) {
            addIssue({
              code: 'BAD SID',
              severity: 'error',
              title: `非 KMEM 有效离场程序 (${firstToken})`,
              detail: isTurbojet
                ? `${firstToken} 不属于 KMEM 已发布的 18 条 RNAV SID 或 ELVIS${ELVIS_CURRENT_NUMBER}，请核实修正航路。`
                : `${firstToken} 无效；PROP 机型仅允许放行 ELVIS${ELVIS_CURRENT_NUMBER}，请修正航路。`,
              sopRef: 'SOP 2-1-3 / CIFP 2611',
            });
          } else if (isTurbojet) {
            addIssue({
              code: 'NO SID',
              severity: 'warn',
              title: '未申报 KMEM 标准离场程序',
              detail: `IFR 航路未包含 KMEM RNAV SID 或 ELVIS${ELVIS_CURRENT_NUMBER}（首点 ${firstToken}）；若按无 SID 放行，需按 SOP 4-1-5 分配初始航向。`,
              sopRef: 'SOP 4-1-5',
            });
          } else {
            const typeLabel = input.aircraftType.trim().toUpperCase() || 'PROP';
            const fallbackSide = destBearing !== null ? sideFromBearing(destBearing) : null;
            const propHeading = fallbackSide
              ? flow === 'north'
                ? fallbackSide === 'WEST'
                  ? '315'
                  : '045'
                : fallbackSide === 'WEST'
                  ? '220'
                  : '140'
              : null;
            addIssue({
              code: 'PROP→ELVIS',
              severity: 'error',
              title: `PROP 仅允许放行 ELVIS${ELVIS_CURRENT_NUMBER}`,
              detail: `识别为螺旋桨/涡桨机型（${typeLabel}），IFR 航路首点 ${firstToken} 未包含 ELVIS${ELVIS_CURRENT_NUMBER}。PROP 仅允许放行 ELVIS${ELVIS_CURRENT_NUMBER}${propHeading ? `，初始航向 ${propHeading}°（SOP 4-1-5）` : ''}，初始高度 ${initialAltitudeFt.toLocaleString()} ft（SOP 2-1-2），起落航线高度 1,300 ft（SOP 4-1-2）。`,
              sopRef: 'SOP 2-1-2 / 4-1-5',
            });
          }
        }
      }
    }
  }

  // 5. SOP 2-1-3 M03 Coordination & Altitude Restrictions
  // Skip M03 SID advice on disallowed RNAV SIDs for PROP (already flagged PROP≠RNAV)
  if (matchedSpec && !(procedureKind === 'rnav-sid' && !isTurbojet)) {
    const procName =
      procedureKind === 'elvis'
        ? `ELVIS${ELVIS_CURRENT_NUMBER}.${matchedSpec.root}`
        : `${matchedSpec.root}${matchedSpec.currentNumber ?? ''}`;

    if (matchedSpec.m03Rule === 'always') {
      addIssue({
        code: 'M03 REQ',
        severity: 'error',
        title: `${procName} 需 M03 预先批准`,
        detail: `SOP 2-1-3.a：${matchedSpec.root}（${matchedSpec.aliases[0] ?? ''}）不在 0200-0600 LCL 豁免清单内，任何时段使用均必须事先与 M03 协调并获批准。`,
        sopRef: 'SOP 2-1-3.a',
      });
    } else if (matchedSpec.m03Rule === 'night-window' && !m03Window.nightSidsOpen) {
      addIssue({
        code: 'M03 REQ',
        severity: 'error',
        title: `${procName} 当前时段需 M03 批准`,
        detail: `SOP 2-1-3.b：该离场/过渡仅在孟菲斯当地时间 0200-0600 LCL 无需 M03 协调（当前 MEM ${m03Window.localTime} LCL），当前必须 M03 批准或改用常规离场。`,
        sopRef: 'SOP 2-1-3.a/b',
      });
    }

    if (matchedSpec.minAltitudeFt) {
      if (filedAltFt !== null && filedAltFt < matchedSpec.minAltitudeFt) {
        addIssue({
          code: `AOA ${matchedSpec.minAltitudeFt}`,
          severity: 'error',
          title: `高度低于 ${matchedSpec.root} 最低要求`,
          detail: `SOP 2-1-3.a：${matchedSpec.root} 要求 AOA ${matchedSpec.minAltitudeFt.toLocaleString()} ft，当前申请高度仅 ${filedAltFt.toLocaleString()} ft。`,
          sopRef: 'SOP 2-1-3.a',
        });
      } else if (filedAltFt === null) {
        addIssue({
          code: `AOA ${matchedSpec.minAltitudeFt}`,
          severity: 'warn',
          title: `需核实 ${matchedSpec.root} 最低高度`,
          detail: `SOP 2-1-3.a：${matchedSpec.root} 要求 AOA ${matchedSpec.minAltitudeFt.toLocaleString()} ft，当前未申报巡航高度。`,
          sopRef: 'SOP 2-1-3.a',
        });
      }
    }

    // 6. Direction vs Destination Bearing Sanity Check (for destinations > 40 NM away)
    if (destBearing !== null && (destDistNm === null || destDistNm > 40)) {
      const diff = angularDiffDeg(matchedSpec.bearing, destBearing);
      if (diff > 115) {
        addIssue({
          code: 'DIR ERR',
          severity: 'warn',
          title: `离场方向与目的地 ${destIcao} 相反`,
          detail: `${procName} 离场方位约 ${String(Math.round(matchedSpec.bearing)).padStart(3, '0')}°（${matchedSpec.sector}），但目的地 ${destIcao} 位于 ${String(Math.round(destBearing)).padStart(3, '0')}°（夹角 ${Math.round(diff)}°），请核实是否选错离场。`,
          sopRef: 'SOP 4-1-5',
        });
      }
    }
  }

  // 7. FAA 7110.65 / 14 CFR 91.179 & 91.159 / ZME Ref Card Hemispherical Rule & External LOAs
  const memHemisphereOverride = KMEM_HEMISPHERE_OVERRIDES[destIcao];
  collectCruisingAltitudeIssues({
    filedAltFt,
    isVfr,
    isLocalIfr,
    destIcao,
    destBearing,
    destDistNm,
    magVarWestDeg: KMEM_MAG_VAR_WEST,
    forcedEastbound: memHemisphereOverride ? memHemisphereOverride.eastbound : null,
    vfrMinAglRefFt: 3500,
    addIssue,
  });

  const loaNote = collectZmeLoaIssues({
    originIcao: KMEM_ICAO,
    destIcao,
    tokens,
    filedAltFt,
    isVfr,
    isLocalIfr,
    isTurbojet,
    isNonRnav: hasExplicitNonRnavEquipment(filing),
    addIssue,
  });

  // 8. Determine Sector, Side, Assigned Departure Runway & Initial Heading
  let sector: KmemSector | null = matchedSpec?.sector ?? null;
  let side: KmemSide | null = matchedSpec?.side ?? null;
  let gateGroup: string | null = null;
  let initialHeading: string | null = null;

  if (matchedSpec) {
    if (!isTurbojet) {
      gateGroup = 'PROP';
      initialHeading =
        flow === 'north'
          ? side === 'WEST'
            ? '315'
            : '045'
          : side === 'WEST'
            ? '220'
            : '140';
    } else {
      initialHeading = flow === 'north' ? matchedSpec.northHeading : matchedSpec.southHeading;
    }
  } else if (isLocalIfr) {
    // Appendix 1: Local IFR clearance -> Runway Heading, 3,000ft
    initialHeading = 'RWY HDG';
    if (destBearing !== null) {
      sector = sectorFromBearing(destBearing);
      side = sideFromBearing(destBearing);
    } else {
      sector = 'NORTH';
      side = 'WEST';
    }
  } else if (destBearing !== null) {
    sector = sectorFromBearing(destBearing);
    side = sideFromBearing(destBearing);
    if (!isTurbojet) {
      gateGroup = 'PROP';
      initialHeading =
        flow === 'north'
          ? side === 'WEST'
            ? '315'
            : '045'
          : side === 'WEST'
            ? '220'
            : '140';
    } else {
      initialHeading =
        flow === 'north'
          ? side === 'WEST'
            ? sector === 'NORTH'
              ? '350'
              : '330'
            : sector === 'NORTH'
              ? '015'
              : '030'
          : side === 'WEST'
            ? sector === 'SOUTH'
              ? '180'
              : '200'
            : '165 (18C) / 160 (18L)';
    }
  }

  // SOP 4-1-5.a: RNAV turbojets fly RNAV normally (heading only if conflicting non-jet within 7 NM DCA);
  // ELVIS, No SID, VFR always get assigned headings; Local IFR gets RWY HDG per Appendix 1.
  const headingMode: KmemHeadingMode | null = !initialHeading
    ? null
    : isLocalIfr
      ? 'rwy-hdg'
      : procedureKind === 'rnav-sid' && isTurbojet
        ? 'rnav'
        : 'assigned';

  // MEM Departure Reference Page 2: OLEMS# / SONEI (and SE bearing 150°–172° fallback) prefers 18C in South ops.
  const preferredSouthRunway: '18C' | '18R' | undefined =
    matchedSpec?.preferredSouthRunway ??
    (!matchedSpec && destBearing !== null && destBearing >= 150 && destBearing < 172 ? '18C' : undefined);

  let assignedRunway: string | null = null;
  let eligibleRunways: readonly string[] = [];
  if (side && sector) {
    const rwyPlan = runwaysForDirection(flow, side, sector, preferredSouthRunway);
    assignedRunway = rwyPlan.assigned;
    eligibleRunways = rwyPlan.eligible;
  }

  const rnavInitialFix =
    headingMode === 'rnav' && matchedSpec
      ? flow === 'north'
        ? matchedSpec.northGroup
        : assignedRunway === '18R'
          ? matchedSpec.southFix18R
          : matchedSpec.southFix18LC
      : null;

  if (matchedSpec && isTurbojet) {
    gateGroup =
      flow === 'north'
        ? matchedSpec.northGroup
        : assignedRunway === '18R'
          ? matchedSpec.southFix18R
          : matchedSpec.southFix18LC;
  }

  const localSector = getKmemLocalSector(assignedRunway);

  const effectiveInitialAlt = isLocalIfr
    ? Math.min(3000, filedAltFt ?? 3000)
    : initialAltitudeFt;

  const destLabel =
    destIcao && isUnitedStatesAirport(destIcao) && destAirport?.name.trim()
      ? destAirport.name.trim()
      : destIcao;

  const clearanceText = buildClearanceText({
    callsign: (input.callsign ?? '').trim().toUpperCase(),
    destIcao,
    destLabel,
    beacon: (input.beacon ?? '').trim(),
    isVfr,
    isLocalIfr,
    isTurbojet,
    procedureKind,
    currentProcedure,
    transition,
    firstToken,
    initialHeading,
    headingMode,
    rnavInitialFix,
    initialAltitudeFt: effectiveInitialAlt,
    patternAltitudeFt,
    filedAltFt,
  });

  // Sort errors before warnings so the most critical badge appears first
  issues.sort((left, right) => {
    if (left.severity === right.severity) return 0;
    return left.severity === 'error' ? -1 : 1;
  });

  const highestSeverity: KmemIssueSeverity | null = issues[0]?.severity ?? null;
  const primaryBadge: string | null = issues[0]?.code ?? null;

  return {
    airportIcao: KMEM_ICAO,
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
    initialHeading,
    headingMode,
    rnavInitialFix,
    initialAltitudeFt: effectiveInitialAlt,
    patternAltitudeFt,
    airspaceNote: 'LC SFC–2000',
    pdcRef: '2-1-4 vTDLS',
    loaNote,
    clearanceText,
    issues,
    highestSeverity,
    primaryBadge,
  };
};

/** Checks whether a controller-assigned runway in Box 12 matches KMEM/KBNA/KFSM SOP for this departure. */
export const isRunwayCompliantWithKmem = (
  runway: string,
  check: KmemDepartureCheck | undefined,
): boolean => {
  if (!check || !check.applicable || !check.eligibleRunways.length) return true;
  const clean = runway.trim().toUpperCase().split('/')[0] ?? '';
  if (!clean) return true;
  if (check.airportIcao === 'KBNA' && (clean === '2L' || clean === '2C' || clean === '2R')) {
    return check.eligibleRunways.includes(`0${clean}`);
  }
  if (check.airportIcao === 'KFSM' && (clean === '2' || clean === '8')) {
    return check.eligibleRunways.includes(`0${clean}`);
  }
  return check.eligibleRunways.includes(clean);
};
