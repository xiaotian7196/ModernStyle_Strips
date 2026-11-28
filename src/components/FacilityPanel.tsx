import { useState } from 'react';
import type { Settings } from '../types';
import type { VatsimAirportOption } from '../lib/vatsim';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';

interface Props {
  airportOptions: VatsimAirportOption[];
  currentId: string;
  settings: Settings;
  status: VatsimStatus;
  error: string | null;
  updatedAt: string | null;
  onEnterAirport: (icao: string) => void;
  onRefresh: () => void;
  onSettings: (patch: Partial<Settings>) => void;
  onLeave: () => void;
  onClose: () => void;
}

export function FacilityPanel({
  airportOptions,
  currentId,
  settings,
  status,
  error,
  updatedAt,
  onEnterAirport,
  onRefresh,
  onSettings,
  onLeave,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toUpperCase();
  const visible = airportOptions
    .filter(
      (option) =>
        !needle ||
        option.airport.icao.includes(needle) ||
        option.airport.iata.includes(needle) ||
        option.airport.name.toUpperCase().includes(needle),
    )
    .slice(0, 12);

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Airport menu" onPointerDown={onClose}>
      <div className="modal__panel" onPointerDown={(event) => event.stopPropagation()}>
        <header className="modal__head modal__head--gradient">
          <div>
            <span className="modal__eyebrow">VATSIM AIRPORT MENU · ESC</span>
            <h2>Change Airport</h2>
          </div>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="airport-menu__status">
          <span className={`network-state network-state--${status}`}>
            <i />
            {status.toUpperCase()}
          </span>
          <span>{updatedAt ? `FEED ${new Date(updatedAt).toLocaleTimeString('en-GB', { hour12: false })}Z` : 'NO FEED'}</span>
          <span>{airportOptions.length} U.S. ATC AIRPORTS</span>
          {error && <span className="is-error">{error}</span>}
        </div>

        <div className="airport-menu__search">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value.toUpperCase())}
            placeholder="FILTER U.S. ATC AIRPORTS"
            aria-label="Filter live airports"
            spellCheck={false}
          />
          <button type="button" className="button button--ghost" onClick={onRefresh}>
            REFRESH
          </button>
        </div>

        <div className="facility-grid">
          {visible.map((option) => {
            const active = option.airport.icao === currentId;
            const online = option.controllerCount + option.atisCount;
            const detail = option.frequencies[0] ?? (option.atcRoles.length ? option.atcRoles.join('/') : '');
            return (
              <button
                type="button"
                key={option.airport.icao}
                className={['facility-option', active ? 'is-active' : ''].filter(Boolean).join(' ')}
                onClick={() => onEnterAirport(option.airport.icao)}
              >
                <span className="facility-option__id">{option.airport.icao}</span>
                <span className="facility-option__name">{option.airport.name}</span>
                <span className="facility-option__meta">
                  {option.groundCount} GROUND · {online > 0 ? `${online} ONLINE` : 'NO ATC ONLINE'}
                  {detail ? ` · ${detail}` : ''}
                </span>
                <span className="facility-option__state">{active ? 'ACTIVE' : 'OPEN ▸'}</span>
              </button>
            );
          })}
        </div>
        {!visible.length && <div className="airport-menu__empty">NO U.S. ATC AIRPORTS MATCH</div>}

        <div className="modal__settings">
          <div className="setting">
            <div>
              <span className="setting__label">SOUND EFFECTS</span>
              <p>Click, print and warning cues.</p>
            </div>
            <button
              type="button"
              className={['switch', settings.sound ? 'is-on' : ''].filter(Boolean).join(' ')}
              onClick={() => onSettings({ sound: !settings.sound })}
              aria-pressed={settings.sound}
            >
              <span />
              {settings.sound ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="setting">
            <div>
              <span className="setting__label">DEFAULT RACK</span>
              <p>Reprinted VATSIM strips land here.</p>
            </div>
            <div className="rack-picker">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((rack) => (
                <button
                  type="button"
                  key={rack}
                  className={settings.defaultRack === rack ? 'is-active' : ''}
                  onClick={() => onSettings({ defaultRack: rack })}
                >
                  {rack}
                </button>
              ))}
            </div>
          </div>

          <div className="setting">
            <div>
              <span className="setting__label">THEME</span>
              <p>Dark desk or daylight cab.</p>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={settings.theme === 'dark' ? 'is-active' : ''}
                onClick={() => onSettings({ theme: 'dark' })}
              >
                DARK
              </button>
              <button
                type="button"
                className={settings.theme === 'light' ? 'is-active' : ''}
                onClick={() => onSettings({ theme: 'light' })}
              >
                LIGHT
              </button>
            </div>
          </div>
        </div>

        <footer className="modal__foot">
          <button type="button" className="button button--ghost" onClick={onLeave}>
            FULL AIRPORT LIST
          </button>
          <span className="modal__foot-spacer" />
          <button type="button" className="button button--secondary" onClick={onClose}>
            CLOSE
          </button>
        </footer>
      </div>
    </div>
  );
}
