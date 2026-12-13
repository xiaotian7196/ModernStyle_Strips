import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import type { AnnotationKey, Bay, EditingTarget, Facility, Item } from '../types';
import { isFullStrip, isHalfStrip, isSeparator } from '../types';
import type { DragState } from '../hooks/useDragController';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';
import { getAirportRunways } from '../lib/vatsim';
import type {
  KmemArrivalCrdaCheck,
  KmemDepartureCheck,
  KmemFlowResolution,
  KmemM03Mode,
  KmemM03WindowStatus,
  SopAirportIcao,
  SopFlowMode,
} from '../lib/kmem';
import { StripCard } from './StripCard';
import { HalfStripCard } from './HalfStripCard';
import { SeparatorRow } from './SeparatorRow';

export interface KmemBoardContext {
  airportIcao: SopAirportIcao;
  flowResolution: KmemFlowResolution;
  flowMode: SopFlowMode;
  m03Window?: KmemM03WindowStatus | null;
  checksByPlanId: ReadonlyMap<string, KmemDepartureCheck>;
  arrivalCrdaByPlanId: ReadonlyMap<string, KmemArrivalCrdaCheck>;
  onFlowModeChange: (mode: SopFlowMode) => void;
  onM03ModeChange?: (mode: KmemM03Mode) => void;
  onReassignAllRunways: () => void;
  onResetAutoRunway: (itemId: string, runway: string) => void;
}

const FLOW_BUTTONS: Record<
  SopAirportIcao,
  readonly { mode: SopFlowMode; label: string; title: string }[]
> = {
  KMEM: [
    { mode: 'auto', label: 'AUTO', title: '自动根据 KMEM ATIS / METAR 风向决定北向或南向运行（静风默认 NORTH）' },
    { mode: 'north', label: 'NORTH (36L·36C)', title: 'SOP 4-1-4.a 北向离场: WEST→36L · EAST→36C' },
    { mode: 'south', label: 'SOUTH (18R·18C)', title: 'SOP 4-1-4.b + MEM Dep Ref 南向离场: WEST→18R · EAST/OLEMS→18C' },
  ],
  KBNA: [
    { mode: 'auto', label: 'AUTO', title: '自动根据 KBNA ATIS / METAR 风向决定北向或南向运行（静风默认 SOUTH）' },
    { mode: 'north', label: 'NORTH (02L·02R)', title: 'SOP 4-1-4.a 北向离场: DRW→02L · DRE→02R' },
    { mode: 'south', label: 'SOUTH (20R·20C)', title: 'SOP 4-1-4.b 南向离场: DRW→20R · DRE→20C' },
  ],
  KFSM: [
    { mode: 'auto', label: 'AUTO', title: '自动根据 KFSM ATIS / METAR 风向决定主跑道 26/08（静风默认 RWY 26）' },
    { mode: 'west', label: 'WEST (26)', title: 'SOP 2-1-4.a: RWY 26 离场走廊 240 / 255 / 270（8NM / ≤5,000 MSL）' },
    { mode: 'east', label: 'EAST (08)', title: 'SOP 2-1-4.a: RWY 08 离场走廊 060 / 075 / 090（8NM / ≤5,000 MSL）' },
    { mode: 'south', label: 'ONLY 20', title: 'SOP 2-1-4.a: 仅 RWY 20 启用，离场走廊 170 / 190 / 210' },
    { mode: 'north', label: 'ONLY 02', title: 'SOP 2-1-4.a: 仅 RWY 02 启用，离场走廊 170 / 190 / 210' },
  ],
};

