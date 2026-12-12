import type {
  AnnotationKey,
  Annotations,
  AppState,
  Bay,
  Facility,
  FlightPlan,
  FullStrip,
  HistoryEntry,
  Item,
  PrinterEntry,
  PrinterQueue,
  Rack,
  Settings,
  StripSnapshot,
} from '../types';
import { emptyAnnotations, isFullStrip } from '../types';
import { adaptVatsimAircraft, vatsimSnapshotData } from '../lib/vatsim';
import type { SurfaceAircraft, VatsimAirport, VatsimPilot } from '../lib/vatsim';
import { snapshotFromPlan } from '../lib/format';
import { uid } from '../lib/id';

// shortcut: capped at 80 compact in-memory entries per airport session, raise if long shifts need deeper audit
const MAX_HISTORY = 80;

const compactHistoryEntry = (
  strip: FullStrip,
  meta: Omit<HistoryEntry, 'id' | 'strip' | 'filing'>,
): HistoryEntry => {
  const { vatsim, ...lightData } = strip.data;
  const fp = vatsim?.flight_plan;
  const filing =
    fp && (fp.alternate || fp.cruise_tas || fp.enroute_time || fp.fuel_time)
      ? {
          alternate: fp.alternate,
          cruiseTas: fp.cruise_tas,
          enrouteTime: fp.enroute_time,
          fuelTime: fp.fuel_time,
        }
      : undefined;
  return {
    id: uid('hist'),
    ...meta,
    ...(filing ? { filing } : {}),
    strip: { ...strip, data: lightData },
  };
};

/* ------------------------------------------------------------------ *
 * Factories
 * ------------------------------------------------------------------ */

export const makeStrip = (
  plan: FlightPlan,
  facility: Facility | undefined,
  annotations: Annotations = emptyAnnotations(),
  disconnected = false,
): FullStrip => ({
  id: uid('strip'),
  kind: plan.kind,
  offset: false,
  offsetLeft: false,
  data: snapshotFromPlan(plan, facility),
  annotations,
  disconnected,
});

const makePrinterEntry = (strip: FullStrip): PrinterEntry => ({
  id: uid('printer'),
  queue: strip.kind === 'arrival' ? 'arrival' : 'departure',
  strip,
  printedAt: Date.now(),
});

const blankSnapshot = (facilityId: string): StripSnapshot => ({
  flightPlanId: '',
  kind: 'blank',
  revision: 0,
  callsign: '',
  equipment: '',
  cid: '',
  beacon: '',
  departureAirport: '',
  destination: '',
  route: '',
  remarks: '',
  pdt: '',
  requestedAlt: '',
  previousFix: '',
  coordinationFix: '',
  eta: '',
  flightRules: '',
  facilityId,
  printedAt: Date.now(),
});

/** Blank strips are printed from the printer menu, then written by hand. */
export const makeBlankStrip = (
  facilityId: string,
  annotations: Annotations = emptyAnnotations(),
): FullStrip => ({
  id: uid('strip'),
  kind: 'blank',
  offset: false,
  offsetLeft: false,
  annotations,
  disconnected: false,
  data: blankSnapshot(facilityId),
});

/* ------------------------------------------------------------------ *
 * Lookups
 * ------------------------------------------------------------------ */

export const getFacility = (state: AppState, id = state.facilityId): Facility | undefined =>
  state.facilities.find((facility) => facility.id === id);

export const getBay = (state: AppState, bayId: string): Bay | undefined => {
  for (const facility of state.facilities) {
    const bay = facility.bays.find((candidate) => candidate.id === bayId);
    if (bay) return bay;
  }
  return undefined;
};

export const viewableBays = (facility: Facility | undefined): Bay[] =>
  facility ? facility.bays.filter((bay) => !bay.external) : [];

export interface ItemLocation {
  facilityId: string;
  bayId: string;
  rackId: string;
  rackIndex: number;
  itemIndex: number;
}

