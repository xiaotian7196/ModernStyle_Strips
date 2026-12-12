/* ------------------------------------------------------------------ *
 * Modern Strips - domain types
 * A local re-implementation of vNAS vStrips flight progress strips.
 * ------------------------------------------------------------------ */

export type StripKind = 'departure' | 'arrival' | 'blank';
export type ItemKind = StripKind | 'half' | 'separator';

/**
 * Departure / arrival strips are annotated in 11 boxes:
 *  8A, 8B   - two wide boxes on the upper right
 *  10 - 18  - a 3x3 block laid out like a numeric keypad
 *             (10 11 12 / 13 14 15 / 16 17 18)
 */
export type AnnotationKey =
  | '8A'
  | '8B'
  | '10'
  | '11'
  | '12'
  | '13'
  | '14'
  | '15'
  | '16'
  | '17'
  | '18';

export const ANNOTATION_KEYS: readonly AnnotationKey[] = [
  '8A',
  '8B',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
];

/** Numpad order of the 10-18 block: numpad 7,8,9 -> 10,11,12 */
export const NUMPAD_ORDER: readonly AnnotationKey[] = [
  '16',
  '17',
  '18',
  '13',
  '14',
  '15',
  '10',
  '11',
  '12',
];

/** Visual top-to-bottom, left-to-right order of all 11 strip annotation boxes. */
export const ANNOTATION_VISUAL_ORDER: readonly AnnotationKey[] = ['8A', '8B', ...NUMPAD_ORDER];

export type Annotations = Record<AnnotationKey, string>;

export const emptyAnnotations = (): Annotations => ({
  '8A': '',
  '8B': '',
  '10': '',
  '11': '',
  '12': '',
  '13': '',
  '14': '',
  '15': '',
  '16': '',
  '17': '',
  '18': '',
});

/** CWT wake turbulence categories, per the vStrips manual. */
export type CwtCategory = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';

export const CWT_LABELS: Record<CwtCategory, string> = {
  A: 'Super',
  B: 'Upper Heavy',
  C: 'Lower Heavy',
  D: 'Non-Pairwise Heavy',
  E: 'B757',
  F: 'Upper Large',
  G: 'Lower Large',
  H: 'Upper Small > 15,400 lbs',
  I: 'Lower Small < 15,400 lbs',
};

export interface VatsimFlightPlanData {
  flight_rules: string;
  aircraft: string;
  aircraft_faa: string;
  aircraft_short: string;
  departure: string;
  arrival: string;
  alternate: string;
  cruise_tas: string;
  altitude: string;
  deptime: string;
  enroute_time: string;
  fuel_time: string;
  remarks: string;
  route: string;
  revision_id: number;
  assigned_transponder: string;
}

export interface VatsimAircraftData {
  cid: number;
  name: string;
  server: string;
  latitude: number;
  longitude: number;
  altitude: number;
  groundspeed: number;
  heading: number;
  transponder: string;
  qnh_i_hg: number;
  qnh_mb: number;
  logon_time: string;
  last_updated: string;
  flight_plan: VatsimFlightPlanData | null;
  distance_nm: number;
  airport_altitude_ft: number | null;
}

export interface FlightPlan {
  id: string;
  kind: 'departure' | 'arrival';
  callsign: string;
  aircraftType: string;
  equipmentSuffix: string;
  cwt: CwtCategory;
  cid: string;
  beacon: string;
  departureAirport: string;
  destination: string;
  /** Estimated off-block time, HHMM (VATSIM departures). */
  pdt: string;
  requestedAlt: string;
  route: string;
  remarks: string;
  /** Arrival fields. */
  previousFix: string;
  coordinationFix: string;
  /** Estimated time of arrival, HHMM (arrivals). */
  eta: string;
  flightRules: 'IFR' | 'VFR' | '';
  /** Amendment counter. 0 = original filing. */
  revision: number;
  connected: boolean;
  /** Retained for strip compatibility; VATSIM arrivals do not expose minutes out. */
  minutesOut: number;
  /** Set once the arrival strip has been printed (20 minute rule). */
  arrivalPrinted?: boolean;
  facilityId: string;
  filedAt: number;
  vatsim?: VatsimAircraftData;
}

/** Immutable snapshot of a flight plan, printed onto the paper strip. */
export interface StripSnapshot {
  flightPlanId: string;
  kind: StripKind;
  revision: number;
  callsign: string;
  /** Full equipment block, e.g. "C/B738/G" or "H/B763". */
  equipment: string;
  cid: string;
  beacon: string;
  departureAirport: string;
  destination: string;
  route: string;
  remarks: string;
  pdt: string;
  requestedAlt: string;
  previousFix: string;
  coordinationFix: string;
  eta: string;
  flightRules: string;
  facilityId: string;
  printedAt: number;
  vatsim?: VatsimAircraftData;
}

