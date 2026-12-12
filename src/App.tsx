import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { AnnotationKey, AppState, EditingTarget, Item, PrinterEntry } from './types';
import { ANNOTATION_VISUAL_ORDER, isFullStrip, isHalfStrip, isSeparator } from './types';
import {
  createInitialState,
  findItem,
  getBay,
  getFacility,
  reducer,
} from './state/store';
import { loadState, saveState, clearStoredState, loadLastFacility, saveLastFacility } from './state/persistence';
import { playSound } from './lib/sound';
import { adaptVatsimAircraft, createAirportIndex, deriveSurfaceAircraft, extractAirportAtis } from './lib/vatsim';
import {
  KMEM_ICAO,
  analyzeKmemArrivalCrda,
  analyzeKmemDeparture,
  getKmemM03Window,
  inputFromPlan,
  resolveKmemFlow,
} from './lib/kmem';
import type { KmemArrivalCrdaCheck, KmemDepartureCheck, SopAirportIcao } from './lib/kmem';
import {
  KBNA_ICAO,
  analyzeKbnaArrival,
  analyzeKbnaDeparture,
  resolveKbnaFlow,
} from './lib/kbna';
import {
  KFSM_ICAO,
  analyzeKfsmArrival,
  analyzeKfsmDeparture,
  resolveKfsmFlow,
} from './lib/kfsm';
import type { KfsmFlow } from './lib/kfsm';
import { createVatsimFacility } from './data/facilities';
import { useClock } from './hooks/useClock';
import { useVatsimAirportInfo, useVatsimMetar, useVatsimNetwork } from './hooks/useVatsimNetwork';
import { useDragController } from './hooks/useDragController';
import type { DragPayload, DropTarget } from './hooks/useDragController';
import { useStripsKeyboard } from './hooks/useStripsKeyboard';
import { Header } from './components/Header';
import { BayBoard } from './components/BayBoard';
import type { KmemBoardContext } from './components/BayBoard';
import { PrinterPanel } from './components/PrinterPanel';
import { FlightDataPanel } from './components/FlightDataPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { FacilityPanel } from './components/FacilityPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { ShortcutsPanel } from './components/ShortcutsPanel';
import { FacilityGate } from './components/FacilityGate';
import { ContextMenu } from './components/ContextMenu';
import type { MenuItem, MenuState } from './components/ContextMenu';

const itemTitle = (item: Item): string => {
  if (item.kind === 'separator') return item.label || 'SEPARATOR';
  if (item.kind === 'half') return item.text.split('\n')[0] || 'HALF-STRIP';
  return item.data.callsign || 'BLANK STRIP';
};

const itemDetail = (item: Item): string => {
  if (item.kind === 'separator') return 'SEPARATOR';
  if (item.kind === 'half') return 'HALF-STRIP';
  const route = item.data.destination || item.data.route;
  return `${item.kind.toUpperCase()} / ${route}`;
};

const formatNetworkTime = (value: string | null | undefined): string => {
  if (!value) return '--:--:--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('en-GB', { hour12: false });
};

