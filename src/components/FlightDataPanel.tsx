import { useMemo, useState } from 'react';
import type { Facility, FlightPlan } from '../types';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';
import type { KmemArrivalCrdaCheck, KmemDepartureCheck } from '../lib/kmem';

interface Props {
  facility: Facility;
  plans: FlightPlan[];
  kmemChecks?: ReadonlyMap<string, KmemDepartureCheck>;
  kmemArrivalCrda?: ReadonlyMap<string, KmemArrivalCrdaCheck>;
  status: VatsimStatus;
  updatedAt: string | null;
  connectedClients: number;
  uniqueUsers: number;
  error: string | null;
  onRefresh: () => void;
  onPrint: (planId: string) => void;
  onClose: () => void;
}

const formatTime = (value: string | null): string => {
  if (!value) return '--:--:--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('en-GB', { hour12: false });
};

export function FlightDataPanel({
  facility,
  plans,
  kmemChecks,
  kmemArrivalCrda,
  status,
  updatedAt,
  connectedClients,
  uniqueUsers,
  error,
  onRefresh,
  onPrint,
  onClose,
}: Props) {
  const [filter, setFilter] = useState('');
  const visiblePlans = useMemo(() => {
    const needle = filter.trim().toUpperCase();
    if (!needle) return plans;
    return plans.filter(
      (plan) =>
        plan.callsign.includes(needle) ||
        plan.cid.includes(needle) ||
        plan.departureAirport.includes(needle) ||
        plan.destination.includes(needle) ||
        plan.aircraftType.includes(needle),
    );
  }, [plans, filter]);

  return (
    <aside className="panel panel--data" aria-label="VATSIM aircraft data">
      <header className="panel__head">
        <div>
          <span className="panel__eyebrow">VATSIM DATA / READ ONLY</span>
          <h2 className="panel__title">
            {facility.id} <span>{plans.length} GROUND</span>
          </h2>
        </div>
        <button type="button" className="panel__close" onClick={onClose} aria-label="Close VATSIM data">
          ✕
        </button>
      </header>

      <div className="vatsim-summary">
        <div>
          <span>FEED STATUS</span>
          <b className={`network-state network-state--${status}`}><i />{status.toUpperCase()}</b>
        </div>
        <div>
          <span>LAST UPDATE</span>
          <b>{formatTime(updatedAt)}Z</b>
        </div>
        <div>
          <span>CLIENTS / USERS</span>
          <b>{connectedClients} / {uniqueUsers}</b>
        </div>
        <div>
          <span>AIRPORT ELEV</span>
          <b>{plans[0]?.vatsim?.airport_altitude_ft ?? '—'} FT</b>
        </div>
      </div>

      <div className="vatsim-source">
        <p>Surface aircraft are inferred from VATSIM coordinates, groundspeed and airport elevation. The feed has no explicit on-ground flag.</p>
        {error && <p className="is-error">{error} — showing the last successful feed.</p>}
        <div>
          <a href="https://data.vatsim.net/v3/vatsim-data.json" target="_blank" rel="noreferrer">OFFICIAL DATA FEED ↗</a>
          <button type="button" onClick={onRefresh}>REFRESH</button>
        </div>
      </div>

      <div className="plan-list">
        <div className="plan-list__head">
          <span>SURFACE AIRCRAFT</span>
          <input
            value={filter}
            placeholder="FILTER"
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value.toUpperCase())}
          />
        </div>
        <ul>
          {visiblePlans.map((plan) => {
            const source = plan.vatsim;
            const filed = source?.flight_plan ?? null;
            const kmemCheck = kmemChecks?.get(plan.id);
            const arrivalCrda = kmemArrivalCrda?.get(plan.id);
            return (
              <li key={plan.id}>
                <div className="plan-row">
                  <div className="plan-row__main">
                    <span className="plan-row__callsign">{plan.callsign}</span>
                    <span className={`pill pill--${plan.kind}`}>
                      {plan.kind === 'departure' ? 'DEP' : 'ARR'}
                    </span>
                    {kmemCheck?.applicable && kmemCheck.assignedRunway && (
                      <span className="pill pill--rwy">RWY {kmemCheck.assignedRunway}</span>
                    )}
                    {kmemCheck?.applicable && kmemCheck.primaryBadge && (
                      <span className={`pill pill--kmem-${kmemCheck.highestSeverity ?? 'warn'}`}>
                        {kmemCheck.primaryBadge}
                      </span>
                    )}
                    {arrivalCrda?.applicable && !arrivalCrda.authorizedRwy27 && (
                      <span className="pill pill--kmem-warn" title={arrivalCrda.reason}>
                        NO RWY 27
                      </span>
                    )}
                    {plan.revision > 0 && <span className="plan-row__rev">R{plan.revision}</span>}
                    <span className={`plan-row__link ${plan.connected ? 'is-up' : 'is-down'}`}>
                      {plan.connected ? '● LIVE' : '○ STALE'}
                    </span>
                    <span className="plan-row__meta">
                      {plan.departureAirport || '—'} TO {plan.destination || '—'} / {plan.aircraftType || 'NO FLIGHT PLAN'}
                    </span>
                    {source && (
                      <span className="plan-row__eta">
                        GS {source.groundspeed}KT · ALT {source.altitude}FT · HDG {String(source.heading).padStart(3, '0')}° · {source.distance_nm.toFixed(1)}NM
                      </span>
                    )}
                  </div>
                  <div className="plan-row__actions">
                    <button type="button" onClick={() => onPrint(plan.id)}>PRINT</button>
                  </div>
                  {source && (
                    <details className="vatsim-details">
                      <summary>RAW VATSIM DATA</summary>
                      <dl>
                        <div><dt>CID</dt><dd>{source.cid}</dd></div>
                        <div><dt>SERVER</dt><dd>{source.server}</dd></div>
                        <div><dt>POSITION</dt><dd>{source.latitude.toFixed(5)}, {source.longitude.toFixed(5)}</dd></div>
                        <div><dt>TRANSPONDER</dt><dd>{source.transponder}</dd></div>
                        <div><dt>QNH</dt><dd>{source.qnh_i_hg.toFixed(2)} inHg / {source.qnh_mb} mb</dd></div>
                        <div><dt>UPDATED</dt><dd>{formatTime(source.last_updated)}Z</dd></div>
                        <div><dt>FLIGHT RULES</dt><dd>{filed?.flight_rules || '—'}</dd></div>
                        <div><dt>AIRCRAFT ICAO</dt><dd>{filed?.aircraft || '—'}</dd></div>
                        <div><dt>AIRCRAFT FAA</dt><dd>{filed?.aircraft_faa || '—'}</dd></div>
                        <div><dt>DEPARTURE</dt><dd>{filed?.departure || '—'}</dd></div>
                        <div><dt>ARRIVAL</dt><dd>{filed?.arrival || '—'}</dd></div>
                        <div><dt>ALTERNATE</dt><dd>{filed?.alternate || '—'}</dd></div>
                        <div><dt>CRUISE TAS</dt><dd>{filed?.cruise_tas || '—'}</dd></div>
                        <div><dt>FILED ALT</dt><dd>{filed?.altitude || '—'}</dd></div>
                        <div><dt>DEPTIME</dt><dd>{filed?.deptime || '—'}</dd></div>
                        <div><dt>ENROUTE TIME</dt><dd>{filed?.enroute_time || '—'}</dd></div>
                        <div><dt>FUEL TIME</dt><dd>{filed?.fuel_time || '—'}</dd></div>
                        <div><dt>ASSIGNED XPNDR</dt><dd>{filed?.assigned_transponder || '—'}</dd></div>
                        <div><dt>REVISION ID</dt><dd>{filed?.revision_id ?? '—'}</dd></div>
                        <div><dt>ROUTE</dt><dd>{filed?.route || '—'}</dd></div>
                        <div><dt>REMARKS</dt><dd>{filed?.remarks || '—'}</dd></div>
                        {kmemCheck?.applicable && (
                          <>
                            <div>
                              <dt>{kmemCheck.airportIcao ?? 'KMEM'} SOP RWY / LC</dt>
                              <dd>
                                {kmemCheck.assignedRunway ?? '—'}
                                {kmemCheck.eligibleRunways.length > 1 ? ` (${kmemCheck.eligibleRunways.join('/')})` : ''}
                                {kmemCheck.localSector ? ` · ${kmemCheck.localSector.id} ${kmemCheck.localSector.frequency}` : ''}
                                {kmemCheck.departureRadar ? ` · ${kmemCheck.departureRadar}` : ''}
                              </dd>
                            </div>
                            <div>
                              <dt>{kmemCheck.airportIcao ?? 'KMEM'} INIT HDG / ALT</dt>
                              <dd>
                                {kmemCheck.rnavInitialFix
                                  ? `RNAV to ${kmemCheck.rnavInitialFix} (${kmemCheck.airportIcao === 'KBNA' ? 'DTA' : 'DCA'} ${kmemCheck.initialHeading ?? '—'})`
                                  : kmemCheck.initialHeading
                                    ? kmemCheck.headingMode === 'rnav'
                                      ? `RNAV (DCA ${kmemCheck.initialHeading})`
                                      : kmemCheck.initialHeading
                                    : '—'}{' '}
                                ·{' '}
                                {kmemCheck.procedureKind === 'vfr'
                                  ? `PAT ${kmemCheck.patternAltitudeFt} FT`
                                  : kmemCheck.initialAltitudeLabel
                                    ? kmemCheck.initialAltitudeLabel
                                    : `${kmemCheck.initialAltitudeFt} FT${kmemCheck.isTurbojet ? '' : ` (PAT ${kmemCheck.patternAltitudeFt} FT)`}`}
                              </dd>
                            </div>
                            {kmemCheck.loaNote && (
                              <div>
                                <dt>EXTERNAL LOA</dt>
                                <dd>{kmemCheck.loaNote}</dd>
                              </div>
                            )}
                            <div>
                              <dt>{kmemCheck.airportIcao ?? 'KMEM'} ROUTE CHECK</dt>
                              <dd>
                                {kmemCheck.issues.length
                                  ? kmemCheck.issues.map((issue) => `${issue.code}: ${issue.title}`).join(' / ')
                                  : 'OK'}
                              </dd>
                            </div>
                            {kmemCheck.clearanceText && (
                              <div>
                                <dt>{kmemCheck.airportIcao ?? 'KMEM'} CLEARANCE</dt>
                                <dd>{kmemCheck.clearanceText}</dd>
                              </div>
                            )}
                          </>
                        )}
                        {arrivalCrda?.applicable && (
                          <div>
                            <dt>{arrivalCrda.headerLabel ?? 'KMEM CRDA RWY 27'}</dt>
                            <dd>{arrivalCrda.reason}</dd>
                          </div>
                        )}
                      </dl>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
          {!visiblePlans.length && <li className="plan-list__empty">NO SURFACE AIRCRAFT MATCH</li>}
        </ul>
      </div>
    </aside>
  );
}
