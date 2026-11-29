import type { Settings } from '../types';

interface Props {
  settings: Settings;
  rackCount: number;
  onSettings: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

export function SettingsPanel({ settings, rackCount, onSettings, onClose }: Props) {
  const safeRackCount = Math.max(1, rackCount);
  const racks = Array.from({ length: safeRackCount }, (_, index) => index + 1);
  const singleRackOnly = settings.newStripMode === 'single';
  const targetRack = Math.min(Math.max(settings.newStripRack, 1), safeRackCount);

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Settings" onPointerDown={onClose}>
      <div className="modal__panel modal__panel--narrow" onPointerDown={(event) => event.stopPropagation()}>
        <header className="modal__head">
          <div>
            <span className="modal__eyebrow">DESK PREFERENCES</span>
            <h2>Settings</h2>
          </div>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close settings">
            ✕
          </button>
        </header>

        <div className="settings-list">
          <div className="setting setting--stack">
            <div className="setting__row">
              <div>
                <span className="setting__label">新机组仅放入单个 RACK / SINGLE RACK ONLY</span>
                <p>
                  {singleRackOnly
                    ? `每个新出现的机组条都会固定放入 RACK ${targetRack}（已有条保持原位置）。`
                    : '开启后，所有新出现的机组条将只丢到指定的单个 RACK，而不是平均分配。'}
                </p>
              </div>
              <button
                type="button"
                className={['switch', singleRackOnly ? 'is-on' : ''].filter(Boolean).join(' ')}
                onClick={() =>
                  onSettings({ newStripMode: singleRackOnly ? 'balanced' : 'single' })
                }
                aria-pressed={singleRackOnly}
                aria-label="Single rack only for new aircraft"
              >
                <span />
                {singleRackOnly ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className={['rack-target', singleRackOnly ? '' : 'is-muted'].filter(Boolean).join(' ')}>
              <span className="rack-target__label">选择目标 RACK / TARGET RACK</span>
              <div className="rack-picker rack-picker--named" role="group" aria-label="Target rack for new aircraft">
                {racks.map((rack) => (
                  <button
                    type="button"
                    key={rack}
                    className={singleRackOnly && targetRack === rack ? 'is-active' : ''}
                    onClick={() => onSettings({ newStripMode: 'single', newStripRack: rack })}
                    aria-pressed={singleRackOnly && targetRack === rack}
                  >
                    RACK {rack}
                  </button>
                ))}
              </div>
            </div>
          </div>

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
          <span className="modal__foot-note">
            {singleRackOnly
              ? `NEW AIRCRAFT → RACK ${targetRack}`
              : 'NEW AIRCRAFT → BALANCED ACROSS RACKS'}
          </span>
          <span className="modal__foot-spacer" />
          <button type="button" className="button button--secondary" onClick={onClose}>
            CLOSE
          </button>
        </footer>
      </div>
    </div>
  );
}
