import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getKmemLocalSector, resolveKmemHeading } from '../lib/kmem';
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
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  if (!check.applicable || !check.hasFlightPlan) return null;

  const hasIssues = check.issues.length > 0 && Boolean(check.primaryBadge);
  const extraCount = Math.max(0, check.issues.length - 1);
  const severity = check.highestSeverity ?? 'warn';
  const effectiveRunway = activeRunway?.trim() || check.assignedRunway;
  const resolvedHeading = resolveKmemHeading(check, effectiveRunway);
  const localSector = getKmemLocalSector(effectiveRunway) ?? check.localSector;
  const headingDisplay = !resolvedHeading
    ? '—'
    : check.headingMode === 'rnav'
      ? `RNAV (DCA ${resolvedHeading})`
      : resolvedHeading;

  const summaryTooltip = hasIssues
    ? check.issues.map((issue) => `[${issue.sopRef}] ${issue.title}: ${issue.detail}`).join('\n')
    : `KMEM SOP OK · RWY ${check.assignedRunway ?? '—'} · ${headingDisplay} · ${check.procedureKind === 'vfr' ? `PAT ${check.patternAltitudeFt} FT` : `${check.initialAltitudeFt.toLocaleString()} FT`}`;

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
          title={`${summaryTooltip}\n\n点击查看 KMEM SOP 离场详情`}
          aria-label={`KMEM route alert for ${callsign}: ${check.primaryBadge}`}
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
          title={`${summaryTooltip}\n\n点击查看 KMEM SOP 放行参考与话术`}
          aria-label={`KMEM route check OK for ${callsign}`}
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
            aria-label={`KMEM SOP route check for ${callsign}`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="kmem-popover__head">
              <div>
                <span className="kmem-popover__eyebrow">
                  {hasIssues ? 'KMEM SOP ROUTE CHECK' : 'KMEM SOP CLEARANCE · OK'}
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
                  <span>CLEARANCE / PDC REF (2-1-4 vTDLS)</span>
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
                <dt>FLOW / GATE</dt>
                <dd>
                  {check.flow.toUpperCase()}
                  {check.side ? ` · ${check.side}` : ''}
                  {check.gateGroup ? ` (${check.gateGroup})` : ''}
                </dd>
              </div>
              <div>
                <dt>INIT HDG</dt>
                <dd>{headingDisplay}</dd>
              </div>
              <div>
                <dt>{check.procedureKind === 'vfr' ? 'VFR / PATTERN' : 'INIT ALT'}</dt>
                <dd>
                  {check.procedureKind === 'vfr' ? (
                    <>
                      PAT {check.patternAltitudeFt.toLocaleString()} FT{' '}
                      <small>({check.isTurbojet ? 'JET' : 'PROP'} · LC SFC–2000)</small>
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
            </dl>
          </div>,
          document.body,
        )}
    </>
  );
}
