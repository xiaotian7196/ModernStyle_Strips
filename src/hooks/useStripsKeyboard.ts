import { useEffect, useRef } from 'react';
import type { Dispatch } from 'react';
import type { AnnotationKey, AppState, Bay, EditingTarget, PrinterEntry } from '../types';
import { NUMPAD_ORDER, isFullStrip, isHalfStrip, isSeparator } from '../types';
import type { Action } from '../state/store';
import { findItem, viewableBays } from '../state/store';

const NUMBER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const NUMPAD_CODES = [
  'Numpad1',
  'Numpad2',
  'Numpad3',
  'Numpad4',
  'Numpad5',
  'Numpad6',
  'Numpad7',
  'Numpad8',
  'Numpad9',
];

interface FlatEntry {
  itemId: string;
  itemKind: string;
  rackId: string;
  rackIndex: number;
  itemIndex: number;
}

const flattenBay = (bay: Bay | undefined): FlatEntry[] =>
  bay
    ? bay.racks.flatMap((rack, rackIndex) =>
        rack.items.map((item, itemIndex) => ({
          itemId: item.id,
          itemKind: item.kind,
          rackId: rack.id,
          rackIndex,
          itemIndex,
        })),
      )
    : [];

export interface KeyboardContext {
  state: AppState;
  dispatch: Dispatch<Action>;
  printerEntries: PrinterEntry[];
  printerIndex: number;
  printerOpen: boolean;
  flightDataOpen: boolean;
  historyOpen: boolean;
  facilityMenuOpen: boolean;
  shortcutsOpen: boolean;
  settingsOpen: boolean;
  editing: EditingTarget | null;
  setEditing: (target: EditingTarget | null) => void;
  closeOverlays: () => void;
  setPrinterOpen: (open: boolean) => void;
  setPrinterIndex: (index: number) => void;
  setShortcutsOpen: (open: boolean) => void;
  setFacilityMenuOpen: (open: boolean) => void;
  placePrinterStrip: () => void;
  deletePrinterStrip: () => void;
  changeFacility: (delta: number) => void;
  onEditStart: () => void;
}

