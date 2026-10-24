import { useState } from 'react';
import { GitFork, Info, Search, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatLifeYears } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import { Avatar, Badge } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import {
  descendantLevels,
  filterGenerationMembers,
  formatRelativeGeneration,
  traceDescendantPath,
  traceLineage,
  type GenerationFilters,
  type LineageSide,
} from './generation';
import { findRelationship } from './relationship';

export function GenerationLookup({
  members,
  selectedId,
  onSelect,
}: {
  members: Member[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [defaultAnchorId] = useState(
    () =>
      traceLineage(members, selectedId || members[0]?.id || '', 'paternal').people[0]?.id ??
      members[0]?.id ??
      '',
  );
  const [draft, setDraft] = useState<GenerationFilters>(() => ({
    query: members.find((person) => person.id === selectedId)?.fullName ?? '',
    ordinal: '',
    relativeLevel: '',
    anchorId: defaultAnchorId,
  }));
  const [applied, setApplied] = useState<GenerationFilters | null>(null);
  const [side, setSide] = useState<LineageSide | 'search'>('paternal');
  const sideGlide = useGlide<HTMLDivElement>(side);
  const [status, setStatus] = useState('all');
  const member = members.find((person) => person.id === selectedId);
  const lineage =
    side === 'search' && applied
      ? { people: traceDescendantPath(members, applied.anchorId, selectedId), cyclic: false }
      : traceLineage(members, selectedId, side === 'maternal' ? 'maternal' : 'paternal');
  const anchor =
    side === 'search' && applied
      ? members.find((person) => person.id === applied.anchorId)
      : lineage.people[0];
  const levels =
    anchor && !lineage.cyclic ? descendantLevels(members, anchor.id) : new Map<string, number>();
  const level = levels.get(selectedId);
  const ordinalOptions = [...new Set(members.map((person) => person.generation))].sort(
    (a, b) => a - b,
  );
  const relativeOptions = [...new Set(descendantLevels(members, draft.anchorId).values())].sort(
    (a, b) => a - b,
  );
  const results = applied ? filterGenerationMembers(members, applied) : [];
  const resultLevels = applied
    ? descendantLevels(members, applied.anchorId)
    : new Map<string, number>();
  const cohort = members.filter(
    (person) =>
      person.id !== selectedId &&
      level !== undefined &&
      levels.get(person.id) === level &&
      (status === 'all' || (status === 'living' ? !person.deathDate : Boolean(person.deathDate))),
  );

  return (
    <>
      <form
        className="relationship-form card generation-lookup-form"
        onSubmit={(event) => {
          event.preventDefault();
          const filters = { ...draft, query: draft.query.trim() };
          const matches = filterGenerationMembers(members, filters);
          setApplied(filters);
          setSide('search');
          setStatus('all');
          onSelect(
            matches.some((person) => person.id === selectedId)
              ? selectedId
              : (matches[0]?.id ?? ''),
          );
        }}
      >
        <h2>Tra cứu thành viên trong gia phả</h2>
        <div className="generation-search">
          <label className="field">
            Tên hoặc mã thành viên
            <input
              className="input"
              type="search"
              placeholder="Nhập tên hoặc mã VL-…"
              value={draft.query}
              onChange={(event) => setDraft({ ...draft, query: event.target.value })}
            />
          </label>
          <label className="field">
            Đời thứ
            <select
              className="select"
              value={draft.ordinal}
              onChange={(event) => setDraft({ ...draft, ordinal: event.target.value })}
            >
              <option value="">Tất cả các Đời</option>
              {ordinalOptions.map((ordinal) => (
                <option value={ordinal} key={ordinal}>
                  Đời thứ {ordinal}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Thế hệ
            <select
              className="select"
              value={draft.relativeLevel}
              onChange={(event) => setDraft({ ...draft, relativeLevel: event.target.value })}
            >
              <option value="">Tất cả thế hệ</option>
              {relativeOptions.map((relative) => (
                <option value={relative} key={relative}>
                  {formatRelativeGeneration(relative)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Mốc tính thế hệ
            <select
              className="select"
              value={draft.anchorId}
              onChange={(event) =>
                setDraft({ ...draft, anchorId: event.target.value, relativeLevel: '' })
              }
            >
              {members.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="generation-search-help">
          Đời thứ theo hồ sơ đã lưu. Thế hệ tính theo liên kết cha/mẹ từ mốc đã chọn; không suy ra
          từ tuổi hay quan hệ hôn phối.
        </p>
        <div className="relationship-form-actions">
          <button
            className="button button-ghost"
            type="button"
            onClick={() => {
              onSelect('');
              setDraft({ query: '', ordinal: '', relativeLevel: '', anchorId: defaultAnchorId });
              setApplied(null);
              setStatus('all');
              setSide('paternal');
            }}
          >
            Đặt lại bộ lọc
          </button>
          <button className="button button-primary" type="submit">
            <Search size={17} />
            Tra cứu
          </button>
        </div>
      </form>
      {applied && (
        <section
          className="card generation-cohort generation-search-results"
          aria-labelledby="generation-results-title"
        >
          <div className="generation-cohort-heading">
            <div>
              <h2 id="generation-results-title">Kết quả tra cứu</h2>
              <p role="status">
                Tìm thấy {results.length} thành viên · Mốc:{' '}
                {members.find((person) => person.id === applied.anchorId)?.fullName ??
                  'Chưa xác định'}
              </p>
            </div>
          </div>
          {results.length > 0 ? (
            <div className="table-wrap">
              <table aria-label="Kết quả tra cứu thành viên">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Mã định danh</th>
                    <th>Đời thứ</th>
                    <th>Thế hệ theo mốc</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((person) => (
                    <tr key={person.id} data-selected={person.id === selectedId}>
                      <td>
                        <Link to={`/members/${person.id}`}>{person.fullName}</Link>
                      </td>
                      <td>
                        <code>VL-{person.id.toUpperCase()}</code>
                      </td>
                      <td>Đời thứ {person.generation}</td>
                      <td>{formatRelativeGeneration(resultLevels.get(person.id))}</td>
                      <td>
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-label={`Xem kết quả của ${person.fullName}`}
                          onClick={() => {
                            onSelect(person.id);
                            setSide('search');
                            setStatus('all');
                          }}
                          aria-pressed={person.id === selectedId}
                        >
                          {person.id === selectedId ? 'Đang xem' : 'Xem kết quả'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="generation-cohort-empty">
              Không có thành viên phù hợp. Hãy thử tên hoặc mã khác, thay đổi Đời/Thế hệ hoặc đặt
              lại bộ lọc.
            </p>
          )}
        </section>
      )}
      {!member && !applied && (
        <div className="relationship-prompt card">
          <Search size={29} aria-hidden="true" />
          <h2>Tìm thành viên trong gia phả</h2>
          <p>Nhập tên, mã hoặc chọn Đời/Thế hệ rồi nhấn “Tra cứu” để xem kết quả.</p>
        </div>
      )}
      {member && (
        <>
          <section className="generation-profile card">
            <Avatar name={member.fullName} size="lg" />
            <div>
              <div className="inline-actions">
                <h2>{member.fullName}</h2>
                <code>VL-{member.id.toUpperCase()}</code>
                <Badge tone={member.deathDate ? 'neutral' : 'green'}>
                  {member.deathDate ? 'Đã mất' : 'Đang sống'}
                </Badge>
              </div>
              <p>
                Năm sinh: {member.birthDate.slice(0, 4)} · Thân phụ:{' '}
                {members.find((person) => person.id === member.fatherId)?.fullName ??
                  'Chưa ghi nhận'}{' '}
                · Thân mẫu:{' '}
                {members.find((person) => person.id === member.motherId)?.fullName ??
                  'Chưa ghi nhận'}
              </p>
            </div>
            <div className="generation-profile-actions">
              <Link className="button button-secondary" to={`/members/${member.id}`}>
                <UserRound size={16} />
                Xem hồ sơ thành viên
              </Link>
              <Link className="button button-primary" to={`/tree?focus=${member.id}`}>
                <GitFork size={16} />
                Xem trên cây gia phả
              </Link>
            </div>
          </section>
          <div
            ref={sideGlide.ref}
            className="generation-side-tabs"
            aria-label="Tuyến huyết thống đang xem"
          >
            {applied && (
              <button
                type="button"
                aria-pressed={side === 'search'}
                onClick={() => setSide('search')}
              >
                <Search size={17} />
                <span>
                  Theo mốc tra cứu
                  <small>
                    {members.find((person) => person.id === applied.anchorId)?.fullName}
                  </small>
                </span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={side === 'paternal'}
              onClick={() => setSide('paternal')}
            >
              <GitFork size={17} />
              <span>
                Bên nội – Họ cha<small>Theo các liên kết cha đã ghi nhận</small>
              </span>
            </button>
            <button
              type="button"
              aria-pressed={side === 'maternal'}
              onClick={() => setSide('maternal')}
            >
              <GitFork size={17} />
              <span>
                Bên ngoại – Họ mẹ<small>Bắt đầu từ hồ sơ mẹ đã ghi nhận</small>
              </span>
            </button>
            {sideGlide.pill}
          </div>
          <div className="generation-stat-grid">
            <section className="card">
              <span>ĐỜI THỨ</span>
              <h2>Đời thứ {member.generation}</h2>
              <p>Thứ tự truyền đời trong hồ sơ Dòng họ Nguyễn Đình.</p>
            </section>
            <section className="card">
              <span>THẾ HỆ</span>
              <h2>{formatRelativeGeneration(level)}</h2>
              <p>Vị trí huyết thống tương đối so với mốc đang hiển thị.</p>
            </section>
            <section className="card">
              <span>MỐC PHẢ HỆ</span>
              <h2>{lineage.cyclic ? 'Cần kiểm tra liên kết' : anchor?.fullName}</h2>
              <p>
                {lineage.cyclic
                  ? 'Tuyến cha mẹ có vòng lặp; chưa thể xác định thế hệ.'
                  : anchor
                    ? `Đời thứ ${anchor.generation} · ${side === 'search' ? 'Mốc đã chọn khi tra cứu.' : 'Người đầu tiên có hồ sơ trên tuyến này.'}`
                    : 'Chưa ghi nhận mốc phù hợp.'}
              </p>
            </section>
          </div>
          <div className="generation-lineage-layout">
            <section className="relationship-result card">
              <h2 className="relationship-section-title">
                <GitFork size={20} />
                {side === 'search'
                  ? 'Tuyến huyết thống theo mốc tra cứu'
                  : `Tuyến huyết thống ${side === 'paternal' ? 'bên nội' : 'bên ngoại'}`}
              </h2>
              <div className="relationship-path-scroll">
                {lineage.people.length === 0 && (
                  <p className="generation-search-help">
                    Chưa có tuyến huyết thống xác định từ mốc {anchor?.fullName} đến thành viên này
                    trong hồ sơ hiện tại.
                  </p>
                )}
                <ol className="relationship-path">
                  {lineage.people.map((person, index) => (
                    <li key={person.id}>
                      {index > 0 && (
                        <span className="relationship-step-label">
                          {lineage.people[index].motherId === lineage.people[index - 1].id
                            ? 'Mẹ của'
                            : 'Cha của'}
                          <span />
                        </span>
                      )}
                      <Link
                        className={`relationship-person${person.id === selectedId ? ' relationship-person-end' : index === 0 ? ' relationship-person-anchor' : ''}`}
                        to={`/members/${person.id}`}
                      >
                        {(person.id === selectedId || index === 0) && (
                          <span className="generation-node-label">
                            {person.id === selectedId ? 'Đang tra cứu' : 'Mốc phả hệ'}
                          </span>
                        )}
                        <strong>{person.fullName}</strong>
                        <code>VL-{person.id.toUpperCase()}</code>
                        <small>
                          Đời thứ {person.generation} ·{' '}
                          {formatRelativeGeneration(levels.get(person.id))}
                        </small>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
            <aside className="relationship-explanation generation-explanation card">
              <h3>
                <Info size={18} />
                Cách hiểu kết quả
              </h3>
              <ul>
                <li>
                  <strong>Đời thứ</strong> là thứ tự truyền đời đã lưu trong phạm vi dòng họ, không
                  thay đổi khi đổi tuyến đang xem.
                </li>
                <li>
                  <strong>Thế hệ</strong> được tính từ mốc hồ sơ trên tuyến đã chọn, không phải Đời
                  thứ trừ một.
                </li>
                <li>Quan hệ hôn phối không tạo ra thế hệ huyết thống.</li>
                <li>
                  Không suy đoán tổ tiên khi thiếu hồ sơ; bên ngoại hiện chỉ xét các liên kết mẹ/cha
                  đang có, chưa phải một gia phả dòng họ khác.
                </li>
              </ul>
            </aside>
          </div>
          <section className="card generation-cohort">
            <div className="generation-cohort-heading">
              <div>
                <h2>
                  Thành viên cùng {level === undefined ? 'thế hệ' : formatRelativeGeneration(level)}
                </h2>
                <p>
                  {level === undefined
                    ? 'Chưa xác định được thế hệ theo mốc này nên chưa thể lập danh sách cùng thế hệ.'
                    : `Cùng cấp huyết thống so với ${anchor?.fullName}; không gộp người chỉ trùng số Đời.`}
                </p>
              </div>
              <label className="field">
                Tình trạng
                <select
                  className="select"
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="all">Tất cả</option>
                  <option value="living">Đang sống</option>
                  <option value="deceased">Đã mất</option>
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Mã định danh</th>
                    <th>Năm sinh – mất</th>
                    <th>Quan hệ</th>
                    <th>Đời thứ</th>
                    <th>Thế hệ</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {cohort.map((person) => (
                    <tr key={person.id}>
                      <td>
                        <Link to={`/members/${person.id}`}>{person.fullName}</Link>
                      </td>
                      <td>
                        <code>VL-{person.id.toUpperCase()}</code>
                      </td>
                      <td>{formatLifeYears(person)}</td>
                      <td>
                        {findRelationship(members, selectedId, person.id)?.label ?? 'Chưa xác định'}
                      </td>
                      <td>Đời thứ {person.generation}</td>
                      <td>{formatRelativeGeneration(levels.get(person.id))}</td>
                      <td>
                        <Link to={`/tree?focus=${person.id}`}>Xem trên cây</Link>
                      </td>
                    </tr>
                  ))}
                  {cohort.length === 0 && (
                    <tr>
                      <td colSpan={7} className="generation-cohort-empty">
                        Chưa có thành viên khác cùng thế hệ đáp ứng bộ lọc trong dữ liệu hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
