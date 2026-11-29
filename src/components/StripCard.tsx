import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { AnnotationKey, FullStrip } from '../types';
import { NUMPAD_ORDER } from '../types';
import { formatHhmm, truncateWithStars } from '../lib/format';
import { RunwayPicker } from './RunwayPicker';

interface AnnotationBoxProps {
  label: AnnotationKey;
  value: string;
  wide?: boolean;
  editing: boolean;
  runways?: readonly string[];
  airportIcao?: string;
  callsign?: string;
  onClick: () => void;
  onChange: (value: string) => void;
  onDone: () => void;
  onCancel: () => void;
}

function AnnotationBox({
  label,
  value,
  wide,
  editing,
  runways,
  airportIcao,
  callsign,
  onClick,
  onChange,
  onDone,
  onCancel,
}: AnnotationBoxProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isRunwayBox = label === '12' && Boolean(runways?.length);

  useEffect(() => {
    if (!editing || isRunwayBox) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [editing, isRunwayBox]);

  const anchorRect = editing && isRunwayBox ? boxRef.current?.getBoundingClientRect() ?? null : null;

  return (
    <div
      ref={boxRef}
      className={[
        'anno',
        wide ? 'anno--wide' : '',
        isRunwayBox ? 'anno--runway' : '',
        editing ? 'is-editing' : '',
        value ? 'has-value' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-anno={label}
      title={
        isRunwayBox
          ? value
            ? `Box 12 · DEP RWY ${value} (Click to change)`
            : `Box 12 · Select DEP RWY (${airportIcao || ''})`
          : value
            ? `${label}: ${value}`
            : `Box ${label}`
      }
      onPointerDown={(event) => {
        // Annotation editing must never start a strip drag.
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <span className="anno__label">{label}</span>
      {editing && !isRunwayBox ? (
        <input
          ref={inputRef}
          className="anno__input"
          value={value}
          maxLength={16}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value.replace(/\?/g, '\u2713'))}
          onBlur={onDone}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onDone();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              onCancel();
            }
            if (event.key === 'Tab') {
              event.preventDefault();
              onDone();
            }
          }}
        />
      ) : (
        <span className="anno__value">{value}</span>
      )}
      {anchorRect && runways && (
        <RunwayPicker
          anchorRect={anchorRect}
          icao={airportIcao || ''}
          callsign={callsign || ''}
          runways={runways}
          value={value}
          onSelect={(runway) => onChange(runway)}
          onClose={onDone}
        />
      )}
    </div>
  );
}

interface Props {
  strip: FullStrip;
  selected: boolean;
  editingKey: AnnotationKey | null;
  runways?: readonly string[];
  onSelect: (event: MouseEvent) => void;
  onContext: (event: MouseEvent) => void;
  onPointerDown: (event: PointerEvent) => void;
  onAnnotationClick: (key: AnnotationKey) => void;
  onAnnotationChange: (key: AnnotationKey, value: string) => void;
  onAnnotationDone: () => void;
  onAnnotationCancel: () => void;
}