export function useStripsKeyboard(context: KeyboardContext): void {
  const ref = useRef(context);
  ref.current = context;

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const ctx = ref.current;
      const { state, dispatch } = ctx;
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (typing) {
        if (event.key === 'Escape') target?.blur();
        return;
      }

      if (!state.facilityId) return;

      const facility = state.facilities.find((candidate) => candidate.id === state.facilityId);
      const bay = facility?.bays.find((candidate) => candidate.id === state.viewBayId);
      const flat = flattenBay(bay);
      const selectedIndex = flat.findIndex((entry) => entry.itemId === state.selectedId);
      const selectedEntry = selectedIndex >= 0 ? flat[selectedIndex] : undefined;
      const selectedItem = state.selectedId ? findItem(state.facilities, state.selectedId) : null;
      const bays = viewableBays(facility);

      const withModifier = event.ctrlKey || event.metaKey;

      const select = (itemId: string) => {
        dispatch({ type: 'SELECT', itemId });
      };

      const moveSelection = (direction: 'up' | 'down' | 'left' | 'right') => {
        if (!flat.length || !bay) return;
        if (!selectedEntry) {
          const first = flat[0];
          if (first) select(first.itemId);
          return;
        }
        if (direction === 'up') {
          const previous = flat[selectedIndex - 1];
          if (previous) select(previous.itemId);
          return;
        }
        if (direction === 'down') {
          const next = flat[selectedIndex + 1];
          if (next) select(next.itemId);
          return;
        }
        const delta = direction === 'left' ? -1 : 1;
        for (let offset = 1; offset < bay.racks.length; offset += 1) {
          const rack = bay.racks[selectedEntry.rackIndex + delta * offset];
          if (!rack) return;
          if (!rack.items.length) continue;
          const index = Math.min(selectedEntry.itemIndex, rack.items.length - 1);
          const target = rack.items[index];
          if (target) select(target.id);
          return;
        }
      };

      const moveSelectedStrip = (direction: 'up' | 'down' | 'left' | 'right') => {
        if (!selectedEntry || !bay || !selectedItem) return;
        if (direction === 'up') {
          dispatch({
            type: 'MOVE_ITEM',
            itemId: selectedItem.id,
            bayId: bay.id,
            rackId: selectedEntry.rackId,
            index: Math.max(0, selectedEntry.itemIndex - 1),
          });
          return;
        }
        if (direction === 'down') {
          dispatch({
            type: 'MOVE_ITEM',
            itemId: selectedItem.id,
            bayId: bay.id,
            rackId: selectedEntry.rackId,
            index: selectedEntry.itemIndex + 2,
          });
          return;
        }
        const rack = bay.racks[selectedEntry.rackIndex + (direction === 'left' ? -1 : 1)];
        if (!rack) return;
        dispatch({
          type: 'MOVE_ITEM',
          itemId: selectedItem.id,
          bayId: bay.id,
          rackId: rack.id,
          index: Math.min(selectedEntry.itemIndex, rack.items.length),
        });
      };

      const addHalfOrSeparator = (kind: 'half' | 'separator') => {
        if (!bay || facility?.vatsim) return;
        const rackId = selectedEntry?.rackId ?? bay.racks[0]?.id;
        const index = selectedEntry?.itemIndex ?? 0;
        if (!rackId) return;
        if (kind === 'half') {
          dispatch({ type: 'ADD_HALF', bayId: bay.id, rackId, index });
        } else {
          dispatch({ type: 'ADD_SEPARATOR', bayId: bay.id, rackId, index });
        }
      };

      const startEditAnnotation = (key: AnnotationKey) => {
        if (!selectedItem || !isFullStrip(selectedItem)) return;
        ctx.setEditing({ itemId: selectedItem.id, field: 'annotation', key });
        ctx.onEditStart();
      };

      /* ------------------------------ overlays ----------------------------- */
      if (event.key === 'Escape') {
        event.preventDefault();
        if (ctx.editing) {
          ctx.setEditing(null);
          return;
        }
        if (
          ctx.printerOpen ||
          ctx.flightDataOpen ||
          ctx.historyOpen ||
          ctx.facilityMenuOpen ||
          ctx.shortcutsOpen ||
          ctx.settingsOpen
        ) {
          ctx.closeOverlays();
          return;
        }
        if (state.selectedId) {
          dispatch({ type: 'SELECT', itemId: null });
          return;
        }
        ctx.setFacilityMenuOpen(true);
        return;
      }

      if (event.key === 'Tab') {
        event.preventDefault();
        ctx.setPrinterOpen(!ctx.printerOpen);
        return;
      }

      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        ctx.setShortcutsOpen(true);
        return;
      }

      /* ------------------------- printer keyboard -------------------------- */
      if (ctx.printerOpen) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          ctx.setPrinterIndex(Math.min(ctx.printerEntries.length - 1, ctx.printerIndex + 1));
          return;
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          ctx.setPrinterIndex(Math.max(0, ctx.printerIndex - 1));
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          ctx.placePrinterStrip();
          return;
        }
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault();
          ctx.deletePrinterStrip();
          return;
        }
      }

      /* ---------------------------- digits/bays ---------------------------- */
      const numberIndex = NUMBER_KEYS.indexOf(event.key);
      const numpadIndex = NUMPAD_CODES.indexOf(event.code);

      if (withModifier && event.altKey && numberIndex >= 0) {
        event.preventDefault();
        if (state.selectedId && bays[numberIndex]) {
          dispatch({ type: 'PUSH_ITEM', itemId: state.selectedId, bayId: bays[numberIndex].id });
        } else if (bays[numberIndex]) {
          dispatch({ type: 'VIEW_BAY', bayId: bays[numberIndex].id });
        }
        return;
      }

      if (withModifier && event.altKey && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
        event.preventDefault();
        ctx.changeFacility(event.key === 'ArrowRight' ? 1 : -1);
        return;
      }

      if (withModifier && !event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        if (event.shiftKey && selectedItem && isHalfStrip(selectedItem) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          dispatch({ type: 'SLIDE_HALF', itemId: selectedItem.id });
          return;
        }
        if (event.shiftKey && selectedItem && isSeparator(selectedItem) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          dispatch({
            type: 'CYCLE_SEPARATOR_STYLE',
            itemId: selectedItem.id,
            delta: event.key === 'ArrowRight' ? 1 : -1,
          });
          return;
        }
        if (event.shiftKey) return;
        const direction =
          event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : event.key === 'ArrowLeft' ? 'left' : 'right';
        moveSelectedStrip(direction);
        return;
      }

      /* ----------------------------- arrows ------------------------------- */
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const direction =
          event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : event.key === 'ArrowLeft' ? 'left' : 'right';
        if (event.shiftKey) {
          if (selectedItem && (direction === 'left' || direction === 'right')) {
            dispatch({
              type: 'TOGGLE_OFFSET',
              itemId: selectedItem.id,
              left: direction === 'left',
            });
          }
          return;
        }
        moveSelection(direction);
        return;
      }

      /* --------------------------- annotation ----------------------------- */
      if (withModifier && !event.altKey && numberIndex >= 0) {
        event.preventDefault();
        const boxIndex = numberIndex + 2; // 1 -> 10
        const keys: AnnotationKey[] = ['8A', '8B', '10', '11', '12', '13', '14', '15', '16', '17', '18'];
        const key = keys[boxIndex];
        if (key) startEditAnnotation(key);
        return;
      }

      if (withModifier && !event.altKey && numpadIndex >= 0) {
        event.preventDefault();
        const key = NUMPAD_ORDER[numpadIndex];
        if (key) startEditAnnotation(key);
        return;
      }

      /* ---------------------------- shortcuts ----------------------------- */
      if (withModifier && event.shiftKey && (event.key === 'H' || event.key === 'h')) {
        event.preventDefault();
        addHalfOrSeparator('half');
        return;
      }

      if (withModifier && event.shiftKey && (event.key === 'S' || event.key === 's')) {
        event.preventDefault();
        addHalfOrSeparator('separator');
        return;
      }

      if (event.key === 'PageUp' || event.key === 'PageDown') {
        event.preventDefault();
        if (!bays.length) return;
        const current = bays.findIndex((candidate) => candidate.id === state.viewBayId);
        const delta = event.key === 'PageUp' ? 1 : -1;
        const next = bays[(current + delta + bays.length) % bays.length];
        if (next) dispatch({ type: 'VIEW_BAY', bayId: next.id });
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (!state.selectedId || facility?.vatsim) return;
        event.preventDefault();
        dispatch({ type: 'DELETE_ITEM', itemId: state.selectedId });
        return;
      }

      if (event.key === 'Enter') {
        if (!selectedItem) return;
        event.preventDefault();
        if (isHalfStrip(selectedItem)) {
          ctx.setEditing({ itemId: selectedItem.id, field: 'half', key: null });
          ctx.onEditStart();
          return;
        }
        if (isSeparator(selectedItem)) {
          ctx.setEditing({ itemId: selectedItem.id, field: 'separator', key: null });
          ctx.onEditStart();
          return;
        }
        if (isFullStrip(selectedItem)) {
          ctx.setEditing({ itemId: selectedItem.id, field: 'annotation', key: '10' });
          ctx.onEditStart();
        }
        return;
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}
