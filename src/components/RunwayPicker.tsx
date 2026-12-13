import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getKmemLocalSector, resolveKmemHeading } from '../lib/kmem';
import { getKbnaLocalSector, resolveKbnaHeading } from '../lib/kbna';
import { getKfsmLocalSector, resolveKfsmHeading } from '../lib/kfsm';
import type { KmemArrivalCrdaCheck, KmemDepartureCheck } from '../lib/kmem';

interface Props {
  anchorRect: DOMRect;
  icao: string;
  callsign: string;
  runways: readonly string[];
  value: string;
  kmemCheck?: KmemDepartureCheck;
  kmemArrivalCrda?: KmemArrivalCrdaCheck;
  runwayManual?: boolean;
  onSelect: (runway: string) => void;
  onStep?: (delta: 1 | -1) => void;
  onResetAuto?: () => void;
  onClose: () => void;
}

export function RunwayPicker({
  anchorRect,
  icao,
  callsign,
  runways,
  value,
  kmemCheck,
  kmemArrivalCrda,
  runwayManual,
  onSelect,
  onStep,
  onResetAuto,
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
    input.focus({ preventScroll: true });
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
    let scrollArmed = false;
    const rafId = window.requestAnimationFrame(() => {
      scrollArmed = true;
      window.addEventListener('scroll', onScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onClose);
      if (scrollArmed) window.removeEventListener('scroll', onScroll, true);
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

      {kmemCheck?.applicable && kmemCheck.assignedRunway && (() => {
        const isKbna = kmemCheck.airportIcao === 'KBNA';
        const isKfsm = kmemCheck.airportIcao === 'KFSM';
        const activeRwy = current || kmemCheck.assignedRunway;
        const kbnaResolved = isKbna ? resolveKbnaHeading(kmemCheck, activeRwy) : null;
        const kfsmResolved = isKfsm ? resolveKfsmHeading(kmemCheck, activeRwy) : null;
        const kmemResolved = !isKbna && !isKfsm ? resolveKmemHeading(kmemCheck, activeRwy) : null;
        const heading = isKbna
          ? kbnaResolved?.heading ?? null
          : isKfsm
            ? kfsmResolved?.heading ?? null
            : kmemResolved?.heading ?? null;
        const rnavFix = isKbna
          ? kbnaResolved?.rnavInitialFix ?? null
          : !isKfsm
            ? kmemResolved?.rnavInitialFix ?? null
            : null;
        const resolvedNote = isKbna
          ? kbnaResolved?.note ?? null
          : isKfsm
            ? kfsmResolved?.note ?? null
            : kmemResolved?.note ?? null;
        const lc =
          (isKbna
            ? getKbnaLocalSector(activeRwy)
            : isKfsm
              ? getKfsmLocalSector(activeRwy)
              : getKmemLocalSector(activeRwy)) ?? kmemCheck.localSector;
        return (
          <div className="rwy-picker__sop">
            <div className="rwy-picker__sop-row">
              <span>SOP ASSIGN</span>
              <strong>
                RWY {kmemCheck.assignedRunway}
                {kmemCheck.side ? ` · ${kmemCheck.side}` : ''}
                {kmemCheck.gateGroup ? ` (${kmemCheck.gateGroup})` : ''}
              </strong>
            </div>
            <div className="rwy-picker__sop-meta">
              {heading && (
                <span>
                  {isKbna
                    ? rnavFix
                      ? `RNAV to ${rnavFix} (DTA ${heading})`
                      : `HDG ${heading}`
                    : isKfsm
                      ? `HDG ${heading}`
                      : rnavFix
                        ? `RNAV to ${rnavFix} (DCA ${heading})`
                        : heading === 'RWY HDG'
                          ? 'RWY HDG'
                          : kmemCheck.headingMode === 'rnav'
                            ? `RNAV (DCA ${heading})`
                            : `HDG ${heading}`}
                </span>
              )}
              <span>
                {kmemCheck.procedureKind === 'vfr'
                  ? `PAT ${kmemCheck.patternAltitudeFt}FT`
                  : kmemCheck.initialAltitudeLabel
                    ? kmemCheck.initialAltitudeLabel
                    : `INIT ${kmemCheck.initialAltitudeFt}FT${kmemCheck.isTurbojet ? '' : ` · PAT ${kmemCheck.patternAltitudeFt}FT`}`}
              </span>
              {lc && <span>{lc.id} {lc.frequency}</span>}
              {resolvedNote && <span>{resolvedNote}</span>}
              {kmemCheck.eligibleRunways.length > 1 && (
                <span>{isKbna ? 'ACTIVE' : '3-1-1'}: {kmemCheck.eligibleRunways.join('/')}</span>
              )}
            </div>
          </div>
        );
      })()}

      {!kmemCheck?.applicable && kmemArrivalCrda?.applicable && (
        <div className={`rwy-picker__sop${kmemArrivalCrda.authorizedRwy27 ? '' : ' is-warn'}`}>
          <div className="rwy-picker__sop-row">
            <span>{kmemArrivalCrda.headerLabel ?? 'SOUTH CRDA 27'}</span>
            <strong>
              {kmemArrivalCrda.statusLabel ??
                (kmemArrivalCrda.authorizedRwy27 ? 'RWY 27 OK (E–I)' : 'NO RWY 27 (HEAVY)')}
            </strong>
          </div>
          <div className="rwy-picker__sop-meta">
            <span>{kmemArrivalCrda.reason}</span>
          </div>
        </div>
      )}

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
              event.stopPropagation();
              if (needle !== current) onSelect(needle);
              if (onStep) onStep(event.shiftKey ? -1 : 1);
              else onClose();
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
          const isSopPrimary = Boolean(kmemCheck?.applicable && kmemCheck.assignedRunway === runway);
          const isSopEligible = Boolean(
            kmemCheck?.applicable &&
              !isSopPrimary &&
              kmemCheck.eligibleRunways.includes(runway),
          );
          const isCrdaRestricted = Boolean(
            kmemArrivalCrda?.applicable &&
              ((!kmemArrivalCrda.authorizedRwy27 && runway === '27') ||
                Boolean(kmemArrivalCrda.warnRunways?.includes(runway))),
          );
          const airportLabel = kmemCheck?.airportIcao ?? icao;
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
                isSopPrimary ? 'is-recommended' : '',
                isSopEligible ? 'is-eligible' : '',
                isCrdaRestricted ? 'is-restricted' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={
                isCrdaRestricted
                  ? kmemArrivalCrda?.reason
                  : isSopPrimary
                    ? `${airportLabel} SOP 推荐离场跑道 (${kmemCheck?.side ?? ''} / ${kmemCheck?.flow.toUpperCase() ?? ''})`
                    : isSopEligible
                      ? `${airportLabel} SOP 可用离场跑道`
                      : undefined
              }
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
        <div className="rwy-picker__foot-actions">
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
          {kmemCheck?.applicable && kmemCheck.assignedRunway && onResetAuto && (runwayManual || current !== kmemCheck.assignedRunway) && (
            <button
              type="button"
              className="rwy-picker__auto"
              onClick={() => {
                onResetAuto();
                onClose();
              }}
            >
              AUTO {kmemCheck.assignedRunway}
            </button>
          )}
        </div>
        <span className="rwy-picker__hint">ENTER / TAB · ESC</span>
      </div>
    </div>,
    document.body,
  );
}
