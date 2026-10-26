import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MapPin, Search } from 'lucide-react';
import { ApiError, isUnavailableFeature } from '@/shared/api/client';
import { DevelopingNote } from '@/features/backend-workspace/WorkspaceStates';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository as repository } from '../repository';
import type { PlaceDetail, PlaceSuggestion } from '../model';

/** Each keystroke counts against the map quota (about 20 lookups a minute), so wait for a pause. */
const pause = 450;

function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), pause);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

const lineOf = (place: PlaceSuggestion) =>
  place.secondaryText ||
  (place.description && place.description !== place.mainText ? place.description : '') ||
  place.province ||
  '';

/**
 * Look an address up on the map to fill the new place. The lookup is optional: when the map
 * service is not set up yet the field says so and the address is typed by hand below.
 */
export function PlaceSearch({ onPick }: { onPick: (place: PlaceDetail) => void }) {
  const { userId } = useActiveClan();
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const settled = useSettled(query.trim());
  const searchable = settled.length >= 2 && settled.length <= 120;
  const suggestions = useQuery({
    queryKey: ['api', userId, 'maps', 'suggestions', settled],
    queryFn: ({ signal }) => repository.placeSuggestions(settled, signal),
    enabled: searchable,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const detail = useMutation({
    mutationFn: (placeId: string) => repository.placeDetail(placeId),
    onSuccess: (place) => {
      onPick(place);
      setQuery('');
      setOpen(false);
    },
  });
  const closed = isUnavailableFeature(suggestions.error) || isUnavailableFeature(detail.error);
  if (closed)
    return (
      <DevelopingNote>
        Tìm địa chỉ trên bản đồ đang hoàn thiện. Bạn hãy nhập địa chỉ ở các ô bên dưới.
      </DevelopingNote>
    );
  const items = suggestions.data ?? [];
  const failure = suggestions.error ?? detail.error;
  const problem = !failure
    ? ''
    : failure instanceof ApiError
      ? failure.message
      : 'Chưa tìm được địa chỉ. Hãy thử lại hoặc nhập thủ công.';
  const choose = (item: PlaceSuggestion | undefined) => {
    if (item && !detail.isPending) detail.mutate(item.placeId);
  };
  const keys = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(items.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      choose(items[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };
  const showList = open && searchable && settled === query.trim();
  return (
    <div className={`field api-picker api-place-search${showList ? ' is-open' : ''}`}>
      <label htmlFor={id}>Tìm trên bản đồ (không bắt buộc)</label>
      <div className="api-picker-box">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          id={id}
          className="api-picker-input"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
          aria-busy={suggestions.isFetching || detail.isPending}
          autoComplete="off"
          maxLength={120}
          placeholder="Gõ tên nơi hoặc địa chỉ, ví dụ: Nhà thờ họ Lê, Can Lộc"
          value={query}
          disabled={detail.isPending}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onChange={(event) => {
            setQuery(event.target.value.replace(/[\r\n]/g, ' '));
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={keys}
        />
      </div>
      {showList && (
        // Not a Tab stop of its own though it scrolls (see MemberPicker): arrows pick, Tab moves on.
        <ul
          className="api-picker-list"
          id={listId}
          role="listbox"
          aria-label="Địa chỉ gợi ý"
          tabIndex={-1}
        >
          {suggestions.isPending ? (
            <li className="api-picker-empty" role="presentation">
              Đang tìm…
            </li>
          ) : items.length ? (
            items.map((item, index) => (
              <li
                key={item.placeId}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={false}
                className={index === active ? 'is-active' : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item)}
              >
                <span className="api-place-pin" aria-hidden="true">
                  <MapPin size={16} />
                </span>
                <span>
                  <strong>{item.mainText || item.description || 'Địa điểm'}</strong>
                  {lineOf(item) ? <small>{lineOf(item)}</small> : null}
                </span>
              </li>
            ))
          ) : (
            <li className="api-picker-empty" role="presentation">
              Không thấy địa chỉ phù hợp. Hãy thử tên khác hoặc nhập thủ công.
            </li>
          )}
        </ul>
      )}
      {detail.isPending && (
        <small className="api-picker-helper" role="status">
          Đang lấy vị trí…
        </small>
      )}
      {problem && (
        <small className="field-error" role="alert">
          {problem}
        </small>
      )}
    </div>
  );
}
