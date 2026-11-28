import { useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Facility, PrinterEntry } from '../types';
import { StripCard } from './StripCard';

interface Props {
  facility: Facility;
  entries: PrinterEntry[];
  queue: 'all' | 'departure' | 'arrival';
  index: number;
  viewBayName: string;
  onQueue: (queue: 'all' | 'departure' | 'arrival') => void;
  onIndex: (index: number) => void;
  onPlace: (entryId: string) => void;
  onDelete: (entryId: string) => void;
  onRequest: (callsign: string) => void;
  onPointerDownEntry: (event: ReactPointerEvent, entry: PrinterEntry) => void;
  onClose: () => void;
}

export function PrinterPanel({
  facility,
  entries,
  queue,
  index,
  viewBayName,
  onQueue,
  onIndex,
  onPlace,
  onDelete,
  onRequest,
  onPointerDownEntry,
  onClose,
}: Props) {
  const [callsign, setCallsign] = useState('');
  const safeIndex = entries.length ? Math.min(index, entries.length - 1) : 0;
  const current = entries[safeIndex];

  return (
    <aside className="panel panel--printer" aria-label="Flight strip printer">
      <header className="panel__head">
        <div>
          <span className="panel__eyebrow">FLIGHT STRIP PRINTER</span>
          <h2 className="panel__title">
            {facility.id} <span>· {entries.length} IN QUEUE</span>
          </h2>
        </div>
        <button type="button" className="panel__close" onClick={onClose} aria-label="Close printer">
          ✕
        </button>
      </header>

      {facility.printers === 'dual' && (
        <div className="tabs">
          <button
            type="button"
            className={queue === 'departure' ? 'is-active' : ''}
            onClick={() => {
              onQueue('departure');
              onIndex(0);
            }}
          >
            DEPARTURES
          </button>
          <button
            type="button"
            className={queue === 'arrival' ? 'is-active' : ''}
            onClick={() => {
              onQueue('arrival');
              onIndex(0);
            }}
          >
            ARRIVALS
          </button>
        </div>
      )}

      <div className="printer-stage">
        {current ? (
          <>
            <div className="printer-counter">
              <button
                type="button"
                className="printer-counter__arrow"
                onClick={() => onIndex(Math.max(0, safeIndex - 1))}
                disabled={safeIndex === 0}
                aria-label="Previous strip"
              >
                ←
              </button>
              <span>
                {safeIndex + 1} <em>/</em> {entries.length}
              </span>
              <button
                type="button"
                className="printer-counter__arrow"
                onClick={() => onIndex(Math.min(entries.length - 1, safeIndex + 1))}
                disabled={safeIndex === entries.length - 1}
                aria-label="Next strip"
              >
                →
              </button>
            </div>
            <div
              className="printer-strip"
              onPointerDown={(event) => onPointerDownEntry(event, current)}
              title="Drag into a bay, or press Enter"
            >
              <StripCard
                strip={current.strip}
                selected={false}
                editingKey={null}
                onSelect={() => undefined}
                onContext={(event) => event.preventDefault()}
                onPointerDown={() => undefined}
                onAnnotationClick={() => undefined}
                onAnnotationChange={() => undefined}
                onAnnotationDone={() => undefined}
                onAnnotationCancel={() => undefined}
              />
            </div>
            <div className="printer-actions">
              <button type="button" className="button button--primary" onClick={() => onPlace(current.id)}>
                MOVE TO {viewBayName.toUpperCase()}
                <kbd>ENTER</kbd>
              </button>
              <button type="button" className="button button--danger" onClick={() => onDelete(current.id)}>
                DELETE
                <kbd>DEL</kbd>
              </button>
            </div>
          </>
        ) : (
          <div className="printer-empty">
            <span className="printer-empty__title">PRINTER EMPTY</span>
            <p>Reprint a live VATSIM surface strip by callsign, or use Print another copy from its context menu.</p>
          </div>
        )}
      </div>

      <div className="printer-request">
        <label htmlFor="request-strip">REQUEST STRIP</label>
        <div className="printer-request__row">
          <input
            id="request-strip"
            value={callsign}
            placeholder="CALLSIGN"
            spellCheck={false}
            onChange={(event) => setCallsign(event.target.value.toUpperCase())}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && callsign.trim()) {
                onRequest(callsign.trim());
                setCallsign('');
              }
            }}
          />
          <button
            type="button"
            className="button button--ghost"
            disabled={!callsign.trim()}
            onClick={() => {
              onRequest(callsign.trim());
              setCallsign('');
            }}
          >
            PRINT
          </button>
        </div>
      </div>

      <div className="printer-queue">
        <div className="printer-queue__head">
          <span>STACK</span>
          <span>NEWEST FIRST</span>
        </div>
        <ul>
          {entries.map((entry, position) => (
            <li key={entry.id}>
              <button
                type="button"
                className={position === safeIndex ? 'is-active' : ''}
                onClick={() => onIndex(position)}
                onPointerDown={(event) => {
                  onIndex(position);
                  onPointerDownEntry(event, entry);
                }}              >
                <span className={`queue-dot queue-dot--${entry.strip.kind}`} />
                <span className="queue-callsign">{entry.strip.data.callsign || 'BLANK'}</span>
                <span className="queue-meta">
                  {entry.strip.data.equipment.split('/')[0]} · {entry.queue === 'arrival' ? 'ARR' : 'DEP'}
                </span>
                {entry.strip.data.revision > 0 && <span className="queue-rev">R{entry.strip.data.revision}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
