import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Link2,
  MailPlus,
  Search,
  ShieldCheck,
  Unlink,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge, EmptyState, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { ApiError } from '@/shared/api/client';
import { useSession } from '@/features/auth/session';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { backendClanRepository } from '@/features/backend-clan/repository';
import { formatServerDateTime, type BackendMembership } from '@/features/backend-clan/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { useTreeFacts } from '@/features/backend-members/queries';
import { MemberPicker, foldVietnamese } from '@/features/backend-members/MemberPicker';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import { ApiAdminHeader, OwnerOnly } from './AdminFrame';
import { useAccountNames, useClanMemberships, useClanRoles, useInvitations } from './queries';
import { AccountPortrait } from './AccountPortrait';
import { invitationTexts, membershipTexts, roleHint, roleText } from './roles';

type StatusFilter = 'ACTIVE' | 'PENDING' | 'INACTIVE' | 'REMOVED' | 'BANNED' | 'all';

function TermPreview({ clanName, onClose }: { clanName: string; onClose: () => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const reversed = Boolean(start && end && end < start);
  return (
    <PanelDialog
      title="Xem thử nhiệm kỳ ban liên lạc"
      subtitle={clanName}
      onClose={onClose}
      footer={
        <button type="button" className="button button-secondary" onClick={onClose}>
          Đóng
        </button>
      }
    >
      <Badge tone="gold">Đang hoàn thiện</Badge>
      <p>
        Chọn ngày để xem cách nhiệm kỳ hiển thị. Việc lưu nhiệm kỳ và áp dụng chức danh theo thời
        hạn đang chờ tích hợp.
      </p>
      <label className="field">
        Ngày bắt đầu
        <input
          type="date"
          className="input"
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <label className="field">
        Ngày kết thúc
        <input
          type="date"
          className="input"
          min={start || undefined}
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          aria-invalid={reversed}
        />
      </label>
      {reversed ? (
        <p className="field-error" role="alert">
          Ngày kết thúc phải từ ngày bắt đầu trở đi.
        </p>
      ) : (
        start &&
        end && (
          <p role="status">
            Nhiệm kỳ dự kiến từ {start.split('-').reverse().join('/')} đến{' '}
            {end.split('-').reverse().join('/')}.
          </p>
        )
      )}
    </PanelDialog>
  );
}

export function ApiPermissionsPage() {
  return (
    <OwnerOnly>
      <Permissions />
    </OwnerOnly>
  );
}

function joinLink(code: string) {
  return `${window.location.origin}/join?code=${encodeURIComponent(code)}`;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState<'ok' | 'fail' | null>(null);
  return (
    <button
      type="button"
      className="button button-secondary"
      onClick={() =>
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setDone('ok'))
          .catch(() => setDone('fail'))
      }
    >
      {done === 'ok' ? (
        <Check size={15} aria-hidden="true" />
      ) : (
        <Copy size={15} aria-hidden="true" />
      )}
      {done === 'ok' ? 'Đã sao chép' : done === 'fail' ? 'Hãy chọn và sao chép' : label}
    </button>
  );
}

