import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Link2, ShieldCheck, Unlink, Users } from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { backendClanRepository } from '@/features/backend-clan/repository';
import type { BackendMembership } from '@/features/backend-clan/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { useTreeFacts } from '@/features/backend-members/queries';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { AccountPortrait } from './AccountPortrait';
import { useAccountNames, useClanRoles, useCommitteeTerms } from './queries';
import { membershipTexts, roleHint, roleText } from './roles';
import { committeeAppointmentTitle, formatCommitteeDay } from './committee-text';
import type { CommitteeTerm } from './committee-repository';

/** The "Quản lý dòng họ" title before the clan has it: created on save, then given. */
const newManagerTitle = -1;

/** A current term's positions for one account, matched by server user id or a confirmed profile link. */
export function currentCommitteePositions(
  term: CommitteeTerm | undefined,
  userId: number,
  memberId: number | undefined,
  linkPending: boolean | undefined,
) {
  if (!term) return [];
  return term.appointments.filter(
    (appointment) =>
      appointment.userId === userId ||
      (!linkPending && Boolean(memberId) && appointment.familyMemberId === memberId),
  );
}

export function MemberAccessDrawer({
  row,
  isMe,
  onChanged,
  onManageCommittee,
}: {
  row: BackendMembership;
  isMe: boolean;
  onChanged: () => void;
  onManageCommittee: () => void;
}) {
  const { clanId, tree, userId } = useActiveClan();
  const client = useQueryClient();
  const roles = useClanRoles(clanId);
  const names = useAccountNames(clanId, tree?.id);
  const facts = useTreeFacts(tree?.id);
  const terms = useCommitteeTerms(clanId);
  const person = names.nameOf(row.userId);
  const [roleId, setRoleId] = useState(row.roleId ?? 0);
  const [memberId, setMemberId] = useState<number | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [feedback, setFeedback] = useState('');
  const link = names.links.find(
    (item) => item.targetUserId === row.userId && item.status !== 'REVOKED',
  );
  const hasManager = roles.data?.some((item) => item.code === 'CLAN_MANAGER') ?? true;
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const saved = (text: string) => {
    setFeedback(text);
    onChanged();
  };
  const saveRole = useMutation({
    mutationFn: async () => {
      let id = roleId;
      if (id === newManagerTitle) {
        const created = await backendClanRepository.createRole(clanId, {
          code: 'CLAN_MANAGER',
          name: roleText('CLAN_MANAGER'),
          description: roleHint('CLAN_MANAGER'),
        });
        void client.invalidateQueries({ queryKey: ['api', userId, 'clan-roles', clanId] });
        if (!created) throw new Error('Chưa thêm được quyền “Quản lý dòng họ”. Vui lòng thử lại.');
        setRoleId(created.id);
        id = created.id;
      }
      return backendClanRepository.assignRole(clanId, row.userId, id);
    },
    onSuccess: () => saved(`Đã cập nhật quyền hệ thống cho ${person.name}.`),
    onError: () =>
      void client.invalidateQueries({ queryKey: ['api', userId, 'clan-roles', clanId] }),
  });
  const createLink = useMutation({
    mutationFn: () => genealogyRepository.link(tree!.id, memberId!, row.userId),
    onSuccess: () =>
      saved(
        `Đã gửi liên kết hồ sơ. ${person.name} cần đăng nhập và xác nhận trong trang Hồ sơ cá nhân.`,
      ),
  });
  const revoke = useMutation({
    mutationFn: () => genealogyRepository.linkCommand(tree!.id, link!.id, link!.version, 'revoke'),
    onSuccess: () => {
      setConfirmRevoke(false);
      saved(`Đã gỡ liên kết hồ sơ của ${person.name}.`);
    },
  });
  const role =
    roleId === newManagerTitle
      ? { code: 'CLAN_MANAGER' }
      : roles.data?.find((item) => item.id === roleId);
  const ownerRole = roles.data?.some(
    (item) => item.id === row.roleId && item.code === 'CLAN_ADMINISTRATOR',
  );
  const profile = link ? facts.facts?.byId.get(link.memberId) : undefined;
  const linkedIds = names.links
    .filter((item) => item.status !== 'REVOKED')
    .map((item) => item.memberId);
  const currentTerm = terms.data?.find((term) => term.status === 'CURRENT');
  const positions = currentCommitteePositions(
    currentTerm,
    row.userId,
    person.memberId,
    person.linkPending,
  );
  const activePositions = positions.filter((appointment) => !appointment.endDate);
  return (
    <div className="api-member-drawer">
      <div className="api-drawer-person">
        <AccountPortrait person={person} size="lg" />
        <div>
          <strong>{person.name}</strong>
          <span>{person.email ?? 'Tài khoản VietLineage'}</span>
          <Badge tone={row.status === 'ACTIVE' ? 'green' : 'neutral'}>
            {membershipTexts[row.status]}
          </Badge>
        </div>
      </div>
      {feedback && (
        <p key={feedback} className="admin-feedback" role="status">
          <SavedMark size={18} /> {feedback}
        </p>
      )}
      <section className="api-drawer-section">
        <div className="api-drawer-section-heading">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <h3>Quyền truy cập</h3>
            <p>Quyền do hệ thống dòng họ cấp theo vai trò của tài khoản.</p>
          </div>
        </div>
        <label className="field">
          Vai trò trong dòng họ
          <select
            className="select"
            value={roleId}
            disabled={saveRole.isPending || roles.isPending || ownerRole}
            onChange={(event) => setRoleId(Number(event.target.value))}
          >
            {!row.roleId && <option value={0}>Thành viên dòng họ (mặc định)</option>}
            {ownerRole && (
              <option value={row.roleId ?? undefined}>Quản trị dòng họ (chủ dòng họ)</option>
            )}
            {roles.data
              ?.filter(
                (item) =>
                  item.code !== 'CLAN_ADMINISTRATOR' && (row.roleId || item.code !== 'CLAN_MEMBER'),
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {roleText(item.code, item.name)}
                </option>
              ))}
            {!hasManager && <option value={newManagerTitle}>{roleText('CLAN_MANAGER')}</option>}
          </select>
        </label>
        {ownerRole && <p>Chỉ có thể đổi vai trò này qua Chuyển quyền sở hữu.</p>}
        {role && <p className="api-drawer-hint">{roleHint(role.code)}</p>}
        {isMe && (
          <p className="api-drawer-hint">
            Bạn là quản trị viên chính; quyền quản trị của bạn không phụ thuộc chức vụ.
          </p>
        )}
        {saveRole.isError && (
          <WorkspaceProblem error={saveRole.error} scope="quyền hệ thống" compact />
        )}
        <button
          type="button"
          className="button button-primary api-drawer-action"
          disabled={ownerRole || !roleId || roleId === row.roleId || saveRole.isPending}
          onClick={() => saveRole.mutate()}
        >
          {saveRole.isPending ? 'Đang lưu…' : 'Lưu quyền'}
        </button>
      </section>
      <section className="api-drawer-section">
        <div className="api-drawer-section-heading">
          <Link2 size={18} aria-hidden="true" />
          <div>
            <h3>Hồ sơ gia phả liên kết</h3>
            <p>Liên kết để người này thấy hồ sơ của mình trên bảng điều khiển.</p>
          </div>
        </div>
        {!tree ? (
          <p className="api-drawer-hint">Dòng họ chưa có cây gia phả để liên kết.</p>
        ) : link ? (
          <>
            <div className="api-drawer-link">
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
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setConfirmRevoke(true)}
              >
                <Unlink size={16} aria-hidden="true" />
                Gỡ liên kết
              </button>
            </div>
          </>
        ) : (
          <>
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
              className="button button-secondary api-drawer-action"
              disabled={!memberId || createLink.isPending}
              onClick={() => createLink.mutate()}
            >
              <Link2 size={16} aria-hidden="true" />
              {createLink.isPending ? 'Đang gửi…' : 'Gửi liên kết để xác nhận'}
            </button>
          </>
        )}
      </section>
      <section className="api-drawer-section">
        <div className="api-drawer-section-heading">
          <Users size={18} aria-hidden="true" />
          <div>
            <h3>Chức vụ trong nhiệm kỳ</h3>
            <p>Chức vụ không tự cấp quyền hệ thống cho tài khoản.</p>
          </div>
        </div>
        {terms.isPending ? (
          <p className="api-drawer-hint">Đang tải chức vụ…</p>
        ) : terms.isError ? (
          <p className="api-drawer-hint">Chưa tải được chức vụ của nhiệm kỳ hiện tại.</p>
        ) : !currentTerm ? (
          <p className="api-drawer-hint">Chưa có nhiệm kỳ đương nhiệm.</p>
        ) : activePositions.length ? (
          <ul className="api-drawer-positions">
            {activePositions.map((appointment) => (
              <li key={appointment.id}>
                <strong>{committeeAppointmentTitle(appointment)}</strong>
                <small>
                  {currentTerm.termName} · từ {formatCommitteeDay(appointment.startDate)}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="api-drawer-hint">Chưa ghi chức vụ trong nhiệm kỳ hiện tại.</p>
        )}
        <button
          type="button"
          className="button button-secondary api-drawer-action"
          onClick={onManageCommittee}
        >
          Xem nhiệm kỳ & chức vụ
          <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </section>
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
    </div>
  );
}