export const locateItem = (facilities: Facility[], itemId: string): ItemLocation | null => {
  for (const facility of facilities) {
    for (const bay of facility.bays) {
      for (let rackIndex = 0; rackIndex < bay.racks.length; rackIndex += 1) {
        const rack = bay.racks[rackIndex];
        if (!rack) continue;
        for (let itemIndex = 0; itemIndex < rack.items.length; itemIndex += 1) {
          if (rack.items[itemIndex]?.id === itemId) {
            return { facilityId: facility.id, bayId: bay.id, rackId: rack.id, rackIndex, itemIndex };
          }
        }
      }
    }
  }
  return null;
};

export const findItem = (facilities: Facility[], itemId: string): Item | null => {
  for (const facility of facilities) {
    for (const bay of facility.bays) {
      for (const rack of bay.racks) {
        const item = rack.items.find((candidate) => candidate.id === itemId);
        if (item) return item;
      }
    }
  }
  return null;
};

/** Strips only - separators do not count as strips. */
export const bayStripCount = (bay: Bay | undefined): number =>
  bay
    ? bay.racks.reduce(
        (total, rack) => total + rack.items.filter((item) => item.kind !== 'separator').length,
        0,
      )
    : 0;

export const flattenBay = (bay: Bay | undefined): { rackId: string; items: Item[] }[] =>
  bay ? bay.racks.map((rack) => ({ rackId: rack.id, items: rack.items })) : [];

/** Resolve a push target: external bays forward to their linked bay. */
export const resolvePushTarget = (state: AppState, bayId: string): { bay: Bay; facility: Facility } | null => {
  for (const facility of state.facilities) {
    const bay = facility.bays.find((candidate) => candidate.id === bayId);
    if (!bay) continue;
    if (bay.external) {
      if (!bay.linkedBayId) return null;
      for (const other of state.facilities) {
        const linked = other.bays.find((candidate) => candidate.id === bay.linkedBayId);
        if (linked) return { bay: linked, facility: other };
      }
      return null;
    }
    return { bay, facility };
  }
  return null;
};

/* ------------------------------------------------------------------ *
 * Immutable helpers
 * ------------------------------------------------------------------ */

const mapFacilities = (facilities: Facility[], fn: (facility: Facility) => Facility): Facility[] =>
  facilities.map(fn);

const mapRacks = (facilities: Facility[], fn: (rack: Rack, bay: Bay) => Rack): Facility[] =>
  mapFacilities(facilities, (facility) => ({
    ...facility,
    bays: facility.bays.map((bay) => ({
      ...bay,
      racks: bay.racks.map((rack) => fn(rack, bay)),
    })),
  }));

const updateItem = (facilities: Facility[], itemId: string, fn: (item: Item) => Item): Facility[] =>
  mapRacks(facilities, (rack) =>
    rack.items.some((item) => item.id === itemId)
      ? { ...rack, items: rack.items.map((item) => (item.id === itemId ? fn(item) : item)) }
      : rack,
  );

const removeItemFrom = (facilities: Facility[], itemId: string): Facility[] =>
  mapRacks(facilities, (rack) =>
    rack.items.some((item) => item.id === itemId)
      ? { ...rack, items: rack.items.filter((item) => item.id !== itemId) }
      : rack,
  );

const insertItemInto = (
  facilities: Facility[],
  bayId: string,
  rackId: string,
  index: number,
  item: Item,
): Facility[] =>
  mapFacilities(facilities, (facility) => ({
    ...facility,
    bays: facility.bays.map((bay) => {
      if (bay.id !== bayId) return bay;
      return {
        ...bay,
        racks: bay.racks.map((rack) => {
          if (rack.id !== rackId) return rack;
          const items = [...rack.items];
          const clamped = Math.max(0, Math.min(index, items.length));
          items.splice(clamped, 0, item);
          return { ...rack, items };
        }),
      };
    }),
  }));

const replaceBayRacks = (facilities: Facility[], bayId: string, racks: Rack[]): Facility[] =>
  mapFacilities(facilities, (facility) => ({
    ...facility,
    bays: facility.bays.map((bay) => (bay.id === bayId ? { ...bay, racks } : bay)),
  }));

/* ------------------------------------------------------------------ *
 * Initial state
 * ------------------------------------------------------------------ */

