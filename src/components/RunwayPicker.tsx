import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  anchorRect: DOMRect;
  icao: string;
  callsign: string;
  runways: readonly string[];
  value: string;
  onSelect: (runway: string) => void;
  onClose: () => void;
}

export function RunwayPicker({
  anchorRect,
  icao,
  callsign,
  runways,
  value,
  onSelect,
  onClose,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => value.trim().toUpperCase());
  const [position, setPosition] = useState({
    left: anchorRect.left,
    top: anchorRect.bottom + 6,
  });

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    let left = anchorRect.right - rect.width;
    left = Math.min(left, window.innerWidth - rect.width - 12);
    left = Math.max(8, left);

    let top = anchorRect.bottom + 6;
    if (top + rect.height > window.innerHeight - 12) {
      top = Math.max(8, anchorRect.top - rect.height - 6);
    }
    setPosition({ left, top });
  }, [anchorRect, runways.length]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return;
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  const current = value.trim().toUpperCase();
  const needle = draft.trim().toUpperCase();

  const commitDraft = () => {
    onSelect(needle);
    onClose();
  };

  return createPortal(
    <div
      className="rwy-picker"
      ref={ref}
      style={{ left: position.left, top: position.top }}
      role="dialog"
      aria-label={`Select departure runway for ${callsign || icao}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="rwy-picker__head">
        <span>{icao} · DEP RWY</span>
        {callsign && <strong>{callsign}</strong>}
      </div>

      <form
        className="rwy-picker__form"
        onSubmit={(event) => {
          event.preventDefault();
          commitDraft();
        }}
      >
        <input
          ref={inputRef}
          className="rwy-picker__input"
          value={draft}
          maxLength={16}
          spellCheck={false}
          placeholder="TYPE RWY (E.G. 22R)"
          aria-label="Departure runway input"
          onChange={(event) => setDraft(event.target.value.toUpperCase())}
          onKeyDown={(event) => {
            if (event.key === 'Tab') {
              event.preventDefault();
              commitDraft();
            }
          }}
        />
        <button type="submit" className="rwy-picker__submit">
          OK
        </button>
      </form>

      <div className="rwy-picker__grid" role="listbox" aria-label={`${icao} runways`}>
        {runways.map((runway) => {
          const active = current === runway;
          const matched = Boolean(needle) && runway.includes(needle) && !active;
          return (
            <button
              type="button"
              key={runway}
              role="option"
              aria-selected={active}
              className={[
                'rwy-picker__btn',
                active ? 'is-active' : '',
                matched ? 'is-match' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => {
                onSelect(runway);
                onClose();
              }}
            >
              {runway}
            </button>
          );
        })}
      </div>

      <div className="rwy-picker__foot">
        <button
          type="button"
          className="rwy-picker__clear"
          disabled={!current && !needle}
          onClick={() => {
            onSelect('');
            onClose();
          }}
        >
          CLEAR
        </button>
        <span className="rwy-picker__hint">ENTER / CLICK · ESC</span>
      </div>
    </div>,
    document.body,
  );
}
