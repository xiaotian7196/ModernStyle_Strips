import type { CwtCategory, Facility, FlightPlan, StripSnapshot } from '../types';

/** CWT categories that count as "heavy" for facilities without CWT. */
const HEAVY_CATEGORIES: readonly CwtCategory[] = ['A', 'B', 'C', 'D', 'E'];

export const isHeavy = (cwt: CwtCategory): boolean => HEAVY_CATEGORIES.includes(cwt);

/**
 * Equipment block, per the manual:
 *  - the aircraft type, followed by the equipment suffix;
 *  - "H/" prefixed for heavy aircraft in facilities without CWT;
 *  - otherwise the CWT category is prefixed.
 */
export function formatEquipment(plan: FlightPlan, facility: Facility | undefined): string {
  const type = plan.aircraftType.toUpperCase();
  const suffix = plan.equipmentSuffix.trim().toUpperCase();
  const body = suffix ? `${type}/${suffix}` : type;

  if (facility?.cwt) return `${plan.cwt}/${body}`;
  if (isHeavy(plan.cwt)) return `H/${body}`;
  return body;
}

/** Route and remarks line, with *** appended when the text is truncated. */
export function truncateWithStars(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 3))}***`;
}

export const padTime = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.padStart(4, '0');
};

/** 1430 -> "14:30", 0125 -> "01:25", invalid -> "--:--" */
export const formatHhmm = (value: string): string => {
  const d = value.replace(/\D/g, '');
  if (d.length !== 4) return '--:--';
  return `${d.slice(0, 2)}:${d.slice(2)}`;
};

export const formatClock = (date: Date, utc = false): string => {
  const hh = String(utc ? date.getUTCHours() : date.getHours()).padStart(2, '0');
  const mm = String(utc ? date.getUTCMinutes() : date.getMinutes()).padStart(2, '0');
  const ss = String(utc ? date.getUTCSeconds() : date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
};

export const formatUtcOffset = (date: Date): string => {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
};

export const initials = (value: string): string =>
  value
    .split(/[\s/]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

export const snapshotFromPlan = (
  plan: FlightPlan,
  facility: Facility | undefined,
  revision = plan.revision,
): StripSnapshot => ({
  flightPlanId: plan.id,
  kind: plan.kind,
  revision,
  callsign: plan.callsign.toUpperCase(),
  equipment: formatEquipment(plan, facility),
  cid: plan.cid,
  beacon: plan.beacon,
  departureAirport: plan.departureAirport,
  destination: plan.destination,
  route: plan.route,
  remarks: plan.remarks,
  pdt: plan.pdt,
  requestedAlt: plan.requestedAlt,
  previousFix: plan.previousFix,
  coordinationFix: plan.coordinationFix,
  eta: plan.eta,
  flightRules: plan.flightRules,
  facilityId: plan.facilityId,
  printedAt: Date.now(),
});
