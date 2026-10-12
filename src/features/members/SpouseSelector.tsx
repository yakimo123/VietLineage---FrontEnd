import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import { normalizeSearch } from './data';
import { spouseRelationshipError } from './spouse-relationship';
import type { Member } from './types';

export function SpouseSelector({
  members,
  memberId,
  value,
  onChange,
  invalid,
  errorId,
}: {
  members: Member[];
  memberId: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  errorId?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const suppressFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<CSSProperties>({ top: 72, maxHeight: 300 });
  const selected = members.find((member) => member.id === value);
  const options = members.filter(
    (member) =>
      member.id !== memberId &&
      normalizeSearch(
        `${member.fullName} VL-${member.id} ${member.birthDate.slice(0, 4)}`,
      ).includes(normalizeSearch(query)),
  );
  const enabled = options
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => !spouseRelationshipError(members, memberId, member.id));
  const choose = (spouseId: string) => {
    onChange(spouseId);
    setOpen(false);
    setQuery('');
    setActive(-1);
    suppressFocus.current = document.activeElement !== input.current;
    input.current?.focus();
  };
  useLayoutEffect(() => {
    if (!open) return;
    const placePopup = () => {
      if (!trigger.current || !container.current || !popup.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const wrapper = container.current.getBoundingClientRect();
      const below = Math.max(0, window.innerHeight - anchor.bottom - 8);
      const above = Math.max(0, anchor.top - 8);
      const required = Math.min(300, popup.current.scrollHeight);
      const openAbove = below < required && above > below;
      const next: CSSProperties = {
        top: openAbove ? undefined : anchor.bottom - wrapper.top + 6,
        bottom: openAbove ? wrapper.bottom - anchor.top + 6 : undefined,
        maxHeight: Math.min(300, openAbove ? above : below),
      };
      setPlacement((current) =>
        current.top === next.top &&
        current.bottom === next.bottom &&
        current.maxHeight === next.maxHeight
          ? current
          : next,
      );
    };
    placePopup();
    window.addEventListener('resize', placePopup);
    window.addEventListener('scroll', placePopup, true);
    return () => {
      window.removeEventListener('resize', placePopup);
      window.removeEventListener('scroll', placePopup, true);
    };
  }, [open, query, options.length]);
  useEffect(() => {
    if (open && active >= 0)
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id, open]);
  return (
    <div
      ref={container}
      className="field member-spouse-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <label htmlFor={id}>Vợ hoặc chồng</label>
      <div ref={trigger} className="member-spouse-trigger">
        {selected && <Avatar name={selected.fullName} size="sm" />}
        <input
          ref={input}
          id={id}
          className="input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-options`}
          aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
          aria-invalid={invalid}
          aria-describedby={[`${id}-help`, errorId].filter(Boolean).join(' ')}
          autoComplete="off"
          value={open ? query : (selected?.fullName ?? '')}
          placeholder={selected ? selected.fullName : 'Chưa xác định · tìm theo tên hoặc mã'}
          onFocus={() => {
            if (suppressFocus.current) {
              suppressFocus.current = false;
              return;
            }
            setQuery('');
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              setActive(-1);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              if (!enabled.length) return;
              const current = enabled.findIndex((option) => option.index === active);
              const next =
                event.key === 'ArrowDown'
                  ? (current + 1) % enabled.length
                  : (current <= 0 ? enabled.length : current) - 1;
              setActive(enabled[next].index);
            } else if (event.key === 'Enter' && open) {
              event.preventDefault();
              const option = enabled.find((option) => option.index === active);
              if (option) choose(option.member.id);
            }
          }}
        />
        {value ? (
          <button
            type="button"
            className="button button-ghost"
            aria-label="Bỏ liên kết vợ hoặc chồng trong đề xuất"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose('')}
          >
            <X size={17} />
          </button>
        ) : (
          <ChevronDown size={17} aria-hidden="true" />
        )}
      </div>
      <small id={`${id}-help`}>
        {selected ? `VL-${selected.id.toUpperCase()} · Đời ${selected.generation} · ` : ''}
        Chỉ áp dụng liên kết hai chiều sau khi được xét duyệt.
      </small>
      {open && (
        <div
          ref={popup}
          className="member-spouse-options"
          style={placement}
          id={`${id}-options`}
          role="listbox"
          aria-label="Chọn vợ hoặc chồng"
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            tabIndex={-1}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose('')}
          >
            Chưa xác định / bỏ liên kết
            {!value && <Check size={17} />}
          </button>
          {options.map((member, index) => {
            const reason = spouseRelationshipError(members, memberId, member.id);
            return (
              <button
                type="button"
                role="option"
                key={member.id}
                id={`${id}-option-${index}`}
                aria-selected={value === member.id}
                aria-disabled={!!reason}
                className={active === index ? 'active' : ''}
                tabIndex={-1}
                disabled={!!reason}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(member.id)}
              >
                <Avatar name={member.fullName} size="sm" />
                <span className="member-spouse-option-copy">
                  <strong>{member.fullName}</strong>
                  <small>
                    {reason ??
                      `VL-${member.id.toUpperCase()} · Đời ${member.generation} · ${member.birthDate.slice(0, 4)}`}
                  </small>
                </span>
                {value === member.id && <Check size={17} />}
              </button>
            );
          })}
          {!options.length && <p role="status">Không tìm thấy thành viên phù hợp.</p>}
        </div>
      )}
    </div>
  );
}