export function StripCard({
  strip,
  selected,
  editingKey,
  runways,
  onSelect,
  onContext,
  onPointerDown,
  onAnnotationClick,
  onAnnotationChange,
  onAnnotationDone,
  onAnnotationCancel,
}: Props) {
  const { data, annotations } = strip;
  const isDeparture = strip.kind === 'departure';
  const isBlank = strip.kind === 'blank';
  const isLive = !!data.vatsim;
  const filing = data.vatsim?.flight_plan ?? null;
  const showDepartureFields = isDeparture || isLive;

  const renderBox = (key: AnnotationKey, wide = false) => (
    <AnnotationBox
      key={key}
      label={key}
      wide={wide}
      value={annotations[key]}
      editing={editingKey === key}
      runways={key === '12' ? runways : undefined}
      airportIcao={data.facilityId || data.departureAirport}
      callsign={data.callsign}
      onClick={() => onAnnotationClick(key)}
      onChange={(value) => onAnnotationChange(key, value)}
      onDone={onAnnotationDone}
      onCancel={onAnnotationCancel}
    />
  );

  return (
    <article
      className={[
        'strip',
        `strip--${strip.kind}`,
        isLive ? 'strip--live' : '',
        selected ? 'is-selected' : '',
        strip.offset ? 'is-offset' : '',
        strip.offsetLeft ? 'is-offset-left' : '',
        strip.disconnected ? 'is-disconnected' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onSelect}
      onContextMenu={onContext}
      onPointerDown={onPointerDown}
      data-item-id={strip.id}
      title={`${data.callsign || 'Blank strip'} - ${data.kind} strip${isLive ? ' - live VATSIM surface aircraft' : ''}`}
    >
      <div className="strip__body">
        <header className="strip__head">
          <span className="strip__callsign">{isBlank ? 'BLANK' : data.callsign}</span>
          {isLive && <span className="strip__live">LIVE</span>}
          {data.revision > 0 && <span className="strip__rev">R{data.revision}</span>}
          <span className="strip__equip" title={data.equipment}>{isBlank ? '-' : data.equipment || '-'}</span>
        </header>

        {isBlank ? (
          <>
            <div className="strip__blankline" />
            <div className="strip__blankline" />
            <div className="strip__blankline" />
            <div className="strip__blankline" />
          </>
        ) : (
          <>
            <dl className="strip__meta">
              <div>
                <dt>BCN</dt>
                <dd>{data.beacon || '-'}</dd>
              </div>
            </dl>

            {showDepartureFields ? (
              <>
                <dl className="strip__meta">
                  <div>
                    <dt>{isLive ? 'EOBT' : 'PDT'}</dt>
                    <dd>{formatHhmm(data.pdt)}</dd>
                  </div>
                  <div>
                    <dt>REQ</dt>
                    <dd>{data.requestedAlt || '-'}</dd>
                  </div>
                  <div>
                    <dt>DEP</dt>
                    <dd>{data.departureAirport || '-'}</dd>
                  </div>
                </dl>
                <dl className="strip__meta">
                  <div className="strip__meta-grow">
                    <dt>RTE</dt>
                    <dd title={data.route}>{truncateWithStars(data.route || '-', 24)}</dd>
                  </div>
                </dl>
                {isLive && filing && (
                  <dl className="strip__meta strip__filing">
                    <div>
                      <dt>RUL</dt>
                      <dd>{data.flightRules || '-'}</dd>
                    </div>
                    <div>
                      <dt>ALTN</dt>
                      <dd title={filing.alternate}>{filing.alternate || '-'}</dd>
                    </div>
                    <div>
                      <dt>TAS</dt>
                      <dd>{filing.cruise_tas ? `${filing.cruise_tas}KT` : '-'}</dd>
                    </div>
                    <div>
                      <dt>ETE</dt>
                      <dd>{filing.enroute_time ? formatHhmm(filing.enroute_time) : '-'}</dd>
                    </div>
                    <div>
                      <dt>FUEL</dt>
                      <dd>{filing.fuel_time ? formatHhmm(filing.fuel_time) : '-'}</dd>
                    </div>
                  </dl>
                )}
                <dl className="strip__meta strip__meta--tail">
                  <div className="strip__meta-grow">
                    <dt>DEST</dt>
                    <dd>{data.destination || '-'}</dd>
                  </div>
                  {data.remarks && (
                    <div className="strip__meta-grow">
                      <dt>RMK</dt>
                      <dd title={data.remarks}>{truncateWithStars(data.remarks, 13)}</dd>
                    </div>
                  )}
                </dl>
              </>
            ) : (
              <>
                <dl className="strip__meta">
                  <div>
                    <dt>PRV</dt>
                    <dd>{data.previousFix || '-'}</dd>
                  </div>
                  <div>
                    <dt>CDN</dt>
                    <dd>{data.coordinationFix || '-'}</dd>
                  </div>
                </dl>
                <dl className="strip__meta">
                  <div>
                    <dt>ETA</dt>
                    <dd>{formatHhmm(data.eta)}</dd>
                  </div>
                  <div>
                    <dt>RUL</dt>
                    <dd>{data.flightRules || '-'}</dd>
                  </div>
                  <div className="strip__meta-grow">
                    <dt>DEST</dt>
                    <dd>{data.destination || '-'}</dd>
                  </div>
                </dl>
                <dl className="strip__meta strip__meta--tail">
                  <div className="strip__meta-grow">
                    <dt>RMK</dt>
                    <dd>{truncateWithStars(data.remarks || 'NO REMARKS', 20)}</dd>
                  </div>
                </dl>
              </>
            )}
          </>
        )}

        {strip.disconnected && (
          <span className="strip__x" role="img" aria-label="Aircraft disconnected" />
        )}
      </div>

      <div className="strip__notes">
        <div className="anno-row">
          {renderBox('8A', true)}
          {renderBox('8B', true)}
        </div>
        <div className="anno-grid">{NUMPAD_ORDER.map((key) => renderBox(key))}</div>
      </div>
    </article>
  );
}
