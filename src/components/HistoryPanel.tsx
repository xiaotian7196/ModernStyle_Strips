import { useMemo, useState } from 'react';
import type { AnnotationKey, Facility, HistoryEntry } from '../types';
import { ANNOTATION_VISUAL_ORDER } from '../types';
import { formatHhmm } from '../lib/format';

interface Props {
  facility: Facility;
  entries: HistoryEntry[];
  activePlanIds: ReadonlySet<string>;
  onRestore: (entryId: string) => void;
  onClear: () => void;
  onClose: () => void;
}

type HistoryFilter = 'all' | 'departed' | 'deleted';

const formatUtcTime = (timestamp: number): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('en-GB', { hour12: false, timeZone: 'UTC' });
};

const reasonLabel = (reason: HistoryEntry['reason']): string => {
  if (reason === 'departed') return 'DEPARTED';
  if (reason === 'offline') return 'OFFLINE';
  return 'DELETED';
};

const filledAnnotations = (entry: HistoryEntry): { key: AnnotationKey; value: string }[] =>
  ANNOTATION_VISUAL_ORDER.flatMap((key) => {
    const value = entry.strip.annotations[key]?.trim();
    return value ? [{ key, value }] : [];
  });

const matchesQuery = (entry: HistoryEntry, needle: string): boolean => {
  if (!needle) return true;
  const { data, annotations } = entry.strip;
  if (
    data.callsign.toUpperCase().includes(needle) ||
    data.departureAirport.toUpperCase().includes(needle) ||
    data.destination.toUpperCase().includes(needle) ||
    data.equipment.toUpperCase().includes(needle) ||
    data.beacon.toUpperCase().includes(needle) ||
    data.route.toUpperCase().includes(needle) ||
    data.remarks.toUpperCase().includes(needle) ||
    (entry.rackRemark?.toUpperCase().includes(needle) ?? false)
  ) {
    return true;
  }
  return Object.values(annotations).some((value) => value.toUpperCase().includes(needle));
};

