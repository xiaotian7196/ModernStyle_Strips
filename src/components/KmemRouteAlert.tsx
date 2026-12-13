import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getKmemLocalSector, resolveKmemHeading } from '../lib/kmem';
import { getKbnaLocalSector, resolveKbnaHeading } from '../lib/kbna';
import { getKfsmLocalSector, resolveKfsmHeading } from '../lib/kfsm';
import type { KmemDepartureCheck } from '../lib/kmem';

interface Props {
  check: KmemDepartureCheck;
  callsign: string;
  route: string;
  activeRunway?: string;
}

export function KmemRouteAlert({ check, callsign, route, activeRunway }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = buttonRef.current?.getBoundingClientRect();
    const element = popRef.current;
    if (!anchor || !element) return;
    const rect = element.getBoundingClientRect();

    let left = anchor.right - rect.width;
    left = Math.min(left, window.innerWidth - rect.width - 12);
    left = Math.max(8, left);

    let top = anchor.bottom + 6;
    if (top + rect.height > window.innerHeight - 12) {
      top = Math.max(8, anchor.top - rect.height - 6);
    }
    setPosition({ left, top });
  }, [open, check.issues.length]);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (popRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && popRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    // Defer scroll listener by one frame so focus-induced rack scroll on click doesn't close the popover.
    let scrollArmed = false;
    const rafId = window.requestAnimationFrame(() => {
      scrollArmed = true;
      window.addEventListener('scroll', onScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      if (scrollArmed) window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  if (!check.applicable || !check.hasFlightPlan) return null;

  const airport = check.airportIcao ?? 'KMEM';
  const isKbna = airport === 'KBNA';
  const isKfsm = airport === 'KFSM';
  const hasIssues = check.issues.length > 0 && Boolean(check.primaryBadge);
  const extraCount = Math.max(0, check.issues.length - 1);
  const severity = check.highestSeverity ?? 'warn';
  const effectiveRunway = activeRunway?.trim() || check.assignedRunway;
  const kbnaResolved = isKbna ? resolveKbnaHeading(check, effectiveRunway) : null;
  const kfsmResolved = isKfsm ? resolveKfsmHeading(check, effectiveRunway) : null;
  const kmemResolved = !isKbna && !isKfsm ? resolveKmemHeading(check, effectiveRunway) : null;
  const resolvedHeading = isKbna
    ? kbnaResolved?.heading ?? null
    : isKfsm
      ? kfsmResolved?.heading ?? null
      : kmemResolved?.heading ?? null;
  const rnavInitialFix = isKbna
    ? kbnaResolved?.rnavInitialFix ?? null
    : !isKfsm
      ? kmemResolved?.rnavInitialFix ?? null
      : null;
  const localSector =
    (isKbna
      ? getKbnaLocalSector(effectiveRunway)
      : isKfsm
        ? getKfsmLocalSector(effectiveRunway)
        : getKmemLocalSector(effectiveRunway)) ?? check.localSector;

  const headingDisplay = !resolvedHeading
    ? '—'
    : isKbna
      ? rnavInitialFix
        ? `RNAV to ${rnavInitialFix} (DTA ${resolvedHeading})`
        : check.headingMode === 'rnav'
          ? `DTA ${resolvedHeading}`
          : resolvedHeading
      : isKfsm
        ? resolvedHeading
        : rnavInitialFix
          ? `RNAV to ${rnavInitialFix} (DCA ${resolvedHeading})`
          : resolvedHeading === 'RWY HDG'
            ? 'RWY HDG'
            : check.headingMode === 'rnav'
              ? `RNAV (DCA ${resolvedHeading})`
              : resolvedHeading;

  const proceduralNote = isKfsm
    ? kfsmResolved?.note ?? check.proceduralNote ?? null
    : isKbna
      ? kbnaResolved?.note ??
        (check.proceduralNote &&
        (!check.proceduralNote.startsWith('345 HDG') || resolvedHeading === '345')
          ? check.proceduralNote
          : null)
      : kmemResolved?.note ?? check.proceduralNote ?? null;

  const kfsmFlowLabel =
    check.flow === 'west'
      ? 'WEST (26)'
      : check.flow === 'east'
        ? 'EAST (08)'
        : check.flow === 'south'
          ? 'ONLY 20'
          : 'ONLY 02';

  const altSummary =
    check.procedureKind === 'vfr'
      ? `PAT ${check.patternAltitudeFt.toLocaleString()} FT`
      : check.initialAltitudeLabel ?? `${check.initialAltitudeFt.toLocaleString()} FT`;

  const summaryTooltip = hasIssues
    ? check.issues.map((issue) => `[${issue.sopRef}] ${issue.title}: ${issue.detail}`).join('\n')
    : `${airport} SOP OK · RWY ${check.assignedRunway ?? '—'} · ${headingDisplay} · ${altSummary}`;

  const handleCopyClearance = () => {
    if (!check.clearanceText) return;
    navigator.clipboard?.writeText(check.clearanceText).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      {hasIssues ? (
        <button
          ref={buttonRef}
          type="button"
          className={`route-alert route-alert--${severity}${open ? ' is-open' : ''}`}
          title={`${summaryTooltip}\n\n点击查看 ${airport} SOP 离场详情`}
          aria-label={`${airport} route alert for ${callsign}: ${check.primaryBadge}`}
          aria-expanded={open}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setOpen((current) => !current);
          }}
        >
          <span className="route-alert__icon" aria-hidden="true">!</span>
          <span className="route-alert__code">{check.primaryBadge}</span>
          {extraCount > 0 && <span className="route-alert__more">+{extraCount}</span>}
        </button>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          className={`route-ok${open ? ' is-open' : ''}`}
          title={`${summaryTooltip}\n\n点击查看 ${airport} SOP 放行参考与话术`}
          aria-label={`${airport} route check OK for ${callsign}`}
          aria-expanded={open}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setOpen((current) => !current);
          }}
        >
          ✓
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={popRef}
            className={`kmem-popover${hasIssues ? '' : ' kmem-popover--ok'}`}
            style={{ left: position.left, top: position.top }}
            role="dialog"
            aria-label={`${airport} SOP route check for ${callsign}`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="kmem-popover__head">
              <div>
                <span className="kmem-popover__eyebrow">
                  {hasIssues ? `${airport} SOP ROUTE CHECK` : `${airport} SOP CLEARANCE · OK`}
                </span>
                <strong>{callsign}</strong>
              </div>
              <button
                type="button"
                className="kmem-popover__close"
                onClick={() => setOpen(false)}
                aria-label="Close route check"
              >
                ✕
              </button>
            </header>

            <div className="kmem-popover__route">
              <span>FILED ROUTE</span>
              <code>{route || '—'}</code>
            </div>

            {hasIssues && (
              <ul className="kmem-popover__issues">
                {check.issues.map((issue) => (
                  <li key={issue.code} className={`kmem-issue kmem-issue--${issue.severity}`}>
                    <div className="kmem-issue__top">
                      <span className="kmem-issue__badge">{issue.code}</span>
                      <span className="kmem-issue__ref">{issue.sopRef}</span>
                    </div>
                    <strong>{issue.title}</strong>
                    <p>{issue.detail}</p>
                  </li>
                ))}
              </ul>
            )}

            {check.clearanceText && (
              <div className="kmem-popover__clearance">
                <div className="kmem-popover__clearance-head">
                  <span>CLEARANCE / PDC REF ({check.pdcRef ?? '2-1-4 vTDLS'})</span>
                  <button type="button" onClick={handleCopyClearance}>
                    {copied ? 'COPIED' : 'COPY'}
                  </button>
                </div>
                <p>{check.clearanceText}</p>
              </div>
            )}

            <dl className="kmem-popover__sop">
              <div>
                <dt>SOP RWY / LC</dt>
                <dd>
                  {check.assignedRunway ?? '—'}
                  {check.eligibleRunways.length > 1 && (
                    <small> ({check.eligibleRunways.join('/')})</small>
                  )}
                  {localSector && <small> · {localSector.id} {localSector.frequency}</small>}
                </dd>
              </div>
              <div>
                <dt>{isKbna || isKfsm ? 'FLOW / TRACON' : 'FLOW / GATE'}</dt>
                <dd>
                  {isKbna || isKfsm ? (
                    <>
                      {isKfsm ? kfsmFlowLabel : check.flow.toUpperCase()}
                      {check.gateGroup ? ` · ${check.gateGroup}` : check.side ? ` · ${check.side}` : ''}
                      {check.departureRadar && <small> ({check.departureRadar})</small>}
                    </>
                  ) : (
                    <>
                      {check.flow.toUpperCase()}
                      {check.side ? ` · ${check.side}` : ''}
                      {check.gateGroup ? ` (${check.gateGroup})` : ''}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>{isKbna ? 'RNAV / DTA HDG' : isKfsm ? 'CORRIDOR HDG' : 'RNAV / DCA HDG'}</dt>
                <dd>
                  {headingDisplay}
                  {proceduralNote && <small> · {proceduralNote}</small>}
                </dd>
              </div>
              <div>
                <dt>{check.procedureKind === 'vfr' ? 'VFR / PATTERN' : 'INIT ALT'}</dt>
                <dd>
                  {check.procedureKind === 'vfr' ? (
                    <>
                      PAT {check.patternAltitudeFt.toLocaleString()} FT{' '}
                      <small>({check.isTurbojet ? 'JET' : 'PROP'} · {check.airspaceNote ?? 'LC SFC–2000'})</small>
                    </>
                  ) : check.initialAltitudeLabel ? (
                    <>
                      {check.initialAltitudeLabel}{' '}
                      <small>({check.isTurbojet ? 'JET' : `PROP · PAT ${check.patternAltitudeFt.toLocaleString()}`})</small>
                    </>
                  ) : (
                    <>
                      {check.initialAltitudeFt.toLocaleString()} FT{' '}
                      <small>
                        ({check.isTurbojet ? 'JET' : `PROP · PAT ${check.patternAltitudeFt.toLocaleString()}`})
                      </small>
                    </>
                  )}
                </dd>
              </div>
              {check.loaNote && (
                <div className="kmem-popover__sop-wide">
                  <dt>EXTERNAL LOA</dt>
                  <dd>{check.loaNote}</dd>
                </div>
              )}
            </dl>
          </div>,
          document.body,
        )}
    </>
  );
}
