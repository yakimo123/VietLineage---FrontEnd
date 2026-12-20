import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Search, UserRound, X } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import type { BackendNode } from '@/features/backend-workspace/model';
import { lifeYears } from '@/features/backend-genealogy/lineage';

/** “Lê Đình Tuệ” and “le dinh tue” match: accents, đ and case are ignored. */
export function foldVietnamese(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function rankMemberName(name: string, query: string) {
  const value = foldVietnamese(name),
    term = foldVietnamese(query).trim().replace(/\s+/g, ' ');
  if (!term || value === term) return 0;
  if (value.startsWith(term)) return 1;
  if (value.includes(' ' + term)) return 2;
  return 3;
}
export function personDetails(node: BackendNode, generation?: number) {
  return [generation ? `Đời thứ ${generation}` : null, lifeYears(node)].filter(Boolean).join(' · ');
}

/**
 * Pick one person of the tree by typing part of the name. The list comes from the tree already
 * loaded on the page, so choosing never sends a request; the server checks the result on save.
 */
export function MemberPicker({
  label,
  value,
  onChange,
  people,
  generations,
  exclude = [],
  prefer,
  placeholder = 'Gõ tên để tìm trong cây…',
  helper,
  warning,
  error,
  disabled,
  required,
  variant = 'field',
  suggestions = [],
  search,
  details,
}: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  people: BackendNode[];
  generations?: Map<number, number>;
  exclude?: number[];
  /** People listed first while nothing is typed (for example men for “Cha”). */
  prefer?: (node: BackendNode) => boolean;
  placeholder?: string;
  helper?: string;
  /** A doubt about the chosen person worth a second look (the choice stays allowed). */
  warning?: string;
  /** Blocking validation error shown in red right beneath the field. */
  error?: string;
  disabled?: boolean;
  required?: boolean;
  /**
   * `card`: the tall Stitch selector used on “Tra xưng hô”. `search`: the tree toolbar's “find
   * someone” box: the label is read aloud only, and archived people drawn on the tree are found too.
   */
  variant?: 'field' | 'card' | 'search';
  /** One-click choices offered while nothing is chosen; never chosen automatically. */
  suggestions?: { id: number; label: string }[];
  /** Server search keeps the same keyboard and selection behaviour as the local picker. */
  search?: {
    onQuery: (query: string) => void;
    resultIds: number[];
    pending: boolean;
    error?: boolean;
    footer?: ReactNode;
  };
  details?: (node: BackendNode) => string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  };
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const selected = people.find((node) => node.id === value) ?? null;
  const matches = useMemo(() => {
    const blocked = new Set(exclude);
    if (search) {
      const byId = new Map(people.map((node) => [node.id, node]));
      return search.resultIds
        .map((id) => byId.get(id))
        .filter((node): node is BackendNode =>
          Boolean(node && !blocked.has(node.id) && !node.archived),
        )
        .sort((a, b) => rankMemberName(a.fullName, query) - rankMemberName(b.fullName, query));
    }
    const folded = foldVietnamese(query);
    const words = folded.split(/\s+/).filter(Boolean);
    return people
      .filter((node) => !blocked.has(node.id) && (variant === 'search' || !node.archived))
      .filter((node) => {
        const name = foldVietnamese(node.fullName);
        return words.every((word) => name.includes(word));
      })
      .sort((a, b) => {
        if (folded) {
          const rank = rankMemberName(a.fullName, folded) - rankMemberName(b.fullName, folded);
          if (rank) return rank;
        }
        if (!folded && prefer) {
          const order = Number(!prefer(a)) - Number(!prefer(b));
          if (order) return order;
        }
        const ga = generations?.get(a.id) ?? 999,
          gb = generations?.get(b.id) ?? 999;
        return ga - gb || a.fullName.localeCompare(b.fullName, 'vi');
      })
      .slice(0, 8);
  }, [people, exclude, query, prefer, generations, search, variant]);
  const choose = (node: BackendNode | null) => {
    cancelClose();
    onChange(node?.id ?? null);
    setQuery('');
    setOpen(false);
  };
  const openPicker = () => {
    cancelClose();
    // Choosing an option or pressing Escape leaves focus on the input. A later click must
    // reopen it too; relying only on focus leaves the card variant closed and read-only.
    if (!open) {
      setQuery('');
      search?.onQuery('');
      setActive(0);
    }
    setOpen(true);
  };
  const optionId = (index: number) => `${id}-option-${index}`;
  const keys = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(matches.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (matches[active]) choose(matches[active]!);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setQuery('');
    }
  };
  // The list scrolls, and browsers make a scrolling box a Tab stop of its own: Tab from the
  // field would land on it just before it closes, dropping keyboard focus out of the form.
  // Its options are reached with the arrow keys (aria-activedescendant), never with Tab.
  const list = open && (
    <>
      <ul className="api-picker-list" id={listId} role="listbox" aria-label={label} tabIndex={-1}>
        {search?.pending || search?.error ? (
          <li className="api-picker-empty" role="presentation">
            {search.pending ? 'Đang tìm thành viên…' : 'Chưa tải được danh sách thành viên.'}
          </li>
        ) : matches.length ? (
          matches.map((node, index) => (
            <li
              key={node.id}
              id={optionId(index)}
              role="option"
              aria-selected={node.id === value}
              className={index === active ? 'is-active' : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(node)}
            >
              <Avatar name={node.fullName} size="sm" />
              <span>
                <strong>{node.fullName}</strong>
                <small>{details?.(node) ?? personDetails(node, generations?.get(node.id))}</small>
              </span>
            </li>
          ))
        ) : (
          <li className="api-picker-empty" role="presentation">
            {search
              ? 'Không thấy người phù hợp trong dòng họ.'
              : 'Không thấy người phù hợp trong cây.'}
          </li>
        )}
      </ul>
      {search?.footer}
    </>
  );
  if (variant === 'card')
    return (
      <div
        className={`field relationship-member-field api-picker is-card${open ? ' is-open' : ''}`}
      >
        <span>{label}</span>
        <div className="relationship-select-box">
          {selected ? (
            <Avatar name={selected.fullName} />
          ) : (
            <span className="avatar avatar-md api-picker-placeholder" aria-hidden="true">
              <UserRound size={20} />
            </span>
          )}
          <span className="relationship-select-copy">
            <input
              ref={input}
              id={id}
              className="api-picker-input"
              role="combobox"
              aria-label={label}
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && matches[active] ? optionId(active) : undefined}
              autoComplete="off"
              disabled={disabled}
              placeholder={open ? 'Gõ tên để tìm…' : 'Chọn thành viên'}
              value={open ? query : (selected?.fullName ?? '')}
              readOnly={!open}
              onFocus={openPicker}
              onClick={openPicker}
              onBlur={scheduleClose}
              onChange={(event) => {
                cancelClose();
                setQuery(event.target.value);
                search?.onQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
            />
            {!open && (
              <small>
                {selected
                  ? (details?.(selected) ?? personDetails(selected, generations?.get(selected.id)))
                  : 'Tìm người trong gia phả'}
              </small>
            )}
          </span>
          <span className="relationship-select-chevron" aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </div>
        {list}
      </div>
    );
  if (variant === 'search')
    return (
      <div className={`api-picker is-search${open ? ' is-open' : ''}`}>
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <div className="api-picker-box">
          <Search size={17} aria-hidden="true" />
          <input
            ref={input}
            id={id}
            className="api-picker-input"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? optionId(active) : undefined}
            autoComplete="off"
            disabled={disabled}
            placeholder={placeholder}
            value={open ? query : (selected?.fullName ?? '')}
            onFocus={openPicker}
            onClick={openPicker}
            onBlur={scheduleClose}
            onChange={(event) => {
              cancelClose();
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={keys}
          />
        </div>
        {list}
      </div>
    );
  return (
    <div className={`field api-picker${open ? ' is-open' : ''}`}>
      <label htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      <div className={`api-picker-box${selected ? ' has-value' : ''}`}>
        {selected && !open ? (
          <Avatar name={selected.fullName} size="sm" />
        ) : (
          <Search size={18} aria-hidden="true" />
        )}
        <input
          ref={input}
          id={id}
          className="api-picker-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? optionId(active) : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={selected ? selected.fullName : placeholder}
          value={open ? query : (selected?.fullName ?? '')}
          onFocus={openPicker}
          onClick={openPicker}
          onBlur={scheduleClose}
          onChange={(event) => {
            cancelClose();
            setQuery(event.target.value);
            search?.onQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={keys}
        />
        {selected && !disabled && (
          <button
            type="button"
            className="api-picker-clear"
            aria-label={`Bỏ chọn ${selected.fullName}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              choose(null);
              input.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {selected && !open && (
        <small className="api-picker-selected">
          {details?.(selected) ?? personDetails(selected, generations?.get(selected.id))}
        </small>
      )}
      {list}
      {!selected && suggestions.length > 0 && (
        <div className="api-picker-suggestions" role="group" aria-label={`Chọn nhanh ${label}`}>
          <span>Chọn nhanh:</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.id}
              type="button"
              className="api-picker-suggestion"
              disabled={disabled}
              onClick={() => onChange(suggestion.id)}
            >
              {suggestion.label}
            </button>
          ))}
        </div>
      )}
      {helper && !selected && !error && <small className="api-picker-helper">{helper}</small>}
      {error && (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      )}
      {!error && warning && selected && (
        <small className="api-picker-warning" role="note">
          {warning}
        </small>
      )}
    </div>
  );
}
