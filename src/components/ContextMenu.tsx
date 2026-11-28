import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MenuItem {
  label: string;
  hint?: string;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  active?: boolean;
}

export interface MenuState {
  x: number;
  y: number;
  title?: string;
  items: MenuItem[];
}

interface Props {
  menu: MenuState;
  onClose: () => void;
}

export function ContextMenu({ menu, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const left = Math.min(menu.x, window.innerWidth - rect.width - 12);
    const top = Math.min(menu.y, window.innerHeight - rect.height - 12);
    setPosition({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [menu]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      className="menu"
      ref={ref}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
      role="menu"
    >
      {menu.title && <div className="menu__title">{menu.title}</div>}
      {menu.items.map((item, index) =>
        item.separator ? (
          <div className="menu__rule" key={`rule-${index}`} />
        ) : (
          <button
            key={`${item.label}-${index}`}
            className={[
              'menu__item',
              item.danger ? 'menu__item--danger' : '',
              item.active ? 'menu__item--active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              item.onSelect?.();
              onClose();
            }}
          >
            <span>{item.label}</span>
            {item.hint && <kbd>{item.hint}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
