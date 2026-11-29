import type { Bay, Facility } from '../types';
import type { DragState } from '../hooks/useDragController';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';

interface Props {
  facility: Facility;
  bays: Bay[];
  viewBayId: string;
  counts: Record<string, number>;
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
  onSelectBay: (bayId: string) => void;
  onTogglePrinter: () => void;
  onToggleTheme: () => void;
  onOpenFlightData: () => void;
  onOpenShortcuts: () => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
}

export function Header({
  facility,
  bays,
  viewBayId,
  counts,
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
  onSelectBay,
  onTogglePrinter,
  onToggleTheme,
  onOpenFlightData,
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

      <div className="bay-zones" role="group" aria-label="Flight strip bays">
        {bays.map((bay) => {
          const active = bay.id === viewBayId && !bay.external;
          const over = dropActive?.type === 'bay' && dropActive.bayId === bay.id;
          return (
            <button
              type="button"
              key={bay.id}
              className={[
                'bay-zone',
                active ? 'is-active' : '',
                bay.external ? 'is-external' : '',
                over ? 'is-over' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              data-drop="bay"
              data-bay-id={bay.id}
              onClick={() => {
                if (!bay.external) onSelectBay(bay.id);
              }}
              title={bay.external ? `Linked bay · ${bay.name} (push only)` : `View ${bay.name}`}
            >
              <span className="bay-zone__name">{bay.name}</span>
              <span className="bay-zone__count">{counts[bay.id] ?? 0}</span>
              {bay.external && <span className="bay-zone__tag">LINKED</span>}
            </button>
          );
        })}
      </div>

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

        <button type="button" className="header-button" onClick={onOpenFlightData} title="Read-only VATSIM aircraft data">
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