export const initialSettings = (): Settings => ({
  sound: true,
  defaultRack: 1,
  theme: 'dark',
  newStripMode: 'balanced',
  newStripRack: 1,
  kmemFlowMode: 'auto',
  kmemM03Mode: 'auto',
  kbnaFlowMode: 'auto',
  kfsmFlowMode: 'auto',
  fontScale: 100,
});

export const createInitialState = (): AppState => ({
  facilities: [],
  facilityId: null,
  viewBayId: '',
  flightPlans: [],
  printer: [],
  history: [],
  dismissedPlanIds: [],
  rackRemarks: {},
  selectedId: null,
  settings: initialSettings(),
});

/* ------------------------------------------------------------------ *
 * Actions
 * ------------------------------------------------------------------ */

export type Action =
  | { type: 'ENTER_FACILITY'; facilityId: string }
  | { type: 'ENTER_AIRPORT'; facility: Facility }
  | {
      type: 'SYNC_VATSIM';
      airport: VatsimAirport;
      airportAltitudeFt: number | null;
      aircraft: SurfaceAircraft[];
      allPilots?: VatsimPilot[];
      syncKey: string;
      autoRunways?: Record<string, string>;
    }
  | { type: 'APPLY_AUTO_RUNWAYS'; autoRunways: Record<string, string>; overrideManual?: boolean }
  | { type: 'LEAVE_FACILITY' }
  | { type: 'VIEW_BAY'; bayId: string }
  | { type: 'SELECT'; itemId: string | null }
  | { type: 'MOVE_ITEM'; itemId: string; bayId: string; rackId: string; index: number }
  | { type: 'PUSH_ITEM'; itemId: string; bayId: string }
  | { type: 'DELETE_ITEM'; itemId: string }
  | { type: 'RESTORE_HISTORY'; entryId: string }
  | { type: 'CLEAR_HISTORY'; facilityId?: string }
  | { type: 'SET_RACK_REMARK'; rackId: string; remark: string }
  | { type: 'TOGGLE_OFFSET'; itemId: string; left?: boolean }
  | { type: 'SET_ANNOTATION'; itemId: string; key: AnnotationKey; value: string; runwayManual?: boolean }
  | { type: 'SET_HALF_TEXT'; itemId: string; text: string }
  | { type: 'SLIDE_HALF'; itemId: string }
  | { type: 'SET_SEPARATOR_LABEL'; itemId: string; label: string }
  | { type: 'CYCLE_SEPARATOR_STYLE'; itemId: string; delta: number }
  | { type: 'ADD_HALF'; bayId: string; rackId: string; index: number; text?: string; side?: 'left' | 'right' }
  | { type: 'ADD_SEPARATOR'; bayId: string; rackId: string; index: number }
  | { type: 'FILE_PLAN'; plan: FlightPlan }
  | { type: 'AMEND_PLAN'; planId: string; patch: Partial<FlightPlan> }
  | { type: 'DELETE_PLAN'; planId: string }
  | { type: 'TOGGLE_CONNECTED'; planId: string }
  | { type: 'PRINT_STRIP'; planId: string; queue: PrinterQueue }
  | { type: 'PRINTER_DELETE'; entryId: string }
  | { type: 'PRINT_BLANK' }
  | { type: 'PRINTER_PLACE'; entryId: string; bayId: string; rackId?: string; index?: number }
  | { type: 'TICK_ARRIVALS' }
  | { type: 'SET_SETTINGS'; patch: Partial<Settings> }
  | { type: 'CLEAR_BAY'; bayId: string }
  | { type: 'RESET' };

const clampRack = (bay: Bay, rackNumber: number): Rack | undefined =>
  bay.racks[Math.min(Math.max(rackNumber, 1), bay.racks.length) - 1];

/**
 * Print a strip for a flight plan. Outdated copies of the same flight plan are
 * removed from the printer, per the manual.
 */