function Permissions() {
  const { clan, clanId, tree, refresh } = useActiveClan();
  const { session } = useSession();
  const [status, setStatus] = useState<StatusFilter>('ACTIVE');
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'invite' | 'add' | 'term' | null>(null);
  const [feedback, setFeedback] = useState('');
  const memberships = useClanMemberships(clanId, status === 'all' ? undefined : status);
  const allActive = useClanMemberships(clanId, 'ACTIVE');
  const roles = useClanRoles(clanId);
  const invitations = useInvitations(clanId);
  const names = useAccountNames(clanId, tree?.id);
  const rows = useMemo(() => {
    const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
    return (memberships.data?.content ?? []).filter((row) => {
      if (roleFilter !== 'all' && String(row.roleId) !== roleFilter) return false;
      if (!words.length) return true;
      const person = names.nameOf(row.userId);
      const text = foldVietnamese(`${person.name} ${person.email ?? ''}`);
      return words.every((word) => text.includes(word));
    });
  }, [memberships.data, roleFilter, search, names]);
  const selected = rows.find((row) => row.userId === selectedId) ?? null;
  const pendingInvites = (invitations.data?.content ?? []).filter(
    (item) => item.status === 'PENDING',
  );
  const me = Number(session?.user.id);
  const changed = (text: string) => {
    setFeedback(text);
    refresh();
  };
  return (
    <div className="administration-page">
      <ApiAdminHeader
        title="Ban liên lạc & phân quyền"
        description="Quản lý tài khoản, chức danh và lời mời. Một tài khoản có thể liên kết với hồ sơ của người đó trên cây gia phả."
        actions={
          <>
            <Link className="button button-secondary" to="/administration">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại quản trị
            </Link>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setDialog('add')}
            >
              <UserPlus size={17} />
              Thêm tài khoản có sẵn
            </button>
            <button
              className="button button-primary"
              type="button"
              onClick={() => setDialog('invite')}
            >
              <MailPlus size={17} />
              Mời thành viên
            </button>
          </>
        }
      />
      {feedback && (
        <p key={feedback} className="admin-feedback" role="status">
          <SavedMark size={18} /> {feedback}
        </p>
      )}
      <section className="card admin-term-card">
        <div>
          <span className="admin-square-icon">
            <Users size={26} />
          </span>
          <div>
            <h2>{clan.name}</h2>
            <p>Tài khoản tham gia và chức danh trong không gian dòng họ.</p>
          </div>
          <Badge tone="green">Đang hoạt động</Badge>
        </div>
        <dl>
          <div>
            <dt>Mã dòng họ</dt>
            <dd>{clan.code || 'Chưa đặt'}</dd>
          </div>
          <div>
            <dt>Tài khoản tham gia</dt>
            <dd>{allActive.data ? `${allActive.data.totalElements} tài khoản` : '—'}</dd>
          </div>
          <div>
            <dt>Lời mời đang chờ</dt>
            <dd>{invitations.data ? `${pendingInvites.length} lời mời` : '—'}</dd>
          </div>
          <div>
            <dt>Quản trị viên chính</dt>
            <dd>{session?.user.fullName ?? 'Bạn'}</dd>
          </div>
        </dl>
        <div className="notice">
          <ShieldCheck size={17} />
          <p>
            Chức danh giúp mọi người biết ai phụ trách việc gì. Hiện chỉ quản trị viên chính (người
            tạo dòng họ) được thêm, sửa hoặc duyệt dữ liệu; các thành viên khác gửi đề xuất để
            duyệt.
          </p>
        </div>
        <div className="inline-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setDialog('term')}
          >
            Xem thử nhiệm kỳ
          </button>
          <Badge tone="gold">Đang hoàn thiện</Badge>
        </div>
      </section>
      {dialog === 'term' && <TermPreview clanName={clan.name} onClose={() => setDialog(null)} />}
      <div className="admin-permission-layout">
        <div className="admin-permission-list">
          <section className="card admin-filter-bar">
            <label className="admin-search">
              <Search size={18} />
              <input
                className="input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm theo tên hoặc email…"
                aria-label="Tìm tài khoản"
              />
            </label>
            <select
              className="select"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              aria-label="Lọc chức danh"
            >
              <option value="all">Chức danh: Tất cả</option>
              {roles.data?.map((role) => (
                <option key={role.id} value={role.id}>
                  {roleText(role.code, role.name)}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              aria-label="Lọc trạng thái"
            >
              <option value="all">Trạng thái: Tất cả</option>
              {Object.entries(membershipTexts).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className="button button-ghost"
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('all');
                setStatus('ACTIVE');
              }}
            >
              Đặt lại
            </button>
          </section>
          <section className="card admin-people-table">
            <div className="admin-section-heading">
              <h2>Tài khoản & chức danh</h2>
              <Badge tone="neutral">{rows.length} tài khoản</Badge>
            </div>
            {memberships.isPending ? (
              <WorkspaceSkeleton rows={3} label="Đang tải tài khoản…" />
            ) : memberships.isError ? (
              <WorkspaceProblem
                error={memberships.error}
                scope="danh sách tài khoản"
                retry={() => void memberships.refetch()}
              />
            ) : rows.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Thành viên</th>
                      <th>Chức danh</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const person = names.nameOf(row.userId);
                      const role = roles.data?.find((item) => item.id === row.roleId);
                      return (
                        <tr
                          key={row.id}
                          className={selectedId === row.userId ? 'admin-selected-row' : ''}
                        >
                          <td>
                            <button
                              type="button"
                              className="admin-person admin-person-button"
                              aria-pressed={selectedId === row.userId}
                              onClick={() => setSelectedId(row.userId)}
                            >
                              <AccountPortrait person={person} />
                              <span>
                                <strong>
                                  {person.name}
                                  {row.userId === me ? ' (bạn)' : ''}
                                </strong>
                                <small>
                                  {person.email ??
                                    (person.memberId
                                      ? 'Đã liên kết hồ sơ gia phả'
                                      : person.unknown
                                        ? 'Liên kết hồ sơ để hiện tên'
                                        : 'Chưa liên kết hồ sơ')}
                                </small>
                              </span>
                            </button>
                          </td>
                          <td>
                            <strong>{roleText(role?.code, role?.name ?? row.roleName)}</strong>
                            <small>
                              {row.joinedAt
                                ? `Tham gia ${formatServerDateTime(row.joinedAt)?.split(' · ')[0]}`
                                : ''}
                            </small>
                          </td>
                          <td>
                            <Badge
                              tone={
                                row.status === 'ACTIVE'
                                  ? 'green'
                                  : row.status === 'PENDING'
                                    ? 'gold'
                                    : 'neutral'
                              }
                            >
                              {membershipTexts[row.status]}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Không có tài khoản phù hợp"
                description="Thử bỏ bớt bộ lọc hoặc mời thêm thành viên."
              />
            )}
          </section>
        </div>
        {selected ? (
          <PersonEditor
            key={`${selected.id}-${selected.roleId}`}
            row={selected}
            isMe={selected.userId === me}
            onDone={changed}
          />
        ) : (
          <section className="card admin-section">
            <EmptyState
              title="Chọn một tài khoản"
              description="Chức danh và liên kết hồ sơ gia phả sẽ hiện ở đây."
            />
          </section>
        )}
      </div>
      <InvitationList onInvite={() => setDialog('invite')} />
      {dialog === 'invite' && (
        <InviteDialog
          onClose={() => setDialog(null)}
          onCreated={(email) =>
            changed(`Đã tạo lời mời cho ${email}. Hãy gửi mã mời cho người nhận.`)
          }
        />
      )}
      {dialog === 'add' && (
        <AddExistingDialog
          onClose={() => setDialog(null)}
          onAdded={(name) => {
            setDialog(null);
            changed(`Đã thêm ${name} vào dòng họ.`);
          }}
        />
      )}
    </div>
  );
}

/** The "Quản lý dòng họ" title before the clan has it: created on save, then given. */
const newManagerTitle = -1;

function PersonEditor({
  row,
  isMe,
  onDone,
}: {
  row: BackendMembership;
  isMe: boolean;
  onDone: (text: string) => void;
}) {
  const { clanId, tree, userId } = useActiveClan();
  const client = useQueryClient();
  const roles = useClanRoles(clanId);
  const names = useAccountNames(clanId, tree?.id);
  const facts = useTreeFacts(tree?.id);
  const person = names.nameOf(row.userId);
  const [roleId, setRoleId] = useState(row.roleId ?? 0);
  const [memberId, setMemberId] = useState<number | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const link = names.links.find(
    (item) => item.targetUserId === row.userId && item.status !== 'REVOKED',
  );
  const hasManager = roles.data?.some((item) => item.code === 'CLAN_MANAGER') ?? true;
  const saveRole = useMutation({
    mutationFn: async () => {
      let id = roleId;
      // A new clan starts with two titles; "Quản lý dòng họ" is added the first time it is given.
      if (id === newManagerTitle) {
        const created = await backendClanRepository.createRole(clanId, {
          code: 'CLAN_MANAGER',
          name: roleText('CLAN_MANAGER'),
          description: roleHint('CLAN_MANAGER'),
        });
        void client.invalidateQueries({ queryKey: ['api', userId, 'clan-roles', clanId] });
        if (!created)
          throw new Error('Chưa thêm được chức danh “Quản lý dòng họ”. Vui lòng thử lại.');
        // Trying again after a refused assignment gives the title just added, not a second one.
        setRoleId(created.id);
        id = created.id;
      }
      return backendClanRepository.assignRole(clanId, row.userId, id);
    },
    onSuccess: () => onDone(`Đã cập nhật chức danh cho ${person.name}.`),
    onError: () =>
      void client.invalidateQueries({ queryKey: ['api', userId, 'clan-roles', clanId] }),
  });
  const createLink = useMutation({
    mutationFn: () => genealogyRepository.link(tree!.id, memberId!, row.userId),
    onSuccess: () =>
      onDone(
        `Đã gửi liên kết hồ sơ. ${person.name} cần đăng nhập và xác nhận trong trang Hồ sơ cá nhân.`,
      ),
  });
  const revoke = useMutation({
    mutationFn: () => genealogyRepository.linkCommand(tree!.id, link!.id, link!.version, 'revoke'),
    onSuccess: () => {
      setConfirmRevoke(false);
      onDone(`Đã gỡ liên kết hồ sơ của ${person.name}.`);
    },
  });
  const role =
    roleId === newManagerTitle
      ? { code: 'CLAN_MANAGER' }
      : roles.data?.find((item) => item.id === roleId);
  const profile = link ? facts.facts?.byId.get(link.memberId) : undefined;
  const linkedIds = names.links
    .filter((item) => item.status !== 'REVOKED')
    .map((item) => item.memberId);
  return (
    <section className="card admin-section api-person-editor">
      <div className="api-person-head">
        <AccountPortrait person={person} size="lg" />
        <div>
          <h2>{person.name}</h2>
          <p>{person.email ?? 'Tài khoản VietLineage'}</p>
          <Badge tone={row.status === 'ACTIVE' ? 'green' : 'neutral'}>
            {membershipTexts[row.status]}
          </Badge>
        </div>
      </div>
      <div className="api-editor-block">
        <h3>Chức danh trong dòng họ</h3>
        <label className="field">
          Chức danh
          <select
            className="select"
            value={roleId}
            disabled={saveRole.isPending || roles.isPending}
            onChange={(event) => setRoleId(Number(event.target.value))}
          >
            {!row.roleId && <option value={0}>Thành viên dòng họ (mặc định)</option>}
            {roles.data
              ?.filter((item) => row.roleId || item.code !== 'CLAN_MEMBER')
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {roleText(item.code, item.name)}
                </option>
              ))}
            {!hasManager && <option value={newManagerTitle}>{roleText('CLAN_MANAGER')}</option>}
          </select>
        </label>
        {role && <p className="muted">{roleHint(role.code)}</p>}
        {isMe && (
          <p className="muted">
            Bạn là quản trị viên chính; quyền quản trị của bạn không phụ thuộc chức danh.
          </p>
        )}
        {saveRole.isError && <WorkspaceProblem error={saveRole.error} scope="chức danh" compact />}
        <button
          type="button"
          className="button button-primary"
          disabled={!roleId || roleId === row.roleId || saveRole.isPending}
          onClick={() => saveRole.mutate()}
        >
          {saveRole.isPending ? 'Đang lưu…' : 'Lưu chức danh'}
        </button>
      </div>
      <div className="api-editor-block">
        <h3>Hồ sơ trong cây gia phả</h3>
        {!tree ? (
          <p className="muted">Dòng họ chưa có cây gia phả để liên kết.</p>
        ) : link ? (
          <>
            <div className="api-link-card">
              <Link2 size={18} aria-hidden="true" />
              <span>
                {profile ? (
                  <Link to={`/members/${profile.id}`}>{profile.fullName}</Link>
                ) : (
                  'Hồ sơ trong cây'
                )}
                <small>
                  {link.status === 'PENDING'
                    ? 'Đang chờ người dùng xác nhận'
                    : 'Đã xác nhận liên kết'}
                </small>
              </span>
            </div>
            <button
              type="button"
              className="button button-ghost"
              onClick={() => setConfirmRevoke(true)}
            >
              <Unlink size={16} aria-hidden="true" />
              Gỡ liên kết
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              Liên kết giúp người này thấy “Hồ sơ của bạn” và dòng dõi của mình trên bảng điều
              khiển.
            </p>
            {facts.facts && (
              <MemberPicker
                label="Chọn hồ sơ"
                value={memberId}
                onChange={setMemberId}
                people={facts.facts.graph.nodes}
                generations={facts.facts.generations.of}
                exclude={linkedIds}
              />
            )}
            {createLink.isError && (
              <WorkspaceProblem
                error={createLink.error}
                scope="liên kết"
                compact
                description={
                  createLink.error instanceof ApiError && createLink.error.status === 409
                    ? 'Hồ sơ hoặc tài khoản này đã có liên kết khác.'
                    : undefined
                }
              />
            )}
            <button
              type="button"
              className="button button-secondary"
              disabled={!memberId || createLink.isPending}
              onClick={() => createLink.mutate()}
            >
              <Link2 size={16} aria-hidden="true" />
              {createLink.isPending ? 'Đang gửi…' : 'Gửi liên kết để xác nhận'}
            </button>
          </>
        )}
      </div>
      {/* Outside the block above, so the block's text styles never reach the dialog. */}
      {tree && link && (
        <ConfirmDialog
          open={confirmRevoke}
          title="Gỡ liên kết hồ sơ?"
          confirmLabel="Gỡ liên kết"
          danger
          pending={revoke.isPending}
          error={revoke.isError ? revoke.error : undefined}
          onConfirm={() => revoke.mutate()}
          onClose={() => {
            setConfirmRevoke(false);
            revoke.reset();
          }}
        >
          <p>
            Tài khoản {person.email ?? person.name} sẽ không còn gắn với hồ sơ{' '}
            {profile?.fullName ?? 'này'} trong cây gia phả. Hồ sơ vẫn giữ nguyên và có thể liên kết
            lại sau.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function InvitationList({ onInvite }: { onInvite: () => void }) {
  const { clanId } = useActiveClan();
  const invitations = useInvitations(clanId);
  const [show, setShow] = useState<'PENDING' | 'all'>('PENDING');
  const filterGlide = useGlide<HTMLDivElement>(show);
  const rows = (invitations.data?.content ?? []).filter(
    (item) => show === 'all' || item.status === 'PENDING',
  );
  return (
    <section className="card admin-section api-invitations">
      <div className="admin-section-heading">
        <div>
          <h2>Lời mời tham gia</h2>
          <p>
            Mỗi lời mời có hiệu lực 7 ngày. Người nhận đăng nhập bằng đúng email được mời rồi nhập
            mã.
          </p>
        </div>
        <div className="inline-actions">
          <div
            ref={filterGlide.ref}
            className="api-segmented"
            role="radiogroup"
            aria-label="Lọc lời mời"
          >
            <button
              type="button"
              role="radio"
              aria-checked={show === 'PENDING'}
              onClick={() => setShow('PENDING')}
            >
              Đang chờ
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={show === 'all'}
              onClick={() => setShow('all')}
            >
              Tất cả
            </button>
            {filterGlide.pill}
          </div>
          <button type="button" className="button button-secondary" onClick={onInvite}>
            <MailPlus size={16} aria-hidden="true" />
            Mời thêm
          </button>
        </div>
      </div>
      {invitations.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải lời mời…" />
      ) : invitations.isError ? (
        <WorkspaceProblem
          error={invitations.error}
          scope="lời mời"
          compact
          retry={() => void invitations.refetch()}
        />
      ) : rows.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Email được mời</th>
                <th>Trạng thái</th>
                <th>Hết hạn</th>
                <th>Mã mời</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>{item.inviteeEmail}</td>
                  <td>
                    <Badge
                      tone={
                        item.status === 'PENDING'
                          ? 'gold'
                          : item.status === 'ACCEPTED'
                            ? 'green'
                            : 'neutral'
                      }
                    >
                      {invitationTexts[item.status]}
                    </Badge>
                  </td>
                  <td>{formatServerDateTime(item.expiredAt) ?? '—'}</td>
                  <td>
                    {item.status === 'PENDING' ? (
                      <span className="api-invite-code">
                        <code>{item.inviteCode}</code>
                        <CopyButton text={joinLink(item.inviteCode)} label="Sao chép liên kết" />
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">
          {show === 'PENDING' ? 'Không có lời mời nào đang chờ.' : 'Chưa gửi lời mời nào.'}
        </p>
      )}
    </section>
  );
}

function InviteDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (email: string) => void;
}) {
  const { clanId, clan, refresh } = useActiveClan();
  const { session } = useSession();
  const [email, setEmail] = useState('');
  const create = useMutation({
    mutationFn: () =>
      backendClanRepository.createInvitation(clanId, Number(session!.user.id), email),
    onSuccess: () => {
      onCreated(email.trim());
      refresh();
    },
  });
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <AdminDialog title="Mời thành viên tham gia" onClose={onClose} busy={create.isPending}>
      {create.data ? (
        <div className="api-invite-result">
          <p>
            Đã tạo lời mời cho <strong>{create.data.inviteeEmail}</strong>. Hãy gửi mã hoặc liên kết
            dưới đây qua Zalo, tin nhắn hoặc email.
          </p>
          <div className="api-invite-code is-large">
            <KeyRound size={18} aria-hidden="true" />
            <code>{create.data.inviteCode}</code>
          </div>
          <div className="inline-actions">
            <CopyButton text={create.data.inviteCode} label="Sao chép mã" />
            <CopyButton text={joinLink(create.data.inviteCode)} label="Sao chép liên kết" />
          </div>
          <p className="muted">
            Người nhận cần đăng nhập (hoặc đăng ký) bằng đúng email này, mở “Tham gia dòng họ” và
            nhập mã. Lời mời hết hạn sau 7 ngày.
          </p>
          <button className="button button-primary full-width" type="button" onClick={onClose}>
            Xong
          </button>
        </div>
      ) : (
        <form
          className="admin-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) create.mutate();
          }}
        >
          <p className="muted">Người được mời sẽ tham gia {clan.name} với chức danh thành viên.</p>
          <label className="field">
            Email người được mời
            <input
              className="input"
              type="email"
              autoComplete="off"
              value={email}
              placeholder="ten@example.com"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {create.isError && <WorkspaceProblem error={create.error} scope="lời mời" compact />}
          <div className="admin-footer-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={onClose}
              disabled={create.isPending}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={!valid || create.isPending}
            >
              {create.isPending ? 'Đang tạo…' : 'Tạo lời mời'}
            </button>
          </div>
        </form>
      )}
    </AdminDialog>
  );
}

function AddExistingDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (name: string) => void;
}) {
  const { clanId } = useActiveClan();
  const roles = useClanRoles(clanId);
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState(0);
  const lookup = useMutation({ mutationFn: () => backendClanRepository.candidate(clanId, email) });
  const add = useMutation({
    mutationFn: () =>
      backendClanRepository.addMember(clanId, lookup.data!.userId, roleId || undefined),
    onSuccess: () => onAdded(lookup.data!.fullName),
  });
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const candidate = lookup.data;
  return (
    <AdminDialog title="Thêm tài khoản đã đăng ký" onClose={onClose} busy={add.isPending}>
      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) {
            add.reset();
            lookup.mutate();
          }
        }}
      >
        <p className="muted">
          Dùng khi người thân đã có tài khoản VietLineage. Tài khoản được thêm ngay, không cần mã
          mời.
        </p>
        <label className="field">
          Email tài khoản
          <input
            className="input"
            type="email"
            autoComplete="off"
            value={email}
            placeholder="ten@example.com"
            onChange={(event) => {
              setEmail(event.target.value);
              lookup.reset();
            }}
          />
        </label>
        <button
          type="submit"
          className="button button-secondary"
          disabled={!valid || lookup.isPending}
        >
          <Search size={16} aria-hidden="true" />
          {lookup.isPending ? 'Đang tìm…' : 'Tìm tài khoản'}
        </button>
        {lookup.isError && (
          <WorkspaceProblem
            error={lookup.error}
            scope="tài khoản"
            compact
            title={
              lookup.error instanceof ApiError && lookup.error.status === 404
                ? 'Chưa có tài khoản dùng email này'
                : undefined
            }
            description={
              lookup.error instanceof ApiError && lookup.error.status === 404
                ? 'Hãy gửi lời mời để người thân đăng ký bằng email này.'
                : undefined
            }
          />
        )}
        {candidate && (
          <div className="api-candidate">
            <PersonPortrait name={candidate.fullName} />
            <span>
              <strong>{candidate.fullName}</strong>
              <small>{candidate.email}</small>
            </span>
            {candidate.alreadyMember && (
              <Badge tone="neutral">
                {membershipTexts[candidate.membershipStatus ?? 'ACTIVE']}
              </Badge>
            )}
          </div>
        )}
        {candidate && !candidate.alreadyMember && (
          <label className="field">
            Chức danh
            <select
              className="select"
              value={roleId}
              onChange={(event) => setRoleId(Number(event.target.value))}
            >
              <option value={0}>Thành viên dòng họ (mặc định)</option>
              {roles.data
                ?.filter((role) => role.code !== 'CLAN_MEMBER')
                .map((role) => (
                  <option key={role.id} value={role.id}>
                    {roleText(role.code, role.name)}
                  </option>
                ))}
            </select>
          </label>
        )}
        {add.isError && <WorkspaceProblem error={add.error} scope="tài khoản" compact />}
        <div className="admin-footer-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={add.isPending}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={!candidate || candidate.alreadyMember || add.isPending}
            onClick={() => add.mutate()}
          >
            {add.isPending ? 'Đang thêm…' : 'Thêm vào dòng họ'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
