import type { Facility } from '../types';
import type { DragState } from '../hooks/useDragController';
import type { VatsimMetarState, VatsimStatus } from '../hooks/useVatsimNetwork';
import type { AirportAtisInfo } from '../lib/vatsim';
import { parseMetarSummary } from '../lib/vatsim';

interface Props {
  facility: Facility;
  metar: VatsimMetarState;
  atis: readonly AirportAtisInfo[];
  printerCounts: { departure: number; arrival: number };
  printerOpen: boolean;
  drag: DragState | null;
  theme: 'dark' | 'light';
  clock: { local: string; utc: string; offset: string };
  networkStatus: VatsimStatus;
  networkUpdatedAt: string | null;
  networkError: string | null;
  onRefresh: () => void;
  onOpenFacility: () => void;
  onTogglePrinter: () => void;
  onToggleTheme: () => void;
  flightDataOpen: boolean;
  onOpenFlightData: () => void;
  historyOpen: boolean;
  historyCount: number;
  onOpenHistory: () => void;
  onOpenShortcuts: () => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
}

export function Header({
  facility,
  metar,
  atis,
  printerCounts,
  printerOpen,
  drag,
  theme,
  clock,
  networkStatus,
  networkUpdatedAt,
  networkError,
  onRefresh,
  onOpenFacility,
  onTogglePrinter,
  onToggleTheme,
  flightDataOpen,
  onOpenFlightData,
  historyOpen,
  historyCount,
  onOpenHistory,
  onOpenShortcuts,
  settingsOpen,
  onOpenSettings,
}: Props) {
  const dropActive = drag?.target;
  const dual = facility.printers === 'dual';
  const badge = dual
    ? `${printerCounts.departure}/${printerCounts.arrival}`
    : String(printerCounts.departure + printerCounts.arrival);
  const updated = networkUpdatedAt ? new Date(networkUpdatedAt) : null;
  const updatedLabel = updated && !Number.isNaN(updated.getTime())
    ? updated.toLocaleTimeString('en-GB', { hour12: false })
    : '--:--:--';
  const metarSummary = parseMetarSummary(metar.raw);
  const metarText =
    metar.raw ??
    (metar.status === 'loading'
      ? `LOADING REAL-WORLD METAR FOR ${facility.id}…`
      : metar.status === 'error'
        ? metar.error ?? 'METAR UNAVAILABLE (CLICK TO RETRY)'
        : `NO METAR REPORTED FOR ${facility.id}`);
  const category = metarSummary.flightCategory;
  const atisTooltip = atis
    .map((entry) =>
      [
        `${entry.callsign}${entry.frequency ? ` (${entry.frequency})` : ''} · INFO ${entry.code}`,
        entry.text,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
  const metarTooltip = [metar.raw, atisTooltip, 'Click to refresh METAR'].filter(Boolean).join('\n\n');

  return (
    <header className="header">
      <button type="button" className="facility-chip" onClick={onOpenFacility} title="Facility menu (Esc)">
        <span className="facility-chip__eyebrow">FACILITY ▾</span>
        <strong className="facility-chip__id">{facility.id}</strong>
        <span className="facility-chip__name">{facility.name}</span>
      </button>

      <button
        type="button"
        className={`network-chip network-chip--${networkStatus}`}
        onClick={onRefresh}
        title={networkError ?? `VATSIM feed updated ${updatedLabel}Z`}
      >
        <span className={`network-state network-state--${networkStatus}`}>
          <i />
          {networkStatus.toUpperCase()}
        </span>
        <strong>{updatedLabel}<small>Z</small></strong>
      </button>

      <button
        type="button"
        className={[
          'metar-bar',
          metar.status === 'error' ? 'is-error' : '',
          metar.status === 'loading' ? 'is-loading' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={metar.refresh}
        title={metarTooltip}
        aria-label={`Current METAR for ${facility.id}`}
      >
        <span className="metar-bar__label">METAR</span>
        {category && (
          <span className={`metar-bar__cat metar-bar__cat--${category.toLowerCase()}`}>{category}</span>
        )}
        {atis.length > 0 && (
          <span
            className="metar-bar__atis"
            aria-label={`ATIS info ${atis.map((entry) => `${entry.role ? `${entry.role} ` : ''}${entry.code}`).join(', ')}`}
          >
            <span className="metar-bar__atis-tag">ATIS</span>
            {atis.map((entry) => (
              <strong className="metar-bar__atis-code" key={entry.callsign}>
                {entry.role ? <small>{entry.role}</small> : null}
                {entry.code}
              </strong>
            ))}
          </span>
        )}
        <span className="metar-bar__raw">{metarText}</span>
        {metarSummary.altimeter && <span className="metar-bar__alt">{metarSummary.altimeter}</span>}
      </button>

      <div className="header-actions">
        {!facility.vatsim && (
          <div
            className={[
              'trash',
              dropActive?.type === 'trash' ? 'is-over' : '',
              drag ? 'is-armed' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            data-drop="trash"
            title="Drop a strip here to delete it"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M10 4h4M9 7v12M15 7v12M6 7l1 14h10l1-14" />
            </svg>
            <span>TRASH</span>
          </div>
        )}

        <button
          type="button"
          className={['printer-button', printerOpen ? 'is-active' : ''].filter(Boolean).join(' ')}
          onClick={onTogglePrinter}
          aria-pressed={printerOpen}
          title="Flight strip printer (Tab)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 8V3h10v5M7 18H4V9h16v9h-3M7 14h10v7H7z" />
          </svg>
          <span className="printer-button__badge">{badge}</span>
        </button>

        <button
          type="button"
          className={['header-button', historyOpen ? 'is-active' : ''].filter(Boolean).join(' ')}
          onClick={onOpenHistory}
          aria-pressed={historyOpen}
          title="Departed & hidden aircraft history"
        >
          HISTORY{historyCount > 0 ? ` (${historyCount})` : ''}
        </button>

        <button
          type="button"
          className={['header-button', flightDataOpen ? 'is-active' : ''].filter(Boolean).join(' ')}
          onClick={onOpenFlightData}
          aria-pressed={flightDataOpen}
          title="Read-only VATSIM aircraft data"
        >
          VATSIM DATA
        </button>

        <button type="button" className="header-button header-button--icon" onClick={onToggleTheme} title="Toggle theme">
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 15.2A8.5 8.5 0 0 1 8.8 4a8.5 8.5 0 1 0 11.2 11.2Z" />
            </svg>
          )}
        </button>

        <button type="button" className="header-button header-button--icon" onClick={onOpenShortcuts} title="Keyboard shortcuts (?)">
          <span className="header-button__q">?</span>
        </button>

        <button
          type="button"
          className={['header-button header-button--icon', settingsOpen ? 'is-active' : ''].filter(Boolean).join(' ')}
          onClick={onOpenSettings}
          aria-label="Settings"
          aria-pressed={settingsOpen}
          title="Settings"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.54V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.08-1.54 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.54-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.54-1.08 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.54V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.54 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.54 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>
        </button>

        <div className="clock" aria-label="Clock">
          <span className="clock__time">{clock.local}</span>
          <span className="clock__zone">{clock.offset}</span>
          <span className="clock__utc">Z {clock.utc}</span>
        </div>
      </div>
    </header>
  );
}
