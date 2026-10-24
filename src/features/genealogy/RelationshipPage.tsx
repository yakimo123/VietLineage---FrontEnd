import { useEffect, useState } from 'react';
import { ArrowLeftRight, ChevronDown, Download, GitFork, Info, Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatLifeYears } from '@/features/members/data';
import { useMembers } from '@/features/members/repository';
import type { Member } from '@/features/members/types';
import { Avatar, Badge, EmptyState, PageHeading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { findRelationship } from './relationship';
import { GenerationLookup } from './GenerationLookup';
import { useSession } from '@/features/auth/session';
import { canCreateMember } from '@/features/members/access';
import { downloadRelationship } from './relationship-export';

function MemberSelector({
  id,
  label,
  value,
  members,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  members: Member[];
  onChange: (value: string) => void;
}) {
  const person = members.find((member) => member.id === value);
  return (
    <label className="field relationship-member-field" htmlFor={id}>
      <span>{label}</span>
      <span className="relationship-select-box">
        <Avatar name={person?.fullName ?? 'Thành viên'} />
        <span className="relationship-select-copy">
          <strong>{person?.fullName ?? 'Chọn thành viên'}</strong>
          <small>
            {person
              ? `Đời thứ ${person.generation} · ${formatLifeYears(person)}`
              : 'Tìm người trong gia phả'}
          </small>
        </span>
        <select
          id={id}
          aria-label={label}
          value={person?.id ?? ''}
          onChange={(event) => onChange(event.target.value)}
          required
        >
          <option value="">Chọn thành viên</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.fullName} · Đời {member.generation}
            </option>
          ))}
        </select>
        <span className="relationship-select-chevron" aria-hidden="true">
          <ChevronDown size={18} />
        </span>
      </span>
    </label>
  );
}

