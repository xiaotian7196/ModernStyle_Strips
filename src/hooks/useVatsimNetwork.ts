import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildAirportOptions,
  fetchVatsimAirportInfo,
  fetchVatsimMetar,
  fetchVatsimNetwork,
  fetchVatspyAirports,
  filterUsAtcAirports,
  METAR_POLL_MS,
  VATSIM_DATA_URL,
  VATSIM_POLL_MS,
  VATSPY_DATA_URL,
} from '../lib/vatsim';
import type {
  VatsimAirport,
  VatsimAirportInfo,
  VatsimAirportOption,
  VatsimNetworkData,
} from '../lib/vatsim';

export type VatsimStatus = 'loading' | 'live' | 'refreshing' | 'stale' | 'error';

export interface VatsimNetworkState {
  status: VatsimStatus;
  data: VatsimNetworkData | null;
  airports: VatsimAirport[];
  eligibleAirports: VatsimAirport[];
  airportOptions: VatsimAirportOption[];
  error: string | null;
  lastSuccessAt: number | null;
  nextRefreshAt: number | null;
  refresh: () => void;
}

export function useVatsimNetwork(): VatsimNetworkState {
  const [data, setData] = useState<VatsimNetworkData | null>(null);
  const [airports, setAirports] = useState<VatsimAirport[]>([]);
  const [dataStatus, setDataStatus] = useState<VatsimStatus>('loading');
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [lastSuccessAt, setLastSuccessAt] = useState<number | null>(null);
  const [nextRefreshAt, setNextRefreshAt] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const dataRef = useRef<VatsimNetworkData | null>(null);
  const retryDelayRef = useRef(VATSIM_POLL_MS);

  const refresh = useCallback(() => setRefreshKey((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    let active = true;
    fetchVatspyAirports(VATSPY_DATA_URL, controller.signal)
      .then((catalog) => {
        if (active) {
          setAirports(catalog);
          setCatalogError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const message = error instanceof DOMException && error.name === 'AbortError'
            ? 'VATSIM airport catalog request timed out'
            : error instanceof Error ? error.message : 'Unable to load VATSIM airport data';
          setCatalogError(message);
        }
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    let controller: AbortController | null = null;

    const run = async (): Promise<void> => {
      if (!active) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 20_000);
      setDataStatus(dataRef.current ? 'refreshing' : 'loading');
      setDataError(null);
      try {
        const next = await fetchVatsimNetwork(VATSIM_DATA_URL, controller.signal);
        if (!active) return;
        if (!navigator.onLine) throw new Error('Browser is offline');
        dataRef.current = next;
        setData(next);
        setDataStatus('live');
        setDataError(null);
        setLastSuccessAt(Date.now());
        retryDelayRef.current = VATSIM_POLL_MS;
        timer = window.setTimeout(run, VATSIM_POLL_MS);
        setNextRefreshAt(Date.now() + VATSIM_POLL_MS);
      } catch (error) {
        if (!active) return;
        const aborted = error instanceof DOMException && error.name === 'AbortError';
        const message = aborted ? 'VATSIM data request timed out' : error instanceof Error ? error.message : 'Unable to reach VATSIM';
        setDataStatus(dataRef.current ? 'stale' : 'error');
        setDataError(message);
        timer = window.setTimeout(run, retryDelayRef.current);
        setNextRefreshAt(Date.now() + retryDelayRef.current);
        retryDelayRef.current = Math.min(retryDelayRef.current * 2, 60_000);
      } finally {
        window.clearTimeout(timeout);
      }
    };

    const onOnline = (): void => {
      if (timer !== null) window.clearTimeout(timer);
      void run();
    };
    const onOffline = (): void => {
      if (timer !== null) window.clearTimeout(timer);
      setDataStatus(dataRef.current ? 'stale' : 'error');
      setDataError('Browser is offline');
      setNextRefreshAt(null);
    };

    void run();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
      controller?.abort();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshKey]);

  const airportOptions = useMemo(() => buildAirportOptions(airports, data), [airports, data]);
  const eligibleAirports = useMemo(() => {
    const online = new Set(
      airportOptions.filter((option) => option.controllerCount > 0).map((option) => option.airport.icao),
    );
    return filterUsAtcAirports(airports, online);
  }, [airports, airportOptions]);
  const status: VatsimStatus = catalogError
    ? 'error'
    : dataStatus === 'loading'
      ? 'loading'
      : dataStatus;

  return {
    status,
    data,
    airports,
    eligibleAirports,
    airportOptions,
    error: catalogError ?? dataError,
    lastSuccessAt,
    nextRefreshAt,
    refresh,
  };
}

const airportInfoCache = new Map<string, VatsimAirportInfo | null>();

export interface VatsimAirportInfoState {
  info: VatsimAirportInfo | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  refresh: () => void;
}

export function useVatsimAirportInfo(icao: string | null): VatsimAirportInfoState {
  const [info, setInfo] = useState<VatsimAirportInfo | null>(null);
  const [status, setStatus] = useState<VatsimAirportInfoState['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => {
    if (icao) airportInfoCache.delete(icao);
    setRefreshKey((current) => current + 1);
  }, [icao]);

  useEffect(() => {
    if (!icao) {
      setInfo(null);
      setStatus('idle');
      setError(null);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    let active = true;
    if (airportInfoCache.has(icao)) {
      setInfo(airportInfoCache.get(icao) ?? null);
      setStatus('ready');
      setError(null);
      return () => {
        active = false;
        window.clearTimeout(timeout);
      };
    }
    setInfo(null);
    setStatus('loading');
    setError(null);
    fetchVatsimAirportInfo(icao, controller.signal)
      .then((airportInfo) => {
        airportInfoCache.set(icao, airportInfo);
        if (active) {
          setInfo(airportInfo);
          setStatus('ready');
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          const message = reason instanceof DOMException && reason.name === 'AbortError'
            ? 'Airport information request timed out'
            : reason instanceof Error ? reason.message : 'Unable to load airport information';
          setStatus('error');
          setError(message);
        }
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [icao, refreshKey]);

  return { info, status, error, refresh };
}

export interface VatsimMetarState {
  raw: string | null;
  status: 'idle' | 'loading' | 'ready' | 'empty' | 'error';
  error: string | null;
  refresh: () => void;
}

export function useVatsimMetar(icao: string | null): VatsimMetarState {
  const [raw, setRaw] = useState<string | null>(null);
  const [status, setStatus] = useState<VatsimMetarState['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((current) => current + 1), []);

  useEffect(() => {
    if (!icao) {
      setRaw(null);
      setStatus('idle');
      setError(null);
      return;
    }

    let active = true;
    let timer: number | null = null;
    let controller: AbortController | null = null;
    let hasLoaded = false;

    const run = async (): Promise<void> => {
      if (!active) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 15_000);
      if (!hasLoaded) {
        setRaw(null);
        setStatus('loading');
      }
      setError(null);
      try {
        const next = await fetchVatsimMetar(icao, controller.signal);
        if (!active) return;
        hasLoaded = true;
        setRaw(next);
        setStatus(next ? 'ready' : 'empty');
        setError(null);
      } catch (reason: unknown) {
        if (!active) return;
        const message =
          reason instanceof DOMException && reason.name === 'AbortError'
            ? 'METAR request timed out'
            : reason instanceof Error
              ? reason.message
              : 'Unable to load METAR';
        setStatus('error');
        setError(message);
      } finally {
        window.clearTimeout(timeout);
        if (active) timer = window.setTimeout(run, METAR_POLL_MS);
      }
    };

    void run();
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
      controller?.abort();
    };
  }, [icao, refreshKey]);

  return { raw, status, error, refresh };
}
