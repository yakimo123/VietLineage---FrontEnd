import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backendAccountRepository, backendClanRepository as repository } from './repository';
import type { BackendClan, BackendInvitation, BackendMembership } from './model';
import { roleCode, roleLabels } from './model';
import {
  ActionFeedback,
  BackendError,
  BackendPagination,
  BackendPending,
  useBackendAction,
  useUnsavedDraft,
} from './ui';

const input = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');
export function BackendClanCreate({
  identity,
  onCreated,
}: {
  identity: string;
  onCreated: (clan: BackendClan) => void;
}) {
  const action = useBackendAction();
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedDraft(dirty);
  return (
    <section className="bc-card" key={identity}>
      <h3>Tạo không gian dòng họ</h3>
      <p className="bc-help">
        Tài khoản tạo sẽ được máy chủ ghi nhận là chủ sở hữu. Không tạo quyền từ tên role trên FE.
      </p>
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          action.mutate(async () => {
            const clan = await repository.create({
              name: input(form, 'name'),
              code: input(form, 'code'),
              description: input(form, 'description'),
              avatarUrl: '',
              coverUrl: '',
            });
            setDirty(false);
            guard.markClean();
            form.reset();
            onCreated(clan);
          });
        }}
      >
        <label>
          Tên dòng họ
          <input name="name" minLength={2} maxLength={255} required disabled={action.isPending} />
        </label>
        <label>
          Mã dòng họ
          <input name="code" minLength={1} maxLength={50} required disabled={action.isPending} />
        </label>
        <label>
          Giới thiệu
          <textarea name="description" maxLength={2000} disabled={action.isPending} />
        </label>
        <button type="submit" className="button button-primary" disabled={action.isPending}>
          Tạo dòng họ
        </button>
      </form>
      <ActionFeedback action={action} success="Máy chủ đã tạo dòng họ." />
    </section>
  );
}
export function BackendClanPanel({
  clanId,
  identity,
  onChanged,
}: {
  clanId: number;
  identity: string;
  onChanged?: () => void;
}) {
  const detail = useQuery({
    queryKey: ['backend-clan', identity, clanId, 'detail'],
    queryFn: ({ signal }) => repository.detail(clanId, signal),
    retry: false,
  });
  // This protected endpoint is owner-only in ClanAuthorization. Its success is
  // evidence for exposing these controls; a displayed role name is not.
  const management = useQuery({
    queryKey: ['backend-clan', identity, clanId, 'roles'],
    queryFn: ({ signal }) => repository.roles(clanId, signal),
    retry: false,
  });
  return (
    <div className="bc-panel">
      <div className="bc-notice">
        Chỉ chủ sở hữu được quản trị thành viên và vai trò. Tên vai trò không tự cấp quyền này. Tài
        khoản tham gia và hồ sơ trong cây gia phả là hai loại thông tin riêng.
      </div>
      {detail.isPending && <BackendPending />}
      {detail.isError && (
        <>
          <BackendError error={detail.error} />
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void detail.refetch()}
          >
            Tải lại thông tin dòng họ
          </button>
        </>
      )}
      {detail.isSuccess &&
        detail.data &&
        (management.isSuccess ? (
          <ClanEdit
            key={`${identity}:${clanId}`}
            clan={detail.data}
            onChanged={() => {
              void detail.refetch();
              onChanged?.();
            }}
          />
        ) : (
          <section className="bc-card">
            <h3>{detail.data.name}</h3>
            <p className="bc-meta">Mã dòng họ: {detail.data.code || 'chưa đặt'}</p>
            <p className="bc-prose">{detail.data.description || 'Chưa có giới thiệu.'}</p>
          </section>
        ))}
      {management.isPending && <BackendPending label="Đang kiểm tra quyền quản trị dòng họ…" />}
      {management.isError && (
        <section className="bc-card">
          <h3>Quản trị dòng họ</h3>
          <BackendError error={management.error} />
          <p className="bc-help">
            Thông tin giới thiệu vẫn có thể đọc được. Các biểu mẫu quản trị chỉ mở sau khi máy chủ
            xác nhận quyền; tên vai trò không thay thế kiểm tra này.
          </p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void management.refetch()}
          >
            Kiểm tra lại quyền quản trị
          </button>
        </section>
      )}
      {management.isSuccess && (
        <>
          <Members key={`${identity}:${clanId}`} clanId={clanId} identity={identity} />
          <Invitations key={`invite:${identity}:${clanId}`} clanId={clanId} identity={identity} />
        </>
      )}
    </div>
  );
}
function ClanEdit({ clan, onChanged }: { clan: BackendClan; onChanged: () => void }) {
  const [dirty, setDirty] = useState(false),
    action = useBackendAction();
  useUnsavedDraft(dirty);
  return (
    <section className="bc-card">
      <h3>Thông tin dòng họ</h3>
      <p className="bc-meta">
        Dòng họ #{clan.id} · Mã {clan.code || 'chưa đặt'}
      </p>
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          action.mutate(async () => {
            await repository.update(clan.id, {
              name: input(form, 'name'),
              description: input(form, 'description'),
              avatarUrl: input(form, 'avatarUrl'),
              coverUrl: input(form, 'coverUrl'),
            });
            setDirty(false);
            onChanged();
          });
        }}
      >
        <label>
          Tên dòng họ
          <input
            name="name"
            defaultValue={clan.name}
            minLength={2}
            maxLength={255}
            required
            disabled={action.isPending}
          />
        </label>
        <label>
          Giới thiệu
          <textarea
            name="description"
            defaultValue={clan.description ?? ''}
            maxLength={2000}
            disabled={action.isPending}
          />
        </label>
        <div className="bc-grid">
          <label>
            URL ảnh đại diện
            <input
              type="url"
              name="avatarUrl"
              defaultValue={clan.avatarUrl ?? ''}
              disabled={action.isPending}
              maxLength={512}
            />
          </label>
          <label>
            URL ảnh bìa
            <input
              type="url"
              name="coverUrl"
              defaultValue={clan.coverUrl ?? ''}
              maxLength={512}
              disabled={action.isPending}
            />
          </label>
        </div>
        <button
          type="submit"
          className="button button-primary"
          disabled={action.isPending || !dirty}
        >
          Lưu thông tin dòng họ
        </button>
      </form>
      <ActionFeedback action={action} success="Đã lưu thông tin trên máy chủ." />
      <TransferOwnership clan={clan} onDone={onChanged} />
      <p className="bc-help">
        Thông tin dòng họ được lưu trực tiếp lên hệ thống. Thao tác xóa dòng họ hiện được khóa để
        tránh mất dữ liệu gia phả.
      </p>
    </section>
  );
}
function Members({ clanId, identity }: { clanId: number; identity: string }) {
  const [page, setPage] = useState(0),
    [email, setEmail] = useState('');
  const [candidate, setCandidate] = useState<Awaited<
    ReturnType<typeof repository.candidate>
  > | null>(null);
  const [candidateEmail, setCandidateEmail] = useState('');
  const [roleDirty, setRoleDirty] = useState(false);
  useUnsavedDraft(roleDirty);
  const action = useBackendAction(),
    search = useBackendAction();
  const members = useQuery({
    queryKey: ['backend-clan', identity, clanId, 'members', page],
    queryFn: ({ signal }) => repository.members(clanId, page, signal),
    retry: false,
  });
  const roles = useQuery({
    queryKey: ['backend-clan', identity, clanId, 'roles'],
    queryFn: ({ signal }) => repository.roles(clanId, signal),
    retry: false,
  });
  const refresh = () => {
    void members.refetch();
    void roles.refetch();
  };
  const availableRoles = roleCode.options.filter(
    (code) => !roles.data?.some((role) => role.code === code),
  );
  return (
    <section className="bc-card">
      <h3>Thành viên tài khoản & vai trò</h3>
      <p className="bc-help">
        Tra cứu đúng email trước khi thêm. Thao tác này không tự liên kết tài khoản với hồ sơ trong
        cây; quyền trên từng cây gia phả được kiểm tra riêng.
      </p>
      {members.isPending && <BackendPending />}
      {members.isError && <BackendError error={members.error} />}
      {roles.isError && <BackendError error={roles.error} />}
      {members.isSuccess && members.data && (
        <>
          <div className="bc-table-wrap">
            <table className="bc-table">
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Vai trò hiện tại</th>
                  <th>Trạng thái</th>
                  <th>Gán vai trò</th>
                </tr>
              </thead>
              <tbody>
                {members.data.content.map((member) => (
                  <MembershipRow
                    key={`${member.id}:${member.roleId}`}
                    member={member}
                    roles={roles.isSuccess ? (roles.data ?? []) : []}
                    busy={action.isPending}
                    onAssign={(roleId) =>
                      action.mutate(async () => {
                        await repository.assignRole(clanId, member.userId, roleId);
                        refresh();
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
          {!members.data.content.length && (
            <p className="bc-help">Chưa có thành viên trong trang này.</p>
          )}
          <BackendPagination
            page={page}
            last={members.data.last}
            busy={members.isFetching}
            onPage={setPage}
          />
        </>
      )}
      <div className="bc-grid">
        <form
          className="bc-form"
          onSubmit={(event) => {
            event.preventDefault();
            const submitted = email.trim();
            setCandidate(null);
            search.mutate(async () => {
              const found = await repository.candidate(clanId, submitted);
              setCandidate(found);
              setCandidateEmail(submitted);
            });
          }}
        >
          <h4>Thêm tài khoản đã đăng ký</h4>
          <label>
            Email tài khoản
            <input
              type="email"
              value={email}
              maxLength={255}
              required
              disabled={search.isPending || action.isPending}
              onChange={(event) => {
                setEmail(event.target.value);
                setCandidate(null);
              }}
            />
          </label>
          <button
            type="submit"
            className="button button-secondary"
            disabled={search.isPending || action.isPending}
          >
            Tìm tài khoản theo email
          </button>
          <ActionFeedback action={search} />
          {candidate && candidateEmail === email.trim() && (
            <article className="bc-notice">
              <strong>{candidate.fullName}</strong>
              <p>
                {candidate.email} · #{candidate.userId}
              </p>
              <p>
                {candidate.alreadyMember
                  ? `Đã có membership: ${candidate.membershipStatus}. Không tự kích hoạt lại.`
                  : 'Chưa thuộc dòng họ này.'}
              </p>
              <button
                type="button"
                className="button button-primary"
                disabled={candidate.alreadyMember || action.isPending}
                onClick={() =>
                  action.mutate(async () => {
                    await repository.addMember(clanId, candidate.userId);
                    setCandidate(null);
                    refresh();
                  })
                }
              >
                Xác nhận thêm thành viên
              </button>
            </article>
          )}
        </form>
        <details className="bc-advanced">
          <summary>Thiết lập vai trò nâng cao</summary>
          {roles.isSuccess && !availableRoles.length ? (
            <p className="bc-help">
              Dòng họ đã có đủ ba loại vai trò. Có thể gán vai trò sẵn có cho từng thành viên ở bảng
              trên.
            </p>
          ) : (
            <form
              className="bc-form"
              onChange={() => setRoleDirty(true)}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                action.mutate(async () => {
                  await repository.createRole(clanId, {
                    code: input(form, 'code'),
                    name: input(form, 'name'),
                    description: input(form, 'description'),
                  });
                  setRoleDirty(false);
                  form.reset();
                  refresh();
                });
              }}
            >
              <h4>Định nghĩa vai trò dòng họ</h4>
              <label>
                Loại vai trò
                <select name="code" disabled={action.isPending || !availableRoles.length} required>
                  {availableRoles.map((code) => (
                    <option key={code} value={code}>
                      {roleLabels[code]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tên hiển thị
                <input
                  name="name"
                  minLength={2}
                  maxLength={255}
                  required
                  disabled={action.isPending}
                />
              </label>
              <label>
                Mô tả
                <textarea name="description" maxLength={2000} disabled={action.isPending} />
              </label>
              <button
                className="button button-secondary"
                type="submit"
                disabled={action.isPending || !roles.isSuccess || !availableRoles.length}
              >
                Tạo vai trò
              </button>
              <p className="bc-help">
                Quản trị dòng họ, quản lý dòng họ và thành viên là ba loại vai trò của máy chủ.
                Quyền của từng thao tác vẫn do máy chủ kiểm tra; tạo tên vai trò không chuyển quyền
                sở hữu.
              </p>
            </form>
          )}
        </details>
      </div>
      <ActionFeedback
        action={action}
        success="Máy chủ đã ghi nhận thay đổi thành viên / vai trò."
      />
      <button
        type="button"
        className="button button-secondary"
        onClick={refresh}
        disabled={members.isFetching || roles.isFetching}
      >
        Tải lại thành viên và vai trò
      </button>
    </section>
  );
}
function MembershipRow({
  member,
  roles,
  busy,
  onAssign,
}: {
  member: BackendMembership;
  roles: Awaited<ReturnType<typeof repository.roles>>;
  busy: boolean;
  onAssign: (id: number) => void;
}) {
  const [selectedRole, setSelectedRole] = useState(String(member.roleId ?? ''));
  useUnsavedDraft(selectedRole !== String(member.roleId ?? ''));
  return (
    <tr>
      <td>
        Tài khoản #{member.userId}
        <small>Membership #{member.id}</small>
      </td>
      <td>{member.roleName ?? 'Chưa gán role'}</td>
      <td>{member.status}</td>
      <td>
        <form
          className="bc-form"
          onSubmit={(event) => {
            event.preventDefault();
            onAssign(Number(input(event.currentTarget, 'role')));
          }}
        >
          <select
            name="role"
            aria-label={`Vai trò cho tài khoản ${member.userId}`}
            value={selectedRole}
            onChange={(event) => setSelectedRole(event.target.value)}
            required
            disabled={busy || !roles.length}
          >
            <option disabled value="">
              Chọn vai trò
            </option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {roleLabels[role.code]} · {role.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="button button-secondary"
            disabled={busy || !roles.length || selectedRole === String(member.roleId ?? '')}
          >
            Gán vai trò
          </button>
        </form>
      </td>
    </tr>
  );
}
function TransferOwnership({ clan, onDone }: { clan: BackendClan; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [candidate, setCandidate] = useState<Awaited<
    ReturnType<typeof repository.candidate>
  > | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const search = useBackendAction();
  const action = useBackendAction();

  const isEligible =
    candidate !== null &&
    candidateEmail === email.trim() &&
    candidate.alreadyMember &&
    candidate.membershipStatus === 'ACTIVE';

  return (
    <details className="bc-advanced">
      <summary className="bc-danger-summary">Bàn giao quyền chủ dòng họ</summary>
      <div className="bc-card bc-danger-zone">
        <p className="bc-help">
          Sau khi bàn giao, tài khoản hiện tại sẽ được gán vai trò{' '}
          <strong>Quản trị viên</strong> và mất quyền chủ sở hữu. Hành động{' '}
          <strong>không thể hoàn tác</strong> từ giao diện này.
        </p>
        <form
          className="bc-form"
          onSubmit={(event) => {
            event.preventDefault();
            const submitted = email.trim();
            setCandidate(null);
            setConfirmed(false);
            search.mutate(async () => {
              const found = await repository.candidate(clan.id, submitted);
              setCandidate(found);
              setCandidateEmail(submitted);
            });
          }}
        >
          <label>
            Email tài khoản nhận bàn giao
            <input
              type="email"
              value={email}
              maxLength={255}
              required
              disabled={search.isPending || action.isPending}
              onChange={(event) => {
                setEmail(event.target.value);
                setCandidate(null);
                setConfirmed(false);
              }}
            />
          </label>
          <button
            type="submit"
            className="button button-secondary"
            disabled={search.isPending || action.isPending}
          >
            Tra cứu tài khoản
          </button>
          <ActionFeedback action={search} />
        </form>
        {candidate && candidateEmail === email.trim() && (
          <article className="bc-notice">
            <strong>{candidate.fullName}</strong>
            <p>
              {candidate.email} · #{candidate.userId}
            </p>
            {!isEligible ? (
              <p className="bc-warn">
                Tài khoản này không phải thành viên ACTIVE của dòng họ. Chỉ thành viên đang hoạt
                động mới có thể nhận bàn giao.
              </p>
            ) : (
              <>
                <p>Thành viên đang hoạt động · Có thể nhận bàn giao.</p>
                <label className="bc-checkbox">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={action.isPending}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Tôi hiểu rằng sau bàn giao, tôi sẽ không còn là chủ dòng họ{' '}
                  <strong>{clan.name}</strong>.
                </label>
                <button
                  type="button"
                  className="button button-danger"
                  disabled={!confirmed || action.isPending}
                  onClick={() =>
                    action.mutate(async () => {
                      await repository.transferOwnership(clan.id, candidate.userId);
                      onDone();
                    })
                  }
                >
                  Xác nhận bàn giao dòng họ
                </button>
              </>
            )}
          </article>
        )}
        <ActionFeedback action={action} success="Đã bàn giao dòng họ thành công." />
      </div>
    </details>
  );
}
function Invitations({ clanId, identity }: { clanId: number; identity: string }) {
  const [page, setPage] = useState(0),
    action = useBackendAction();
  const [dirty, setDirty] = useState(false);
  useUnsavedDraft(dirty);
  const list = useQuery({
    queryKey: ['backend-clan', identity, clanId, 'invitations', page],
    queryFn: ({ signal }) => repository.invitations(clanId, page, signal),
    retry: false,
  });
  return (
    <section className="bc-card">
      <h3>Lời mời tham gia dòng họ</h3>
      <p className="bc-help">
        Hệ thống tạo mã mời cho đúng email được nhập. Hãy sao chép mã mời và gửi trực tiếp cho người
        nhận.
      </p>
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const submittedEmail = input(form, 'email');
          action.mutate(async () => {
            const me = await backendAccountRepository.me();
            await repository.createInvitation(clanId, me.id, submittedEmail);
            setDirty(false);
            form.reset();
            void list.refetch();
          });
        }}
      >
        <label>
          Email người được mời
          <input type="email" name="email" required maxLength={255} disabled={action.isPending} />
        </label>
        <button className="button button-primary" type="submit" disabled={action.isPending}>
          Tạo lời mời
        </button>
      </form>
      <ActionFeedback
        action={action}
        success="Đã tạo lời mời trên máy chủ. Xem mã trong danh sách."
      />
      {list.isPending && <BackendPending />}
      {list.isError && <BackendError error={list.error} />}
      {list.isSuccess && list.data && (
        <>
          <div className="bc-list">
            {list.data.content.map((invitation) => (
              <InvitationCard key={invitation.id} invitation={invitation} />
            ))}
          </div>
          {!list.data.content.length && <p className="bc-help">Chưa có lời mời.</p>}
          <BackendPagination
            page={page}
            last={list.data.last}
            busy={list.isFetching}
            onPage={setPage}
          />
        </>
      )}
      <button className="button button-secondary" type="button" onClick={() => void list.refetch()}>
        Tải lại lời mời
      </button>
    </section>
  );
}
function InvitationCard({ invitation }: { invitation: BackendInvitation }) {  return (
    <article>
      <h4>{invitation.inviteeEmail}</h4>
      <p>
        Trạng thái: {invitation.status} · Dòng họ #{invitation.clanId}
      </p>
      <p>
        Mã mời: <code>{invitation.inviteCode}</code>
      </p>
      <p>Hết hạn theo giờ máy chủ: {invitation.expiredAt || 'Máy chủ chưa cung cấp'}</p>
    </article>
  );
}
export function BackendInvitationPanel({
  identity,
  onJoined,
}: {
  identity: string;
  onJoined?: (clanId: number) => void;
}) {
  const [code, setCode] = useState(''),
    [resolvedCode, setResolvedCode] = useState('');
  const [invitation, setInvitation] = useState<BackendInvitation | null>(null),
    action = useBackendAction();
  const lookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitted = code.trim();
    setInvitation(null);
    action.mutate(async () => {
      setInvitation(await repository.lookupInvitation(submitted));
      setResolvedCode(submitted);
    });
  };
  return (
    <section className="bc-card" key={identity}>
      <h3>Nhận lời mời của bạn</h3>
      <p className="bc-help">
        Đăng nhập đúng email được mời. Mã không cấp quyền nếu không khớp người nhận; tham gia không
        tự tạo liên kết hồ sơ gia phả.
      </p>
      <p className="bc-help">
        Sau khi tham gia, chủ sở hữu có thể gán vai trò cho bạn. Nhận lời mời không tự biến tài
        khoản thành quản trị viên.
      </p>
      <form className="bc-form" onSubmit={lookup}>
        <label>
          Mã lời mời
          <input
            value={code}
            required
            maxLength={128}
            autoComplete="off"
            disabled={action.isPending}
            onChange={(event) => {
              setCode(event.target.value);
              setInvitation(null);
            }}
          />
        </label>
        <button className="button button-secondary" type="submit" disabled={action.isPending}>
          Kiểm tra lời mời
        </button>
      </form>
      {invitation && resolvedCode === code.trim() && (
        <div className="bc-list">
          <InvitationCard invitation={invitation} />
          <div className="bc-actions">
            {(['accept', 'decline'] as const).map((decision) => (
              <button
                key={decision}
                type="button"
                className={`button ${decision === 'accept' ? 'button-primary' : 'button-secondary'}`}
                disabled={invitation.status !== 'PENDING' || action.isPending}
                onClick={() =>
                  action.mutate(async () => {
                    const result = await repository.respondInvitation(resolvedCode, decision);
                    if (result.id !== invitation.id || result.clanId !== invitation.clanId)
                      throw new Error(
                        'Kết quả không thuộc lời mời đang xác nhận. Vui lòng tải lại lời mời.',
                      );
                    setInvitation(result);
                    if (result.status === 'ACCEPTED') onJoined?.(result.clanId);
                  })
                }
              >
                {decision === 'accept' ? 'Xác nhận tham gia' : 'Từ chối lời mời'}
              </button>
            ))}
          </div>
        </div>
      )}
      <ActionFeedback action={action} />
    </section>
  );
}
