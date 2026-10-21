import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus } from 'lucide-react';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { backendEventsRepository as repository } from './repository';
import { locationInputSchema, locationLabels, visibilityLabels } from './model';
import type { LocationInput, ServerLocation } from './model';
import { EventError, EventLoading, EventPagination, Field } from './ui';

export function LocationsPanel({
  clanId,
  identity,
  onChanged,
}: {
  clanId: number;
  identity: string;
  onChanged: () => Promise<void>;
}) {
  const guard = useConfirmNavigation();
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ServerLocation | 'new'>();
  const [deleting, setDeleting] = useState<ServerLocation>();
  const [message, setMessage] = useState('');
  const list = useQuery({
    queryKey: ['backend-events', identity, clanId, 'locations', page],
    queryFn: ({ signal }) => repository.locations(clanId, page, signal),
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (location: ServerLocation) => repository.removeLocation(clanId, location.id),
    onSuccess: async () => {
      setDeleting(undefined);
      setMessage('Đã xóa địa điểm trên máy chủ.');
      await refresh();
    },
  });
  async function refresh() {
    await cache.invalidateQueries({ queryKey: ['backend-events', identity, clanId] });
    await onChanged();
  }
  const filtered = list.data?.content.filter((location) =>
    `${location.name} ${location.address ?? ''} ${location.province ?? ''}`
      .toLocaleLowerCase('vi')
      .includes(search.toLocaleLowerCase('vi')),
  );
  return (
    <div className="bke-card">
      <div className="bke-toolbar">
        <div>
          <h3>Địa điểm lưu dấu dòng họ</h3>
          <p className="bke-note">
            Tìm trong trang đang tải; BE kiểm quyền xem theo từng địa điểm.
          </p>
        </div>
        <button
          type="button"
          className="button button-primary"
          onClick={() =>
            guard(() => {
              setEditing('new');
              setDeleting(undefined);
            })
          }
        >
          <Plus size={17} aria-hidden="true" />
          Thêm địa điểm
        </button>
      </div>
      <Field label="Tìm tên, địa chỉ trong trang">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nhà thờ họ, nghĩa trang…"
        />
      </Field>
      {message && (
        <p className="bke-success" role="status">
          {message}
        </p>
      )}
      {editing && (
        <LocationEditor
          key={editing === 'new' ? 'new' : editing.id}
          clanId={clanId}
          initial={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={async () => {
            setEditing(undefined);
            setMessage('Đã lưu địa điểm trên máy chủ.');
            await refresh();
          }}
        />
      )}
      {list.isPending ? (
        <EventLoading />
      ) : list.isError ? (
        <EventError error={list.error} retry={() => void list.refetch()} />
      ) : (
        <>
          <div className="bke-location-grid">
            {filtered?.map((location) => (
              <article className="bke-location-card" key={location.id}>
                <MapPin size={22} aria-hidden="true" />
                <h4>{location.name}</h4>
                <p>
                  {locationLabels[location.locationType]} · {visibilityLabels[location.visibility]}
                </p>
                <p>
                  {[location.address, location.commune, location.district, location.province]
                    .filter(Boolean)
                    .join(', ') || 'Chưa có địa chỉ chi tiết'}
                </p>
                {location.description && <p>{location.description}</p>}
                {location.latitude !== null && location.latitude !== undefined && (
                  <p className="bke-note">
                    Tọa độ: {location.latitude}, {location.longitude}
                  </p>
                )}
                <div className="bke-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() =>
                      guard(() => {
                        setEditing(location);
                        setDeleting(undefined);
                      })
                    }
                  >
                    Chỉnh sửa địa điểm
                  </button>
                  <button
                    type="button"
                    className="button bke-danger"
                    disabled={remove.isPending}
                    onClick={() =>
                      guard(() => {
                        setDeleting(location);
                        remove.reset();
                      })
                    }
                  >
                    Xóa địa điểm
                  </button>
                </div>
              </article>
            ))}
          </div>
          {filtered?.length === 0 && (
            <p className="bke-empty">Không có địa điểm phù hợp trong trang này.</p>
          )}
          <EventPagination
            page={page}
            last={list.data.last}
            pending={list.isFetching}
            change={(next) =>
              guard(() => {
                setPage(next);
                setSearch('');
              })
            }
          />
        </>
      )}
      {deleting && (
        <div className="bke-confirm">
          <strong>Xóa “{deleting.name}”?</strong>
          <p>Máy chủ sẽ từ chối nếu địa điểm đang được sử dụng. Không tự xóa sự kiện liên quan.</p>
          <div className="bke-actions">
            <button
              type="button"
              className="button bke-danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(deleting)}
            >
              {remove.isPending ? 'Đang xóa…' : 'Xác nhận xóa địa điểm'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={remove.isPending}
              onClick={() => setDeleting(undefined)}
            >
              Giữ địa điểm
            </button>
          </div>
        </div>
      )}
      {remove.isError && <EventError error={remove.error} />}
    </div>
  );
}
function defaults(initial?: ServerLocation): LocationInput {
  return {
    name: initial?.name ?? '',
    locationType: initial?.locationType ?? 'ANCESTRAL_HOUSE',
    visibility: initial?.visibility ?? 'PRIVATE',
    address: initial?.address ?? null,
    commune: initial?.commune ?? null,
    district: initial?.district ?? null,
    province: initial?.province ?? null,
    description: initial?.description ?? null,
    latitude: initial?.latitude ?? null,
    longitude: initial?.longitude ?? null,
  };
}
function LocationEditor({
  clanId,
  initial,
  onClose,
  onSaved,
}: {
  clanId: number;
  initial?: ServerLocation;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState(() => defaults(initial));
  const [baseline] = useState(() => JSON.stringify(defaults(initial)));
  const [coordinates, setCoordinates] = useState({
    latitude: String(initial?.latitude ?? ''),
    longitude: String(initial?.longitude ?? ''),
  });
  const [problem, setProblem] = useState('');
  const save = useMutation({
    mutationFn: (input: LocationInput) => repository.saveLocation(clanId, input, initial?.id),
    onSuccess: async () => {
      markClean();
      await onSaved();
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty:
      JSON.stringify(value) !== baseline ||
      coordinates.latitude !== String(initial?.latitude ?? '') ||
      coordinates.longitude !== String(initial?.longitude ?? ''),
    pending: save.isPending,
    description: 'Thông tin địa điểm chưa lưu.',
  });
  function field<K extends keyof LocationInput>(key: K, next: LocationInput[K]) {
    setValue((current) => ({ ...current, [key]: next }));
  }
  return (
    <form
      className="bke-editor bke-card"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem('');
        const result = locationInputSchema.safeParse({
          ...value,
          latitude: coordinates.latitude.trim() ? Number(coordinates.latitude) : null,
          longitude: coordinates.longitude.trim() ? Number(coordinates.longitude) : null,
        });
        if (!result.success)
          setProblem(result.error.issues.map((issue) => issue.message).join(' '));
        else save.mutate(result.data);
      }}
    >
      <h3>{initial ? 'Chỉnh sửa địa điểm' : 'Địa điểm mới'}</h3>
      <p className="bke-note">
        Hợp đồng địa điểm chưa có khóa phiên bản. Hãy làm mới và phối hợp với người quản lý khác để
        tránh ghi đè đồng thời.
      </p>
      <fieldset disabled={save.isPending}>
        <div className="bke-form-grid">
          <Field label="Tên địa điểm *" wide>
            <input
              required
              minLength={2}
              maxLength={255}
              value={value.name}
              onChange={(event) => field('name', event.target.value)}
            />
          </Field>
          <Field label="Loại địa điểm">
            <select
              value={value.locationType}
              onChange={(event) =>
                field('locationType', event.target.value as LocationInput['locationType'])
              }
            >
              {Object.entries(locationLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Phạm vi xem">
            <select
              value={value.visibility}
              onChange={(event) =>
                field('visibility', event.target.value as LocationInput['visibility'])
              }
            >
              {Object.entries(visibilityLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {(
            [
              ['address', 'Địa chỉ'],
              ['commune', 'Xã/phường'],
              ['district', 'Quận/huyện'],
              ['province', 'Tỉnh/thành phố'],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                maxLength={255}
                value={value[key] ?? ''}
                onChange={(event) => field(key, event.target.value || null)}
              />
            </Field>
          ))}
          <Field label="Vĩ độ">
            <input
              type="number"
              step="any"
              min={-90}
              max={90}
              value={coordinates.latitude}
              onChange={(event) =>
                setCoordinates((current) => ({ ...current, latitude: event.target.value }))
              }
            />
          </Field>
          <Field label="Kinh độ">
            <input
              type="number"
              step="any"
              min={-180}
              max={180}
              value={coordinates.longitude}
              onChange={(event) =>
                setCoordinates((current) => ({ ...current, longitude: event.target.value }))
              }
            />
          </Field>
          <Field label="Mô tả (tối đa 255 ký tự)" wide>
            <textarea
              rows={3}
              maxLength={255}
              value={value.description ?? ''}
              onChange={(event) => field('description', event.target.value || null)}
            />
          </Field>
        </div>
        {problem && (
          <p className="bke-error" role="alert">
            {problem}
          </p>
        )}
        {save.isError && <EventError error={save.error} />}
        <div className="bke-actions">
          <button className="button button-primary" type="submit">
            {save.isPending ? 'Đang lưu…' : 'Lưu địa điểm'}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => confirmDiscard(onClose)}
          >
            Đóng biểu mẫu
          </button>
        </div>
      </fieldset>
    </form>
  );
}
