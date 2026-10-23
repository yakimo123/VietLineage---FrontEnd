import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardCheck,
  Download,
  Eye,
  FileClock,
  History,
  LayoutTemplate,
  Settings,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { downloadAdministrationText } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { DevelopingNote, WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { vietnamWallClock } from '@/features/backend-events/model';
import { proposalActionLabels } from '@/features/backend-genealogy/model';
import {
  useMemberTotal,
  usePendingProposals,
  useTreeHistory,
} from '@/features/backend-genealogy/queries';
import { useTreeFacts } from '@/features/backend-members/queries';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { ApiAdminHeader, OwnerOnly } from './AdminFrame';
import { buildGedcom, gedcomToday } from './gedcom';
import { useAccountNames, useClanMemberships, useClanRoles } from './queries';
import { AccountPortrait } from './AccountPortrait';
import { roleText } from './roles';

export function ApiAdministrationPage() {
  return (
    <OwnerOnly>
      <Overview />
    </OwnerOnly>
  );
}

function Overview() {
  const { clan, clanId, tree } = useActiveClan();
  const profiles = useMemberTotal(tree?.id);
  const proposals = usePendingProposals(tree?.id);
  const history = useTreeHistory(tree?.id, 1);
  const memberships = useClanMemberships(clanId, 'ACTIVE');
  const roles = useClanRoles(clanId);
  const names = useAccountNames(clanId, tree?.id);
  const facts = useTreeFacts(tree?.id);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const leaders = (memberships.data?.content ?? []).filter((row) => {
    const code = roles.data?.find((role) => role.id === row.roleId)?.code;
    return code === 'CLAN_ADMINISTRATOR' || code === 'CLAN_MANAGER';
  });
  const pending = proposals.data?.pending ?? [];
  const exportGedcom = () => {
    if (!facts.facts) return;
    if (facts.facts.graph.limitReached) {
      setFeedback({
        error: true,
        text: 'Cây gia phả quá lớn để xuất trọn trong một lần. Tính năng xuất theo từng nhánh đang hoàn thiện.',
      });
      return;
    }
    const now = vietnamWallClock(new Date());
    const result = buildGedcom(facts.facts.graph, clan.name, gedcomToday(now));
    const slug = foldVietnamese(clan.name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadAdministrationText(`${slug || 'gia-pha'}-${now.slice(0, 10)}.ged`, result.text);
    setFeedback({
      text: `Đã xuất ${result.people} hồ sơ và ${result.families} gia đình ra tệp GEDCOM. Hồ sơ đang lưu trữ không được đưa vào tệp.`,
    });
  };
  const stat = (value: number | undefined, pending: boolean) =>
    pending ? <span className="members-stat-pending" aria-label="Đang tải" /> : (value ?? '—');
  return (
    <div className="administration-page">
      <ApiAdminHeader
        overview
        title={`Quản trị ${clan.name}`}
        description="Quản lý thành viên, phân quyền, phê duyệt thay đổi và bảo tồn dữ liệu gia phả của dòng họ."
        actions={
          <>
            <Link className="button button-secondary" to="/administration/public-page">
              <Eye size={17} />
              Trang dòng họ
            </Link>
            <Link className="button button-secondary" to="/administration/activity">
              <History size={17} />
              Lịch sử hoạt động
            </Link>
          </>
        }
      />
      {feedback && (
        <p
          key={feedback.text}
          className={`admin-feedback ${feedback.error ? 'admin-feedback-error' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {!feedback.error && <SavedMark size={18} />} {feedback.text}
        </p>
      )}
      <section className="admin-stat-grid" aria-label="Tổng quan quản trị">
        <article className="card admin-stat">
          <span>
            Hồ sơ trong gia phả
            <Users size={20} />
          </span>
          <strong>{stat(profiles.data, profiles.isPending && Boolean(tree))}</strong>
          <small>
            {facts.facts?.generations.count
              ? `Thuộc ${facts.facts.generations.count} đời`
              : 'Trong cây gia phả'}
          </small>
        </article>
        <article className="card admin-stat">
          <span>
            Đề xuất chờ duyệt
            <ClipboardCheck size={20} />
          </span>
          <strong>
            {stat(proposals.data?.pending.length, proposals.isPending && Boolean(tree))}
          </strong>
          <small>Từ thành viên dòng họ</small>
        </article>
        <article className="card admin-stat">
          <span>
            Tài khoản tham gia
            <ShieldCheck size={20} />
          </span>
          <strong>{stat(memberships.data?.totalElements, memberships.isPending)}</strong>
          <small>Đang hoạt động trong dòng họ</small>
        </article>
        <article className="card admin-stat">
          <span>
            Thay đổi đã ghi nhận
            <FileClock size={20} />
          </span>
          <strong>{stat(history.data?.totalElements, history.isPending && Boolean(tree))}</strong>
          <small>Trong nhật ký cây gia phả</small>
        </article>
      </section>
      <section className="card admin-section">
        <div className="admin-section-heading">
          <div>
            <h2>Thao tác quản trị nhanh</h2>
            <p>Truy cập các chức năng cốt lõi của dòng họ</p>
          </div>
        </div>
        <div className="admin-quick-grid">
          {[
            { path: '/members', label: 'Danh sách thành viên', icon: Users },
            {
              path: '/administration/approvals',
              label: 'Phê duyệt thay đổi',
              icon: ClipboardCheck,
            },
            {
              path: '/administration/permissions',
              label: 'Ban liên lạc & phân quyền',
              icon: ShieldCheck,
            },
            { path: '/administration/activity', label: 'Lịch sử hoạt động', icon: History },
            { path: '/administration/public-page', label: 'Trang dòng họ', icon: LayoutTemplate },
          ].map(({ path, label, icon: Icon }) => (
            <Link to={path} key={path}>
              <Icon size={22} />
              <span>{label}</span>
              <ArrowRight size={16} />
            </Link>
          ))}
          <button type="button" onClick={exportGedcom} disabled={!facts.facts}>
            <Download size={22} />
            <span>Xuất dữ liệu gia phả</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
      <section className="card admin-section">
        <div className="admin-section-heading">
          <div>
            <h2>
              Ban quản trị dòng họ <Badge>Đang hoạt động</Badge>
            </h2>
            <p>Tài khoản giữ chức danh quản trị hoặc quản lý trong dòng họ.</p>
          </div>
          <div className="inline-actions">
            <Link className="button button-secondary" to="/administration/permissions">
              <UserPlus size={16} aria-hidden="true" />
              Quản lý thành viên & chức danh
            </Link>
          </div>
        </div>
        {memberships.isError ? (
          <WorkspaceProblem
            error={memberships.error}
            scope="danh sách tài khoản"
            compact
            retry={() => void memberships.refetch()}
          />
        ) : (
          <div className="admin-committee-grid">
            {leaders.map((row) => {
              const person = names.nameOf(row.userId);
              const role = roles.data?.find((item) => item.id === row.roleId);
              return (
                <article key={row.id}>
                  <div>
                    <span>{roleText(role?.code, role?.name ?? row.roleName)}</span>
                    <Badge tone="neutral">Toàn dòng họ</Badge>
                  </div>
                  {person.memberId ? (
                    <Link className="admin-person" to={`/members/${person.memberId}`}>
                      <PersonPortrait name={person.name} />
                      <span>
                        <strong>{person.name}</strong>
                        <small>{person.email ?? 'Đã liên kết hồ sơ gia phả'}</small>
                      </span>
                    </Link>
                  ) : (
                    <div className="admin-person">
                      <AccountPortrait person={person} />
                      <span>
                        <strong>{person.name}</strong>
                        <small>{person.email ?? 'Chưa liên kết hồ sơ gia phả'}</small>
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
            {!leaders.length && !memberships.isPending && (
              <p className="muted">Chưa có tài khoản nào giữ chức danh quản trị ngoài bạn.</p>
            )}
          </div>
        )}
      </section>
      <div className="admin-overview-columns">
        <section className="card admin-section">
          <div className="admin-section-heading">
            <div>
              <h2>Đề xuất chờ duyệt gần nhất</h2>
              <p>
                {proposals.isPending
                  ? 'Đang tải đề xuất…'
                  : `${pending.length} đề xuất cần đối chiếu`}
              </p>
            </div>
            <Link className="text-link" to="/administration/approvals">
              Xem tất cả <ArrowRight size={16} />
            </Link>
          </div>
          <div className="admin-request-list">
            {proposals.isError && (
              <WorkspaceProblem
                error={proposals.error}
                scope="đề xuất"
                compact
                retry={() => void proposals.refetch()}
              />
            )}
            {pending.slice(0, 4).map((proposal) => (
              <article key={proposal.id}>
                <ClipboardCheck size={22} />
                <div>
                  <strong>
                    {proposalActionLabels[proposal.action ?? ''] ?? 'Đề xuất thay đổi'}
                  </strong>
                  <small>
                    {proposal.title} • Người gửi: {names.nameOf(proposal.proposerId).name}
                  </small>
                </div>
                <Badge tone="gold">Chờ duyệt</Badge>
                <Link
                  className="button button-secondary"
                  to={`/administration/approvals?proposal=${proposal.id}`}
                >
                  Xem xét
                </Link>
              </article>
            ))}
            {!proposals.isPending && !proposals.isError && !pending.length && (
              <p className="muted">Không có đề xuất nào đang chờ.</p>
            )}
          </div>
        </section>
        <section className="card admin-section">
          <div className="admin-section-heading">
            <h2>
              <Settings size={20} />
              Thiết lập dòng họ
            </h2>
          </div>
          <div className="admin-setting-links">
            <Link to="/administration/public-page">
              <span>
                <strong>Trang dòng họ</strong>
                <small>Giới thiệu, bài viết và quyền xem</small>
              </span>
              <ArrowRight size={17} />
            </Link>
            <Link to="/settings/privacy">
              <span>
                <strong>Cài đặt tộc hệ</strong>
                <small>Cách xưng hô, ngày giỗ tháng nhuận</small>
              </span>
              <ArrowRight size={17} />
            </Link>
            <Link to="/family-records">
              <span>
                <strong>Hồ sơ gia phả mở rộng</strong>
                <small>Nguồn tư liệu, trùng lặp, quyền riêng tư</small>
              </span>
              <ArrowRight size={17} />
            </Link>
          </div>
        </section>
      </div>
      <section className="card admin-section">
        <div className="admin-section-heading">
          <div>
            <h2>Dữ liệu & bản ghi quản trị</h2>
            <p>Trao đổi dữ liệu gia phả và theo dõi các thay đổi đã ghi nhận.</p>
          </div>
        </div>
        <div className="admin-data-grid">
          <article>
            <Download size={25} />
            <h3>Xuất GEDCOM</h3>
            <p>
              Toàn bộ hồ sơ, hôn phối và quan hệ cha mẹ – con ở định dạng GEDCOM 5.5.1 dùng được với
              các phần mềm gia phả khác.
            </p>
            <button
              className="button button-secondary"
              onClick={exportGedcom}
              disabled={!facts.facts}
            >
              Tải tệp .ged
            </button>
          </article>
          <article>
            <Upload size={25} />
            <h3>Nhập GEDCOM</h3>
            <p>Đưa gia phả từ phần mềm khác vào VietLineage.</p>
            <DevelopingNote>Đang hoàn thiện</DevelopingNote>
          </article>
          <article>
            <History size={25} />
            <h3>Nhật ký quản trị</h3>
            <p>
              {history.data
                ? `${history.data.totalElements} thay đổi đã được ghi lại tự động.`
                : 'Mọi thay đổi của cây gia phả đều được ghi lại tự động.'}
            </p>
            <Link className="button button-secondary" to="/administration/activity">
              Lịch sử hoạt động
            </Link>
          </article>
        </div>
      </section>
    </div>
  );
}
