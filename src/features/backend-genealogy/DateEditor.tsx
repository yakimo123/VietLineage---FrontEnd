import { useId } from 'react';
import type { GenealogyDate } from '@/features/backend-workspace/model';

export function validateGenealogyDate(value: GenealogyDate | null | undefined) {
  if (!value) return;
  const { calendar, precision, qualifier, year, month, day, leapMonth, rangeStart, rangeEnd } =
    value;
  if (year != null && (!Number.isInteger(year) || year < 1 || year > 9999))
    throw new Error('Năm phải nằm trong 1–9999.');
  if (month != null && (!Number.isInteger(month) || month < 1 || month > 12))
    throw new Error('Tháng không hợp lệ.');
  if (
    day != null &&
    (!Number.isInteger(day) || day < 1 || day > (calendar === 'LUNAR' ? 30 : 31) || month == null)
  )
    throw new Error('Ngày không hợp lệ.');
  if (
    (precision === 'YEAR' && (year == null || month != null || day != null)) ||
    (precision === 'MONTH' && (year == null || month == null || day != null)) ||
    (precision === 'DAY' && (month == null || day == null)) ||
    (precision === 'UNKNOWN' && (year != null || month != null || day != null))
  )
    throw new Error('Các thành phần ngày chưa khớp độ chính xác đã chọn.');
  if (calendar === 'UNSPECIFIED' && (year != null || month != null || day != null))
    throw new Error('Chưa rõ lịch: chỉ lưu nguyên văn nguồn.');
  if (calendar === 'SOLAR' && leapMonth) throw new Error('Lịch dương không có tháng nhuận.');
  if (calendar === 'SOLAR' && month != null && day != null) {
    const check = new Date(0);
    check.setUTCFullYear(year ?? 2000, month - 1, day);
    check.setUTCHours(0, 0, 0, 0);
    if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day)
      throw new Error('Ngày dương lịch không tồn tại.');
  }
  if (qualifier === 'RANGE') {
    if (
      calendar !== 'SOLAR' ||
      precision !== 'UNKNOWN' ||
      (!rangeStart && !rangeEnd) ||
      (rangeStart && rangeEnd && rangeStart > rangeEnd)
    )
      throw new Error('Khoảng ngày cần lịch dương, ít nhất một mốc và đúng thứ tự.');
  } else if (rangeStart || rangeEnd) throw new Error('Chỉ khoảng ngày mới có hai mốc.');
  if ((qualifier === 'BEFORE' || qualifier === 'AFTER') && (calendar !== 'SOLAR' || year == null))
    throw new Error('Trước/sau yêu cầu năm dương lịch xác định.');
}
const empty: GenealogyDate = {
  calendar: 'SOLAR',
  precision: 'YEAR',
  qualifier: 'EXACT',
  year: null,
};
export function DateEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: GenealogyDate | null | undefined;
  onChange: (value: GenealogyDate | null) => void;
}) {
  const id = useId();
  const update = (patch: Partial<GenealogyDate>) => onChange({ ...(value ?? empty), ...patch });
  return (
    <fieldset className="bg-date">
      <legend>{label}</legend>
      <label className="bg-check">
        <input
          type="checkbox"
          checked={value != null}
          onChange={(e) => onChange(e.target.checked ? { ...empty } : null)}
        />
        Có dữ kiện ngày
      </label>
      {value && (
        <>
          <div className="bg-fields">
            <label>
              Lịch
              <select
                value={value.calendar}
                onChange={(e) =>
                  update(
                    e.target.value === 'UNSPECIFIED'
                      ? {
                          calendar: 'UNSPECIFIED',
                          precision: 'UNKNOWN',
                          qualifier: 'UNKNOWN',
                          year: null,
                          month: null,
                          day: null,
                          rangeStart: null,
                          rangeEnd: null,
                          leapMonth: false,
                        }
                      : { calendar: e.target.value as GenealogyDate['calendar'], leapMonth: false },
                  )
                }
              >
                <option value="SOLAR">Dương lịch</option>
                <option value="LUNAR">Âm lịch (giữ nguyên nguồn)</option>
                <option value="UNSPECIFIED">Chưa rõ lịch</option>
              </select>
            </label>
            <label>
              Mức xác định
              <select
                value={value.qualifier}
                onChange={(e) =>
                  update(
                    e.target.value === 'RANGE'
                      ? {
                          qualifier: 'RANGE',
                          calendar: 'SOLAR',
                          precision: 'UNKNOWN',
                          year: null,
                          month: null,
                          day: null,
                          leapMonth: false,
                        }
                      : {
                          qualifier: e.target.value as GenealogyDate['qualifier'],
                          rangeStart: null,
                          rangeEnd: null,
                        },
                  )
                }
              >
                {Object.entries({
                  EXACT: 'Chính xác',
                  APPROXIMATE: 'Khoảng',
                  BEFORE: 'Trước',
                  AFTER: 'Sau',
                  RANGE: 'Khoảng hai mốc',
                  UNKNOWN: 'Chưa xác định',
                }).map(([key, text]) => (
                  <option value={key} key={key}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Độ chính xác
              <select
                disabled={value.qualifier === 'RANGE' || value.calendar === 'UNSPECIFIED'}
                value={value.precision}
                onChange={(e) =>
                  update({
                    precision: e.target.value as GenealogyDate['precision'],
                    year: e.target.value === 'UNKNOWN' ? null : value.year,
                    month: ['UNKNOWN', 'YEAR'].includes(e.target.value) ? null : value.month,
                    day: e.target.value === 'DAY' ? value.day : null,
                  })
                }
              >
                <option value="YEAR">Chỉ năm</option>
                <option value="MONTH">Tháng và năm</option>
                <option value="DAY">Ngày, tháng (năm tùy nguồn)</option>
                <option value="UNKNOWN">Nguyên văn / chưa rõ</option>
              </select>
            </label>
            {value.precision !== 'UNKNOWN' && (
              <label>
                Năm
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={value.year ?? ''}
                  onChange={(e) => update({ year: e.target.value ? Number(e.target.value) : null })}
                />
              </label>
            )}
            {['MONTH', 'DAY'].includes(value.precision) && (
              <label>
                Tháng
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={value.month ?? ''}
                  onChange={(e) =>
                    update({ month: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </label>
            )}
            {value.precision === 'DAY' && (
              <label>
                Ngày
                <input
                  type="number"
                  min={1}
                  max={value.calendar === 'LUNAR' ? 30 : 31}
                  value={value.day ?? ''}
                  onChange={(e) => update({ day: e.target.value ? Number(e.target.value) : null })}
                />
              </label>
            )}
            {value.qualifier === 'RANGE' && (
              <>
                <label>
                  Từ ngày
                  <input
                    type="date"
                    value={value.rangeStart ?? ''}
                    onChange={(e) => update({ rangeStart: e.target.value || null })}
                  />
                </label>
                <label>
                  Đến ngày
                  <input
                    type="date"
                    value={value.rangeEnd ?? ''}
                    onChange={(e) => update({ rangeEnd: e.target.value || null })}
                  />
                </label>
              </>
            )}
          </div>
          {value.calendar === 'LUNAR' && (
            <label className="bg-check">
              <input
                type="checkbox"
                checked={value.leapMonth === true}
                onChange={(e) => update({ leapMonth: e.target.checked })}
              />
              Tháng nhuận
            </label>
          )}
          <label htmlFor={id}>
            Nguyên văn nguồn
            <input
              id={id}
              maxLength={500}
              value={value.rawText ?? ''}
              onChange={(e) => update({ rawText: e.target.value || null })}
            />
          </label>
          <small>Không tự chuyển ngày âm hoặc gán 01/01 khi chỉ biết năm.</small>
        </>
      )}
    </fieldset>
  );
}
