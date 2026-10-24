import {
  ArrowRight,
  CalendarDays,
  GitFork,
  Images,
  Plus,
  ScrollText,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useEvents } from '@/features/events/repository';
import { eventDateTime, formatEventTime } from '@/features/events/event-utils';
import { heritageItems } from '@/features/heritage/heritage-data';
import { useMembers } from '@/features/members/repository';
import { Avatar, EmptyState, PageHeading, PageSkeleton } from '@/shared/ui';
import { isMockMode } from '@/shared/config/env';
import { useGlide } from '@/shared/lib/glide';
import { useSession } from '@/features/auth/session';
import { canManageClan } from '@/features/auth/access';
import { canCreateMember } from '@/features/members/access';
import { upcomingPublishedEvents } from './dashboard-model';
import { DashboardPendingAttention, DashboardRecentActivity } from './DashboardReviewPanels';
import { traceLineage, type LineageSide } from '@/features/genealogy/generation';
import './dashboard.css';

export function DashboardPage() {
  const { session } = useSession();
  const [lineageSide, setLineageSide] = useState<LineageSide>('paternal');
  const sideGlide = useGlide<HTMLDivElement>(lineageSide);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const membersQuery = useMembers();
  const eventsQuery = useEvents();
  const members = membersQuery.data ?? [];
  const events = eventsQuery.data ?? [];
  if (!isMockMode)
    return (
      <EmptyState
        title="Chưa kết nối dữ liệu tổng quan"
        description="Nhóm FE cần hợp đồng API thành viên, sự kiện và thư viện của BE để hiển thị số liệu thật. Chế độ API không sử dụng số liệu mẫu."
      />
    );
  if (membersQuery.isPending || eventsQuery.isPending)
    return <PageSkeleton variant="dashboard" label="Đang tải dữ liệu tổng quan…" />;
  if (membersQuery.isError || eventsQuery.isError)
    return (
      <EmptyState
        title="Không tải được dữ liệu tổng quan"
        description="Vui lòng thử tải lại dữ liệu."
        action={
          <button
            className="button button-primary"
            onClick={() => {
              void membersQuery.refetch();
              void eventsQuery.refetch();
            }}
          >
            Thử lại
          </button>
        }
      />
    );
  const generations = new Set(members.map((member) => member.generation)).size;
  const upcomingEvents = upcomingPublishedEvents(events, now);
  const personalMember = members.find((member) => member.id === session?.user.memberId);
  const showAdministration = canManageClan(session?.user);
  const lineage = traceLineage(members, personalMember?.id ?? '', lineageSide);
  const attention = [
    {
      icon: UserRound,
      title: personalMember ? 'Hồ sơ cá nhân của bạn' : 'Khám phá thành viên dòng họ',
      description: personalMember
        ? `Xem thông tin và vị trí của ${personalMember.fullName} trong gia phả.`
        : 'Tài khoản chưa liên kết hồ sơ gia phả. Bạn vẫn có thể xem các hồ sơ của dòng họ.',
      to: personalMember ? `/members/${personalMember.id}` : '/members',
      action: personalMember ? 'Xem hồ sơ' : 'Xem thành viên',
    },
    {
      icon: GitFork,
      title: 'Kết nối các thế hệ',
      description: 'Khám phá những mối liên hệ trong cây gia phả dòng họ.',
      to: '/tree',
      action: 'Mở gia phả',
    },
    {
      icon: CalendarDays,
      title: upcomingEvents.length
        ? `${upcomingEvents.length} sự kiện sắp diễn ra`
        : 'Lịch sinh hoạt dòng họ',
      description: 'Xem chương trình và xác nhận tham dự các dịp sum họp.',
      to: '/events',
      action: 'Xem lịch',
    },
  ];

  return (
    <div className="dashboard-page">
      <PageHeading
        eyebrow="TỔNG QUAN HÔM NAY"
        title={`Chào bạn, ${session?.name ?? 'thành viên'}`}
        description="Cùng kết nối các thế hệ và gìn giữ những giá trị của dòng họ Nguyễn Đình."
        actions={
          <>
            {canCreateMember(session?.user) && (
              <Link className="button button-primary" to="/members/new">
                <Plus size={18} />
                Thêm thành viên
              </Link>
            )}
            <Link className="button button-secondary" to="/heritage">
              <Upload size={18} />
              Tải tư liệu
            </Link>
          </>
        }
      />
      <section className="dashboard-stats" aria-label="Tổng quan dòng họ">
        {[
          {
            icon: Users,
            label: 'TỔNG THÀNH VIÊN',
            value: members.length,
            unit: 'thành viên',
            note: 'Hồ sơ trong gia phả dòng họ',
          },
          {
            icon: GitFork,
            label: 'SỐ ĐỜI GHI NHẬN',
            value: generations,
            unit: 'đời',
            note: 'Tiếp nối những câu chuyện cội nguồn',
          },
          {
            icon: Images,
            label: 'TƯ LIỆU MINH HỌA',
            value: heritageItems.length,
            unit: 'tư liệu',
            note: 'Không bao gồm tệp cá nhân trên thiết bị',
          },
        ].map(({ icon: Icon, label, value, unit, note }) => (
          <div className="card dashboard-stat" data-spotlight="" key={label}>
            <div>
              <span>{label}</span>
              <Icon size={22} />
            </div>
            <p>
              <strong>{value}</strong>
              <span>{unit}</span>
            </p>
            <small>{note}</small>
          </div>
        ))}
      </section>
      <div className="dashboard-columns">
        <div className="dashboard-primary-column">
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Việc cần chú ý</h2>
              <ShieldCheck size={20} />
            </div>
            <div className="dashboard-attention">
              {showAdministration && <DashboardPendingAttention />}
              {attention
                .filter((item) => !showAdministration || item.to !== '/tree')
                .map(({ icon: Icon, title, description, to, action }) => (
                  <div key={to}>
                    <span className="dashboard-attention-icon">
                      <Icon size={20} />
                    </span>
                    <div>
                      <h3>{title}</h3>
                      <p>{description}</p>
                      <Link to={to} className="text-link">
                        {action}
                        <ArrowRight size={15} />
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          </section>
          {showAdministration ? (
            <DashboardRecentActivity />
          ) : (
            <section className="card dashboard-panel">
              <div className="dashboard-section-heading">
                <h2>Ký ức và câu chuyện dòng họ</h2>
                <Link to="/heritage" className="text-link">
                  Xem tất cả
                  <ArrowRight size={15} />
                </Link>
              </div>
              <div className="dashboard-activity">
                {heritageItems.map((item) => (
                  <Link to="/heritage" key={item.id}>
                    <div className="dashboard-activity-marker">
                      <Images size={16} />
                    </div>
                    <div>
                      <h3>{item.title}</h3>
                      <p>{item.description}</p>
                      <small>{item.category} · Tư liệu minh họa</small>
                    </div>
                    <img src={item.image} alt={item.alt} width="72" height="64" />
                  </Link>
                ))}
                <Link to="/members">
                  <div className="dashboard-activity-marker">
                    <ScrollText size={16} />
                  </div>
                  <div>
                    <h3>Mỗi thành viên là một câu chuyện</h3>
                    <p>Tìm hiểu cuộc đời, ký ức và những mối liên hệ của các thế hệ.</p>
                    <small>Hồ sơ lịch sử dòng họ</small>
                  </div>
                  <ArrowRight size={18} />
                </Link>
              </div>
            </section>
          )}
        </div>
        <aside className="dashboard-secondary-column">
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Sự kiện sắp tới</h2>
              <Link to="/events" className="text-link" aria-label="Xem toàn bộ lịch sự kiện">
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="dashboard-events">
              {upcomingEvents.slice(0, 3).map((event) => {
                const date = eventDateTime(event);
                return (
                  <Link key={event.id} to={`/events/${event.id}`}>
                    <div className="dashboard-event-date">
                      <span>THÁNG {date.getMonth() + 1}</span>
                      <strong>{date.getDate()}</strong>
                    </div>
                    <div>
                      <h3>{event.title}</h3>
                      <p>
                        {formatEventTime(event)} · {event.location}
                      </p>
                      <small>{event.category}</small>
                    </div>
                  </Link>
                );
              })}
              {!upcomingEvents.length && <p className="muted">Chưa có sự kiện sắp diễn ra.</p>}
            </div>
            <Link className="button button-secondary full-width" to="/events">
              <CalendarDays size={17} />
              Xem lịch dòng họ
            </Link>
          </section>
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Dòng dõi của bạn</h2>
              <GitFork size={20} />
            </div>
            {personalMember && (
              <>
                <div
                  ref={sideGlide.ref}
                  className="dashboard-lineage-options"
                  aria-label="Chọn bên nội hoặc bên ngoại"
                >
                  {(
                    [
                      ['paternal', 'Bên nội'],
                      ['maternal', 'Bên ngoại'],
                    ] as const
                  ).map(([side, label]) => (
                    <button
                      key={side}
                      type="button"
                      aria-pressed={lineageSide === side}
                      onClick={() => setLineageSide(side)}
                    >
                      {label}
                    </button>
                  ))}
                  {sideGlide.pill}
                </div>
                <p className="dashboard-lineage-note">
                  Theo liên kết {lineageSide === 'paternal' ? 'cha' : 'mẹ, rồi cha của mẹ'} đã ghi
                  nhận; Đời là thứ tự lưu trên từng hồ sơ.
                </p>
              </>
            )}
            <div className="dashboard-lineage">
              {lineage.people.map((member) => (
                <Link
                  key={member.id}
                  to={`/members/${member.id}`}
                  aria-current={member.id === personalMember?.id ? 'true' : undefined}
                >
                  <Avatar name={member.fullName} />
                  <div>
                    <strong>{member.fullName}</strong>
                    <small>
                      Đời thứ {member.generation}
                      {member.id === session?.user.memberId ? ' · Bạn' : ''}
                    </small>
                  </div>
                </Link>
              ))}
            </div>
            {!personalMember && (
              <p className="muted">Chưa có hồ sơ gia phả liên kết với tài khoản này.</p>
            )}
            {personalMember && lineage.people.length === 1 && (
              <p className="dashboard-lineage-note">
                Chưa ghi nhận {lineageSide === 'paternal' ? 'cha' : 'mẹ'} của bạn trong gia phả.
              </p>
            )}
            {lineage.cyclic && (
              <p className="field-error" role="status">
                Liên kết cha mẹ có vòng lặp. Cần đối chiếu hồ sơ trước khi xác định dòng dõi.
              </p>
            )}
            <Link
              className="text-link"
              to={personalMember ? `/tree?focus=${encodeURIComponent(personalMember.id)}` : '/tree'}
            >
              Xem trên cây gia phả
              <ArrowRight size={15} />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
