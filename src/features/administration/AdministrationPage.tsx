import { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Download,
  Eye,
  FileClock,
  History,
  LayoutTemplate,
  Settings,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, Badge } from '@/shared/ui';
import { useMemberProposals, useMembers } from '@/features/members/repository';
import {
  AdministrationFeedback,
  AdministrationHeader,
  AdminDialog,
  AdminLoading,
  downloadAdministrationText,
  formatAdministrationDate,
  StatusBadge,
} from './components';
import { useAdministration } from './repository';
import { committeeRoleLabels, proposalTypeLabels } from './types';
import { AdministrationDependency, AdministrationRefreshStatus } from './AdministrationDependency';
import './administration.css';

export function AdministrationPage() {
  const query = useAdministration();
  const membersQuery = useMembers();
  const memberProposalsQuery = useMemberProposals();
  const [importSummary, setImportSummary] = useState<{
    filename: string;
    people: number;
    families: number;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  if (!query.data)
    return (
      <AdminLoading
        pending={query.isPending}
        message={query.error?.message}
        retry={() => void query.refetch()}
      />
    );
  const { committee, proposals, activity, published } = query.data;
  const active = committee.filter((person) => person.status === 'active');
  const pending = [
    ...(memberProposalsQuery.data ?? [])
      .filter((proposal) => proposal.status === 'pending')
      .map((proposal) => ({
        id: proposal.id,
        target: proposal.memberName,
        sender: 'Thành viên gửi đề xuất hồ sơ',
        type: 'profile' as const,
        createdAt: proposal.submittedAt,
        status: proposal.status,
      })),
    ...proposals.filter((proposal) => proposal.status === 'pending'),
  ];
  const members = membersQuery.data ?? [];
  const proposalsReady = memberProposalsQuery.isSuccess;
  const membersExportReady =
    membersQuery.isSuccess && membersQuery.fetchStatus === 'idle' && members.length > 0;

  function exportGedcom() {
    if (!membersExportReady) {
      setFeedback({
        error: true,
        text: 'Cần tải và xác nhận đủ dữ liệu thành viên trước khi xuất.',
      });
      return;
    }
    const pointer = (id: string) => `@I${id.replace(/[^a-zA-Z0-9-]/g, '')}@`;
    const lines = [
      '0 HEAD',
      '1 SOUR VietLineage-FE',
      '1 GEDC',
      '2 VERS 5.5.1',
      '2 FORM LINEAGE-LINKED',
      '1 CHAR UTF-8',
      '1 NOTE Du lieu gia dinh hu cau - ban phat trien frontend',
    ];
    members.forEach((member) => {
      lines.push(
        `0 ${pointer(member.id)} INDI`,
        `1 NAME ${member.fullName.replace(/[\r\n]/g, ' ')}`,
        `1 SEX ${member.gender === 'male' ? 'M' : member.gender === 'female' ? 'F' : 'U'}`,
        '1 BIRT',
        `2 DATE ${new Date(`${member.birthDate}T12:00:00`).getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Number(member.birthDate.slice(5, 7)) - 1]} ${member.birthDate.slice(0, 4)}`,
      );
      if (member.deathDate)
        lines.push(
          '1 DEAT',
          `2 DATE ${new Date(`${member.deathDate}T12:00:00`).getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Number(member.deathDate.slice(5, 7)) - 1]} ${member.deathDate.slice(0, 4)}`,
        );
      lines.push(`1 NOTE Doi thu ${member.generation}; ${member.hometown.replace(/[\r\n]/g, ' ')}`);
    });
    const families = new Map<string, { father?: string; mother?: string; children: string[] }>();
    members
      .filter((member) => member.fatherId || member.motherId)
      .forEach((member) => {
        const key = `${member.fatherId ?? ''}|${member.motherId ?? ''}`;
        const family = families.get(key) ?? {
          father: member.fatherId,
          mother: member.motherId,
          children: [],
        };
        family.children.push(member.id);
        families.set(key, family);
      });
    let familyNumber = 0;
    families.forEach((family) => {
      familyNumber += 1;
      lines.push(`0 @F${familyNumber}@ FAM`);
      if (family.father && members.some((item) => item.id === family.father))
        lines.push(`1 HUSB ${pointer(family.father)}`);
      if (family.mother && members.some((item) => item.id === family.mother))
        lines.push(`1 WIFE ${pointer(family.mother)}`);
      family.children.forEach((child) => lines.push(`1 CHIL ${pointer(child)}`));
    });
    lines.push('0 TRLR');
    downloadAdministrationText('VietLineage-du-lieu-phat-trien.ged', lines.join('\r\n'));
    setFeedback({
      text: `Đã xuất ${members.length} hồ sơ và ${families.size} gia đình từ dữ liệu phát triển; chưa bao gồm minh chứng hoặc quyền truy cập.`,
    });
  }

  async function inspectGedcom(file?: File) {
    if (!file) return;
    if (!/\.ged$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
      setFeedback({ error: true, text: 'Chọn tệp .ged không quá 2 MB để kiểm tra cấu trúc.' });
      return;
    }
    const text = await file.text();
    if (!/^0 HEAD\s*$/m.test(text) || !/^0 TRLR\s*$/m.test(text)) {
      setFeedback({
        error: true,
        text: 'Tệp chưa có phần HEAD/TRLR hợp lệ của GEDCOM. Chưa nhập dữ liệu.',
      });
      return;
    }
    setImportSummary({
      filename: file.name,
      people: (text.match(/^0 @[^@]+@ INDI\s*$/gm) ?? []).length,
      families: (text.match(/^0 @[^@]+@ FAM\s*$/gm) ?? []).length,
    });
  }

  return (
    <div className="administration-page">
      <AdministrationHeader
        overview
        title="Quản trị dòng họ Nguyễn Đình"
        description="Quản lý ban liên lạc, phân quyền và bảo tồn dữ liệu tộc phả trong một không gian chung."
        actions={
          <>
            <Link className="button button-secondary" to={`/families/${published.slug}`}>
              <Eye size={17} />
              Xem trang công khai
            </Link>
            <Link className="button button-secondary" to="/administration/activity">
              <History size={17} />
              Lịch sử hoạt động
            </Link>
          </>
        }
      />
      <AdministrationRefreshStatus query={query} />
      {feedback && <AdministrationFeedback error={feedback.error} message={feedback.text} />}
      <section className="admin-stat-grid" aria-label="Tổng quan quản trị">
        {[
          {
            label: 'Tổng thành viên',
            value: members.length,
            sub: `Thuộc ${new Set(members.map((member) => member.generation)).size} đời`,
            icon: Users,
            dependency: membersQuery,
            dependencyLabel: 'thành viên',
          },
          {
            label: 'Yêu cầu chờ duyệt',
            value: pending.length,
            sub: 'Hồ sơ và minh chứng trên máy này',
            icon: ClipboardCheck,
            dependency: memberProposalsQuery,
            dependencyLabel: 'đề xuất hồ sơ',
          },
          {
            label: 'Ban liên lạc',
            value: active.length,
            sub: 'Nhiệm kỳ 2025–2030',
            icon: ShieldCheck,
          },
          {
            label: 'Hoạt động đã ghi nhận',
            value: activity.length,
            sub: 'Nhật ký trên máy này',
            icon: FileClock,
          },
        ].map(({ label, value, sub, icon: Icon, dependency, dependencyLabel }) => (
          <article className="card admin-stat" key={label}>
            <span>
              {label}
              <Icon size={20} />
            </span>
            {dependency ? (
              <AdministrationDependency query={dependency} label={dependencyLabel!}>
                <strong>{value}</strong>
                <small>{sub}</small>
              </AdministrationDependency>
            ) : (
              <>
                <strong>{value}</strong>
                <small>{sub}</small>
              </>
            )}
          </article>
        ))}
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
            {
              path: '/administration/public-page',
              label: 'Trang dòng họ công khai',
              icon: LayoutTemplate,
            },
          ].map(({ path, label, icon: Icon }) => (
            <Link to={path} key={path}>
              <Icon size={22} />
              <span>{label}</span>
              <ArrowRight size={16} />
            </Link>
          ))}
          <button type="button" onClick={exportGedcom} disabled={!membersExportReady}>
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
              Ban liên lạc nhiệm kỳ 2025–2030 <Badge>Đang hoạt động</Badge>
            </h2>
            <p>Nhiệm kỳ: 01/2025 – 12/2030 • {active.length} thành viên phụ trách</p>
          </div>
          <div className="inline-actions">
            <button className="button button-ghost" onClick={() => setHistoryOpen(true)}>
              Lịch sử nhiệm kỳ
            </button>
            <Link className="button button-secondary" to="/administration/permissions">
              Quản lý ban liên lạc
            </Link>
          </div>
        </div>
        <div className="admin-committee-grid">
          {active.map((person) => (
            <article key={person.id}>
              <div>
                <span>{committeeRoleLabels[person.role]}</span>
                <Badge tone="neutral">Toàn dòng họ</Badge>
              </div>
              <Link className="admin-person" to={`/members/${person.memberId}`}>
                <Avatar name={person.name} />
                <span>
                  <strong>{person.name}</strong>
                  <small>
                    Đời thứ {person.generation} • Nhiệm kỳ {person.term}
                  </small>
                </span>
              </Link>
            </article>
          ))}
        </div>
      </section>
      <div className="admin-overview-columns">
        <section className="card admin-section">
          <div className="admin-section-heading">
            <div>
              <h2>Yêu cầu chờ duyệt gần nhất</h2>
              <p>
                {proposalsReady
                  ? `${pending.length} yêu cầu mẫu cần đối chiếu`
                  : 'Chưa tải đủ tổng yêu cầu — danh sách dưới đây có thể chưa đầy đủ.'}
              </p>
            </div>
            <Link className="text-link" to="/administration/approvals">
              Xem tất cả <ArrowRight size={16} />
            </Link>
          </div>
          <div className="admin-request-list">
            {!proposalsReady && (
              <AdministrationDependency query={memberProposalsQuery} label="đề xuất hồ sơ" />
            )}
            {pending.map((proposal) => (
              <article key={proposal.id}>
                <ClipboardCheck size={22} />
                <div>
                  <strong>{proposalTypeLabels[proposal.type]}</strong>
                  <small>
                    {proposal.target} • Người gửi: {proposal.sender}
                  </small>
                  <small>{formatAdministrationDate(proposal.createdAt)}</small>
                </div>
                <StatusBadge status={proposal.status} />
                <Link
                  className="button button-secondary"
                  to={`/administration/approvals?request=${proposal.id}`}
                >
                  Xem xét
                </Link>
              </article>
            ))}
            {proposalsReady && !pending.length && (
              <p className="muted">Đã xử lý tất cả yêu cầu mẫu.</p>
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
                <strong>Trang dòng họ công khai</strong>
                <small>Nhận diện, nội dung và bản xem trước</small>
              </span>
              <ArrowRight size={17} />
            </Link>
            <Link to="/administration/approvals">
              <span>
                <strong>Kiểm chứng hồ sơ</strong>
                <small>Đối chiếu nội dung trước khi duyệt</small>
              </span>
              <ArrowRight size={17} />
            </Link>
            <Link to="/settings/privacy">
              <span>
                <strong>Bảo vệ thông tin người còn sống</strong>
                <small>Quản lý lựa chọn riêng tư</small>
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
            <p>Trao đổi dữ liệu gia phả và theo dõi thao tác trên trình duyệt hiện tại.</p>
          </div>
        </div>
        <div className="admin-data-grid">
          <article>
            <Download size={25} />
            <h3>Xuất GEDCOM</h3>
            <p>Hồ sơ mẫu và quan hệ cha mẹ – con ở định dạng văn bản GEDCOM 5.5.1.</p>
            <button
              className="button button-secondary"
              onClick={exportGedcom}
              disabled={!membersExportReady}
            >
              Tải tệp .ged
            </button>
            {!membersExportReady && (
              <p className="muted">
                Chỉ xuất khi dữ liệu thành viên đã tải đầy đủ, không lỗi và đã cập nhật xong.
              </p>
            )}
          </article>
          <article>
            <Upload size={25} />
            <h3>Kiểm tra tệp GEDCOM</h3>
            <p>Đọc cấu trúc và số bản ghi. Chưa hỗ trợ hợp nhất hoặc ghi đè gia phả.</p>
            <label className="button button-secondary admin-file-label">
              Chọn tệp GEDCOM
              <input
                type="file"
                accept=".ged"
                onChange={(event) => {
                  void inspectGedcom(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </label>
          </article>
          <article>
            <History size={25} />
            <h3>Nhật ký quản trị</h3>
            <p>
              {activity.length} thao tác trong dữ liệu phát triển. Không phải nhật ký kiểm toán bất
              biến.
            </p>
            <Link className="button button-secondary" to="/administration/activity">
              Lịch sử hoạt động
            </Link>
          </article>
        </div>
      </section>
      {historyOpen && (
        <AdminDialog title="Lịch sử nhiệm kỳ ban liên lạc" onClose={() => setHistoryOpen(false)}>
          <div className="admin-term-history">
            <CalendarDays size={24} />
            <div>
              <strong>Nhiệm kỳ 2025–2030</strong>
              <p>01/2025 – 12/2030 • {active.length} nhân sự trong dữ liệu phát triển.</p>
              <Badge>Đang hoạt động</Badge>
            </div>
          </div>
          <p className="muted">
            Chưa có hồ sơ nhiệm kỳ trước được nhập. Không tạo thông tin bổ nhiệm hoặc biểu quyết
            không có nguồn.
          </p>
          <button
            className="button button-secondary full-width"
            onClick={() => setHistoryOpen(false)}
          >
            Đóng
          </button>
        </AdminDialog>
      )}
      {importSummary && (
        <AdminDialog title="Kết quả kiểm tra GEDCOM" onClose={() => setImportSummary(null)}>
          <p>
            <strong>{importSummary.filename}</strong>
          </p>
          <div className="admin-stat-grid admin-stat-grid-small">
            <div className="card admin-stat">
              <span>Hồ sơ cá nhân</span>
              <strong>{importSummary.people}</strong>
            </div>
            <div className="card admin-stat">
              <span>Gia đình</span>
              <strong>{importSummary.families}</strong>
            </div>
          </div>
          <p className="muted">
            Chỉ kiểm tra cấu trúc đầu/cuối tệp và đếm bản ghi. Chưa xác nhận chất lượng quan hệ hoặc
            nhập vào dữ liệu. Chức năng hợp nhất cần hợp đồng API từ backend.
          </p>
          <button
            className="button button-primary full-width"
            onClick={() => setImportSummary(null)}
          >
            Đã hiểu
          </button>
        </AdminDialog>
      )}
    </div>
  );
}
