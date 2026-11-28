import { useMemo, useState } from 'react';
import type { VatsimAirport, VatsimAirportOption } from '../lib/vatsim';
import { getUsAtcRoles, searchAirports } from '../lib/vatsim';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';

interface Props {
  eligibleAirports: VatsimAirport[];
  airportOptions: VatsimAirportOption[];
  status: VatsimStatus;
  error: string | null;
  lastUpdated: string | null;
  connectedClients: number;
  uniqueUsers: number;
  lastFacilityId: string | null;
  onEnter: (icao: string) => void;
  onRefresh: () => void;
  onOpenShortcuts: () => void;
}

const DEFAULT_VISIBLE_LIMIT = 48;

const formatUpdated = (value: string | null): string => {
  if (!value) return '--:--:--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('en-GB', { hour12: false });
};

export function FacilityGate({
  eligibleAirports,
  airportOptions,
  status,
  error,
  lastUpdated,
  connectedClients,
  uniqueUsers,
  lastFacilityId,
  onEnter,
  onRefresh,
  onOpenShortcuts,
}: Props) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const stats = useMemo(
    () => new Map(airportOptions.map((option) => [option.airport.icao, option])),
    [airportOptions],
  );
  const onlineAirportsCount = useMemo(
    () => airportOptions.filter((option) => option.controllerCount + option.atisCount > 0).length,
    [airportOptions],
  );
  const results = useMemo(() => {
    if (query.trim()) return searchAirports(eligibleAirports, query);
    const list = showAll ? airportOptions : airportOptions.slice(0, DEFAULT_VISIBLE_LIMIT);
    return list.map((option) => option.airport);
  }, [eligibleAirports, airportOptions, query, showAll]);
  const hasMore = !query.trim() && !showAll && airportOptions.length > DEFAULT_VISIBLE_LIMIT;

  return (
    <div className="gate">
      <div className="gate__top">
        <span className="gate__brand">MODERN STRIPS</span>
        <span className={`network-state network-state--${status}`}>
          <i />
          {status.toUpperCase()}
        </span>
        <button type="button" className="gate__help" onClick={onOpenShortcuts}>
          SHORTCUTS ?
        </button>
      </div>

      <div className="gate__hero">
        <div className="gate__hero-copy">
          <span className="gate__eyebrow">VATSIM · U.S. ATC AIRPORT SURFACE STRIPS</span>
          <h1>
            LIVE
            <br />
            AT THE
            <br />
            AIRPORT.
          </h1>
          <p className="gate__lede">
            仅显示美国且具备管制席位（DEL / GND / TWR / APP）的机场，当前无管制在线的机场也会保留显示。进入后只显示 VATSIM 网络中位于该机场地面的飞机，飞行计划、呼号、机型、应答机与航路均来自官方实时数据。
          </p>
          <div className="gate__meta">
            <span>V3 DATA FEED</span>
            <span>·</span>
            <span>15 SEC REFRESH</span>
            <span>·</span>
            <span>{connectedClients} CLIENTS</span>
            <span>·</span>
            <span>{uniqueUsers} USERS</span>
          </div>
        </div>
        <div className="gate__hero-art" aria-label="VATSIM network status">
          <div className="gate__network-panel">
            <span className="gate__network-label">OFFICIAL VATSIM DATA</span>
            <strong>{formatUpdated(lastUpdated)}<small>Z</small></strong>
            <div className="gate__network-grid">
              <div>
                <span>ATC ONLINE</span>
                <b>{onlineAirportsCount}</b>
              </div>
              <div>
                <span>GROUND AIRCRAFT</span>
                <b>{airportOptions.reduce((sum, option) => sum + option.groundCount, 0)}</b>
              </div>
              <div>
                <span>U.S. ATC AIRPORTS</span>
                <b>{eligibleAirports.length}</b>
              </div>
              <div>
                <span>DATA VERSION</span>
                <b>V3</b>
              </div>
            </div>
            <button type="button" className="button button--secondary" onClick={onRefresh}>
              REFRESH NETWORK
            </button>
          </div>
        </div>
      </div>

      <section className="gate__section">
        <div className="gate__section-head">
          <div>
            <h2>Select an airport</h2>
            <span>U.S. AIRPORTS WITH ATC POSITIONS · OFFLINE ATC INCLUDED · TRAFFIC FIRST</span>
          </div>
          <form
            className="airport-search"
            onSubmit={(event) => {
              event.preventDefault();
              const first = results[0];
              if (first) onEnter(first.icao);
            }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value.toUpperCase())}
              placeholder="ICAO / IATA / NAME"
              aria-label="Search airports"
              spellCheck={false}
            />
            <button type="submit" disabled={!results.length}>
              ENTER ▸
            </button>
          </form>
        </div>

        {(error || status === 'loading') && (
          <div className={`gate__notice ${error ? 'is-error' : ''}`}>
            <span>{error ?? 'Loading official VATSIM network and airport data…'}</span>
            {error && (
              <button type="button" onClick={onRefresh}>
                RETRY
              </button>
            )}
          </div>
        )}

        <div className="gate__grid">
          {results.map((airport) => {
            const option = stats.get(airport.icao);
            const online = (option?.controllerCount ?? 0) + (option?.atisCount ?? 0) > 0;
            const roles = option?.atcRoles.length ? option.atcRoles : getUsAtcRoles(airport.icao);
            return (
              <button
                key={airport.icao}
                type="button"
                className={['gate-card', airport.icao === lastFacilityId ? 'is-last' : ''].filter(Boolean).join(' ')}
                data-airport={airport.icao}
                onClick={() => onEnter(airport.icao)}
              >
                <span className="gate-card__id">{airport.icao}</span>
                <span className="gate-card__name">{airport.name}</span>
                <span className="gate-card__meta">
                  {airport.iata || '—'} · {airport.fir || '—'} · {option?.groundCount ?? 0} GROUND
                </span>
                <span className="gate-card__tags">
                  <em className={online ? 'is-online' : ''}>{online ? 'ATC ONLINE' : 'NO ATC ONLINE'}</em>
                  {roles.length > 0 && <em>{roles.join('/')}</em>}
                  {option?.frequencies[0] && <em>{option.frequencies[0]}</em>}
                  {airport.icao === lastFacilityId && <em className="is-last">LAST AIRPORT</em>}
                </span>
                <span className="gate-card__enter">ENTER ▸</span>
              </button>
            );
          })}
        </div>
        {hasMore && (
          <div className="gate__more">
            <button type="button" className="button button--secondary" onClick={() => setShowAll(true)}>
              SHOW ALL {airportOptions.length} U.S. ATC AIRPORTS
            </button>
          </div>
        )}
        {!results.length && status !== 'loading' && (
          <div className="gate__empty">NO U.S. ATC AIRPORTS MATCH / ONLY U.S. AIRPORTS WITH ATC POSITIONS ARE SHOWN</div>
        )}
      </section>

      <footer className="gate__foot">
        <span>飞机：data.vatsim.net/v3/vatsim-data.json · 机场坐标：VATSIM VATSpy · 管制席位：VATSIM vNAS · 机场资料：VATSIM AIP</span>
        <span>非官方项目 / VATSIM DATA REMAINS THE SOURCE OF TRUTH</span>
      </footer>
    </div>
  );
}