const printPlan = (state: AppState, plan: FlightPlan): PrinterEntry[] => {
  const facility = getFacility(state, plan.facilityId);
  const strip = makeStrip(plan, facility, emptyAnnotations(), !plan.connected);
  if (plan.vatsim) {
    strip.data.equipment = plan.vatsim.flight_plan?.aircraft ?? strip.data.equipment;
    strip.data.vatsim = plan.vatsim;
    const updatedAt = Date.parse(plan.vatsim.last_updated);
    strip.data.printedAt = Number.isFinite(updatedAt) ? updatedAt : Date.now();
  }
  const printer = state.printer.filter((entry) => entry.strip.data.flightPlanId !== plan.id);
  return [makePrinterEntry(strip), ...printer];
};

const hasPlanStripInFacilities = (facilities: Facility[], planId: string): boolean =>
  facilities.some((facility) =>
    facility.bays.some((bay) =>
      bay.racks.some((rack) =>
        rack.items.some((item) => isFullStrip(item) && item.data.flightPlanId === planId),
      ),
    ),
  );

const syncVatsim = (
  state: AppState,
  airport: VatsimAirport,
  airportAltitudeFt: number | null,
  aircraft: SurfaceAircraft[],
  allPilots: VatsimPilot[] | undefined,
  syncKey: string,
  autoRunways?: Record<string, string>,
): AppState => {
  if (state.vatsimSyncKey === syncKey) return state;
  const facility = getFacility(state, airport.icao);
  const bay = facility?.bays.find((candidate) => candidate.id === state.viewBayId);
  if (!facility?.vatsim || !bay) return state;

  const existing = new Map<string, FullStrip>();
  for (const rack of bay.racks) {
    for (const item of rack.items) {
      if (isFullStrip(item)) {
        existing.set(item.data.flightPlanId, item);
      }
    }
  }

  const plans = aircraft.map((surface) => adaptVatsimAircraft(surface, airport, airportAltitudeFt));
  const plansById = new Map(plans.map((plan) => [plan.id, plan]));
  const strips = new Map<string, FullStrip>();
  for (const surface of aircraft) {
    const plan = plansById.get(`vatsim-${surface.pilot.cid}-${surface.pilot.callsign.toUpperCase()}`);
    if (!plan) continue;
    const previous = existing.get(plan.id);
    const runwayManual = previous?.runwayManual ?? false;
    const annotations: Annotations = previous ? { ...previous.annotations } : emptyAnnotations();
    const autoRunway = autoRunways?.[plan.id];
    if (autoRunway && !runwayManual) {
      annotations['12'] = autoRunway;
    } else if (autoRunways && !autoRunway && !runwayManual && previous && !previous.runwayManual && previous.annotations['12']) {
      annotations['12'] = '';
    }
    const strip = makeStrip(plan, facility, annotations, !plan.connected);
    strip.id = plan.id;
    strip.offset = previous?.offset ?? false;
    strip.offsetLeft = previous?.offsetLeft ?? false;
    strip.runwayManual = runwayManual;
    strip.data.equipment = surface.pilot.flight_plan?.aircraft ?? '';
    strip.data.vatsim = vatsimSnapshotData(surface, airportAltitudeFt);
    const updatedAt = Date.parse(surface.pilot.last_updated);
    strip.data.printedAt = Number.isFinite(updatedAt) ? updatedAt : Date.now();
    strips.set(plan.id, strip);
  }

  const pilotsByPlanId = allPilots
    ? new Map(allPilots.map((pilot) => [`vatsim-${pilot.cid}-${pilot.callsign.toUpperCase()}`, pilot]))
    : null;
  const hiddenNow = Date.now();
  const recordedHiddenIds = new Set<string>();
  const newlyHidden: HistoryEntry[] = [];

  const placed = new Set<string>();
  const racks = bay.racks.map((rack, rackIndex) => {
    const items: Item[] = [];
    for (const item of rack.items) {
      if (item.kind === 'separator' || item.kind === 'half') continue;
      const replacement = strips.get(item.data.flightPlanId);
      if (!replacement) {
        const planId = item.data.flightPlanId;
        if (!state.skipNextSyncHistory && planId && !recordedHiddenIds.has(planId)) {
          recordedHiddenIds.add(planId);
          const airbornePilot = pilotsByPlanId?.get(planId);
          const remark = state.rackRemarks[rack.id]?.trim();
          newlyHidden.push(
            compactHistoryEntry(item, {
              facilityId: facility.id,
              hiddenAt: hiddenNow,
              reason: pilotsByPlanId ? (airbornePilot ? 'departed' : 'offline') : 'departed',
              rackIndex: rackIndex + 1,
              ...(remark ? { rackRemark: remark } : {}),
              ...(airbornePilot
                ? {
                    telemetry: {
                      altitude: airbornePilot.altitude,
                      groundspeed: airbornePilot.groundspeed,
                      heading: airbornePilot.heading,
                    },
                  }
                : {}),
            }),
          );
        }
        continue;
      }
      items.push(replacement);
      placed.add(replacement.id);
    }
    return { ...rack, items };
  });

  const dismissed = new Set(state.dismissedPlanIds);
  for (const plan of plans) {
    if (placed.has(plan.id) || dismissed.has(plan.id)) continue;
    const strip = strips.get(plan.id);
    const rack =
      state.settings.newStripMode === 'single'
        ? racks[Math.min(Math.max(state.settings.newStripRack, 1), racks.length) - 1]
        : racks.reduce<(typeof racks)[number] | undefined>(
            (smallest, candidate) => (!smallest || candidate.items.length < smallest.items.length ? candidate : smallest),
            undefined,
          );
    if (strip && rack) rack.items.push(strip);
  }

  const facilities = state.facilities.map((candidate) =>
    candidate.id === facility.id
      ? { ...candidate, bays: candidate.bays.map((entry) => (entry.id === bay.id ? { ...bay, racks } : entry)) }
      : candidate,
  );
  const printer = state.printer.flatMap((entry) => {
    const strip = strips.get(entry.strip.data.flightPlanId);
    if (!strip) return [];
    return [{ ...entry, strip, queue: strip.kind === 'arrival' ? 'arrival' as const : 'departure' as const }];
  });
  const nextDismissed = state.dismissedPlanIds.filter((id) => plansById.has(id));
  const history = newlyHidden.length
    ? [...newlyHidden, ...state.history].slice(0, MAX_HISTORY)
    : state.history;

  return {
    ...state,
    facilities,
    flightPlans: plans,
    printer,
    history,
    dismissedPlanIds: nextDismissed,
    skipNextSyncHistory: false,
    selectedId: state.selectedId && strips.has(state.selectedId) && !dismissed.has(state.selectedId) ? state.selectedId : null,
    vatsimSyncKey: syncKey,
  };
};

