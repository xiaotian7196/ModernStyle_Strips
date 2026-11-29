import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import type { AnnotationKey, Bay, EditingTarget, Facility, Item } from '../types';
import { isFullStrip, isHalfStrip, isSeparator } from '../types';
import type { DragState } from '../hooks/useDragController';
import type { VatsimStatus } from '../hooks/useVatsimNetwork';
import { getAirportRunways } from '../lib/vatsim';
import { StripCard } from './StripCard';
import { HalfStripCard } from './HalfStripCard';
import { SeparatorRow } from './SeparatorRow';

interface Props {
  bay: Bay;
  facility: Facility;
  selectedId: string | null;
  editing: EditingTarget | null;
  drag: DragState | null;
  live?: boolean;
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
  onHalfChange,
  onSeparatorLabelChange,
  onEditDone,
  onEditCancel,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSearchQuery('');
  }, [facility.id, bay.id]);

  const needle = searchQuery.trim().toUpperCase();

  const total = bay.racks.reduce(
    (sum, rack) => sum + rack.items.filter((item) => item.kind !== 'separator').length,
    0,
  );

  const visibleRacks = useMemo(
    () =>
      needle
        ? bay.racks.map((rack) => ({
            ...rack,
            items: rack.items.filter((item) => matchesCrewQuery(item, needle)),
          }))
        : bay.racks,
    [bay.racks, needle],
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
      return (
        <StripCard
          key={item.id}
          strip={item}
          selected={selectedId === item.id}
          editingKey={editing?.itemId === item.id ? editing.key : null}
          runways={airportRunways}
          onSelect={(event) => onSelectItem(event, item)}
          onContext={(event) => onItemContext(event, item)}
          onPointerDown={(event) => onItemPointerDown(event, item)}
          onAnnotationClick={(key) => onAnnotationClick(item.id, key)}
          onAnnotationChange={(key, value) => onAnnotationChange(item.id, key, value)}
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
    <section className="bay">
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
        ) : needle && matchCount === 0 ? (
          <div className="bay__live-empty">
            <span className="bay__live-empty-code">{facility.id}</span>
            <h2>NO MATCHING CREW</h2>
            <p>No strips in {bay.name.toUpperCase()} match &ldquo;{needle}&rdquo;.</p>
            <button type="button" className="button button--secondary" onClick={() => setSearchQuery('')}>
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

            return (
              <section className="rack" key={rack.id}>
                <header className="rack__head">
                  <span className="rack__num">RACK {rackIndex + 1}</span>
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