export interface ItemBase {
  id: string;
  offset: boolean;
  offsetLeft: boolean;
}

export interface FullStrip extends ItemBase {
  kind: StripKind;
  data: StripSnapshot;
  annotations: Annotations;
  disconnected: boolean;
  /** True when the controller manually chose/cleared Box 12 instead of SOP auto-assignment. */
  runwayManual?: boolean;
}

export interface HalfStrip extends ItemBase {
  kind: 'half';
  text: string;
  side: 'left' | 'right';
}

export interface Separator extends ItemBase {
  kind: 'separator';
  label: string;
  /** 0..3 - hand written, solid, striped, dashed */
  style: number;
}

export type Item = FullStrip | HalfStrip | Separator;

export const isFullStrip = (item: Item): item is FullStrip =>
  item.kind === 'departure' || item.kind === 'arrival' || item.kind === 'blank';

export const isHalfStrip = (item: Item): item is HalfStrip => item.kind === 'half';
export const isSeparator = (item: Item): item is Separator => item.kind === 'separator';

export interface Rack {
  id: string;
  items: Item[];
}

export interface Bay {
  id: string;
  /** Full name shown in the header drop zone. */
  name: string;
  /** Short code, used in the compact header. */
  short: string;
  facilityId: string;
  /** Linked external bays can receive pushed strips but cannot be viewed. */
  external: boolean;
  /** For external bays: the real bay a pushed strip lands in. */
  linkedBayId?: string;
  racks: Rack[];
}

export type PrinterMode = 'single' | 'dual';

export interface Facility {
  id: string;
  name: string;
  /** ATCT = tower, TRACON = approach control. */
  type: 'ATCT' | 'TRACON';
  /** Whether CWT category prefixes are printed instead of H/ for heavy. */
  cwt: boolean;
  printers: PrinterMode;
  /** True when aircraft strips are sourced from the live VATSIM network. */
  vatsim?: boolean;
  bays: Bay[];
}

export type PrinterQueue = 'departure' | 'arrival';

export interface PrinterEntry {
  id: string;
  queue: PrinterQueue;
  strip: FullStrip;
  printedAt: number;
}

export interface Settings {
  sound: boolean;
  /** 1-based rack index used by "Move to Bay" / pushes. */
  defaultRack: number;
  theme: 'dark' | 'light';
  /** How newly appearing live aircraft strips are assigned to racks. */
  newStripMode: 'balanced' | 'single';
  /** 1-based target rack index when newStripMode === 'single'. */
  newStripRack: number;
  /** KMEM active flow override: auto (ATIS/METAR) or manual NORTH / SOUTH. */
  kmemFlowMode: 'auto' | 'north' | 'south';
  /** KMEM M03 restricted SID window override: auto (0200-0600 LCL), open, or closed. */
  kmemM03Mode: 'auto' | 'open' | 'closed';
  /** KBNA active flow override: auto (ATIS/METAR) or manual NORTH / SOUTH. */
  kbnaFlowMode: 'auto' | 'north' | 'south';
  /** KFSM active flow override: auto (ATIS/METAR) or manual WEST(26) / EAST(08) / ONLY 20 / ONLY 02. */
  kfsmFlowMode: 'auto' | 'west' | 'east' | 'south' | 'north';
  /** UI & strip typography scale percentage (85-135, default 100). */
  fontScale: number;
}

/** What the user is currently typing into, if anything. */
export interface EditingTarget {
  itemId: string;
  field: 'annotation' | 'half' | 'separator';
  key: AnnotationKey | null;
}

export type HistoryReason = 'departed' | 'offline' | 'deleted';

export interface HistoryEntry {
  id: string;
  facilityId: string;
  strip: FullStrip;
  hiddenAt: number;
  reason: HistoryReason;
  rackIndex?: number;
  rackRemark?: string;
  filing?: {
    alternate: string;
    cruiseTas: string;
    enrouteTime: string;
    fuelTime: string;
  };
  telemetry?: {
    altitude: number;
    groundspeed: number;
    heading: number;
  };
}

export interface AppState {
  facilities: Facility[];
  /** null renders the facility gate. */
  facilityId: string | null;
  viewBayId: string;
  flightPlans: FlightPlan[];
  printer: PrinterEntry[];
  history: HistoryEntry[];
  /** Live flightPlanIds manually deleted by the controller while still on surface. */
  dismissedPlanIds: string[];
  /** Custom user remarks keyed by rack.id. */
  rackRemarks: Record<string, string>;
  /** Transient flag: skip archiving stale localStorage strips on the first sync of a new tab. */
  skipNextSyncHistory?: boolean;
  selectedId: string | null;
  settings: Settings;
  vatsimSyncKey?: string;
}
