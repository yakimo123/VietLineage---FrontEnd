import { useId } from 'react';
import { MapPin } from 'lucide-react';
import { locationLabels } from '../model';
import { EventLocationMap } from './EventLocationMap';
import { PlaceSearch } from './PlaceSearch';
import { withPicked, type PlaceDraft } from './place-draft';
import '@/features/backend-members/api-members.css';
import './api-events.css';

const audience: Record<PlaceDraft['visibility'], string> = {
  MEMBERS_ONLY: 'Thành viên dòng họ',
  PRIVATE: 'Chỉ quản trị viên',
  PUBLIC: 'Mọi người đã đăng nhập',
};

/**
 * The fields of one clan place: an optional map lookup that fills the address and pins the spot,
 * then the record itself. `extended` adds the administrative parts, who sees it and a note.
 */
export function PlaceFields({
  place,
  onChange,
  nameError,
  extended = false,
}: {
  place: PlaceDraft;
  onChange: (next: PlaceDraft) => void;
  nameError?: string;
  extended?: boolean;
}) {
  const nameErrorId = useId();
  const set = <K extends keyof PlaceDraft>(key: K, value: PlaceDraft[K]) =>
    onChange({ ...place, [key]: value });
  const types = Object.keys(locationLabels) as PlaceDraft['locationType'][];
  const audiences = (Object.keys(audience) as PlaceDraft['visibility'][]).filter(
    (value) => value !== 'PUBLIC' || place.visibility === 'PUBLIC',
  );
  return (
    <>
      <PlaceSearch onPick={(picked) => onChange(withPicked(place, picked))} />
      <div className="api-place-map-preview">
        <EventLocationMap
          latitude={place.latitude}
          longitude={place.longitude}
          name={place.name.trim()}
        />
      </div>
      {place.latitude !== null && (
        <p className="api-place-pinned" role="status">
          <MapPin size={15} aria-hidden="true" />
          <span>Đã ghim vị trí trên bản đồ.</span>
          <button
            type="button"
            className="text-link"
            onClick={() => onChange({ ...place, latitude: null, longitude: null })}
          >
            Bỏ ghim
          </button>
        </p>
      )}
      <div className="form-grid">
        <label className="field">
          Tên địa điểm *
          <input
            className="input"
            maxLength={255}
            value={place.name}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? nameErrorId : undefined}
            placeholder="Ví dụ: Nhà thờ họ Lê Đình"
            onChange={(input) => set('name', input.target.value)}
          />
          {nameError && (
            <span className="field-error" id={nameErrorId} role="alert">
              {nameError}
            </span>
          )}
        </label>
        <label className="field">
          Loại địa điểm
          <select
            className="select"
            value={place.locationType}
            onChange={(input) =>
              set('locationType', input.target.value as PlaceDraft['locationType'])
            }
          >
            {types.map((type) => (
              <option key={type} value={type}>
                {locationLabels[type]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Địa chỉ
          <input
            className="input"
            maxLength={255}
            value={place.address}
            placeholder="Số nhà, thôn/xóm"
            onChange={(input) => set('address', input.target.value)}
          />
        </label>
        {extended && (
          <>
            <label className="field">
              Xã/phường
              <input
                className="input"
                maxLength={255}
                value={place.commune}
                placeholder="Ví dụ: Xã Tiên Điền"
                onChange={(input) => set('commune', input.target.value)}
              />
            </label>
            <label className="field">
              Quận/huyện
              <input
                className="input"
                maxLength={255}
                value={place.district}
                placeholder="Ví dụ: Huyện Nghi Xuân"
                onChange={(input) => set('district', input.target.value)}
              />
            </label>
          </>
        )}
        <label className="field">
          Tỉnh/thành
          <input
            className="input"
            maxLength={255}
            value={place.province}
            placeholder="Ví dụ: Hà Tĩnh"
            onChange={(input) => set('province', input.target.value)}
          />
        </label>
        {extended && (
          <>
            <label className="field">
              Ai được xem
              <select
                className="select"
                value={place.visibility}
                onChange={(input) =>
                  set('visibility', input.target.value as PlaceDraft['visibility'])
                }
              >
                {audiences.map((value) => (
                  <option key={value} value={value}>
                    {audience[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field api-place-wide">
              Ghi chú (không bắt buộc)
              <input
                className="input"
                maxLength={255}
                value={place.description}
                placeholder="Ví dụ: Đỗ xe ở sân nhà văn hóa thôn"
                onChange={(input) => set('description', input.target.value)}
              />
            </label>
          </>
        )}
      </div>
      {extended && place.visibility === 'PRIVATE' && (
        <small className="muted">
          Địa điểm chỉ quản trị viên thấy sẽ không gắn được vào sự kiện đã công bố.
        </small>
      )}
    </>
  );
}