export function RelationshipPage() {
  const { session } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [fromId, setFromId] = useState(searchParams.get('from') ?? 'an');
  const [toId, setToId] = useState(searchParams.get('to') ?? 'nam');
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const knownIds = new Set(members.map((member) => member.id));
  const requestedFrom = searchParams.get('from') ?? 'an';
  const requestedTo = searchParams.get('to') ?? 'nam';
  useEffect(() => {
    // A browser history entry is also a selection change, not only a URL change.
    setFromId(requestedFrom);
    setToId(requestedTo);
  }, [requestedFrom, requestedTo]);
  const submitted = Boolean(
    fromId &&
    toId &&
    fromId === requestedFrom &&
    toId === requestedTo &&
    knownIds.has(fromId) &&
    knownIds.has(toId),
  );
  const result = submitted ? findRelationship(members, fromId, toId) : null;
  const from = members.find((member) => member.id === fromId);
  const to = members.find((member) => member.id === toId);
  const generationsView = searchParams.get('view') === 'generations';
  const viewGlide = useGlide<HTMLDivElement>(generationsView);
  const reset = () => {
    setFromId('');
    setToId('');
    setSearchParams({ ...(generationsView ? { view: 'generations' } : {}), from: '', to: '' });
  };
  const compare = (person: Member) => (
    <section className="relationship-comparison-person" key={person.id}>
      <h4>
        <Avatar name={person.fullName} size="sm" />
        {person.fullName}
      </h4>
      <dl>
        <div>
          <dt>Mã thành viên</dt>
          <dd>VL-{person.id.toUpperCase()}</dd>
        </div>
        <div>
          <dt>Đời thứ</dt>
          <dd>{person.generation}</dd>
        </div>
        <div>
          <dt>Năm sinh – mất</dt>
          <dd>{formatLifeYears(person)}</dd>
        </div>
        <div>
          <dt>Thân phụ</dt>
          <dd>
            {members.find((member) => member.id === person.fatherId)?.fullName ?? 'Chưa ghi nhận'}
          </dd>
        </div>
        <div>
          <dt>Thân mẫu</dt>
          <dd>
            {members.find((member) => member.id === person.motherId)?.fullName ?? 'Chưa ghi nhận'}
          </dd>
        </div>
      </dl>
    </section>
  );

  return (
    <div className="relationship-page">
      <PageHeading
        title={generationsView ? 'Tra cứu Đời & Thế hệ' : 'Tìm kiếm quan hệ'}
        description={
          generationsView
            ? 'Tìm thành viên theo Đời và xác định vị trí trên tuyến gia phả đã ghi nhận.'
            : 'Tra cứu mối liên hệ huyết thống hoặc hôn phối giữa hai thành viên trong gia phả.'
        }
        actions={
          <div ref={viewGlide.ref} className="relationship-view-tabs">
            <button
              type="button"
              aria-pressed={!generationsView}
              onClick={() => setSearchParams({ from: fromId, to: toId })}
            >
              Quan hệ giữa hai người
            </button>
            <button
              type="button"
              aria-pressed={generationsView}
              onClick={() => setSearchParams({ view: 'generations', from: fromId, to: toId })}
            >
              Tra cứu Đời & Thế hệ
            </button>
            {viewGlide.pill}
          </div>
        }
      />
      <p className="relationship-scope">Phạm vi: Dòng họ Nguyễn Đình</p>
      {isPending ? (
        <p role="status" className="muted">
          Đang tải thành viên…
        </p>
      ) : isError ? (
        <EmptyState
          title="Chưa tải được thành viên"
          action={
            <button className="button button-secondary" onClick={() => void refetch()}>
              Thử lại
            </button>
          }
        />
      ) : members.length === 0 ? (
        <EmptyState
          title="Chưa có thành viên"
          action={
            canCreateMember(session?.user) && (
              <Link className="button button-primary" to="/members/new">
                Thêm thành viên
              </Link>
            )
          }
        />
      ) : generationsView ? (
        <GenerationLookup
          members={members}
          selectedId={fromId}
          onSelect={(id) => {
            setFromId(id);
            setSearchParams({ view: 'generations', from: id, to: toId });
          }}
        />
      ) : (
        <>
          <form
            className="relationship-form card"
            onSubmit={(event) => {
              event.preventDefault();
              if (knownIds.has(fromId) && knownIds.has(toId))
                setSearchParams({ from: fromId, to: toId });
            }}
          >
            <h2>Chọn hai thành viên cần tra cứu</h2>
            <div className="relationship-fields">
              <MemberSelector
                id="relationship-from"
                label="Người thứ nhất"
                value={fromId}
                members={members}
                onChange={setFromId}
              />
              <button
                className="relationship-swap"
                type="button"
                aria-label="Đổi vị trí hai thành viên"
                title="Đổi vị trí"
                disabled={!fromId || !toId}
                onClick={() => {
                  setFromId(toId);
                  setToId(fromId);
                }}
              >
                <ArrowLeftRight size={20} />
              </button>
              <MemberSelector
                id="relationship-to"
                label="Người thứ hai"
                value={toId}
                members={members}
                onChange={setToId}
              />
            </div>
            <div className="relationship-form-actions">
              <span className="muted">
                Phạm vi liên kết: <strong>Huyết thống và hôn phối</strong>
              </span>
              <div>
                <button className="button button-ghost" type="button" onClick={reset}>
                  Đặt lại
                </button>
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={!knownIds.has(fromId) || !knownIds.has(toId)}
                >
                  <Search size={17} />
                  Tìm quan hệ
                </button>
              </div>
            </div>
          </form>
          <div className="relationship-output" aria-live="polite">
            {submitted && result && from && to ? (
              <section className="relationship-result card">
                <div className="relationship-result-head">
                  <h2>Kết quả quan hệ</h2>
                  <span>
                    <i />
                    Kết quả từ dữ liệu gia phả
                  </span>
                </div>
                <div className="relationship-conclusion">
                  <h3>{result.label}</h3>
                  <p>
                    {from.id === to.id ? (
                      <>
                        Hai lựa chọn cùng là hồ sơ <strong>{from.fullName}</strong>.
                      </>
                    ) : result.label === 'Cùng là cha mẹ của một người con' ? (
                      <>
                        <strong>{from.fullName}</strong> và <strong>{to.fullName}</strong> cùng là
                        cha mẹ của một người con đã ghi nhận; chưa khẳng định quan hệ hôn phối.
                      </>
                    ) : (
                      <>
                        <strong>{to.fullName}</strong> là {result.label.toLowerCase()} của{' '}
                        <strong>{from.fullName}</strong>.
                      </>
                    )}
                  </p>
                  <div className="inline-actions">
                    <Badge tone="green">
                      {result.steps.some((step) => step.kind === 'spouse')
                        ? 'Có liên kết hôn phối'
                        : 'Liên kết gia đình'}
                    </Badge>
                    {from.generation === to.generation && (
                      <Badge tone="neutral">Cùng Đời thứ {from.generation}</Badge>
                    )}
                    <Badge tone="neutral">{result.steps.length} liên kết</Badge>
                  </div>
                </div>
                <h3 className="relationship-section-title">
                  <GitFork size={20} />
                  Đường dẫn quan hệ
                </h3>
                <div className="relationship-path-scroll">
                  <ol className="relationship-path">
                    {result.people.map((person, index) => (
                      <li key={`${person.id}-${index}`}>
                        {index > 0 && (
                          <span className="relationship-step-label">
                            {result.steps[index - 1].label}
                            <span />
                          </span>
                        )}
                        <Link
                          className={`relationship-person${index === 0 || index === result.people.length - 1 ? ' relationship-person-end' : ''}`}
                          to={`/members/${person.id}`}
                        >
                          <strong>{person.fullName}</strong>
                          <code>VL-{person.id.toUpperCase()}</code>
                          <small>Đời thứ {person.generation}</small>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>
                <h3 className="relationship-section-title">
                  <ArrowLeftRight size={20} />
                  So sánh hai thành viên
                </h3>
                <div className="relationship-comparison">
                  {compare(from)}
                  {from.id !== to.id && compare(to)}
                </div>
                <div className="relationship-explanation">
                  <h4>
                    <Info size={17} />
                    Cách hiểu kết quả tra cứu
                  </h4>
                  <ul>
                    <li>“Đời thứ” là thứ tự truyền đời được ghi trong hồ sơ dòng họ.</li>
                    <li>Mối quan hệ được gọi theo góc nhìn của người thứ nhất.</li>
                    <li>
                      Đường dẫn thể hiện chuỗi liên kết ngắn nhất qua cha, mẹ, con và vợ/chồng.
                    </li>
                    <li>Chỉ các quan hệ đã được ghi nhận trong gia phả được xét.</li>
                  </ul>
                </div>
                <div className="relationship-result-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => document.getElementById('relationship-from')?.focus()}
                  >
                    Tra cứu lại
                  </button>
                  <Link className="button button-primary" to={`/tree?focus=${from.id}`}>
                    <GitFork size={17} />
                    Xem trên cây gia phả
                  </Link>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => downloadRelationship(result)}
                  >
                    <Download size={17} />
                    Xuất sơ đồ quan hệ
                  </button>
                </div>
              </section>
            ) : submitted ? (
              <EmptyState
                title="Chưa tìm thấy quan hệ đã ghi nhận"
                description="Hai hồ sơ chưa được nối với nhau qua cha, mẹ, con hoặc vợ/chồng trong dữ liệu hiện có."
              />
            ) : (
              <div className="relationship-prompt card">
                <Search size={29} aria-hidden="true" />
                <h2>Khám phá mối liên kết</h2>
                <p>Chọn hai thành viên rồi nhấn “Tìm quan hệ” để xem đường nối trong gia đình.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
