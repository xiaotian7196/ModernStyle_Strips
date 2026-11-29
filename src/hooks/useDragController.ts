import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ItemKind } from '../types';

export interface DragPayload {
  itemId: string;
  source: 'bay' | 'printer';
  entryId?: string;
  kind: ItemKind;
  /** Short text shown on the drag ghost. */
  label: string;
  detail: string;
  width: number;
  height: number;
  grabX: number;
  grabY: number;
}

export type DropTarget =
  | { type: 'rack'; bayId: string; rackId: string; index: number }
  | { type: 'bay'; bayId: string }
  | { type: 'trash' }
  | null;

export interface DragState {
  payload: DragPayload;
  x: number;
  y: number;
  target: DropTarget;
}

interface Options {
  currentBayId: string;
  onDrop: (target: DropTarget, payload: DragPayload) => void;
  /** Called when a strip is held over a bay drop zone for 550ms. */
  onHoldBay: (bayId: string) => void;
}

const HOLD_MS = 550;
const DRAG_THRESHOLD = 5;

const findDropTarget = (x: number, y: number): DropTarget => {
  // elementFromPoint may return an SVG child (icons), so test for Element and
  // walk up to the nearest drop zone instead of requiring HTMLElement.
  const element = document.elementFromPoint(x, y);
  if (!element) return null;
  const dropElement = element.closest('[data-drop]');
  if (!(dropElement instanceof HTMLElement)) return null;

  const kind = dropElement.dataset.drop;
  if (kind === 'trash') return { type: 'trash' };

  const bayId = dropElement.dataset.bayId;
  if (!bayId) return null;

  if (kind === 'bay') return { type: 'bay', bayId };
  if (kind !== 'rack') return null;

  const rackId = dropElement.dataset.rackId;
  if (!rackId) return null;

  const items = Array.from(dropElement.querySelectorAll<HTMLElement>('[data-item-id]'));
  let index = items.length;
  for (let position = 0; position < items.length; position += 1) {
    const element = items[position];
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    const isHalf = element.classList.contains('half-strip');
    const withinRow = y >= rect.top && y <= rect.bottom;
    if (isHalf && withinRow && x > rect.left + rect.width / 2) {
      index = position + 1;
      break;
    }
    if (y < rect.top + rect.height / 2) {
      index = position;
      break;
    }
  }
  return { type: 'rack', bayId, rackId, index };
};

export function useDragController({ currentBayId, onDrop, onHoldBay }: Options) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pendingRef = useRef<{ payload: DragPayload; x: number; y: number } | null>(null);
  const holdRef = useRef<{ bayId: string | null; timer: number | null }>({ bayId: null, timer: null });
  const cleanupRef = useRef<(() => void) | null>(null);
  const bayIdRef = useRef(currentBayId);
  const dropHandler = useRef(onDrop);
  const holdHandler = useRef(onHoldBay);

  bayIdRef.current = currentBayId;
  dropHandler.current = onDrop;
  holdHandler.current = onHoldBay;

  const clearHold = useCallback(() => {
    if (holdRef.current.timer !== null) {
      window.clearTimeout(holdRef.current.timer);
    }
    holdRef.current = { bayId: null, timer: null };
  }, []);

  const update = useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  const endDrag = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    pendingRef.current = null;
    clearHold();
    document.body.classList.remove('is-dragging');
    update(null);
  }, [clearHold, update]);

  const beginDrag = useCallback(
    (event: ReactPointerEvent, payload: DragPayload) => {
      if (event.button !== 0) return;
      if (cleanupRef.current) return;
      pendingRef.current = { payload, x: event.clientX, y: event.clientY };

      const handleMove = (moveEvent: PointerEvent) => {
        const pending = pendingRef.current;
        if (!pending) return;

        if (!dragRef.current) {
          const distance = Math.hypot(moveEvent.clientX - pending.x, moveEvent.clientY - pending.y);
          if (distance < DRAG_THRESHOLD) return;
          document.body.classList.add('is-dragging');
        }

        const target = findDropTarget(moveEvent.clientX, moveEvent.clientY);
        update({
          payload: pending.payload,
          x: moveEvent.clientX,
          y: moveEvent.clientY,
          target,
        });

        // Hold a strip still over another bay's drop zone to switch to that bay.
        const hoveredBay = target && target.type !== 'trash' ? target.bayId : null;
        if (hoveredBay && hoveredBay !== bayIdRef.current) {
          if (holdRef.current.bayId !== hoveredBay) {
            if (holdRef.current.timer !== null) window.clearTimeout(holdRef.current.timer);
            holdRef.current = {
              bayId: hoveredBay,
              timer: window.setTimeout(() => {
                holdRef.current = { bayId: null, timer: null };
                holdHandler.current(hoveredBay);
              }, HOLD_MS),
            };
          }
        } else {
          clearHold();
        }

        // Edge auto-scroll horizontally inside the bay and vertically inside the hovered rack.
        const scroller = document.querySelector<HTMLElement>('[data-bay-scroll]');
        if (scroller) {
          const rect = scroller.getBoundingClientRect();
          const margin = 64;
          if (moveEvent.clientX > rect.right - margin) scroller.scrollLeft += 14;
          else if (moveEvent.clientX < rect.left + margin) scroller.scrollLeft -= 14;
        }
        const hoveredRack =
          target?.type === 'rack'
            ? document.querySelector<HTMLElement>(`[data-drop="rack"][data-rack-id="${CSS.escape(target.rackId)}"]`)
            : null;
        if (hoveredRack) {
          const rect = hoveredRack.getBoundingClientRect();
          const margin = 56;
          if (moveEvent.clientY > rect.bottom - margin) hoveredRack.scrollTop += 14;
          else if (moveEvent.clientY < rect.top + margin) hoveredRack.scrollTop -= 14;
        }
      };

      const finish = (drop: boolean) => {
        const active = dragRef.current;
        pendingRef.current = null;
        cleanupRef.current?.();
        cleanupRef.current = null;
        document.body.classList.remove('is-dragging');

        if (active && drop) {
          // Swallow the click that follows the pointerup on the source element.
          const swallow = (clickEvent: MouseEvent) => {
            clickEvent.stopPropagation();
            clickEvent.preventDefault();
          };
          window.addEventListener('click', swallow, { capture: true, once: true });
          window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
          dropHandler.current(active.target, active.payload);
        }
        clearHold();
        update(null);
      };

      const handleUp = () => finish(true);
      const handleCancel = () => finish(false);
      const handleKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === 'Escape') {
          keyEvent.preventDefault();
          finish(false);
        }
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleCancel);
      window.addEventListener('keydown', handleKey);

      cleanupRef.current = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleCancel);
        window.removeEventListener('keydown', handleKey);
      };
    },
    [update],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  return { drag, beginDrag, endDrag };
}