export const reducer = (state: AppState, action: Action): AppState => {
  switch (action.type) {
    case 'ENTER_FACILITY': {
      const facility = getFacility(state, action.facilityId);
      if (!facility) return state;
      const firstBay = viewableBays(facility)[0];
      return {
        ...state,
        facilityId: facility.id,
        viewBayId: firstBay?.id ?? state.viewBayId,
        selectedId: null,
      };
    }

    case 'ENTER_AIRPORT': {
      const firstBay = action.facility.bays[0];
      return {
        ...state,
        facilities: [action.facility],
        facilityId: action.facility.id,
        viewBayId: firstBay?.id ?? '',
        flightPlans: [],
        printer: [],
        history: [],
        dismissedPlanIds: [],
        skipNextSyncHistory: false,
        selectedId: null,
        vatsimSyncKey: undefined,
      };
    }

    case 'SYNC_VATSIM':
      return syncVatsim(
        state,
        action.airport,
        action.airportAltitudeFt,
        action.aircraft,
        action.allPilots,
        action.syncKey,
        action.autoRunways,
      );

    case 'APPLY_AUTO_RUNWAYS': {
      const facilities = mapRacks(state.facilities, (rack) => ({
        ...rack,
        items: rack.items.map((item) => {
          if (item.kind !== 'departure' && item.kind !== 'arrival' && item.kind !== 'blank') return item;
          if (!action.overrideManual && item.runwayManual) return item;
          const nextRwy = action.autoRunways[item.data.flightPlanId] ?? '';
          return {
            ...item,
            runwayManual: false,
            annotations: { ...item.annotations, '12': nextRwy },
          };
        }),
      }));
      return { ...state, facilities };
    }

    case 'LEAVE_FACILITY':
      return { ...state, facilityId: null, selectedId: null, history: [] };

    case 'VIEW_BAY':
      return { ...state, viewBayId: action.bayId, selectedId: null };

    case 'SELECT':
      return { ...state, selectedId: action.itemId };

    case 'MOVE_ITEM': {
      const location = locateItem(state.facilities, action.itemId);
      if (!location) return state;
      const item = findItem(state.facilities, action.itemId);
      if (!item) return state;
      const sameRack = location.rackId === action.rackId;
      const targetIndex = sameRack && location.itemIndex < action.index ? action.index - 1 : action.index;
      let facilities = removeItemFrom(state.facilities, action.itemId);
      facilities = insertItemInto(facilities, action.bayId, action.rackId, targetIndex, item);
      return { ...state, facilities };
    }

    case 'PUSH_ITEM': {
      const target = resolvePushTarget(state, action.bayId);
      if (!target) return state;
      const item = findItem(state.facilities, action.itemId);
      if (!item) return state;
      const rack = clampRack(target.bay, state.settings.defaultRack);
      if (!rack) return state;
      let facilities = removeItemFrom(state.facilities, action.itemId);
      facilities = insertItemInto(facilities, target.bay.id, rack.id, 0, item);
      return { ...state, facilities, selectedId: null };
    }

    case 'DELETE_ITEM': {
      const location = locateItem(state.facilities, action.itemId);
      if (!location) return state;
      const item = findItem(state.facilities, action.itemId);
      const facilities = removeItemFrom(state.facilities, action.itemId);
      let dismissedPlanIds = state.dismissedPlanIds;
      let history = state.history;

      if (item && isFullStrip(item) && item.data.flightPlanId) {
        const planId = item.data.flightPlanId;
        if (!hasPlanStripInFacilities(facilities, planId)) {
          if (!dismissedPlanIds.includes(planId)) {
            dismissedPlanIds = [...dismissedPlanIds, planId];
          }
          const remark = state.rackRemarks[location.rackId]?.trim();
          const entry = compactHistoryEntry(item, {
            facilityId: location.facilityId,
            hiddenAt: Date.now(),
            reason: 'deleted',
            rackIndex: location.rackIndex + 1,
            ...(remark ? { rackRemark: remark } : {}),
          });
          history = [entry, ...history].slice(0, MAX_HISTORY);
        }
      }

      return {
        ...state,
        facilities,
        dismissedPlanIds,
        history,
        selectedId: state.selectedId === action.itemId ? null : state.selectedId,
      };
    }

    case 'RESTORE_HISTORY': {
      const entry = state.history.find((candidate) => candidate.id === action.entryId);
      if (!entry) return state;
      const planId = entry.strip.data.flightPlanId;
      const dismissedPlanIds = state.dismissedPlanIds.filter((id) => id !== planId);
      const history = state.history.filter((candidate) => candidate.id !== entry.id);
      let facilities = state.facilities;
      let selectedId = state.selectedId;

      if (entry.facilityId === state.facilityId) {
        const bay = getBay(state, state.viewBayId);
        const alreadyOnBoard = planId ? hasPlanStripInFacilities(facilities, planId) : false;
        if (bay && !alreadyOnBoard) {
          const rack = clampRack(bay, entry.rackIndex ?? state.settings.defaultRack);
          if (rack) {
            const livePlan = planId ? state.flightPlans.find((candidate) => candidate.id === planId) : undefined;
            const restoredStrip: FullStrip = livePlan?.vatsim
              ? { ...entry.strip, data: { ...entry.strip.data, vatsim: livePlan.vatsim } }
              : entry.strip;
            facilities = insertItemInto(facilities, bay.id, rack.id, 0, restoredStrip);
            selectedId = restoredStrip.id;
          }
        }
      }

      return {
        ...state,
        facilities,
        dismissedPlanIds,
        history,
        selectedId,
      };
    }

    case 'CLEAR_HISTORY':
      return {
        ...state,
        history: action.facilityId
          ? state.history.filter((entry) => entry.facilityId !== action.facilityId)
          : [],
      };

    case 'SET_RACK_REMARK': {
      const next = { ...state.rackRemarks };
      if (action.remark) next[action.rackId] = action.remark;
      else delete next[action.rackId];
      return { ...state, rackRemarks: next };
    }

    case 'TOGGLE_OFFSET':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) => ({
          ...item,
          offset: !item.offset,
          offsetLeft: action.left ?? item.offsetLeft,
        })),
      };

    case 'SET_ANNOTATION':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) =>
          item.kind === 'departure' || item.kind === 'arrival' || item.kind === 'blank'
            ? {
                ...item,
                annotations: { ...item.annotations, [action.key]: action.value },
                runwayManual:
                  action.key === '12'
                    ? (action.runwayManual ?? true)
                    : item.runwayManual,
              }
            : item,
        ),
      };

    case 'SET_HALF_TEXT':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) =>
          item.kind === 'half' ? { ...item, text: action.text } : item,
        ),
      };

    case 'SLIDE_HALF':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) =>
          item.kind === 'half' ? { ...item, side: item.side === 'left' ? 'right' : 'left' } : item,
        ),
      };

    case 'SET_SEPARATOR_LABEL':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) =>
          item.kind === 'separator' ? { ...item, label: action.label } : item,
        ),
      };

    case 'CYCLE_SEPARATOR_STYLE':
      return {
        ...state,
        facilities: updateItem(state.facilities, action.itemId, (item) =>
          item.kind === 'separator' ? { ...item, style: (item.style + action.delta + 4) % 4 } : item,
        ),
      };

    case 'ADD_HALF': {
      const half: Item = {
        id: uid('half'),
        kind: 'half',
        offset: false,
        offsetLeft: false,
        text: action.text ?? '',
        side: action.side ?? 'left',
      };
      return {
        ...state,
        facilities: insertItemInto(state.facilities, action.bayId, action.rackId, action.index, half),
        selectedId: half.id,
      };
    }

    case 'ADD_SEPARATOR': {
      const separator: Item = {
        id: uid('sep'),
        kind: 'separator',
        offset: false,
        offsetLeft: false,
        label: '',
        style: 1,
      };
      return {
        ...state,
        facilities: insertItemInto(state.facilities, action.bayId, action.rackId, action.index, separator),
        selectedId: separator.id,
      };
    }

    case 'FILE_PLAN': {
      const plan = action.plan;
      // Arrival strips are only printed inside the 20 minute window.
      if (plan.kind === 'arrival' && plan.minutesOut > 20) {
        return { ...state, flightPlans: [...state.flightPlans, plan] };
      }
      const printer = printPlan(state, plan);
      const flightPlans = [
        ...state.flightPlans,
        plan.kind === 'arrival' ? { ...plan, arrivalPrinted: true } : plan,
      ];
      return { ...state, flightPlans, printer };
    }

    case 'AMEND_PLAN': {
      const existing = state.flightPlans.find((plan) => plan.id === action.planId);
      if (!existing) return state;
      const plan: FlightPlan = { ...existing, ...action.patch, revision: existing.revision + 1 };
      const flightPlans = state.flightPlans.map((candidate) => (candidate.id === plan.id ? plan : candidate));
      return { ...state, flightPlans, printer: printPlan({ ...state, flightPlans }, plan) };
    }

    case 'DELETE_PLAN': {
      const facilities = mapRacks(state.facilities, (rack) => ({
        ...rack,
        items: rack.items.filter(
          (item) =>
            item.kind === 'separator' ||
            item.kind === 'half' ||
            item.data.flightPlanId !== action.planId,
        ),
      }));
      return {
        ...state,
        facilities,
        flightPlans: state.flightPlans.filter((plan) => plan.id !== action.planId),
        printer: state.printer.filter((entry) => entry.strip.data.flightPlanId !== action.planId),
        selectedId:
          state.selectedId && findItem(facilities, state.selectedId) ? state.selectedId : null,
      };
    }

    case 'TOGGLE_CONNECTED': {
      const plan = state.flightPlans.find((candidate) => candidate.id === action.planId);
      if (!plan) return state;
      const connected = !plan.connected;
      const flightPlans = state.flightPlans.map((candidate) =>
        candidate.id === plan.id ? { ...candidate, connected } : candidate,
      );
      const facilities = mapRacks(state.facilities, (rack) => ({
        ...rack,
        items: rack.items.map((item) =>
          item.kind !== 'separator' && item.kind !== 'half' && item.data.flightPlanId === plan.id
            ? { ...item, disconnected: !connected }
            : item,
        ),
      }));
      return { ...state, flightPlans, facilities };
    }

    case 'PRINT_STRIP': {
      const plan = state.flightPlans.find((candidate) => candidate.id === action.planId);
      if (!plan) return state;
      return { ...state, printer: printPlan(state, plan) };
    }

    case 'PRINTER_DELETE':
      return { ...state, printer: state.printer.filter((entry) => entry.id !== action.entryId) };

    case 'PRINT_BLANK':
      return {
        ...state,
        printer: [makePrinterEntry(makeBlankStrip(state.facilityId ?? '')), ...state.printer],
      };

    case 'PRINTER_PLACE': {
      const entry = state.printer.find((candidate) => candidate.id === action.entryId);
      if (!entry) return state;
      const target = resolvePushTarget(state, action.bayId);
      if (!target) return state;
      const rack = action.rackId
        ? target.bay.racks.find((candidate) => candidate.id === action.rackId)
        : clampRack(target.bay, state.settings.defaultRack);
      if (!rack) return state;
      const facilities = insertItemInto(
        state.facilities,
        target.bay.id,
        rack.id,
        action.index ?? 0,
        entry.strip,
      );
      const planId = entry.strip.data.flightPlanId;
      return {
        ...state,
        facilities,
        dismissedPlanIds: planId ? state.dismissedPlanIds.filter((id) => id !== planId) : state.dismissedPlanIds,
        printer: state.printer.filter((candidate) => candidate.id !== entry.id),
        selectedId: entry.strip.id,
      };
    }

    case 'TICK_ARRIVALS': {
      let printer = state.printer;
      let mutated = false;
      const flightPlans = state.flightPlans.map((plan) => {
        if (plan.kind !== 'arrival' || plan.minutesOut <= 0) return plan;
        mutated = true;
        const minutesOut = Math.max(0, plan.minutesOut - 1);
        if (minutesOut <= 20 && !plan.arrivalPrinted) {
          printer = printPlan({ ...state, printer }, { ...plan, minutesOut });
          return { ...plan, minutesOut, arrivalPrinted: true };
        }
        return { ...plan, minutesOut };
      });
      if (!mutated) return state;
      return { ...state, flightPlans, printer };
    }

    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.patch } };

    case 'CLEAR_BAY': {
      const bay = getBay(state, action.bayId);
      if (!bay) return state;
      const racks = bay.racks.map((rack) => ({
        ...rack,
        items: rack.items.filter((item) => item.kind === 'separator'),
      }));
      return { ...state, facilities: replaceBayRacks(state.facilities, bay.id, racks), selectedId: null };
    }

    case 'RESET': {
      const fresh = createInitialState();
      const facility = getFacility(fresh, state.facilityId ?? undefined);
      const firstBay = facility ? viewableBays(facility)[0] : undefined;
      return {
        ...fresh,
        facilityId: state.facilityId,
        viewBayId: firstBay?.id ?? fresh.viewBayId,
        settings: state.settings,
      };
    }

    default:
      return state;
  }
};

/* ------------------------------------------------------------------ *
 * Dispatch helpers used by the UI
 * ------------------------------------------------------------------ */

export const makeFlightPlan = (
  input: Omit<FlightPlan, 'id' | 'revision' | 'connected' | 'filedAt' | 'arrivalPrinted'> &
    Partial<Pick<FlightPlan, 'revision' | 'connected'>>,
): FlightPlan => ({
  ...input,
  id: uid('fp'),
  revision: input.revision ?? 0,
  connected: input.connected ?? true,
  arrivalPrinted: false,
  filedAt: Date.now(),
});
