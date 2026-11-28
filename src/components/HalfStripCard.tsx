import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { HalfStrip } from '../types';

interface HalfStripCardProps {
  item: HalfStrip;
  selected: boolean;
  editing: boolean;
  onSelect: (event: MouseEvent) => void;
  onContext: (event: MouseEvent) => void;
  onPointerDown: (event: PointerEvent) => void;
  onChange: (text: string) => void;
  onDone: () => void;
  onCancel: () => void;
}

export function HalfStripCard({
  item,
  selected,
  editing,
  onSelect,
  onContext,
  onPointerDown,
  onChange,
  onDone,
  onCancel,
}: HalfStripCardProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.select();
  }, [editing]);

  return (
    <article
      className={[
        'half-strip',
        `half-strip--${item.side}`,
        selected ? 'is-selected' : '',
        item.offset ? 'is-offset' : '',
        item.offsetLeft ? 'is-offset-left' : '',
        editing ? 'is-editing' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-item-id={item.id}
      onClick={onSelect}
      onContextMenu={onContext}
      onPointerDown={onPointerDown}
      title="Half-strip"
    >
      <span className="half-strip__tag">HALF</span>
      {editing ? (
        <textarea
          ref={textareaRef}
          className="half-strip__input"
          value={item.text}
          spellCheck={false}
          rows={3}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onDone}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onCancel();
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onDone();
            }
          }}
        />
      ) : (
        <div className="half-strip__text">{item.text || '—'}</div>
      )}
      <span className="half-strip__side">{item.side === 'left' ? 'L' : 'R'}</span>
    </article>
  );
}
