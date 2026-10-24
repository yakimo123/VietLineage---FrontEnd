import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  GitFork,
  Heart,
  MapPin,
  Pencil,
  QrCode,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Avatar, Badge, EmptyState, PageLoading } from '@/shared/ui';
import { formatLifeYears, formatMemberDate } from './data';
import { useMembers } from './repository';
import type { Member } from './types';
import { useSession } from '@/features/auth/session';
import { canEditMember } from './access';
import { PersonalProfileDetails } from './PersonalProfileDetails';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { useGlide } from '@/shared/lib/glide';
import { memberProfileTabs, resolveProfileTab, type MemberProfileTab } from './profile-tabs';

export function MemberDetailPage() {
  const { session } = useSession();
  const { memberId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const member = members.find((person) => person.id === memberId);
  const tab = resolveProfileTab(searchParams.get('tab'), Boolean(member?.deathDate));
  const tabGlide = useGlide<HTMLDivElement>(tab);
  function setTab(value: MemberProfileTab) {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { preventScrollReset: true });
  }
  const editable = canEditMember(session?.user, memberId ?? '');
  const isOwnProfile = memberId === session?.user.memberId;
  if (isPending) return <PageLoading embedded />;
  if (isError)
    return (
      <EmptyState
        title="Chưa tải được hồ sơ"
        action={
          <button className="button button-secondary" onClick={() => void refetch()}>
            Thử lại
          </button>
        }
      />
    );
  if (!member)
    return (
      <EmptyState
        title="Không tìm thấy thành viên"
        description="Hồ sơ này không có trong dữ liệu hiện tại."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách thành viên
          </Link>
        }
      />
    );
  const relatives: { member: Member; label: string }[] = [];
  for (const [id, label] of [
    [member.fatherId, 'Cha'],
    [member.motherId, 'Mẹ'],
    [member.spouseId, 'Vợ / chồng'],
  ] as const) {
    const person = members.find((item) => item.id === id);
    if (person) relatives.push({ member: person, label });
  }
  members
    .filter((item) => item.fatherId === member.id || item.motherId === member.id)
    .forEach((child) => relatives.push({ member: child, label: 'Con' }));

  return (
    <div className="member-detail-page">
      <Link className="members-back-link" to="/members">
        <ArrowLeft size={17} />
        Tất cả thành viên
      </Link>
      {searchParams.get('created') === '1' && member.isDemoAddition && (
        <div className="members-notice" role="status">
          Đã lưu thành viên vào gia phả trên thiết bị này.
        </div>
      )}
      {searchParams.get('updated') === '1' && (
        <div className="members-notice" role="status">
          Đã cập nhật hồ sơ trên trình duyệt này.
        </div>
      )}
      <div className="member-detail-heading">
        <div>
          <p>HỒ SƠ GIA PHẢ · ĐỜI THỨ {member.generation}</p>
          <h2>{isOwnProfile ? 'Hồ sơ cá nhân' : 'Chi tiết thành viên'}</h2>
        </div>
        <code>VL-{member.id.toUpperCase()}</code>
      </div>
      <div className="inline-actions member-extended-links">
        <Link
          className="button button-secondary"
          to={`/family-records?person=${encodeURIComponent(member.id)}`}
        >
          <BookOpen size={16} /> Hôn phối & dấu mốc mở rộng
        </Link>
        <Link
          className="button button-secondary"
          to={`/requests?memberId=${encodeURIComponent(member.id)}`}
        >
          <ShieldCheck size={16} /> Gửi phản ánh hoặc xem yêu cầu
        </Link>
      </div>
      {member.id === session?.user.memberId && (
        <section className="member-self-banner">
          <ShieldCheck size={22} />
          <div>
            <strong>Tài khoản của tôi · Hồ sơ cá nhân</strong>
            <p>
              Hồ sơ này đang liên kết với tài khoản của bạn. Bạn có thể gửi đề xuất cập nhật thông
              tin.
            </p>
          </div>
          <Link className="button button-secondary" to={`/members/${member.id}/edit`}>
            <Pencil size={16} />
            Đề xuất cập nhật
          </Link>
        </section>
      )}
      <section className="member-profile card">
        <div className="member-profile-body">
          {member.portraitDataUrl ? (
            <img
              className="member-saved-portrait"
              src={member.portraitDataUrl}
              alt={`Chân dung ${member.fullName}`}
            />
          ) : (
            <Avatar name={member.fullName} size="lg" />
          )}
          <div className="member-profile-title">
            <div className="inline-actions">
              <Badge tone={member.deathDate ? 'neutral' : 'green'}>
                {member.deathDate ? 'Đã mất' : 'Đang sống'}
              </Badge>
              <Badge tone="gold">Đời thứ {member.generation}</Badge>
            </div>
            <h1>{member.fullName}</h1>
            <p>
              Dòng họ Nguyễn Đình <span>·</span> {member.occupation || 'Chưa bổ sung nghề nghiệp'}
            </p>
            <div className="member-profile-meta">
              <span>
                <CalendarDays size={16} />
                {formatLifeYears(member)}
              </span>
              <span>
                <MapPin size={16} />
                {member.hometown || 'Chưa bổ sung quê quán'}
              </span>
            </div>
          </div>
          <div className="member-detail-header-actions">
            <Link className="button button-primary" to={`/tree?focus=${member.id}`}>
              <GitFork size={17} />
              Xem trên gia phả
            </Link>
            <div className="inline-actions">
              {editable && (
                <Link className="button button-secondary" to={`/members/${member.id}/edit`}>
                  <Pencil size={16} />
                  Chỉnh sửa
                </Link>
              )}
              <Link className="button button-secondary" to={`/members/${member.id}/qr`}>
                <QrCode size={16} />
                Mã QR
              </Link>
            </div>
          </div>
        </div>
      </section>
      {isOwnProfile ? (
        <PersonalProfileDetails key={member.id} member={member} members={members} />
      ) : (
        <>
          <div
            ref={tabGlide.ref}
            className="member-detail-tabs"
            role="tablist"
            aria-label="Nội dung hồ sơ"
          >
            {memberProfileTabs.map((item, index) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={`member-${member.id}-tab-${item.key}`}
                aria-selected={tab === item.key}
                aria-controls={`member-${member.id}-panel-${item.key}`}
                tabIndex={tab === item.key ? 0 : -1}
                onKeyDown={(event) => {
                  const next = nextTabIndex(event.key, index, memberProfileTabs.length);
                  if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
                  event.preventDefault();
                  const target = memberProfileTabs[next];
                  setTab(target.key);
                  document.getElementById(`member-${member.id}-tab-${target.key}`)?.focus();
                }}
                onClick={() => setTab(item.key)}
              >
                {item.label}
              </button>
            ))}
            {tabGlide.pill}
          </div>
          <div
            key={`${member.id}-${tab}`}
            className="member-tab-panel"
            id={`member-${member.id}-panel-${tab}`}
            role="tabpanel"
            aria-labelledby={`member-${member.id}-tab-${tab}`}
            tabIndex={0}
          >
            {tab === 'photos' ? (
              <section className="card member-section">
                <h2>Thư viện ảnh của thành viên</h2>
                {member.portraitDataUrl ? (
                  <img
                    className="member-gallery-portrait"
                    src={member.portraitDataUrl}
                    alt={`Ảnh đã lưu của ${member.fullName}`}
                  />
                ) : (
                  <EmptyState
                    title="Chưa có ảnh riêng của thành viên"
                    description="Ảnh chưa được gắn với hồ sơ này; không dùng ảnh nghi lễ chung thay cho ảnh cá nhân."
                    action={
                      <Link className="button button-secondary" to="/heritage">
                        Khám phá thư viện di sản
                      </Link>
                    }
                  />
                )}
              </section>
            ) : tab === 'timeline' ? (
              <section className="card member-section">
                <h2>
                  <CalendarDays size={21} />
                  Dấu mốc cuộc đời
                </h2>
                <ol className="member-life-timeline">
                  <li>
                    <time>{formatMemberDate(member.birthDate)}</time>
                    <strong>Chào đời</strong>
                    <p>{member.hometown || 'Chưa bổ sung quê quán'}</p>
                  </li>
                  {member.deathDate && (
                    <li>
                      <time>{formatMemberDate(member.deathDate)}</time>
                      <strong>Qua đời</strong>
                      <p>Câu chuyện và ký ức được gìn giữ trong gia phả gia đình.</p>
                    </li>
                  )}
                  <li>
                    <strong>Phả ký số VietLineage</strong>
                    <p>
                      Hồ sơ{' '}
                      {member.isDemoAddition
                        ? 'được thêm trên trình duyệt của bạn'
                        : 'hư cấu được dùng để phát triển FE'}
                      .
                    </p>
                  </li>
                </ol>
              </section>
            ) : tab === 'story' ? (
              <div className="member-detail-columns">
                <div className="member-detail-main">
                  <section className="card member-section">
                    <h2>
                      <BookOpen size={21} />
                      Tiểu sử chi tiết
                    </h2>
                    <p className="member-biography">
                      {member.biography || 'Chưa có nội dung tiểu sử.'}
                    </p>
                    {editable && (
                      <Link className="button button-secondary" to={`/members/${member.id}/edit`}>
                        Đề xuất bổ sung câu chuyện
                      </Link>
                    )}
                  </section>
                  {member.deathDate && (
                    <section className="card member-section">
                      <h2>
                        <CalendarDays size={21} />
                        Dấu mốc cuộc đời
                      </h2>
                      <ol className="member-life-timeline">
                        <li>
                          <time>{formatMemberDate(member.birthDate)}</time>
                          <strong>Chào đời</strong>
                          <p>{member.hometown || 'Chưa bổ sung quê quán'}</p>
                        </li>
                        <li>
                          <time>{formatMemberDate(member.deathDate)}</time>
                          <strong>Qua đời</strong>
                          <p>
                            Thông tin từ hồ sơ đã ghi nhận, không tự suy đoán thêm sự kiện cuộc đời.
                          </p>
                        </li>
                      </ol>
                    </section>
                  )}
                </div>
                <aside className="member-detail-aside">
                  <section className="card member-section">
                    <h2>
                      <Heart size={21} />
                      Quan hệ gia đình
                    </h2>
                    <div className="member-relative-grid">
                      {relatives.map(({ member: person, label }) => (
                        <Link
                          className="member-relative"
                          to={`/members/${person.id}`}
                          key={`${label}-${person.id}`}
                        >
                          <Avatar name={person.fullName} />
                          <div>
                            <span>{label}</span>
                            <strong>{person.fullName}</strong>
                            <small>Đời thứ {person.generation}</small>
                          </div>
                          <ArrowRight size={16} />
                        </Link>
                      ))}
                    </div>
                    {!relatives.length && (
                      <p className="muted">Chưa ghi nhận các liên kết gia đình.</p>
                    )}
                  </section>
                  <section className="card member-section">
                    <h2>
                      <BookOpen size={21} />
                      Nguồn tư liệu
                    </h2>
                    <p className="members-record-note">
                      {member.isDemoAddition
                        ? 'Nội dung được nhập trên thiết bị này; chưa đồng bộ và chưa xác minh bằng tư liệu máy chủ.'
                        : 'Hồ sơ hư cấu phục vụ phát triển FE. Không khẳng định tư liệu hoặc thông tin lịch sử có thật.'}
                    </p>
                    <Link className="members-table-action" to="/heritage">
                      Mở thư viện di sản
                      <ArrowRight size={15} />
                    </Link>
                  </section>
                </aside>
              </div>
            ) : (
              <>
                <div className="member-detail-columns">
                  <div className="member-detail-main">
                    <section className="card member-section member-facts">
                      <h2>
                        <UserRound size={21} />
                        Thông tin cá nhân
                      </h2>
                      <dl className="member-personal-grid">
                        <div>
                          <dt>Ngày sinh</dt>
                          <dd>{formatMemberDate(member.birthDate)}</dd>
                        </div>
                        {member.deathDate && (
                          <div>
                            <dt>Ngày mất</dt>
                            <dd>{formatMemberDate(member.deathDate)}</dd>
                          </div>
                        )}
                        <div>
                          <dt>Giới tính</dt>
                          <dd>{{ male: 'Nam', female: 'Nữ', other: 'Khác' }[member.gender]}</dd>
                        </div>
                        <div>
                          <dt>Quê quán</dt>
                          <dd>{member.hometown || 'Chưa bổ sung'}</dd>
                        </div>
                        <div>
                          <dt>Nghề nghiệp</dt>
                          <dd>{member.occupation || 'Chưa bổ sung'}</dd>
                        </div>
                      </dl>
                    </section>
                    <section className="card member-section">
                      <h2>
                        <BookOpen size={21} />
                        Tiểu sử và câu chuyện cuộc đời
                      </h2>
                      <p className="member-biography">
                        {member.biography || 'Câu chuyện của thành viên đang chờ được bổ sung.'}
                      </p>
                      <p className="members-record-note">
                        {member.isDemoAddition
                          ? 'Hồ sơ được thêm trên thiết bị này, chưa đồng bộ lên máy chủ.'
                          : 'Hồ sơ hư cấu được tạo để trải nghiệm VietLineage.'}
                      </p>
                    </section>
                    <section className="card member-section">
                      <h2>
                        <Heart size={21} />
                        Gia đình gần gũi
                      </h2>
                      {relatives.length ? (
                        <div className="member-relative-grid">
                          {relatives.map(({ member: person, label }) => (
                            <Link
                              className="member-relative"
                              to={`/members/${person.id}`}
                              key={`${label}-${person.id}`}
                            >
                              <Avatar name={person.fullName} />
                              <div>
                                <span>{label}</span>
                                <strong>{person.fullName}</strong>
                                <small>
                                  Đời {person.generation} · {formatLifeYears(person)}
                                </small>
                              </div>
                              <ArrowRight size={16} />
                            </Link>
                          ))}
                        </div>
                      ) : (
                        <p className="muted">
                          Chưa có liên kết cha mẹ, vợ/chồng hoặc con trong dữ liệu.
                        </p>
                      )}
                    </section>
                  </div>
                  <aside className="member-detail-aside">
                    <section className="card member-section member-facts">
                      <h2>
                        <GitFork size={21} />
                        Thông tin gia phả
                      </h2>
                      <dl>
                        <div>
                          <dt>Mã thành viên</dt>
                          <dd>
                            <code>VL-{member.id.toUpperCase()}</code>
                          </dd>
                        </div>
                        <div>
                          <dt>Dòng họ</dt>
                          <dd>Dòng họ Nguyễn Đình</dd>
                        </div>
                        <div>
                          <dt>Thứ tự truyền đời</dt>
                          <dd>Đời thứ {member.generation}</dd>
                        </div>
                        {relatives
                          .filter((person) => person.label === 'Cha' || person.label === 'Mẹ')
                          .map((person) => (
                            <div key={person.label}>
                              <dt>{person.label}</dt>
                              <dd>
                                <Link to={`/members/${person.member.id}`}>
                                  {person.member.fullName}
                                </Link>
                              </dd>
                            </div>
                          ))}
                      </dl>
                      <Link
                        className="button button-secondary"
                        to={`/relationships?from=${member.id}`}
                      >
                        Tìm quan hệ gia đình
                        <ArrowRight size={16} />
                      </Link>
                    </section>
                    <section className="card member-section">
                      <h2>
                        <BookOpen size={21} />
                        Nguồn tư liệu
                      </h2>
                      <p className="members-record-note">
                        Hồ sơ trong gia phả trải nghiệm VietLineage. Các mối liên kết được đối chiếu
                        với dữ liệu của gia đình mẫu.
                      </p>
                      <Link className="members-table-action" to="/heritage">
                        Mở thư viện di sản
                        <ArrowRight size={15} />
                      </Link>
                    </section>
                  </aside>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