interface Props {
  bay: Bay;
  facility: Facility;
  selectedId: string | null;
  editing: EditingTarget | null;
  drag: DragState | null;
  live?: boolean;
  kmem?: KmemBoardContext;
  rackRemarks: Record<string, string>;
  onRackRemarkChange: (rackId: string, remark: string) => void;
  networkStatus: VatsimStatus;
  networkUpdatedAt: string | null;
  onRefresh: () => void;
  onSelectItem: (event: MouseEvent, item: Item) => void;
  onSelectItemId: (itemId: string) => void;
  onItemContext: (event: MouseEvent, item: Item) => void;
  onItemPointerDown: (event: PointerEvent, item: Item) => void;
  onRackContext: (event: MouseEvent, rackId: string, index: number) => void;
  onBackgroundClick: () => void;
  onAnnotationClick: (itemId: string, key: AnnotationKey) => void;
  onAnnotationChange: (itemId: string, key: AnnotationKey, value: string) => void;
  onAnnotationStep: (itemId: string, key: AnnotationKey, delta: 1 | -1) => void;
  onHalfChange: (itemId: string, text: string) => void;
  onSeparatorLabelChange: (itemId: string, label: string) => void;
  onEditDone: () => void;
  onEditCancel: () => void;
}

const matchesCrewQuery = (item: Item, needle: string): boolean => {
  if (!needle) return true;
  if (isFullStrip(item)) {
    const { data, annotations } = item;
    if (
      data.callsign.toUpperCase().includes(needle) ||
      data.equipment.toUpperCase().includes(needle) ||
      data.departureAirport.toUpperCase().includes(needle) ||
      data.destination.toUpperCase().includes(needle) ||
      data.beacon.toUpperCase().includes(needle) ||
      data.cid.toUpperCase().includes(needle) ||
      data.route.toUpperCase().includes(needle) ||
      data.remarks.toUpperCase().includes(needle) ||
      (data.vatsim?.name.toUpperCase().includes(needle) ?? false)
    ) {
      return true;
    }
    return Object.values(annotations).some((value) => value.toUpperCase().includes(needle));
  }
  if (isHalfStrip(item)) return item.text.toUpperCase().includes(needle);
  if (isSeparator(item)) return item.label.toUpperCase().includes(needle);
  return false;
};

