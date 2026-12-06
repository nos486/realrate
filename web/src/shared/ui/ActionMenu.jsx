import { t } from '../../utils/i18n.js';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

/**
 * ActionMenu — a "⋮" button that opens a short list of secondary actions
 *
 * For rows with more actions than fit on a phone: the main action stays a button, the rest go
 * here. Closes on a choice, a tap outside, or Escape.
 *
 * The list floats above the page (a portal, fixed under the button — or above it when there is no
 * room below), so a card or list that clips its overflow never cuts it off.
 *
 * @param {Array<{ key: string, label: string, icon?: React.ReactNode, onClick: () => void,
 *   disabled?: boolean, danger?: boolean, active?: boolean, title?: string }>} items — falsy entries
 *   are skipped; `active` marks the one in use (e.g. the open page in a menu of pages)
 * @param {string} [label] — the button's accessible name
 * @param {React.ReactNode} [trigger] — the button's own content (e.g. the user's avatar) in place of "⋮"
 * @param {string} [triggerClassName] — the button's class in place of the small secondary button
 * @param {boolean} [openOnHover] — a mouse resting on the button opens the list too (a menu bar's
 *   dropdown); it closes a moment after the mouse leaves both, and a click then only opens it
 * @param {number} [gap] — the space between the button and the list, in pixels
 */
export default function ActionMenu({
  items = [], label = t('گزینه‌های بیشتر'), disabled = false, className = '', trigger = null, triggerClassName = '',
  openOnHover = false, gap = 6,
}) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(null);
  // Hover (a mouse only; a touch is a click): open now, close shortly after leaving, so the mouse
  // can cross the gap between the button and the list
  const hover = openOnHover ? {
    onPointerEnter: (e) => {
      if (e.pointerType !== 'mouse' || disabled) return;
      clearTimeout(closeTimer.current);
      setOpen(true);
    },
    onPointerLeave: (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => setOpen(false), 220);
    },
  } : {};
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const [place, setPlace] = useState(null);
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();
  const list = items.filter(Boolean);

  // Pin the list to the button in the viewport; follow it while the page scrolls or resizes
  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const trigger = rootRef.current;
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const menuHeight = menuRef.current?.offsetHeight || 0;
      const below = window.innerHeight - r.bottom;
      const up = below < menuHeight + 12 && r.top > below;
      const rtl = getComputedStyle(trigger).direction === 'rtl';
      // It opens toward the page's end from the button, or the other way when that would leave
      // the screen (a button at the start of a toolbar)
      const menuWidth = menuRef.current?.offsetWidth || 0;
      const edge = 8;
      const flip = rtl ? r.left + menuWidth > window.innerWidth - edge : r.right - menuWidth < edge;
      const fromLeft = rtl !== flip;
      setPlace({
        top: up ? 'auto' : r.bottom + gap,
        bottom: up ? window.innerHeight - r.top + gap : 'auto',
        left: fromLeft ? Math.max(edge, r.left) : 'auto',
        right: fromLeft ? 'auto' : Math.max(edge, window.innerWidth - r.right),
        direction: rtl ? 'rtl' : 'ltr',
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, gap]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      const inside = rootRef.current?.contains(e.target) || menuRef.current?.contains(e.target);
      if (!inside) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!list.length) return null;

  return (
    <div className={`ui-action-menu ${className}`} ref={rootRef} {...hover}>
      <button
        type="button"
        className={triggerClassName || 'ui-btn ui-btn-secondary ui-btn-sm ui-action-menu-trigger'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => (openOnHover ? true : !v))}
      >
        {trigger || <MoreVertical size={16} />}
      </button>
      {open && createPortal(
        <ul
          ref={menuRef}
          className="ui-action-menu-list is-floating"
          role="menu"
          id={menuId}
          style={place || { visibility: 'hidden' }}
          {...hover}
        >
          {list.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                className={`ui-action-menu-item ${item.danger ? 'is-danger' : ''} ${item.active ? 'is-active' : ''}`}
                aria-current={item.active ? 'page' : undefined}
                disabled={item.disabled}
                title={item.title}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  );
}
