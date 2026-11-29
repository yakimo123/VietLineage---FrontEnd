import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Check, Copy, Ellipsis, KeyRound, MailPlus, Search, UserPlus } from 'lucide-react';
import { Badge, EmptyState, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { ApiError } from '@/shared/api/client';
import { useSession } from '@/features/auth/session';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendClanRepository } from '@/features/backend-clan/repository';
import { formatServerDateTime, type BackendMembership } from '@/features/backend-clan/model';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { ApiAdminHeader, OwnerOnly } from './AdminFrame';
import {
  useAccountNames,
  useClanMemberships,
  useClanRoles,
  useCommitteeTerms,
  useInvitations,
} from './queries';
import { AccountPortrait } from './AccountPortrait';
import { invitationTexts, membershipTexts, roleText } from './roles';
import { CommitteeTermsPanel } from './CommitteeTermsPanel';
import { MemberAccessDrawer, currentCommitteePositions } from './MemberAccessDrawer';
import { committeeAppointmentTitle } from './committee-text';

type StatusFilter = 'ACTIVE' | 'PENDING' | 'INACTIVE' | 'REMOVED' | 'BANNED' | 'all';

const permissionTabs = [
  { key: 'members', label: 'Thành viên & quyền' },
  { key: 'committee', label: 'Ban liên lạc' },
  { key: 'invitations', label: 'Lời mời' },
] as const;
type TabKey = (typeof permissionTabs)[number]['key'];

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
  const { clanId, tree, refresh } = useActiveClan();
  const { session } = useSession();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: TabKey = permissionTabs.some((item) => item.key === tabParam)
    ? (tabParam as TabKey)
    : 'members';
  const [status, setStatus] = useState<StatusFilter>('ACTIVE');
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'invite' | 'add' | null>(null);
  const [feedback, setFeedback] = useState('');
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const activeTab = useRef<HTMLButtonElement>(null);
  const memberships = useClanMemberships(clanId, status === 'all' ? undefined : status);
  const allActive = useClanMemberships(clanId, 'ACTIVE');
  const roles = useClanRoles(clanId);
  const invitations = useInvitations(clanId);
  const terms = useCommitteeTerms(clanId);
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
  const currentTerm = terms.data?.find((term) => term.status === 'CURRENT');
  const me = Number(session?.user.id);
  const hasFilters = Boolean(search || roleFilter !== 'all' || status !== 'ACTIVE');
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const changed = (text: string) => {
    setFeedback(text);
    refresh();
  };
  const chooseTab = (next: TabKey) => {
    setSelectedId(null);
    const nextParams = new URLSearchParams(params);
    if (next === 'members') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setParams(nextParams, { replace: true });
  };
  const tabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const next = nextTabIndex(event.key, index, permissionTabs.length);
    if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const target = permissionTabs[next]!;
    chooseTab(target.key);
    requestAnimationFrame(() => document.getElementById(`permission-tab-${target.key}`)?.focus());
  };
  const openMember = (row: BackendMembership) => setSelectedId(row.userId);
  return (
    <div className="administration-page">
      <ApiAdminHeader
        title="Thành viên & phân quyền"
        description="Quản lý quyền truy cập, liên kết hồ sơ gia phả và chức vụ trong dòng họ."
        actions={
          <>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setDialog('add')}
            >
              <UserPlus size={16} aria-hidden="true" />
              Thêm tài khoản có sẵn
            </button>
            <button
              className={`button ${tab === 'committee' ? 'button-secondary' : 'button-primary'}`}
              type="button"
              onClick={() => setDialog('invite')}
            >
              <MailPlus size={17} aria-hidden="true" />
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
      <div
        ref={tabGlide.ref}
        className="admin-status-tabs api-permission-tabs"
        role="tablist"
        aria-label="Khu vực thành viên và phân quyền"
      >
        {permissionTabs.map((item, index) => (
          <button
            key={item.key}
            ref={tab === item.key ? activeTab : undefined}
            id={`permission-tab-${item.key}`}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            aria-controls={`permission-panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            className={tab === item.key ? 'active' : ''}
            onClick={() => chooseTab(item.key)}
            onKeyDown={(event) => tabKeyDown(event, index)}
          >
            {item.label}
            {item.key === 'members' && allActive.data && (
              <span>{allActive.data.totalElements}</span>
            )}
            {item.key === 'invitations' && pendingInvites.length > 0 && (
              <span>{pendingInvites.length}</span>
            )}
          </button>
        ))}
        {tabGlide.pill}
      </div>
      <div
        id="permission-panel-members"
        role="tabpanel"
        aria-labelledby="permission-tab-members"
        hidden={tab !== 'members'}
        tabIndex={0}
      >
        {tab === 'members' ? (
          <section className="card api-permission-surface">
            <div className="api-members-toolbar">
              <label className="admin-search">
                <Search size={18} />
                <input
                  className="input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Tìm theo tên hoặc email…"
                  aria-label="Tìm thành viên"
                />
              </label>
              <select
                className="select"
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value)}
                aria-label="Lọc vai trò trong dòng họ"
              >
                <option value="all">Vai trò: Tất cả</option>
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
              {hasFilters && (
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
              )}
              <span className="api-members-count">{rows.length} thành viên</span>
            </div>
            {memberships.isPending ? (
              <WorkspaceSkeleton rows={4} label="Đang tải thành viên…" />
            ) : memberships.isError ? (
              <WorkspaceProblem
                error={memberships.error}
                scope="danh sách thành viên"
                retry={() => void memberships.refetch()}
              />
            ) : rows.length ? (
              <div className="table-wrap">
                <table className="data-table api-members-table">
                  <thead>
                    <tr>
                      <th>Thành viên</th>
                      <th>Vai trò trong dòng họ</th>
                      <th>Chức vụ ban liên lạc</th>
                      <th>Trạng thái</th>
                      <th>
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const person = names.nameOf(row.userId);
                      const role = roles.data?.find((item) => item.id === row.roleId);
                      const positions = currentTerm
                        ? currentCommitteePositions(
                            currentTerm,
                            row.userId,
                            person.memberId,
                            person.linkPending,
                          ).filter((appointment) => !appointment.endDate)
                        : [];
                      return (
                        <tr key={row.id} className={selectedId === row.userId ? 'is-selected' : ''}>
                          <td>
                            <button
                              type="button"
                              className="admin-person admin-person-button"
                              aria-haspopup="dialog"
                              onClick={() => openMember(row)}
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
                                        ? `Tài khoản #${row.userId} · Liên kết hồ sơ để hiện tên`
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
                          <td className="api-member-positions">
                            {terms.isPending ? (
                              <span className="muted">Đang tải…</span>
                            ) : terms.isError ? (
                              <span className="muted">—</span>
                            ) : positions.length ? (
                              positions.map(committeeAppointmentTitle).join(', ')
                            ) : (
                              <span className="muted">Chưa có</span>
                            )}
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
                          <td className="api-member-row-action">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Mở thông tin ${person.name}`}
                              title={`Mở thông tin ${person.name}`}
                              onClick={() => openMember(row)}
                            >
                              <Ellipsis size={18} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Không có thành viên phù hợp"
                description="Thử bỏ bớt bộ lọc hoặc mời thêm thành viên."
              />
            )}
          </section>
        ) : null}
      </div>
      <div
        id="permission-panel-committee"
        role="tabpanel"
        aria-labelledby="permission-tab-committee"
        hidden={tab !== 'committee'}
        tabIndex={0}
      >
        {tab === 'committee' ? <CommitteeTermsPanel /> : null}
      </div>
      <div
        id="permission-panel-invitations"
        role="tabpanel"
        aria-labelledby="permission-tab-invitations"
        hidden={tab !== 'invitations'}
        tabIndex={0}
      >
        {tab === 'invitations' ? <InvitationsPanel /> : null}
      </div>
      {selected && (
        <AdminDialog title="Chỉnh sửa thành viên" drawer onClose={() => setSelectedId(null)}>
          <MemberAccessDrawer
            key={selected.id}
            row={selected}
            isMe={selected.userId === me}
            onChanged={refresh}
            onManageCommittee={() => {
              setSelectedId(null);
              chooseTab('committee');
            }}
          />
        </AdminDialog>
      )}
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

function InvitationsPanel() {
  const { clanId } = useActiveClan();
  const invitations = useInvitations(clanId);
  const [show, setShow] = useState<'PENDING' | 'all'>('PENDING');
  const filterGlide = useGlide<HTMLDivElement>(show);
  const rows = (invitations.data?.content ?? []).filter(
    (item) => show === 'all' || item.status === 'PENDING',
  );
  return (
    <section className="card api-permission-surface api-invitations">
      <div className="admin-section-heading">
        <div>
          <h2>Lời mời tham gia</h2>
          <p>Lời mời có hiệu lực 7 ngày. Sao chép liên kết để gửi lại cho người nhận.</p>
        </div>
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
          <table className="data-table api-invitations-table">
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
        <p className="api-invitations-empty">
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
  const { clanId, clan } = useActiveClan();
  const { session } = useSession();
  const invitations = useInvitations(clanId);
  const [email, setEmail] = useState('');
  const create = useMutation({
    mutationFn: () =>
      backendClanRepository.createInvitation(clanId, Number(session!.user.id), email),
    onSuccess: () => onCreated(email.trim()),
  });
  const wanted = email.trim().toLowerCase();
  const sent = (invitations.data?.content ?? []).filter(
    (item) => item.inviteeEmail.toLowerCase() === wanted,
  );
  const pending = sent.find((item) => item.status === 'PENDING');
  // N6-6: the server creates a new code for any email, so the obvious repeats are caught here.
  const conflict =
    wanted && wanted === session?.user.email?.toLowerCase()
      ? 'Đây là email tài khoản của bạn — bạn đã ở trong dòng họ này.'
      : sent.some((item) => item.status === 'ACCEPTED')
        ? 'Người dùng email này đã tham gia dòng họ.'
        : pending
          ? `Email này đã có lời mời đang chờ (hết hạn ${formatServerDateTime(pending.expiredAt)?.split(' · ')[0] ?? 'sau 7 ngày'}). Hãy gửi lại mã cũ:`
          : null;
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !conflict;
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
          <p className="muted">Người được mời sẽ tham gia {clan.name} với vai trò thành viên.</p>
          <label className="field">
            Email người được mời
            <input
              className="input"
              type="email"
              autoComplete="off"
              value={email}
              placeholder="ten@example.com"
              aria-invalid={conflict ? true : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {conflict && (
            <div className="api-invite-conflict" role="alert">
              <p className="form-error">{conflict}</p>
              {pending && (
                <>
                  <div className="api-invite-code">
                    <KeyRound size={16} aria-hidden="true" />
                    <code>{pending.inviteCode}</code>
                  </div>
                  <div className="inline-actions">
                    <CopyButton text={pending.inviteCode} label="Sao chép mã" />
                    <CopyButton text={joinLink(pending.inviteCode)} label="Sao chép liên kết" />
                  </div>
                </>
              )}
            </div>
          )}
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
            Vai trò trong dòng họ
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