export function BayBoard({
  bay,
  facility,
  selectedId,
  editing,
  drag,
  live = false,
  kmem,
  rackRemarks,
  onRackRemarkChange,
  networkStatus,
  networkUpdatedAt,
  onRefresh,
  onSelectItem,
  onSelectItemId,
  onItemContext,
  onItemPointerDown,
  onRackContext,
  onBackgroundClick,
  onAnnotationClick,
  onAnnotationChange,
  onAnnotationStep,
  onHalfChange,
  onSeparatorLabelChange,
  onEditDone,
  onEditCancel,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSearchQuery('');
    setAlertsOnly(false);
  }, [facility.id, bay.id]);

  const needle = searchQuery.trim().toUpperCase();

  const total = bay.racks.reduce(
    (sum, rack) => sum + rack.items.filter((item) => item.kind !== 'separator').length,
    0,
  );

  const kmemAlertCount = useMemo(() => {
    if (!kmem) return 0;
    let count = 0;
    for (const rack of bay.racks) {
      for (const item of rack.items) {
        if (!isFullStrip(item)) continue;
        const check = kmem.checksByPlanId.get(item.data.flightPlanId);
        if (check && check.issues.length > 0) count += 1;
      }
    }
    return count;
  }, [bay.racks, kmem]);

  const activeAlertsFilter = Boolean(kmem && alertsOnly);

  const visibleRacks = useMemo(
    () =>
      needle || activeAlertsFilter
        ? bay.racks.map((rack) => ({
            ...rack,
            items: rack.items.filter((item) => {
              if (needle && !matchesCrewQuery(item, needle)) return false;
              if (activeAlertsFilter) {
                if (!isFullStrip(item)) return false;
                const check = kmem?.checksByPlanId.get(item.data.flightPlanId);
                return Boolean(check && check.issues.length > 0);
              }
              return true;
            }),
          }))
        : bay.racks,
    [bay.racks, needle, activeAlertsFilter, kmem],
  );

  const matchCount = useMemo(
    () =>
      visibleRacks.reduce(
        (sum, rack) => sum + rack.items.filter((item) => item.kind !== 'separator').length,
        0,
      ),
    [visibleRacks],
  );

  const airportRunways = useMemo(() => getAirportRunways(facility.id), [facility.id]);

  const rackNumber = Math.max(1, facility.bays.filter((candidate) => !candidate.external).indexOf(bay) + 1);

  const renderItem = (item: Item): ReactNode => {
    if (isFullStrip(item)) {
      const kmemCheck = kmem?.checksByPlanId.get(item.data.flightPlanId);
      const kmemArrivalCrda = kmem?.arrivalCrdaByPlanId.get(item.data.flightPlanId);
      return (
        <StripCard
          key={item.id}
          strip={item}
          selected={selectedId === item.id}
          editingKey={editing?.itemId === item.id ? editing.key : null}
          runways={airportRunways}
          kmemCheck={kmemCheck}
          kmemArrivalCrda={kmemArrivalCrda}
          onResetAutoRunway={
            kmem && kmemCheck?.assignedRunway
              ? () => kmem.onResetAutoRunway(item.id, kmemCheck.assignedRunway!)
              : undefined
          }
          onSelect={(event) => onSelectItem(event, item)}
          onContext={(event) => onItemContext(event, item)}
          onPointerDown={(event) => onItemPointerDown(event, item)}
          onAnnotationClick={(key) => onAnnotationClick(item.id, key)}
          onAnnotationChange={(key, value) => onAnnotationChange(item.id, key, value)}
          onAnnotationStep={(key, delta) => onAnnotationStep(item.id, key, delta)}
          onAnnotationDone={onEditDone}
          onAnnotationCancel={onEditCancel}
        />
      );
    }

    if (isHalfStrip(item)) {
      return (
        <HalfStripCard
          key={item.id}
          item={item}
          selected={selectedId === item.id}
          editing={editing?.itemId === item.id && editing.field === 'half'}
          onSelect={(event) => onSelectItem(event, item)}
          onContext={(event) => onItemContext(event, item)}
          onPointerDown={(event) => onItemPointerDown(event, item)}
          onChange={(text) => onHalfChange(item.id, text)}
          onDone={onEditDone}
          onCancel={onEditCancel}
        />
      );
    }

    if (isSeparator(item)) {
      return (
        <SeparatorRow
          key={item.id}
          item={item}
          selected={selectedId === item.id}
          editing={editing?.itemId === item.id && editing.field === 'separator'}
          onSelect={(event) => onSelectItem(event, item)}
          onContext={(event) => onItemContext(event, item)}
          onPointerDown={(event) => onItemPointerDown(event, item)}
          onChange={(label) => onSeparatorLabelChange(item.id, label)}
          onDone={onEditDone}
          onCancel={onEditCancel}
        />
      );
    }

    return null;
  };

  return (
    <section className={['bay', kmem ? 'bay--kmem' : ''].filter(Boolean).join(' ')}>
      <div className="bay__top">
      <header className="bay__head">
        <div className="bay__head-main">
          <span className="bay__index">BAY {String(rackNumber).padStart(2, '0')}</span>
          <h1 className="bay__title">{bay.name}</h1>
        </div>
        <form
          className="bay__search"
          onSubmit={(event) => {
            event.preventDefault();
            const firstMatch = visibleRacks.flatMap((rack) => rack.items).find((item) => item.kind !== 'separator');
            if (!firstMatch) return;
            onSelectItemId(firstMatch.id);
            const node = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(firstMatch.id)}"]`);
            node?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
          }}
        >
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value.toUpperCase())}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                if (searchQuery) setSearchQuery('');
                else searchInputRef.current?.blur();
              }
            }}
            placeholder="SEARCH CREW / CALLSIGN / DEST"
            aria-label="Search aircraft in bay"
            spellCheck={false}
          />
          {needle && (
            <>
              <span className="bay__search-count">
                {matchCount}/{total}
              </span>
              <button
                type="button"
                className="bay__search-clear"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                ✕
              </button>
            </>
          )}
        </form>
        <div className="bay__meta">
          <span>
            <b>{bay.racks.length}</b> RACKS
          </span>
          <span>
            <b>{needle ? `${matchCount}/${total}` : total}</b> STRIPS
          </span>
          <span>
            <b>{facility.id}</b> {facility.type}
          </span>
          {live && (
            <span className={`bay__meta-tag bay__meta-tag--live network-state--${networkStatus}`}>
              VATSIM {networkStatus.toUpperCase()}
            </span>
          )}
          {live && networkUpdatedAt && (
            <span>FEED {new Date(networkUpdatedAt).toLocaleTimeString('en-GB', { hour12: false })}Z</span>
          )}
          {facility.cwt && <span className="bay__meta-tag">CWT</span>}
          {facility.printers === 'dual' && <span className="bay__meta-tag">2 PRINTERS</span>}
        </div>
      </header>

      {kmem && (
        <div className="kmem-bar" role="region" aria-label={`${kmem.airportIcao} SOP departure controls`}>
          <div className="kmem-bar__group">
            <span className="kmem-bar__label">{kmem.airportIcao} SOP FLOW</span>
            <div className="kmem-bar__seg" role="group" aria-label={`${kmem.airportIcao} active runway flow`}>
              {FLOW_BUTTONS[kmem.airportIcao].map((button) => (
                <button
                  key={button.mode}
                  type="button"
                  className={kmem.flowMode === button.mode ? 'is-active' : ''}
                  onClick={() => kmem.onFlowModeChange(button.mode)}
                  title={button.title}
                >
                  {button.label}
                </button>
              ))}
            </div>
            <span className="kmem-bar__reason">
              {kmem.flowResolution.reason} · DEP {kmem.flowResolution.departingRunways.join('/')}
            </span>
          </div>

          <div className="kmem-bar__group kmem-bar__group--right">
            {kmem.m03Window && kmem.onM03ModeChange && (
              <button
                type="button"
                className={[
                  'kmem-bar__pill',
                  kmem.m03Window.nightSidsOpen ? 'is-open' : 'is-restricted',
                ].join(' ')}
                onClick={() => {
                  const next: KmemM03Mode =
                    kmem.m03Window!.mode === 'auto'
                      ? 'open'
                      : kmem.m03Window!.mode === 'open'
                        ? 'closed'
                        : 'auto';
                  kmem.onM03ModeChange!(next);
                }}
                title="SOP 2-1-3.b：夜间 0200-0600 孟菲斯当地时间开放 14 条限制离场程序无需 M03 协调。点击可切换 AUTO / M03 OPEN / M03 REQ"
              >
                MEM {kmem.m03Window.localTime} LCL ·{' '}
                {kmem.m03Window.mode === 'auto'
                  ? kmem.m03Window.nightSidsOpen
                    ? '0200-0600 OPEN'
                    : 'M03 REQ'
                  : kmem.m03Window.mode === 'open'
                    ? 'M03 APPROVED'
                    : 'M03 LOCKED'}
              </button>
            )}

            <button
              type="button"
              className={[
                'kmem-bar__pill',
                kmemAlertCount > 0 ? 'is-alert' : 'is-clear',
                activeAlertsFilter ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              disabled={kmemAlertCount === 0 && !activeAlertsFilter}
              onClick={() => setAlertsOnly((current) => !current)}
              title={`筛选存在 ${kmem.airportIcao} SOP 航路离场提醒的机组`}
            >
              {kmemAlertCount > 0 ? `${kmemAlertCount} RTE ALERTS` : 'ROUTES OK'}
            </button>

            <button
              type="button"
              className="kmem-bar__action"
              onClick={kmem.onReassignAllRunways}
              title={`按当前 ${kmem.airportIcao} SOP 流向与飞行计划重新分配全部离场跑道（重置手动修改）`}
            >
              RE-ASSIGN RWY
            </button>
          </div>
        </div>
      )}
      </div>

      <div className="bay__scroll" data-bay-scroll onClick={onBackgroundClick}>
        {live && total === 0 ? (
          <div className="bay__live-empty">
            <span className="bay__live-empty-code">{facility.id}</span>
            <h2>NO GROUND AIRCRAFT</h2>
            <p>
              {networkStatus === 'loading'
                ? 'Waiting for the official VATSIM network feed…'
                : networkStatus === 'error'
                  ? 'VATSIM data is unavailable. Existing strips remain unchanged until the feed returns.'
                  : `No VATSIM aircraft currently meet the surface filter at ${facility.id}.`}
            </p>
            <button type="button" className="button button--secondary" onClick={onRefresh}>
              REFRESH VATSIM
            </button>
          </div>
        ) : (needle || activeAlertsFilter) && matchCount === 0 ? (
          <div className="bay__live-empty">
            <span className="bay__live-empty-code">{facility.id}</span>
            <h2>NO MATCHING CREW</h2>
            <p>
              {activeAlertsFilter && !needle
                ? `No strips currently have ${kmem?.airportIcao ?? 'SOP'} route alerts.`
                : `No strips in ${bay.name.toUpperCase()} match “${needle}”.`}
            </p>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => {
                setSearchQuery('');
                setAlertsOnly(false);
              }}
            >
              CLEAR SEARCH
            </button>
          </div>
        ) : (
        <div className="racks">
          {visibleRacks.map((rack, rackIndex) => {
            const dropTarget = drag?.target;
            const isDropHere = dropTarget?.type === 'rack' && dropTarget.rackId === rack.id;
            const nodes: ReactNode[] = [];

            rack.items.forEach((item, itemIndex) => {
              if (isDropHere && dropTarget.index === itemIndex) {
                nodes.push(<div className="drop-line" key={`line-${rack.id}-${itemIndex}`} />);
              }
              nodes.push(renderItem(item));
            });
            if (isDropHere && dropTarget.index >= rack.items.length) {
              nodes.push(<div className="drop-line" key={`line-${rack.id}-end`} />);
            }

            const remark = rackRemarks[rack.id] ?? '';

            return (
              <section className="rack" key={rack.id}>
                <header className="rack__head">
                  <span className="rack__num">RACK {rackIndex + 1}</span>
                  <input
                    type="text"
                    className={['rack__remark', remark.trim() ? 'has-value' : ''].filter(Boolean).join(' ')}
                    value={remark}
                    maxLength={40}
                    placeholder="+ REMARK"
                    aria-label={`Remark for rack ${rackIndex + 1}`}
                    title={remark || `Custom remark for RACK ${rackIndex + 1}`}
                    spellCheck={false}
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                    onChange={(event) => onRackRemarkChange(rack.id, event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.blur();
                      }
                    }}
                  />
                  <span className="rack__count">{rack.items.length}</span>
                </header>
                <div
                  className="rack__items"
                  data-drop="rack"
                  data-bay-id={bay.id}
                  data-rack-id={rack.id}
                  onContextMenu={(event) => onRackContext(event, rack.id, rack.items.length)}
                >
                  {nodes}
                  {rack.items.length === 0 && (
                    <div className="rack__empty">
                      <span>{needle ? 'NO MATCH' : live ? 'WAITING FOR TRAFFIC' : 'EMPTY RACK'}</span>
                      <small>{needle ? `FILTER: ${needle}` : live ? 'VATSIM SURFACE FEED' : 'RIGHT-CLICK TO ADD'}</small>
                    </div>
                  )}
                  {!live && (
                    <button
                      type="button"
                      className="rack__add"
                      aria-label={`Add to rack ${rackIndex + 1}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRackContext(event, rack.id, rack.items.length);
                      }}
                    >
                      <span>+</span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
}
