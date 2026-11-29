import type { Settings } from '../types';

interface Props {
  settings: Settings;
  rackCount: number;
  onSettings: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

const FONT_MIN = 85;
const FONT_MAX = 135;
const FONT_STEP = 5;
const FONT_PRESETS: readonly { label: string; value: number }[] = [
  { label: 'S · 90%', value: 90 },
  { label: 'M · 100%', value: 100 },
  { label: 'L · 115%', value: 115 },
  { label: 'XL · 130%', value: 130 },
];

export function SettingsPanel({ settings, rackCount, onSettings, onClose }: Props) {
  const safeRackCount = Math.max(1, rackCount);
  const racks = Array.from({ length: safeRackCount }, (_, index) => index + 1);
  const singleRackOnly = settings.newStripMode === 'single';
  const targetRack = Math.min(Math.max(settings.newStripRack, 1), safeRackCount);
  const fontScale = Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(settings.fontScale || 100)));
  const setFontScale = (next: number) =>
    onSettings({ fontScale: Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(next))) });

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

          <div className="setting setting--stack">
            <div className="setting__row">
              <div>
                <span className="setting__label">字体大小 / FONT SIZE</span>
                <p>实时缩放进程单呼号、航路、标注格、KMEM 提示及面板文字大小。</p>
              </div>
              <span className="font-scale__badge" aria-live="polite">
                {fontScale}%
              </span>
            </div>

            <div className="font-scale__controls">
              <button
                type="button"
                className="font-scale__step"
                disabled={fontScale <= FONT_MIN}
                onClick={() => setFontScale(fontScale - FONT_STEP)}
                aria-label="Decrease font size"
              >
                A−
              </button>
              <input
                type="range"
                className="font-scale__range"
                min={FONT_MIN}
                max={FONT_MAX}
                step={FONT_STEP}
                value={fontScale}
                onChange={(event) => setFontScale(Number(event.target.value))}
                aria-label="Font size percentage"
              />
              <button
                type="button"
                className="font-scale__step"
                disabled={fontScale >= FONT_MAX}
                onClick={() => setFontScale(fontScale + FONT_STEP)}
                aria-label="Increase font size"
              >
                A+
              </button>
            </div>

            <div className="segmented font-scale__presets" role="group" aria-label="Font size presets">
              {FONT_PRESETS.map((preset) => (
                <button
                  type="button"
                  key={preset.value}
                  className={fontScale === preset.value ? 'is-active' : ''}
                  onClick={() => setFontScale(preset.value)}
                  aria-pressed={fontScale === preset.value}
                >
                  {preset.label}
                </button>
              ))}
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
