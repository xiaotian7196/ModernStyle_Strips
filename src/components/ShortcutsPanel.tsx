interface Props {
  onClose: () => void;
}

interface Row {
  action: string;
  keys: string;
}

interface Section {
  title: string;
  rows: Row[];
}

const SECTIONS: Section[] = [
  {
    title: 'GENERAL',
    rows: [
      { action: 'Select strip', keys: '↑ ↓ ← →' },
      { action: 'Select strip', keys: 'CTRL + CLICK' },
      { action: 'Toggle offset', keys: 'SHIFT + CLICK' },
      { action: 'Next bay', keys: 'PAGE UP' },
      { action: 'Previous bay', keys: 'PAGE DOWN' },
      { action: 'Go to bay 1-9', keys: 'CTRL + ALT + 1-9' },
      { action: 'Next live airport', keys: 'CTRL + ALT + →' },
      { action: 'Previous live airport', keys: 'CTRL + ALT + ←' },
      { action: 'Printer menu', keys: 'TAB' },
      { action: 'Facility menu', keys: 'ESC' },
    ],
  },
  {
    title: 'STRIP SELECTED',
    rows: [
      { action: 'Move strip', keys: 'CTRL + ↑ ↓ ← →' },
      { action: 'Deselect', keys: 'ESC' },
    ],
  },
  {
    title: 'VATSIM STRIP SELECTED',
    rows: [
      { action: 'Edit boxes 10-18', keys: 'CTRL + 1-9' },
      { action: 'Edit box by position', keys: 'CTRL + NUMPAD 1-9' },
      { action: 'Offset strip', keys: 'SHIFT + ← →' },
      { action: 'Check mark in box', keys: 'SHIFT + /' },
    ],
  },
  {
    title: 'PRINTER OPEN',
    rows: [
      { action: 'Move strip to bay', keys: 'ENTER' },
      { action: 'Next strip', keys: '→' },
      { action: 'Previous strip', keys: '←' },
      { action: 'Delete strip', keys: 'DELETE / BACKSPACE' },
    ],
  },
];

export function ShortcutsPanel({ onClose }: Props) {
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onPointerDown={onClose}>
      <div className="modal__panel modal__panel--wide" onPointerDown={(event) => event.stopPropagation()}>
        <header className="modal__head">
          <div>
            <span className="modal__eyebrow">REFERENCE · KEYBOARD</span>
            <h2>Shortcuts</h2>
          </div>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="shortcut-grid">
          {SECTIONS.map((section) => (
            <section className="shortcut-section" key={section.title}>
              <h3>{section.title}</h3>
              <dl>
                {section.rows.map((row) => (
                  <div className="shortcut-row" key={`${section.title}-${row.action}-${row.keys}`}>
                    <dt>{row.action}</dt>
                    <dd>
                      {row.keys.split(' + ').map((key, index) => (
                        <span key={`${key}-${index}`}>
                          {index > 0 && <em>+</em>}
                          <kbd>{key}</kbd>
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <footer className="modal__foot">
          <span className="modal__foot-note">
            Right-click a live strip to offset, reprint, or delete it. Departed and deleted strips are recorded in History.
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
