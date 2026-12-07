import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { AnnotationKey, FullStrip } from '../types';
import { NUMPAD_ORDER } from '../types';
import { formatHhmm, truncateWithStars } from '../lib/format';
import { isRunwayCompliantWithKmem } from '../lib/kmem';
import type { KmemArrivalCrdaCheck, KmemDepartureCheck } from '../lib/kmem';
import { RunwayPicker } from './RunwayPicker';
import { KmemRouteAlert } from './KmemRouteAlert';

interface AnnotationBoxProps {
  label: AnnotationKey;
  value: string;
  wide?: boolean;
  editing: boolean;
  runways?: readonly string[];
  airportIcao?: string;
  callsign?: string;
  kmemCheck?: KmemDepartureCheck;
  kmemArrivalCrda?: KmemArrivalCrdaCheck;
  runwayManual?: boolean;
  onResetAutoRunway?: () => void;
  onClick: () => void;
  onChange: (value: string) => void;
  onStep?: (delta: 1 | -1) => void;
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
  kmemCheck,
  kmemArrivalCrda,
  runwayManual,
  onResetAutoRunway,
  onClick,
  onChange,
  onStep,
  onDone,
  onCancel,
}: AnnotationBoxProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlurRef = useRef(false);
  const isRunwayBox = label === '12' && Boolean(runways?.length);
  const crdaRwy27Violation = Boolean(
    isRunwayBox &&
      kmemArrivalCrda?.applicable &&
      !kmemArrivalCrda.authorizedRwy27 &&
      value.trim().toUpperCase().split('/')[0] === '27',
  );
  const runwayMismatch =
    isRunwayBox &&
    Boolean(value) &&
    (!isRunwayCompliantWithKmem(value, kmemCheck) || crdaRwy27Violation);
  const runwayIsAuto = isRunwayBox && Boolean(value) && Boolean(kmemCheck?.applicable && kmemCheck.assignedRunway) && !runwayManual;

  useEffect(() => {
    skipBlurRef.current = false;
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
        runwayIsAuto ? 'anno--rwy-auto' : '',
        runwayMismatch ? 'anno--rwy-mismatch' : '',
        editing ? 'is-editing' : '',
        value ? 'has-value' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-anno={label}
      title={
        isRunwayBox
          ? crdaRwy27Violation
            ? `Box 12 · RWY 27 (${kmemArrivalCrda?.reason ?? 'CRDA 限制'})`
            : runwayMismatch && kmemCheck?.assignedRunway
              ? `Box 12 · DEP RWY ${value} (与 KMEM SOP ${kmemCheck.flow.toUpperCase()} 流向推荐 ${kmemCheck.assignedRunway} / ${kmemCheck.eligibleRunways.join('/')} 不符，点击修改)`
              : value
                ? `Box 12 · DEP RWY ${value}${runwayIsAuto ? ` (KMEM SOP 自动分配 · ${kmemCheck?.side ?? ''}${kmemCheck?.gateGroup ? `/${kmemCheck.gateGroup}` : ''})` : ''} (Click to change)`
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
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false;
              return;
            }
            onDone();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              skipBlurRef.current = true;
              onDone();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              skipBlurRef.current = true;
              onCancel();
            }
            if (event.key === 'Tab') {
              event.preventDefault();
              event.stopPropagation();
              skipBlurRef.current = true;
              if (onStep) onStep(event.shiftKey ? -1 : 1);
              else onDone();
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
          kmemCheck={kmemCheck}
          kmemArrivalCrda={kmemArrivalCrda}
          runwayManual={runwayManual}
          onSelect={(runway) => onChange(runway)}
          onStep={onStep}
          onResetAuto={onResetAutoRunway}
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
  kmemCheck?: KmemDepartureCheck;
  kmemArrivalCrda?: KmemArrivalCrdaCheck;
  onResetAutoRunway?: () => void;
  onSelect: (event: MouseEvent) => void;
  onContext: (event: MouseEvent) => void;
  onPointerDown: (event: PointerEvent) => void;
  onAnnotationClick: (key: AnnotationKey) => void;
  onAnnotationChange: (key: AnnotationKey, value: string) => void;
  onAnnotationStep?: (key: AnnotationKey, delta: 1 | -1) => void;
  onAnnotationDone: () => void;
  onAnnotationCancel: () => void;
}

export function StripCard({
  strip,
  selected,
  editingKey,
  runways,
  kmemCheck,
  kmemArrivalCrda,
  onResetAutoRunway,
  onSelect,
  onContext,
  onPointerDown,
  onAnnotationClick,
  onAnnotationChange,
  onAnnotationStep,
  onAnnotationDone,
  onAnnotationCancel,
}: Props) {
  const { data, annotations } = strip;
  const isDeparture = strip.kind === 'departure';
  const isBlank = strip.kind === 'blank';
  const isLive = !!data.vatsim;
  const filing = data.vatsim?.flight_plan ?? null;
  const showDepartureFields = isDeparture || isLive;
  const hasRouteAlert = Boolean(kmemCheck?.applicable && kmemCheck.issues.length > 0);
  const showKmemBadge = Boolean(kmemCheck?.applicable && kmemCheck.hasFlightPlan);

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
      kmemCheck={key === '12' ? kmemCheck : undefined}
      kmemArrivalCrda={key === '12' ? kmemArrivalCrda : undefined}
      runwayManual={key === '12' ? strip.runwayManual : undefined}
      onResetAutoRunway={key === '12' ? onResetAutoRunway : undefined}
      onClick={() => onAnnotationClick(key)}
      onChange={(value) => onAnnotationChange(key, value)}
      onStep={onAnnotationStep ? (delta) => onAnnotationStep(key, delta) : undefined}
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
                <dl className="strip__meta strip__meta--route">
                  <div className="strip__meta-grow">
                    <dt>RTE</dt>
                    <dd title={data.route}>
                      {truncateWithStars(data.route || '-', hasRouteAlert ? 14 : showKmemBadge ? 21 : 24)}
                    </dd>
                  </div>
                  {showKmemBadge && kmemCheck && (
                    <KmemRouteAlert
                      check={kmemCheck}
                      callsign={data.callsign}
                      route={data.route}
                      activeRunway={annotations['12']}
                    />
                  )}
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
