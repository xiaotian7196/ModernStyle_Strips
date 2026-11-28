import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { Separator } from '../types';

interface Props {
  item: Separator;
  selected: boolean;
  editing: boolean;
  onSelect: (event: MouseEvent) => void;
  onContext: (event: MouseEvent) => void;
  onPointerDown: (event: PointerEvent) => void;
  onChange: (label: string) => void;
  onDone: () => void;
  onCancel: () => void;
}

export function SeparatorRow({
  item,
  selected,
  editing,
  onSelect,
  onContext,
  onPointerDown,
  onChange,
  onDone,
  onCancel,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [editing]);

  return (
    <div
      className={[
        'separator',
        `separator--s${item.style}`,
        selected ? 'is-selected' : '',
        editing ? 'is-editing' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-item-id={item.id}
      onClick={onSelect}
      onContextMenu={onContext}
      onPointerDown={onPointerDown}
    >
      <span className="separator__grip" aria-hidden="true" />
      {editing ? (
        <input
          ref={inputRef}
          className="separator__input"
          value={item.label}
          maxLength={28}
          spellCheck={false}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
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
          }}
        />
      ) : (
        <span className="separator__label">{item.label || 'SEPARATOR'}</span>
      )}
      <span className="separator__marks" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <i key={index} />
        ))}
      </span>
    </div>
  );
}
