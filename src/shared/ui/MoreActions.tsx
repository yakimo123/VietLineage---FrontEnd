import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { ChevronDown, Ellipsis } from 'lucide-react';

/**
 * Actions a page keeps out of its main row (cancel, delete, tools): “⋯”, or a named button such
 * as “Công cụ”, shows its buttons and links right under it. A disclosure, not an ARIA menu: Tab
 * moves through the list. It closes on Esc (focus back on the button), a click outside, a choice,
 * or Tab leaving the list. A choice first puts focus back on the button, so a confirmation it
 * opens returns focus to something still on the page.
 */
export function MoreActions({
  ref,
  children,
  label = 'Thao tác khác',
  text,
  icon,
  disabled = false,
  className,
}: {
  /** The button itself, for a flow started here that ends elsewhere to give focus back. */
  ref?: Ref<HTMLButtonElement>;
  /** Buttons and links; a destructive one carries `className="is-danger"`. */
  children: ReactNode;
  /** Name of the icon-only “⋯” button. */
  label?: string;
  /** Visible name of a named button; it then names the button instead of `label`. */
  text?: string;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // A button switched off while open (the page is saving) closes its list for good.
  if (disabled && open) setOpen(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => trigger.current!, []);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div
      ref={root}
      className={`more-actions${className ? ` ${className}` : ''}`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        // Esc closes this list only, not a panel or dialog around it.
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
      onBlur={(event) => {
        // Only focus that lands elsewhere closes it: some browsers do not focus a clicked button.
        const next = event.relatedTarget;
        if (open && next instanceof Node && !root.current?.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={`button button-secondary more-actions-trigger${text ? '' : ' is-icon'}`}
        aria-label={text ? undefined : label}
        title={text ? undefined : label}
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {icon ?? (text ? null : <Ellipsis size={18} aria-hidden="true" />)}
        {text}
        {text && <ChevronDown className="more-actions-chevron" size={15} aria-hidden="true" />}
      </button>
      <div
        id={listId}
        className="more-actions-list"
        hidden={!open}
        onClick={(event) => {
          if (!(event.target as Element).closest('a, button')) return;
          trigger.current?.focus();
          setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
