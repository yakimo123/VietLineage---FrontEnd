import { useId, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { kinshipGroups } from './kinship-catalog';
import { defaultTerm, overrideProblem, type Vocabulary } from './kinship-terms';
import './kinship-overrides.css';

const normalized = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim();

export function KinshipOverridesEditor({
  vocabulary,
  junior,
  value,
  onChange,
  disabled,
}: {
  vocabulary: Vocabulary;
  junior: string;
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [groupId, setGroupId] = useState<string>('parents');
  const [search, setSearch] = useState('');
  const [customOnly, setCustomOnly] = useState(false);
  const count = kinshipGroups
    .flatMap((group) => [...group.terms])
    .filter((item) => value[item.term]?.trim()).length;
  const query = normalized(search);
  const groups = kinshipGroups
    .map((group) => ({
      ...group,
      terms: group.terms.filter(
        (item) =>
          (!customOnly || !!value[item.term]?.trim()) &&
          (!query ||
            normalized(
              `${item.who} ${defaultTerm(vocabulary, item.term, junior, value) ?? ''} ${value[item.term] ?? ''}`,
            ).includes(query)),
      ),
    }))
    .filter((group) => (query || customOnly || group.id === groupId) && group.terms.length);
  function reset(keys: string[]) {
    if (disabled) return;
    const next = { ...value };
    keys.forEach((key) => {
      delete next[key];
    });
    onChange(next);
  }
  return (
    <details className="kinship-overrides">
      <summary>
        Tùy chỉnh cách gọi từng vai vế{' '}
        <span>{count ? `${count} cách gọi riêng` : '65 quan hệ'}</span>
      </summary>
      <p className="api-settings-hint">
        Chọn nhóm quan hệ cần sửa. Để trống để dùng cách gọi mặc định; chỉ thay đổi cách xưng hô,
        không thay đổi quan hệ trong cây.
      </p>
      <div className="kinship-overrides-tools">
        <label className="kinship-overrides-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Tìm quan hệ</span>
          <input
            className="input"
            type="search"
            placeholder="Tìm ông bà, chị dâu, anh họ…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="kinship-overrides-filter">
          <input
            type="checkbox"
            checked={customOnly}
            onChange={(event) => setCustomOnly(event.target.checked)}
          />
          Chỉ cách gọi riêng ({count})
        </label>
      </div>
      <div className="kinship-overrides-layout">
        <nav className="kinship-overrides-groups" aria-label="Nhóm quan hệ xưng hô">
          {kinshipGroups.map((group) => {
            const custom = group.terms.filter((item) => value[item.term]?.trim()).length;
            return (
              <button
                key={group.id}
                type="button"
                aria-pressed={!query && !customOnly && groupId === group.id}
                onClick={() => {
                  setGroupId(group.id);
                  setSearch('');
                  setCustomOnly(false);
                }}
              >
                <span>{group.title}</span>
                <small>
                  {custom ? `${custom}/${group.terms.length} đã chỉnh` : group.terms.length}
                </small>
              </button>
            );
          })}
        </nav>
        <div className="kinship-overrides-content">
          {!groups.length && (
            <p role="status" className="kinship-overrides-empty">
              {customOnly
                ? 'Chưa có cách gọi riêng phù hợp.'
                : 'Không tìm thấy quan hệ phù hợp. Thử từ khóa khác.'}
            </p>
          )}
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`${id}-${group.id}`}>
              <header className="kinship-overrides-heading">
                <h3 id={`${id}-${group.id}`}>{group.title}</h3>
                <button
                  type="button"
                  className="text-link"
                  disabled={disabled || !group.terms.some((item) => !!value[item.term])}
                  onClick={() => reset(group.terms.map((item) => item.term))}
                >
                  Dùng mặc định {query || customOnly ? 'các mục đang hiện' : 'cả nhóm'}
                </button>
              </header>
              {group.terms.map((item) => {
                const current = value[item.term] ?? '';
                const fallback = defaultTerm(vocabulary, item.term, junior, value);
                const error = overrideProblem(current);
                const fieldId = `${id}-${item.term}`;
                return (
                  <div
                    key={item.term}
                    className={`kinship-override-row${current.trim() ? ' is-custom' : ''}`}
                  >
                    <label htmlFor={fieldId}>
                      <strong>{item.who}</strong>
                      <small id={`${fieldId}-hint`}>
                        Mặc định: {fallback ?? 'Gia đình tự chọn theo địa phương'}
                      </small>
                    </label>
                    <div className="kinship-override-control">
                      <input
                        id={fieldId}
                        aria-label={item.who}
                        disabled={disabled}
                        className="input"
                        value={current}
                        placeholder={fallback ?? 'Nhập cách gọi của gia đình'}
                        aria-invalid={!!error}
                        aria-describedby={`${fieldId}-hint${error ? ` ${fieldId}-error` : ''}`}
                        onChange={(event) =>
                          onChange({ ...value, [item.term]: event.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="kinship-override-reset"
                        disabled={disabled || !current}
                        title="Dùng mặc định"
                        aria-label={`Dùng mặc định cho ${item.who.toLowerCase()}`}
                        onClick={() => reset([item.term])}
                      >
                        <RotateCcw size={16} aria-hidden="true" />
                      </button>
                      {error && (
                        <span className="field-error" role="alert" id={`${fieldId}-error`}>
                          {error}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </div>
      <p className="api-settings-hint">
        Thứ bậc và nhánh nội/ngoại vẫn dựa vào dữ liệu gia phả. Khi thiếu dữ kiện, hệ thống giữ mô
        tả quan hệ thay vì đoán cách gọi.
      </p>
    </details>
  );
}
