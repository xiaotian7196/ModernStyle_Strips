import type { AppState } from '../types';
import { createInitialState, initialSettings } from '../state/store';

const STORAGE_KEY = 'modern-strips.state.v2';

interface Persisted {
  version: 2;
  savedAt: number;
  state: AppState;
}

const isPersisted = (value: unknown): value is Persisted => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Persisted>;
  return (
    candidate.version === 2 &&
    !!candidate.state &&
    Array.isArray(candidate.state.facilities) &&
    Array.isArray(candidate.state.flightPlans) &&
    Array.isArray(candidate.state.printer)
  );
};

export const loadState = (): AppState | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isPersisted(parsed)) return null;
    const state = parsed.state;
    // Guard against a partially written state from an older build.
    if (!state.facilities.length) return null;
    return {
      ...state,
      history: [],
      dismissedPlanIds: Array.isArray(state.dismissedPlanIds) ? state.dismissedPlanIds : [],
      rackRemarks:
        state.rackRemarks && typeof state.rackRemarks === 'object' ? state.rackRemarks : {},
      skipNextSyncHistory: true,
      settings: { ...initialSettings(), ...state.settings },
    };
  } catch {
    return null;
  }
};

export const saveState = (state: AppState): void => {
  try {
    const { history: _history, skipNextSyncHistory: _skip, ...persistentState } = state;
    const payload: Persisted = {
      version: 2,
      savedAt: Date.now(),
      state: { ...persistentState, history: [] },
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* storage may be unavailable (private mode, quota) - ignore */
  }
};

export const clearStoredState = (): void => {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
};

const LAST_FACILITY_KEY = 'modern-strips.lastFacility';

export const loadLastFacility = (): string | null => {
  try {
    return window.localStorage.getItem(LAST_FACILITY_KEY);
  } catch {
    return null;
  }
};

export const saveLastFacility = (facilityId: string): void => {
  try {
    window.localStorage.setItem(LAST_FACILITY_KEY, facilityId);
  } catch {
    /* ignore */
  }
};

export const restoreDefaultState = (): AppState => {
  clearStoredState();
  return createInitialState();
};