export function HistoryPanel({
  facility,
  entries,
  activePlanIds,
  onRestore,
  onClear,
  onClose,
}: Props) {
  const [tab, setTab] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');

  const departedCount = useMemo(
    () => entries.filter((entry) => entry.reason !== 'deleted').length,
    [entries],
  );
  const deletedCount = entries.length - departedCount;

  const visibleEntries = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return entries.filter((entry) => {
      if (tab === 'departed' && entry.reason === 'deleted') return false;
      if (tab === 'deleted' && entry.reason !== 'deleted') return false;
      return matchesQuery(entry, needle);
    });
  }, [entries, tab, query]);

  return (
    <aside className="panel panel--history" aria-label="Departed and hidden aircraft history">
      <header className="panel__head">
        <div>
          <span className="panel__eyebrow">HISTORY / HIDDEN CREWS</span>
          <h2 className="panel__title">
            {facility.id} <span>{entries.length} RECORDED</span>
          </h2>
        </div>
        <button type="button" className="panel__close" onClick={onClose} aria-label="Close history">
          ✕
        </button>
      </header>

      <div className="tabs tabs--3" role="tablist" aria-label="History filter">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'all'}
          className={tab === 'all' ? 'is-active' : ''}
          onClick={() => setTab('all')}
        >
          ALL ({entries.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'departed'}
          className={tab === 'departed' ? 'is-active' : ''}
          onClick={() => setTab('departed')}
        >
          DEPARTED ({departedCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'deleted'}
          className={tab === 'deleted' ? 'is-active' : ''}
          onClick={() => setTab('deleted')}
        >
          DELETED ({deletedCount})
        </button>
      </div>

      <div className="plan-list history-list">
        <div className="plan-list__head">
          <span>HIDDEN AIRCRAFT</span>
          <input
            value={query}
            placeholder="FILTER"
            aria-label="Filter history"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value.toUpperCase())}
          />
          <button
            type="button"
            className="history-clear"
            disabled={!entries.length}
            onClick={onClear}
            title="Clear history for this airport"
          >
            CLEAR
          </button>
        </div>

        <ul>
          {visibleEntries.map((entry) => {
            const { data } = entry.strip;
            const annos = filledAnnotations(entry);
            const filed = entry.filing;
            const canRestore =
              entry.reason === 'deleted' &&
              Boolean(data.flightPlanId) &&
              activePlanIds.has(data.flightPlanId);
            return (
              <li key={entry.id}>
                <div className="plan-row history-row">
                  <div className="plan-row__main">
                    <span className="plan-row__callsign">{data.callsign || 'BLANK'}</span>
                    <span className={`pill pill--${entry.strip.kind === 'arrival' ? 'arrival' : 'departure'}`}>
                      {entry.strip.kind === 'arrival' ? 'ARR' : 'DEP'}
                    </span>
                    <span className={`pill pill--history-${entry.reason}`}>
                      {reasonLabel(entry.reason)}
                    </span>
                    {data.revision > 0 && <span className="plan-row__rev">R{data.revision}</span>}
                    <span className="history-row__time">{formatUtcTime(entry.hiddenAt)}Z</span>
                  </div>

                  <span className="plan-row__meta">
                    {data.departureAirport || '—'} → {data.destination || '—'} · {data.equipment || 'NO FLIGHT PLAN'} · BCN {data.beacon || '—'}
                  </span>

                  {(entry.rackIndex || entry.telemetry) && (
                    <div className="history-row__sub">
                      {entry.rackIndex && (
                        <span>
                          RACK {entry.rackIndex}
                          {entry.rackRemark ? ` · ${entry.rackRemark}` : ''}
                        </span>
                      )}
                      {entry.telemetry && (
                        <span className="history-telemetry">
                          ALT {entry.telemetry.altitude}FT · GS {entry.telemetry.groundspeed}KT · HDG {String(entry.telemetry.heading).padStart(3, '0')}°
                        </span>
                      )}
                    </div>
                  )}

                  {data.route && (
                    <div className="history-route" title={data.route}>
                      <span>RTE</span>
                      <code>{data.route}</code>
                    </div>
                  )}

                  {annos.length > 0 && (
                    <div className="history-annos" aria-label="Strip annotations">
                      {annos.map(({ key, value }) => (
                        <span className="history-anno-chip" key={key}>
                          <em>{key}</em>
                          <b>{value}</b>
                        </span>
                      ))}
                    </div>
                  )}

                  {entry.reason === 'deleted' && (
                    <div className="plan-row__actions">
                      {canRestore ? (
                        <button type="button" onClick={() => onRestore(entry.id)}>
                          RESTORE TO BAY
                        </button>
                      ) : (
                        <span className="history-row__gone">NO LONGER ON SURFACE</span>
                      )}
                    </div>
                  )}

                  <details className="vatsim-details">
                    <summary>STRIP SNAPSHOT</summary>
                    <dl>
                      <div><dt>EOBT / PDT</dt><dd>{formatHhmm(data.pdt)}</dd></div>
                      <div><dt>REQ ALT</dt><dd>{data.requestedAlt || '—'}</dd></div>
                      <div><dt>FLIGHT RULES</dt><dd>{data.flightRules || '—'}</dd></div>
                      <div><dt>ALTERNATE</dt><dd>{filed?.alternate || '—'}</dd></div>
                      <div><dt>CRUISE TAS</dt><dd>{filed?.cruiseTas ? `${filed.cruiseTas}KT` : '—'}</dd></div>
                      <div><dt>ETE / FUEL</dt><dd>{filed?.enrouteTime ? formatHhmm(filed.enrouteTime) : '--:--'} / {filed?.fuelTime ? formatHhmm(filed.fuelTime) : '--:--'}</dd></div>
                      <div><dt>ROUTE</dt><dd>{data.route || '—'}</dd></div>
                      <div><dt>REMARKS</dt><dd>{data.remarks || '—'}</dd></div>
                    </dl>
                  </details>
                </div>
              </li>
            );
          })}
          {!visibleEntries.length && (
            <li className="plan-list__empty history-empty">
              {entries.length
                ? 'NO HISTORY ENTRIES MATCH FILTER'
                : '起飞离场自动隐藏或右键删除的机组标牌会自动记录在这里。'}
            </li>
          )}
        </ul>
      </div>
    </aside>
  );
}