/** Restore the previous VATSIM airport session, or start at the airport gate. */
const createState = (): AppState => {
  const params = new URLSearchParams(window.location.search);
  if (params.has('reset')) {
    clearStoredState();
    params.delete('reset');
    const search = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}`);
    return createInitialState();
  }
  return loadState() ?? createInitialState();
};

export default function App() {
  const [state, dispatch] = useReducer(reducer, null, createState);
  const clock = useClock();
  const network = useVatsimNetwork();
  const airportInfo = useVatsimAirportInfo(state.facilityId);
  const metar = useVatsimMetar(state.facilityId);
  const airportIndex = useMemo(() => createAirportIndex(network.airports), [network.airports]);
  const airportAtis = useMemo(
    () => (state.facilityId ? extractAirportAtis(network.data?.atis, airportIndex, state.facilityId) : []),
    [network.data?.atis, airportIndex, state.facilityId],
  );
  const selectedAirport = useMemo(
    () => network.eligibleAirports.find((airport) => airport.icao === state.facilityId) ?? null,
    [network.eligibleAirports, state.facilityId],
  );
  const surfaceAircraft = useMemo(
    () =>
      network.data && selectedAirport
        ? deriveSurfaceAircraft(
            network.data.pilots,
            airportIndex,
            selectedAirport.icao,
            airportInfo.info?.altitude_ft ?? null,
          )
        : [],
    [network.data, selectedAirport, airportIndex, airportInfo.info?.altitude_ft],
  );
  const isKmem = state.facilityId === KMEM_ICAO;
  const isKbna = state.facilityId === KBNA_ICAO;
  const isKfsm = state.facilityId === KFSM_ICAO;
  const sopAirportIcao: SopAirportIcao | null = isKmem
    ? KMEM_ICAO
    : isKbna
      ? KBNA_ICAO
      : isKfsm
        ? KFSM_ICAO
        : null;
  const clockMinuteKey = clock.utc.slice(0, 5);
  const sopFlowResolution = useMemo(
    () =>
      isKmem
        ? resolveKmemFlow(state.settings.kmemFlowMode, metar.raw, network.data?.atis)
        : isKbna
          ? resolveKbnaFlow(state.settings.kbnaFlowMode, metar.raw, network.data?.atis)
          : isKfsm
            ? resolveKfsmFlow(state.settings.kfsmFlowMode, metar.raw, network.data?.atis)
            : null,
    [
      isKmem,
      isKbna,
      isKfsm,
      state.settings.kmemFlowMode,
      state.settings.kbnaFlowMode,
      state.settings.kfsmFlowMode,
      metar.raw,
      network.data?.atis,
    ],
  );
  const kmemM03Window = useMemo(
    () => (isKmem ? getKmemM03Window(state.settings.kmemM03Mode) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isKmem, state.settings.kmemM03Mode, clockMinuteKey],
  );
  const sopAutoRunways = useMemo<Record<string, string> | undefined>(() => {
    if (!sopAirportIcao || !sopFlowResolution || !selectedAirport) return undefined;
    if (isKmem && !kmemM03Window) return undefined;
    const nsFlow = sopFlowResolution.flow === 'south' ? 'south' : 'north';
    const kfsmFlow: KfsmFlow = sopFlowResolution.flow;
    const map: Record<string, string> = {};
    for (const surface of surfaceAircraft) {
      const plan = adaptVatsimAircraft(surface, selectedAirport, airportInfo.info?.altitude_ft ?? null);
      const check = isKmem
        ? analyzeKmemDeparture(inputFromPlan(plan), nsFlow, kmemM03Window!, airportIndex.byId)
        : isKbna
          ? analyzeKbnaDeparture(inputFromPlan(plan), nsFlow, airportIndex.byId)
          : analyzeKfsmDeparture(inputFromPlan(plan), kfsmFlow, airportIndex.byId);
      if (check.applicable && check.assignedRunway) {
        map[plan.id] = check.assignedRunway;
      }
    }
    return map;
  }, [
    sopAirportIcao,
    isKmem,
    isKbna,
    sopFlowResolution,
    kmemM03Window,
    selectedAirport,
    surfaceAircraft,
    airportInfo.info?.altitude_ft,
    airportIndex.byId,
  ]);
  const sopChecksByPlanId = useMemo<ReadonlyMap<string, KmemDepartureCheck> | undefined>(() => {
    if (!sopAirportIcao || !sopFlowResolution) return undefined;
    if (isKmem && !kmemM03Window) return undefined;
    const nsFlow = sopFlowResolution.flow === 'south' ? 'south' : 'north';
    const kfsmFlow: KfsmFlow = sopFlowResolution.flow;
    const map = new Map<string, KmemDepartureCheck>();
    for (const plan of state.flightPlans) {
      const check = isKmem
        ? analyzeKmemDeparture(inputFromPlan(plan), nsFlow, kmemM03Window!, airportIndex.byId)
        : isKbna
          ? analyzeKbnaDeparture(inputFromPlan(plan), nsFlow, airportIndex.byId)
          : analyzeKfsmDeparture(inputFromPlan(plan), kfsmFlow, airportIndex.byId);
      if (check.applicable) map.set(plan.id, check);
    }
    return map;
  }, [sopAirportIcao, isKmem, isKbna, sopFlowResolution, kmemM03Window, state.flightPlans, airportIndex.byId]);
  const sopArrivalInfoByPlanId = useMemo<ReadonlyMap<string, KmemArrivalCrdaCheck> | undefined>(() => {
    if (!sopAirportIcao || !sopFlowResolution) return undefined;
    const nsFlow = sopFlowResolution.flow === 'south' ? 'south' : 'north';
    const kfsmFlow: KfsmFlow = sopFlowResolution.flow;
    const map = new Map<string, KmemArrivalCrdaCheck>();
    for (const plan of state.flightPlans) {
      if (plan.kind !== 'arrival') continue;
      const info = isKmem
        ? analyzeKmemArrivalCrda(plan.aircraftType, plan.vatsim?.flight_plan ?? null, nsFlow)
        : isKbna
          ? analyzeKbnaArrival(nsFlow)
          : analyzeKfsmArrival(kfsmFlow);
      if (info.applicable) map.set(plan.id, info);
    }
    return map;
  }, [sopAirportIcao, isKmem, isKbna, sopFlowResolution, state.flightPlans]);

  const vatsimSyncKey =
    network.data && selectedAirport
      ? `${selectedAirport.icao}:${network.data.general.update_timestamp}:${airportInfo.info?.altitude_ft ?? 'unknown'}:${sopAirportIcao ? sopFlowResolution?.flow ?? '' : ''}:${surfaceAircraft
          .map(({ pilot }) => `${pilot.cid}-${pilot.callsign}-${pilot.flight_plan?.route ?? ''}`)
          .join(',')}`
      : null;

  const [printerOpen, setPrinterOpen] = useState(false);
  const [printerQueue, setPrinterQueue] = useState<'all' | 'departure' | 'arrival'>('departure');
  const [printerIndex, setPrinterIndex] = useState(0);
  const [facilityMenuOpen, setFacilityMenuOpen] = useState(false);
  const [flightDataOpen, setFlightDataOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<EditingTarget | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [lastFacilityId] = useState<string | null>(() => loadLastFacility());
  const toastTimer = useRef<number | null>(null);
  const requestedAirportRef = useRef(new URLSearchParams(window.location.search).get('airport'));
  const editSnapshot = useRef<{
    itemId: string;
    field: EditingTarget['field'];
    key: AnnotationKey | null;
    value: string;
  } | null>(null);

  const sound = useCallback(
    (name: Parameters<typeof playSound>[0]) => {
      if (state.settings.sound) playSound(name);
    },
    [state.settings.sound],
  );

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const enterAirport = useCallback(
    (icao: string) => {
      const airport = network.eligibleAirports.find(
        (candidate) => candidate.icao === icao.toUpperCase(),
      );
      if (!airport) {
        sound('warn');
        notify(`U.S. ATC AIRPORT NOT FOUND / ${icao.toUpperCase()}`);
        return;
      }
      if (state.facilityId === airport.icao && state.facilities.some((candidate) => candidate.id === airport.icao && candidate.vatsim)) {
        setFacilityMenuOpen(false);
        setFlightDataOpen(false);
        setHistoryOpen(false);
        setPrinterOpen(false);
        return;
      }
      dispatch({ type: 'ENTER_AIRPORT', facility: createVatsimFacility(airport) });
      setPrinterIndex(0);
      setFacilityMenuOpen(false);
      setFlightDataOpen(false);
      setHistoryOpen(false);
      setPrinterOpen(false);
      setMenu(null);
      sound('click');
      notify(`VATSIM GROUND / ${airport.icao}`);
    },
    [network.eligibleAirports, state.facilityId, state.facilities, sound, notify],
  );

  /* ------------------------------- effects ------------------------------- */

  useEffect(() => {
    const timer = window.setTimeout(() => saveState(state), 150);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);

  useEffect(() => {
    const clamped = Math.min(135, Math.max(85, Number(state.settings.fontScale) || 100));
    document.documentElement.style.setProperty('--font-scale', String(clamped / 100));
  }, [state.settings.fontScale]);

  useEffect(() => {
    if (state.facilityId) saveLastFacility(state.facilityId);
  }, [state.facilityId]);

  useEffect(() => {
    if (!state.facilityId || !network.airports.length) return;
    if (!selectedAirport) {
      if (network.data) dispatch({ type: 'LEAVE_FACILITY' });
      return;
    }
    if (state.facilities.some((candidate) => candidate.id === selectedAirport.icao && candidate.vatsim)) return;
    enterAirport(selectedAirport.icao);
  }, [state.facilityId, state.facilities, network.airports.length, network.data, selectedAirport, enterAirport]);

  useEffect(() => {
    if (!vatsimSyncKey || !selectedAirport || !network.data) return;
    if (!state.facilities.some((candidate) => candidate.id === selectedAirport.icao && candidate.vatsim)) return;
    dispatch({
      type: 'SYNC_VATSIM',
      airport: selectedAirport,
      airportAltitudeFt: airportInfo.info?.altitude_ft ?? null,
      aircraft: surfaceAircraft,
      allPilots: network.data.pilots,
      syncKey: vatsimSyncKey,
      autoRunways: sopAutoRunways,
    });
  }, [
    vatsimSyncKey,
    selectedAirport,
    network.data,
    airportInfo.info?.altitude_ft,
    surfaceAircraft,
    state.facilities,
    sopAutoRunways,
  ]);

  useEffect(() => {
    const requested = requestedAirportRef.current;
    if (!requested || !network.airports.length) return;
    requestedAirportRef.current = null;
    enterAirport(requested);
    const url = new URL(window.location.href);
    url.searchParams.delete('airport');
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  }, [network.airports.length, enterAirport]);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  /* ------------------------------- derived ------------------------------- */

  const facility = getFacility(state);
  const displayFacility = useMemo(
    () =>
      facility && airportInfo.info
        ? {
            ...facility,
            name: airportInfo.info.name,
          }
        : facility,
    [facility, airportInfo.info],
  );
  const bay = getBay(state, state.viewBayId);
  const queue: 'all' | 'departure' | 'arrival' =
    facility?.printers === 'dual' ? printerQueue : 'all';

  const facilityPrinter = useMemo(
    () => state.printer.filter((entry) => entry.strip.data.facilityId === state.facilityId),
    [state.printer, state.facilityId],
  );

  const printerCounts = useMemo(
    () => ({
      departure: facilityPrinter.filter((entry) => entry.queue === 'departure').length,
      arrival: facilityPrinter.filter((entry) => entry.queue === 'arrival').length,
    }),
    [facilityPrinter],
  );

  const printerEntries = useMemo(
    () => facilityPrinter.filter((entry) => queue === 'all' || entry.queue === queue),
    [facilityPrinter, queue],
  );

  const facilityHistory = useMemo(
    () => state.history.filter((entry) => entry.facilityId === state.facilityId),
    [state.history, state.facilityId],
  );

  const activePlanIds = useMemo(
    () => new Set(state.flightPlans.map((plan) => plan.id)),
    [state.flightPlans],
  );

  const togglePrinter = useCallback((next?: boolean) => {
    setPrinterOpen((current) => {
      const open = next ?? !current;
      if (open) {
        setFlightDataOpen(false);
        setHistoryOpen(false);
      }
      return open;
    });
  }, []);

  const toggleFlightData = useCallback(() => {
    setFlightDataOpen((current) => {
      const open = !current;
      if (open) {
        setPrinterOpen(false);
        setHistoryOpen(false);
      }
      return open;
    });
  }, []);

  const toggleHistory = useCallback(() => {
    setHistoryOpen((current) => {
      const open = !current;
      if (open) {
        setPrinterOpen(false);
        setFlightDataOpen(false);
      }
      return open;
    });
  }, []);

  const selectedItem = state.selectedId ? findItem(state.facilities, state.selectedId) : null;

  const bayName = useCallback(
    (bayId: string): string => {
      for (const candidate of state.facilities) {
        const found = candidate.bays.find((entry) => entry.id === bayId);
        if (found) return found.name;
      }
      return 'BAY';
    },
    [state.facilities],
  );

  /* -------------------------------- editing ------------------------------ */

  const beginEdit = useCallback(
    (item: Item, field: EditingTarget['field'], key: AnnotationKey | null) => {
      let value = '';
      if (field === 'annotation' && isFullStrip(item) && key) value = item.annotations[key];
      else if (field === 'half' && isHalfStrip(item)) value = item.text;
      else if (field === 'separator' && isSeparator(item)) value = item.label;
      editSnapshot.current = { itemId: item.id, field, key, value };
      dispatch({ type: 'SELECT', itemId: item.id });
      setEditing({ itemId: item.id, field, key });
    },
    [],
  );

  const commitEdit = useCallback(() => {
    editSnapshot.current = null;
    setEditing(null);
  }, []);

  const stepAnnotationEdit = useCallback(
    (itemId: string, currentKey: AnnotationKey, delta: 1 | -1) => {
      const item = findItem(state.facilities, itemId);
      if (!item || !isFullStrip(item)) {
        commitEdit();
        return;
      }
      const index = ANNOTATION_VISUAL_ORDER.indexOf(currentKey);
      const nextKey =
        ANNOTATION_VISUAL_ORDER[
          (index + delta + ANNOTATION_VISUAL_ORDER.length) % ANNOTATION_VISUAL_ORDER.length
        ];
      if (!nextKey) {
        commitEdit();
        return;
      }
      beginEdit(item, 'annotation', nextKey);
    },
    [state.facilities, beginEdit, commitEdit],
  );

  const cancelEdit = useCallback(() => {
    const snapshot = editSnapshot.current;
    editSnapshot.current = null;
    setEditing(null);
    if (!snapshot) return;
    if (snapshot.field === 'annotation' && snapshot.key) {
      dispatch({ type: 'SET_ANNOTATION', itemId: snapshot.itemId, key: snapshot.key, value: snapshot.value });
    } else if (snapshot.field === 'half') {
      dispatch({ type: 'SET_HALF_TEXT', itemId: snapshot.itemId, text: snapshot.value });
    } else if (snapshot.field === 'separator') {
      dispatch({ type: 'SET_SEPARATOR_LABEL', itemId: snapshot.itemId, label: snapshot.value });
    }
  }, []);

  /* --------------------------------- drag -------------------------------- */

  const handleDrop = (target: DropTarget, payload: DragPayload): void => {
    if (!target) return;
    if (target.type === 'trash') {
      if (payload.source === 'printer' && payload.entryId) {
        dispatch({ type: 'PRINTER_DELETE', entryId: payload.entryId });
        sound('delete');
        notify('PRINT COPY DELETED');
      } else {
        sound('warn');
        notify('LIVE VATSIM STRIPS CANNOT BE DELETED');
      }
      return;
    }
    if (target.type === 'rack') {
      if (payload.source === 'printer' && payload.entryId) {
        dispatch({
          type: 'PRINTER_PLACE',
          entryId: payload.entryId,
          bayId: target.bayId,
          rackId: target.rackId,
          index: target.index,
        });
      } else {
        dispatch({
          type: 'MOVE_ITEM',
          itemId: payload.itemId,
          bayId: target.bayId,
          rackId: target.rackId,
          index: target.index,
        });
      }
      sound('move');
      notify(`MOVED / ${bayName(target.bayId)}`);
      return;
    }
    if (payload.source === 'printer' && payload.entryId) {
      dispatch({ type: 'PRINTER_PLACE', entryId: payload.entryId, bayId: target.bayId });
      sound('print');
      notify(`STRIP SENT TO ${bayName(target.bayId).toUpperCase()}`);
      return;
    }
    dispatch({ type: 'PUSH_ITEM', itemId: payload.itemId, bayId: target.bayId });
    sound('move');
    notify(`PUSHED TO ${bayName(target.bayId).toUpperCase()}`);
  };

  const { drag, beginDrag } = useDragController({
    currentBayId: state.viewBayId,
    onDrop: handleDrop,
    onHoldBay: (bayId) => {
      dispatch({ type: 'VIEW_BAY', bayId });
      sound('select');
    },
  });

  const handleItemPointerDown = (event: ReactPointerEvent, item: Item): void => {
    if (event.shiftKey) {
      event.preventDefault();
      dispatch({ type: 'TOGGLE_OFFSET', itemId: item.id, left: false });
      return;
    }
    if (event.altKey) {
      event.preventDefault();
      sound('warn');
      notify('LIVE VATSIM STRIPS CANNOT BE DELETED');
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      dispatch({ type: 'SELECT', itemId: item.id });
      return;
    }
    dispatch({ type: 'SELECT', itemId: item.id });
    const element = event.currentTarget as HTMLElement;
    const rect = element.getBoundingClientRect();
    beginDrag(event, {
      itemId: item.id,
      source: 'bay',
      kind: item.kind,
      label: itemTitle(item),
      detail: itemDetail(item),
      width: Math.min(rect.width, 300),
      height: 62,
      grabX: Math.min(event.clientX - rect.left, 150),
      grabY: Math.min(event.clientY - rect.top, 40),
    });
  };

  const handlePrinterPointerDown = (event: ReactPointerEvent, entry: PrinterEntry): void => {
    const element = event.currentTarget as HTMLElement;
    const rect = element.getBoundingClientRect();
    beginDrag(event, {
      itemId: entry.strip.id,
      source: 'printer',
      entryId: entry.id,
      kind: entry.strip.kind,
      label: entry.strip.data.callsign || 'BLANK STRIP',
      detail: `${entry.queue.toUpperCase()} / PRINTED`,
      width: Math.min(rect.width, 300),
      height: 62,
      grabX: Math.min(event.clientX - rect.left, 150),
      grabY: 24,
    });
  };

  /* ------------------------------ selection ------------------------------ */

  const handleSelectItem = (event: ReactMouseEvent, item: Item): void => {
    if (event.shiftKey) {
      dispatch({ type: 'TOGGLE_OFFSET', itemId: item.id, left: false });
      return;
    }
    if (event.altKey) {
      sound('warn');
      notify('LIVE VATSIM STRIPS CANNOT BE DELETED');
      return;
    }
    sound('select');
    dispatch({ type: 'SELECT', itemId: item.id });
  };

  /* -------------------------------- menus -------------------------------- */

  const openItemMenu = (event: ReactMouseEvent, item: Item): void => {
    event.preventDefault();
    event.stopPropagation();
    dispatch({ type: 'SELECT', itemId: item.id });

    const items: MenuItem[] = [];

    if (isFullStrip(item) || isHalfStrip(item)) {
      items.push({
        label: item.offset ? 'Remove offset' : 'Offset right',
        hint: 'SHIFT+RIGHT',
        active: item.offset && !item.offsetLeft,
        onSelect: () => dispatch({ type: 'TOGGLE_OFFSET', itemId: item.id, left: false }),
      });
      items.push({
        label: 'Offset left',
        hint: 'SHIFT+LEFT',
        active: item.offset && item.offsetLeft,
        onSelect: () => dispatch({ type: 'TOGGLE_OFFSET', itemId: item.id, left: true }),
      });
    }

    if (isHalfStrip(item)) {
      items.push({ label: 'Edit text', hint: 'ENTER', onSelect: () => beginEdit(item, 'half', null) });
      items.push({
        label: 'Slide to other side',
        hint: 'CTRL+SHIFT+ARROW',
        onSelect: () => dispatch({ type: 'SLIDE_HALF', itemId: item.id }),
      });
    }

    if (isSeparator(item)) {
      items.push({ label: 'Edit label', hint: 'ENTER', onSelect: () => beginEdit(item, 'separator', null) });
      items.push({
        label: 'Cycle style',
        onSelect: () => dispatch({ type: 'CYCLE_SEPARATOR_STYLE', itemId: item.id, delta: 1 }),
      });
    }

    if (isFullStrip(item) && item.data.flightPlanId) {
      items.push({
        label: 'Print another copy',
        onSelect: () => {
          dispatch({
            type: 'PRINT_STRIP',
            planId: item.data.flightPlanId,
            queue: item.kind === 'arrival' ? 'arrival' : 'departure',
          });
          sound('print');
          notify('LIVE STRIP REPRINTED');
        },
      });
    }

    items.push({ label: '', separator: true });
    items.push({
      label: 'Refresh VATSIM data',
      onSelect: () => {
        network.refresh();
        notify('REFRESHING VATSIM NETWORK');
      },
    });
    items.push({ label: '', separator: true });
    items.push({
      label: 'Delete strip',
      danger: true,
      onSelect: () => {
        dispatch({ type: 'DELETE_ITEM', itemId: item.id });
        sound('delete');
        notify(`DELETED ${itemTitle(item)}`);
      },
    });

    setMenu({ x: event.clientX, y: event.clientY, title: itemTitle(item), items });
  };

  const openRackMenu = (event: ReactMouseEvent, rackId: string, index: number): void => {
    event.preventDefault();
    event.stopPropagation();
    if (!bay) return;
    const items: MenuItem[] = [];

    if (selectedItem) {
      items.push({
        label: `Move ${itemTitle(selectedItem)} here`,
        onSelect: () =>
          dispatch({
            type: 'MOVE_ITEM',
            itemId: selectedItem.id,
            bayId: bay.id,
            rackId,
            index,
          }),
      });
      items.push({ label: '', separator: true });
    }

    items.push({
      label: 'Refresh VATSIM data',
      onSelect: () => {
        network.refresh();
        notify('REFRESHING VATSIM NETWORK');
      },
    });
    items.push({ label: 'VATSIM aircraft data…', onSelect: () => setFlightDataOpen(true) });

    setMenu({ x: event.clientX, y: event.clientY, title: 'GROUND RACK', items });
  };

  /* ------------------------------ printer ops ----------------------------- */

  const placePrinterStrip = useCallback(() => {
    const entry = printerEntries[Math.min(printerIndex, printerEntries.length - 1)];
    if (!entry) {
      notify('PRINTER EMPTY');
      return;
    }
    dispatch({ type: 'PRINTER_PLACE', entryId: entry.id, bayId: state.viewBayId });
    sound('print');
    notify(`STRIP MOVED TO ${bayName(state.viewBayId).toUpperCase()}`);
  }, [printerEntries, printerIndex, state.viewBayId, sound, notify, bayName]);

  const deletePrinterStrip = useCallback(() => {
    const entry = printerEntries[Math.min(printerIndex, printerEntries.length - 1)];
    if (!entry) return;
    dispatch({ type: 'PRINTER_DELETE', entryId: entry.id });
    sound('delete');
    notify('STRIP DELETED FROM PRINTER');
  }, [printerEntries, printerIndex, sound, notify]);

  const requestStrip = (callsign: string): void => {
    const plan = state.flightPlans.find(
      (candidate) => candidate.callsign.toUpperCase() === callsign.toUpperCase(),
    );
    if (!plan) {
      sound('warn');
      notify(`NO FLIGHT PLAN FOR ${callsign.toUpperCase()}`);
      return;
    }
    dispatch({
      type: 'PRINT_STRIP',
      planId: plan.id,
      queue: plan.kind === 'arrival' ? 'arrival' : 'departure',
    });
    sound('print');
    notify(`PRINTED ${plan.callsign}`);
  };

  /* ------------------------------ airport nav ----------------------------- */

  const changeFacility = useCallback(
    (delta: number) => {
      const candidates = network.airportOptions;
      if (!candidates.length) return;
      const index = candidates.findIndex((candidate) => candidate.airport.icao === state.facilityId);
      const next = candidates[(index + delta + candidates.length) % candidates.length];
      if (!next) return;
      enterAirport(next.airport.icao);
      sound('select');
      notify(`VATSIM GROUND / ${next.airport.icao}`);
    },
    [network.airportOptions, state.facilityId, enterAirport, sound, notify],
  );

  /* ------------------------------- keyboard ------------------------------ */

  useStripsKeyboard({
    state,
    dispatch,
    printerEntries,
    printerIndex,
    printerOpen,
    flightDataOpen,
    historyOpen,
    facilityMenuOpen,
    shortcutsOpen,
    settingsOpen,
    editing,
    setEditing,
    closeOverlays: () => {
      setPrinterOpen(false);
      setFlightDataOpen(false);
      setHistoryOpen(false);
      setFacilityMenuOpen(false);
      setShortcutsOpen(false);
      setSettingsOpen(false);
    },
    setPrinterOpen: togglePrinter,
    setPrinterIndex,
    setShortcutsOpen,
    setFacilityMenuOpen,
    placePrinterStrip,
    deletePrinterStrip,
    changeFacility,
    onEditStart: () => sound('click'),
  });

  const kmemBoardContext = useMemo<KmemBoardContext | undefined>(() => {
    if (!sopAirportIcao || !sopFlowResolution || !sopChecksByPlanId || !sopArrivalInfoByPlanId) return undefined;
    if (isKmem && !kmemM03Window) return undefined;
    return {
      airportIcao: sopAirportIcao,
      flowResolution: sopFlowResolution,
      flowMode: isKmem
        ? state.settings.kmemFlowMode
        : isKbna
          ? state.settings.kbnaFlowMode
          : state.settings.kfsmFlowMode,
      m03Window: isKmem ? kmemM03Window : null,
      checksByPlanId: sopChecksByPlanId,
      arrivalCrdaByPlanId: sopArrivalInfoByPlanId,
      onFlowModeChange: (mode) => {
        const nsMode = mode === 'north' || mode === 'south' ? mode : 'auto';
        dispatch({
          type: 'SET_SETTINGS',
          patch: isKmem
            ? { kmemFlowMode: nsMode }
            : isKbna
              ? { kbnaFlowMode: nsMode }
              : { kfsmFlowMode: mode },
        });
        sound('click');
        notify(`${sopAirportIcao} FLOW / ${mode.toUpperCase()}`);
      },
      onM03ModeChange: isKmem
        ? (mode) => {
            dispatch({ type: 'SET_SETTINGS', patch: { kmemM03Mode: mode } });
            sound('click');
            notify(
              mode === 'open'
                ? 'KMEM M03 / APPROVED (NIGHT SIDS OPEN)'
                : mode === 'closed'
                  ? 'KMEM M03 / RESTRICTED'
                  : 'KMEM M03 / AUTO (0200-0600 LCL)',
            );
          }
        : undefined,
      onReassignAllRunways: () => {
        if (!sopAutoRunways) return;
        dispatch({ type: 'APPLY_AUTO_RUNWAYS', autoRunways: sopAutoRunways, overrideManual: true });
        sound('click');
        notify(`${sopAirportIcao} RUNWAYS ASSIGNED (${sopFlowResolution.flow.toUpperCase()})`);
      },
      onResetAutoRunway: (itemId, runway) => {
        dispatch({ type: 'SET_ANNOTATION', itemId, key: '12', value: runway, runwayManual: false });
        sound('click');
        notify(`AUTO RWY ${runway}`);
      },
    };
  }, [
    sopAirportIcao,
    isKmem,
    isKbna,
    sopFlowResolution,
    kmemM03Window,
    sopChecksByPlanId,
    sopArrivalInfoByPlanId,
    sopAutoRunways,
    state.settings.kmemFlowMode,
    state.settings.kbnaFlowMode,
    state.settings.kfsmFlowMode,
    sound,
    notify,
  ]);

  /* --------------------------------- render ------------------------------ */

  if (!facility || !state.facilityId) {
    return (
      <>
        <FacilityGate
          eligibleAirports={network.eligibleAirports}
          airportOptions={network.airportOptions}
          status={network.status}
          error={network.error}
          lastUpdated={network.data?.general.update_timestamp ?? null}
          connectedClients={network.data?.general.connected_clients ?? 0}
          uniqueUsers={network.data?.general.unique_users ?? 0}
          lastFacilityId={lastFacilityId}
          onEnter={enterAirport}
          onRefresh={network.refresh}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
        {shortcutsOpen && <ShortcutsPanel onClose={() => setShortcutsOpen(false)} />}
      </>
    );
  }

  const currentBay = bay;
  if (!currentBay) return null;

  return (
    <div className="app">
      <Header
        facility={displayFacility ?? facility}
        metar={metar}
        atis={airportAtis}
        printerCounts={printerCounts}
        printerOpen={printerOpen}
        drag={drag}
        theme={state.settings.theme}
        clock={clock}
        networkStatus={network.status}
        networkUpdatedAt={network.data?.general.update_timestamp ?? null}
        networkError={network.error}
        onRefresh={() => {
          network.refresh();
          metar.refresh();
        }}
        onOpenFacility={() => setFacilityMenuOpen(true)}
        onTogglePrinter={() => togglePrinter()}
        onToggleTheme={() =>
          dispatch({
            type: 'SET_SETTINGS',
            patch: { theme: state.settings.theme === 'dark' ? 'light' : 'dark' },
          })
        }
        flightDataOpen={flightDataOpen}
        onOpenFlightData={toggleFlightData}
        historyOpen={historyOpen}
        historyCount={facilityHistory.length}
        onOpenHistory={toggleHistory}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen((open) => !open)}
      />

      <main className={['workspace', printerOpen || flightDataOpen || historyOpen ? 'has-panel' : ''].filter(Boolean).join(' ')}>
        <BayBoard
          bay={currentBay}
          facility={displayFacility ?? facility}
          selectedId={state.selectedId}
          editing={editing}
          drag={drag}
          live
          kmem={kmemBoardContext}
          rackRemarks={state.rackRemarks}
          onRackRemarkChange={(rackId, remark) =>
            dispatch({ type: 'SET_RACK_REMARK', rackId, remark })
          }
          networkStatus={network.status}
          networkUpdatedAt={network.data?.general.update_timestamp ?? null}
          onRefresh={network.refresh}
          onSelectItem={handleSelectItem}
          onSelectItemId={(itemId) => {
            sound('select');
            dispatch({ type: 'SELECT', itemId });
          }}
          onItemContext={openItemMenu}
          onItemPointerDown={handleItemPointerDown}
          onRackContext={openRackMenu}
          onBackgroundClick={() => setMenu(null)}
          onAnnotationClick={(itemId, key) => {
            const item = findItem(state.facilities, itemId);
            if (item) beginEdit(item, 'annotation', key);
          }}
          onAnnotationChange={(itemId, key, value) =>
            dispatch({ type: 'SET_ANNOTATION', itemId, key, value })
          }
          onAnnotationStep={stepAnnotationEdit}
          onHalfChange={(itemId, text) => dispatch({ type: 'SET_HALF_TEXT', itemId, text })}
          onSeparatorLabelChange={(itemId, label) =>
            dispatch({ type: 'SET_SEPARATOR_LABEL', itemId, label })
          }
          onEditDone={commitEdit}
          onEditCancel={cancelEdit}
        />

        {printerOpen && (
          <PrinterPanel
            facility={displayFacility ?? facility}
            entries={printerEntries}
            queue={queue}
            index={printerIndex}
            viewBayName={currentBay.name}
            onQueue={setPrinterQueue}
            onIndex={setPrinterIndex}
            onPlace={placePrinterStrip}
            onDelete={deletePrinterStrip}
            onRequest={requestStrip}
            onPointerDownEntry={handlePrinterPointerDown}
            onClose={() => setPrinterOpen(false)}
          />
        )}

        {flightDataOpen && (
          <FlightDataPanel
            facility={displayFacility ?? facility}
            plans={state.flightPlans}
            kmemChecks={sopChecksByPlanId}
            kmemArrivalCrda={sopArrivalInfoByPlanId}
            status={network.status}
            updatedAt={network.data?.general.update_timestamp ?? null}
            connectedClients={network.data?.general.connected_clients ?? 0}
            uniqueUsers={network.data?.general.unique_users ?? 0}
            error={network.error}
            onRefresh={network.refresh}
            onPrint={(planId) => {
              const plan = state.flightPlans.find((candidate) => candidate.id === planId);
              if (!plan) return;
              dispatch({
                type: 'PRINT_STRIP',
                planId,
                queue: plan.kind === 'arrival' ? 'arrival' : 'departure',
              });
              sound('print');
              notify(`PRINTED ${plan.callsign}`);
            }}
            onClose={() => setFlightDataOpen(false)}
          />
        )}
        {historyOpen && (
          <HistoryPanel
            facility={displayFacility ?? facility}
            entries={facilityHistory}
            activePlanIds={activePlanIds}
            onRestore={(entryId) => {
              const target = facilityHistory.find((entry) => entry.id === entryId);
              dispatch({ type: 'RESTORE_HISTORY', entryId });
              sound('print');
              notify(`RESTORED ${target?.strip.data.callsign || 'STRIP'}`);
            }}
            onClear={() => {
              dispatch({ type: 'CLEAR_HISTORY', facilityId: facility.id });
              sound('delete');
              notify(`HISTORY CLEARED / ${facility.id}`);
            }}
            onClose={() => setHistoryOpen(false)}
          />
        )}
      </main>

      <footer className="statusbar">
        <div className="statusbar__left">
          <span className="statusbar__chip">{facility.id}</span>
          <span>{currentBay.name.toUpperCase()}</span>
          <span className={`network-state network-state--${network.status}`} title={network.error ?? 'VATSIM live data feed'}>
            <i />
            {network.status.toUpperCase()}
          </span>
          <span className="statusbar__dim">UPDATED {formatNetworkTime(network.data?.general.update_timestamp)}</span>
          <span className="statusbar__dim">DEFAULT RACK {state.settings.defaultRack}</span>
        </div>

        <div className="statusbar__center">
          {selectedItem ? (
            <>
              <span className={`statusbar__kind statusbar__kind--${selectedItem.kind}`}>
                {selectedItem.kind.toUpperCase()}
              </span>
              <strong>{itemTitle(selectedItem)}</strong>
              {isFullStrip(selectedItem) && selectedItem.data.revision > 0 && (
                <span>R{selectedItem.data.revision}</span>
              )}
              {selectedItem.offset && <span className="statusbar__dim">OFFSET</span>}
              {isFullStrip(selectedItem) && selectedItem.disconnected && (
                <span className="statusbar__warn">X / DISCONNECTED</span>
              )}
            </>
          ) : (
            <span className="statusbar__dim">
              LIVE VATSIM SURFACE TRAFFIC / SELECT A STRIP / DRAG TO REORDER / CLICK A BOX TO ANNOTATE
            </span>
          )}
        </div>

        <div className="statusbar__right">
          <button type="button" onClick={toggleHistory}>
            HISTORY{facilityHistory.length > 0 ? ` (${facilityHistory.length})` : ''}
          </button>
          <button type="button" onClick={toggleFlightData}>
            VATSIM DATA
          </button>
          <button type="button" onClick={() => togglePrinter()}>
            PRINTER <kbd>TAB</kbd>
          </button>
          <button type="button" onClick={() => setShortcutsOpen(true)}>
            KEYS <kbd>?</kbd>
          </button>
          <button type="button" onClick={() => setFacilityMenuOpen(true)}>
            MENU <kbd>ESC</kbd>
          </button>
        </div>
      </footer>

      {facilityMenuOpen && (
        <FacilityPanel
          airportOptions={network.airportOptions}
          currentId={facility.id}
          settings={state.settings}
          status={network.status}
          error={network.error}
          updatedAt={network.data?.general.update_timestamp ?? null}
          onEnterAirport={enterAirport}
          onRefresh={network.refresh}
          onSettings={(patch) => {
            dispatch({ type: 'SET_SETTINGS', patch });
            sound('click');
          }}
          onLeave={() => {
            dispatch({ type: 'LEAVE_FACILITY' });
            setFacilityMenuOpen(false);
            setPrinterOpen(false);
            setFlightDataOpen(false);
            setHistoryOpen(false);
          }}
          onClose={() => setFacilityMenuOpen(false)}
        />
      )}

      {shortcutsOpen && <ShortcutsPanel onClose={() => setShortcutsOpen(false)} />}

      {settingsOpen && (
        <SettingsPanel
          settings={state.settings}
          rackCount={currentBay.racks.length}
          onSettings={(patch) => {
            dispatch({ type: 'SET_SETTINGS', patch });
            sound('click');
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}

      {drag && (
        <div
          className={`drag-ghost drag-ghost--${drag.payload.kind}`}
          style={{
            width: drag.payload.width,
            height: drag.payload.height,
            transform: `translate3d(${drag.x - drag.payload.grabX}px, ${drag.y - drag.payload.grabY}px, 0) rotate(-1.2deg)`,
          }}
        >
          <span className="drag-ghost__kind">{drag.payload.kind.toUpperCase()}</span>
          <strong>{drag.payload.label}</strong>
          <span className="drag-ghost__detail">{drag.payload.detail}</span>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
