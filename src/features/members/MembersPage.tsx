import { useMemo, useState } from 'react';
import { ArrowUpRight, LayoutGrid, List, MapPin, Plus, Search, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { MemberPortrait } from './MemberPortrait';
import { formatLifeYears, matchesMemberSearch } from './data';
import { useMembers } from './repository';
import { useSession } from '@/features/auth/session';
import { canCreateMember } from './access';

export function MembersPage() {
  const { session } = useSession();
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const [search, setSearch] = useState('');
  const [generation, setGeneration] = useState('all');
  const [status, setStatus] = useState('all');
  const [gender, setGender] = useState('all');
  const [view, setView] = useState<'grid' | 'list'>('list');
  const viewGlide = useGlide<HTMLDivElement>(view);
  const generations = [...new Set(members.map((member) => member.generation))].sort(
    (a, b) => a - b,
  );
  const filtered = useMemo(
    () =>
      members.filter(
        (member) =>
          (generation === 'all' || member.generation === Number(generation)) &&
          (status === 'all' ||
            (status === 'living' ? !member.deathDate : Boolean(member.deathDate))) &&
          (gender === 'all' || member.gender === gender) &&
          matchesMemberSearch(member, search),
      ),
    [members, search, generation, status, gender],
  );
  const reset = () => {
    setSearch('');
    setGeneration('all');
    setStatus('all');
    setGender('all');
  };
  const activeFilters = [
    search.trim(),
    generation !== 'all',
    status !== 'all',
    gender !== 'all',
  ].filter(Boolean).length;

  if (isPending) return <PageLoading embedded />;
  if (isError)
    return (
      <EmptyState
        title="Chưa tải được thành viên"
        description="Dữ liệu chưa được tải đầy đủ. Thử tải lại để xem danh sách và thống kê."
        action={
          <button className="button button-secondary" onClick={() => void refetch()}>
            Thử lại
          </button>
        }
      />
    );

  return (
    <div className="members-page">
      <PageHeading
        title="Danh sách thành viên"
        description={`Tra cứu và quản lý hồ sơ của ${members.length} thành viên thuộc Dòng họ Nguyễn Đình.`}
        actions={
          canCreateMember(session?.user) && (
            <Link className="button button-primary" to="/members/new">
              <Plus size={18} />
              Thêm thành viên
            </Link>
          )
        }
      />
      <section className="members-summary card" aria-label="Thống kê thành viên">
        <div>
          <span>Tổng thành viên</span>
          <p>
            <strong>{members.length}</strong>
            <small>Thuộc {generations.length} đời</small>
          </p>
        </div>
        <div>
          <span>Đang sống</span>
          <p>
            <strong>{members.filter((member) => !member.deathDate).length}</strong>
            <small>Thành viên trong gia phả</small>
          </p>
        </div>
        <div>
          <span>Đã mất</span>
          <p>
            <strong>{members.filter((member) => member.deathDate).length}</strong>
            <small>Lưu giữ và tưởng nhớ</small>
          </p>
        </div>
        <div>
          <span>Hồ sơ mới</span>
          <p>
            <strong>{members.filter((member) => member.isDemoAddition).length}</strong>
            <small>Được thêm trên máy này</small>
          </p>
        </div>
      </section>
      <section className="members-toolbar card" aria-label="Tìm kiếm và bộ lọc">
        <div className="members-search-row">
          <label className="members-search">
            <Search size={19} aria-hidden="true" />
            <input
              className="input"
              aria-label="Tìm thành viên"
              placeholder="Tìm theo tên, quê quán hoặc mã thành viên…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="button button-ghost"
            onClick={reset}
            disabled={!activeFilters}
          >
            Đặt lại bộ lọc
          </button>
        </div>
        <div className="members-filters">
          <label className="field">
            Đời thứ
            <select
              className="select"
              aria-label="Lọc theo đời"
              value={generation}
              onChange={(event) => setGeneration(event.target.value)}
            >
              <option value="all">Tất cả các đời</option>
              {generations.map((value) => (
                <option value={value} key={value}>
                  Đời thứ {value}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Tình trạng
            <select
              className="select"
              aria-label="Lọc tình trạng"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="all">Tất cả tình trạng</option>
              <option value="living">Đang sống</option>
              <option value="deceased">Đã mất</option>
            </select>
          </label>
          <label className="field">
            Giới tính
            <select
              className="select"
              aria-label="Lọc giới tính"
              value={gender}
              onChange={(event) => setGender(event.target.value)}
            >
              <option value="all">Tất cả giới tính</option>
              <option value="male">Nam</option>
              <option value="female">Nữ</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <div className="members-filter-context">
            <Users size={20} />
            <span>
              Phạm vi gia phả<strong>Dòng họ Nguyễn Đình</strong>
            </span>
          </div>
        </div>
      </section>
      <>
        <div className="members-results-header">
          <div className="members-result-context">
            <p className="members-result-count" role="status" aria-live="polite">
              Hiển thị <strong>{filtered.length}</strong> trong {members.length} thành viên
            </p>
            <span className="members-filter-status">
              {activeFilters
                ? `${activeFilters} điều kiện đang áp dụng`
                : 'Tra cứu theo thông tin đã ghi nhận trong hồ sơ'}
            </span>
          </div>
          <div ref={viewGlide.ref} className="members-view-toggle" aria-label="Kiểu hiển thị">
            <button
              type="button"
              aria-label="Hiển thị dạng danh sách"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={20} />
            </button>
            <button
              type="button"
              aria-label="Hiển thị dạng lưới"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <LayoutGrid size={19} />
            </button>
            {viewGlide.pill}
          </div>
        </div>
        {members.length === 0 ? (
          <EmptyState
            title="Gia phả chưa có thành viên"
            description="Bổ sung hồ sơ đầu tiên để bắt đầu kết nối các thế hệ."
            action={
              canCreateMember(session?.user) ? (
                <Link className="button button-primary" to="/members/new">
                  <Plus size={17} />
                  Thêm thành viên
                </Link>
              ) : (
                <Link className="button button-secondary" to="/dashboard">
                  Về tổng quan dòng họ
                </Link>
              )
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Chưa tìm thấy thành viên"
            description="Thử một tên khác hoặc bỏ bộ lọc đời."
            action={
              <button className="button button-secondary" onClick={reset}>
                Xóa bộ lọc
              </button>
            }
          />
        ) : view === 'list' ? (
          <section className="card members-table-card">
            <div className="table-wrap">
              <table className="members-table" aria-label="Danh sách thành viên gia phả">
                <thead>
                  <tr>
                    <th scope="col">Thành viên</th>
                    <th scope="col">Mã định danh</th>
                    <th scope="col">Đời thứ</th>
                    <th scope="col">Năm sinh – mất</th>
                    <th scope="col">Quê quán</th>
                    <th scope="col">Tình trạng</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((member) => (
                    <tr key={member.id}>
                      <td>
                        <Link className="members-table-person" to={`/members/${member.id}`}>
                          <MemberPortrait member={member} />
                          <span>
                            <strong>{member.fullName}</strong>
                            <small>{member.occupation || 'Chưa bổ sung nghề nghiệp'}</small>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <code>VL-{member.id.toUpperCase()}</code>
                      </td>
                      <td>Đời thứ {member.generation}</td>
                      <td>{formatLifeYears(member)}</td>
                      <td>{member.hometown || 'Chưa bổ sung'}</td>
                      <td>
                        <Badge tone={member.deathDate ? 'neutral' : 'green'}>
                          {member.deathDate ? 'Đã mất' : 'Đang sống'}
                        </Badge>
                      </td>
                      <td>
                        <Link
                          className="members-table-action"
                          to={`/members/${member.id}`}
                          aria-label={`Xem hồ sơ ${member.fullName}`}
                        >
                          Xem hồ sơ
                          <ArrowUpRight size={15} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="members-table-footer">
              <span>{filtered.length} hồ sơ trong danh sách</span>
              <span>Dữ liệu gia đình hư cấu</span>
            </div>
          </section>
        ) : (
          <div className="members-collection members-collection--grid">
            {filtered.map((member) => (
              <Link to={`/members/${member.id}`} className="member-card card" key={member.id}>
                <div className="member-card-top">
                  <MemberPortrait member={member} size="lg" />
                  <Badge tone={member.deathDate ? 'neutral' : 'green'}>
                    {member.deathDate ? 'Đã mất' : 'Đang sống'}
                  </Badge>
                </div>
                <div className="member-card-main">
                  <span className="eyebrow">ĐỜI THỨ {member.generation}</span>
                  <h2>{member.fullName}</h2>
                  <p>
                    {formatLifeYears(member)} <span>·</span>{' '}
                    {member.occupation || 'Chưa bổ sung nghề nghiệp'}
                  </p>
                </div>
                <div className="member-card-footer">
                  <span>
                    <MapPin size={15} />
                    {member.hometown || 'Chưa bổ sung quê quán'}
                  </span>
                  <ArrowUpRight size={19} aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </>
    </div>
  );
}
