import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronRight,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  Phone,
  ShieldAlert,
  Trash2,
  Unlink,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError, isServiceOutage, isUnavailableFeature } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { readImageFile } from '@/shared/lib/image-file';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useSession } from '@/features/auth/session';
import { passwordSchema } from '@/features/auth/schemas';
import {
  apiKeys,
  probeClanOwner,
  useApiClan,
  useClanDirectory,
} from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import { backendAccountRepository } from '@/features/backend-clan/repository';
import type { BackendAccount } from '@/features/backend-clan/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { useAccountLinks } from '@/features/backend-admin/queries';
import { useTreeFacts } from '@/features/backend-members/queries';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import '@/features/settings/settings.css';
import './api-account.css';
import { ProfileShareButton } from '@/features/backend-profile-share/ProfileShareButton';

/** Hồ sơ cá nhân: the signed-in account, its genealogy profile links and security. */
export function ApiAccountPage() {
  const { userId } = useApiClan();
  const me = useQuery({
    queryKey: ['api', userId, 'me'],
    queryFn: ({ signal }) => backendAccountRepository.me(signal),
    retry: false,
    staleTime: 30_000,
  });
  if (me.isPending)
    return <WorkspaceSkeleton rows={4} variant="cards" label="Đang mở hồ sơ cá nhân…" />;
  if (me.isError)
    return (
      <WorkspaceProblem error={me.error} scope="hồ sơ cá nhân" retry={() => void me.refetch()} />
    );
  return <Account account={me.data} />;
}

function Account({ account }: { account: BackendAccount }) {
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const directory = useClanDirectory();
  return (
    <div className="privacy-page api-account-page">
      <header className="privacy-header">
        <div>
          <div className="privacy-eyebrow">
            <span>TÀI KHOẢN</span>
            <i aria-hidden="true">•</i>
            <span>{account.email}</span>
          </div>
          <h1>Hồ sơ cá nhân</h1>
          <p>Tên hiển thị, ảnh đại diện, liên kết với gia phả và bảo mật đăng nhập.</p>
        </div>
        <div className="privacy-header-actions">
          <ProfileShareButton
            subject={{ kind: 'USER' }}
            name={account.fullName}
            preview={{ fullName: account.fullName, avatarUrl: account.avatarUrl ?? undefined }}
          />
          <span className="privacy-save-badge" role="status">
            <i aria-hidden="true" />
            {account.emailVerified ? 'Email đã xác minh' : 'Email chưa xác minh'}
          </span>
        </div>
      </header>
      {feedback && (
        <p
          key={feedback.text}
          className={`privacy-feedback api-account-feedback ${feedback.error ? 'privacy-feedback-error' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {!feedback.error && <SavedMark size={18} />} {feedback.text}
        </p>
      )}
      <div className="privacy-layout">
        <div className="privacy-main">
          <ProfileSection account={account} onDone={(text) => setFeedback({ text })} />
          <LinksSection onDone={(text) => setFeedback({ text })} />
          <PasswordSection />
          <PhoneSection account={account} onDone={(text) => setFeedback({ text })} />
        </div>
        <aside className="privacy-sidebar">
          <section className="card privacy-summary">
            <h2>Tóm tắt tài khoản</h2>
            <dl>
              <div>
                <dt>Họ và tên</dt>
                <dd>{account.fullName}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{account.email}</dd>
              </div>
              <div>
                <dt>Điện thoại</dt>
                <dd>
                  {account.phone
                    ? `${account.phone}${account.phoneVerified ? ' · đã xác minh' : ''}`
                    : 'Chưa thêm'}
                </dd>
              </div>
              <div>
                <dt>Dòng họ đang tham gia</dt>
                <dd>{directory.ready ? directory.mine.length : '…'}</dd>
              </div>
            </dl>
          </section>
          <ClansCard mine={directory.mine} ready={directory.ready} />
          <DeactivateCard account={account} mine={directory.mine} clansReady={directory.ready} />
        </aside>
      </div>
    </div>
  );
}

function SectionHeading({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="privacy-section-heading">
      <span className="privacy-section-icon">{icon}</span>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
    </div>
  );
}

function ProfileSection({
  account,
  onDone,
}: {
  account: BackendAccount;
  onDone: (text: string) => void;
}) {
  const { userId } = useApiClan();
  const { refreshSession } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState(account.fullName);
  const [avatar, setAvatar] = useState(account.avatarUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = name.trim() !== account.fullName || avatar !== (account.avatarUrl ?? '');
  const nameProblem =
    name.trim().length < 2
      ? 'Họ và tên cần ít nhất 2 ký tự.'
      : name.trim().length > 100
        ? 'Họ và tên tối đa 100 ký tự.'
        : '';
  const save = useMutation({
    mutationFn: () => backendAccountRepository.profile(name.trim(), avatar),
    onSuccess: async (next) => {
      markClean();
      client.setQueryData(['api', userId, 'me'], next);
      await refreshSession().catch(() => undefined);
      onDone('Đã lưu tên và ảnh đại diện.');
    },
  });
  const { markClean } = useUnsavedChanges({
    dirty,
    pending: save.isPending || uploading,
    description: 'Tên hoặc ảnh đại diện chưa được lưu.',
  });
  const choose = async (file?: File) => {
    if (!file) return;
    const issue = file.size ? checkImage(file, 'USER_AVATAR') : null;
    if (issue) {
      setProblem(issue);
      return;
    }
    setProblem('');
    setUploading(true);
    try {
      await readImageFile(file);
      setAvatar(await uploadImage(file, 'USER_AVATAR'));
    } catch (error) {
      setProblem(
        error instanceof ApiError &&
          (error.status === 503 || error.errorCode === 'SERVICE_UNAVAILABLE')
          ? 'Dịch vụ lưu ảnh hiện tạm gián đoạn. Bạn vẫn có thể lưu tên và thử tải ảnh lại sau.'
          : error instanceof Error
            ? error.message
            : 'Chưa tải được ảnh. Vui lòng thử lại.',
      );
    } finally {
      setUploading(false);
    }
  };
  return (
    <section className="card privacy-section">
      <SectionHeading
        icon={<UserRound size={21} aria-hidden="true" />}
        title="Thông tin cá nhân"
        text="Tên và ảnh hiện ở thanh bên, lời mời và các đề xuất bạn gửi."
      />
      <div className="api-account-identity">
        <div className="api-account-avatar">
          <PersonPortrait name={name || account.fullName} url={avatar || null} size="lg" />
          <button
            type="button"
            className="api-account-avatar-button"
            aria-label="Đổi ảnh đại diện"
            disabled={uploading || save.isPending}
            onClick={() => fileRef.current?.click()}
          >
            <Camera size={15} aria-hidden="true" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        <div>
          <strong>{uploading ? 'Đang tải ảnh lên…' : 'Ảnh đại diện'}</strong>
          <small>JPG, PNG hoặc WebP, tối đa 5 MB.</small>
          {avatar && (
            <button
              type="button"
              className="text-link"
              disabled={uploading}
              onClick={() => setAvatar('')}
            >
              Gỡ ảnh
            </button>
          )}
          {problem && (
            <span className="field-error" role="alert">
              {problem}
            </span>
          )}
        </div>
      </div>
      <form
        className="api-account-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!nameProblem && dirty) save.mutate();
        }}
      >
        <label className="field">
          Họ và tên
          <input
            className="input"
            value={name}
            maxLength={120}
            autoComplete="name"
            aria-invalid={Boolean(nameProblem)}
            onChange={(event) => setName(event.target.value)}
          />
          {nameProblem && <span className="field-error">{nameProblem}</span>}
        </label>
        <label className="field">
          <span className="api-account-label">
            Email đăng nhập
            {account.emailVerified && (
              <Badge tone="green">
                <BadgeCheck size={12} aria-hidden="true" /> Đã xác minh
              </Badge>
            )}
          </span>
          <input className="input" value={account.email} readOnly aria-readonly="true" />
          <small className="muted">
            Email dùng để đăng nhập và nhận lời mời; hiện chưa đổi được.
          </small>
        </label>
        {save.isError && (
          <WorkspaceProblem
            error={save.error}
            scope="hồ sơ"
            compact
            title={problemKind(save.error) === 'other' ? 'Chưa lưu được tên và ảnh' : undefined}
          />
        )}
        <div className="inline-actions">
          <button
            type="button"
            className="button button-ghost"
            disabled={!dirty || save.isPending}
            onClick={() => {
              setName(account.fullName);
              setAvatar(account.avatarUrl ?? '');
              setProblem('');
            }}
          >
            Hủy thay đổi
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={!dirty || Boolean(nameProblem) || save.isPending || uploading}
          >
            <Check size={16} aria-hidden="true" />
            {save.isPending ? 'Đang lưu…' : 'Lưu thông tin'}
          </button>
        </div>
      </form>
    </section>
  );
}

function LinksSection({ onDone }: { onDone: (text: string) => void }) {
  const { clan, trees } = useApiClan();
  return (
    <section className="card privacy-section">
      <SectionHeading
        icon={<Link2 size={21} aria-hidden="true" />}
        title="Hồ sơ của bạn trong gia phả"
        text="Quản trị viên dòng họ có thể liên kết tài khoản với hồ sơ của bạn; liên kết chỉ có hiệu lực khi bạn xác nhận."
      />
      {!clan ? (
        <p className="muted">Chọn một dòng họ ở thanh bên để xem các liên kết hồ sơ.</p>
      ) : !trees.length ? (
        <p className="muted">{clan.name} chưa có cây gia phả.</p>
      ) : (
        <div className="api-account-links">
          {trees.map((tree) => (
            <TreeLinks key={tree.id} treeId={tree.id} treeName={tree.name} onDone={onDone} />
          ))}
        </div>
      )}
    </section>
  );
}

function TreeLinks({
  treeId,
  treeName,
  onDone,
}: {
  treeId: number;
  treeName: string;
  onDone: (text: string) => void;
}) {
  const { session } = useSession();
  const { refresh, isOwner } = useApiClan();
  const me = Number(session?.user.id);
  const links = useAccountLinks(treeId);
  const facts = useTreeFacts(treeId);
  const [revoking, setRevoking] = useState<{ id: number; version: number; name: string } | null>(
    null,
  );
  const confirm = useMutation({
    mutationFn: (link: { id: number; version: number }) =>
      genealogyRepository.linkCommand(treeId, link.id, link.version, 'confirm'),
    onSuccess: () => {
      refresh();
      onDone('Đã xác nhận liên kết. Bảng điều khiển sẽ hiện hồ sơ và dòng dõi của bạn.');
    },
  });
  const revoke = useMutation({
    mutationFn: (link: { id: number; version: number }) =>
      genealogyRepository.linkCommand(treeId, link.id, link.version, 'revoke'),
    onSuccess: () => {
      setRevoking(null);
      refresh();
      onDone('Đã gỡ liên kết. Hồ sơ trong cây gia phả vẫn giữ nguyên.');
    },
  });
  if (links.isPending) return <WorkspaceSkeleton rows={1} label="Đang tải liên kết…" />;
  if (links.isError)
    return (
      <WorkspaceProblem
        error={links.error}
        scope="liên kết hồ sơ"
        compact
        retry={() => void links.refetch()}
      />
    );
  const mine = (links.data?.content ?? []).filter(
    (link) => link.targetUserId === me && link.status !== 'REVOKED',
  );
  if (!mine.length)
    return (
      <p className="muted api-account-empty">
        Chưa có hồ sơ nào trong <strong>{treeName}</strong> được liên kết với tài khoản này.{' '}
        {isOwner ? (
          <>
            Bạn có thể tự liên kết trong mục{' '}
            <Link to="/administration/permissions">Thành viên &amp; phân quyền</Link>.
          </>
        ) : (
          'Nếu bạn có tên trong cây, hãy nhờ quản trị viên dòng họ gửi liên kết.'
        )}
      </p>
    );
  return (
    <>
      {mine.map((link) => {
        const person = facts.facts?.byId.get(link.memberId);
        const name = person?.fullName ?? 'Hồ sơ trong cây';
        const years = person ? lifeYears(person) : '';
        return (
          <article
            key={link.id}
            className={`api-account-link ${link.status === 'PENDING' ? 'is-pending' : ''}`}
          >
            <PersonPortrait name={name} />
            <div>
              <strong>
                {person ? <Link to={`/members/${link.memberId}`}>{name}</Link> : name}
                <Badge tone={link.status === 'CONFIRMED' ? 'green' : 'gold'}>
                  {link.status === 'CONFIRMED' ? 'Đã xác nhận' : 'Chờ bạn xác nhận'}
                </Badge>
              </strong>
              <small>
                {treeName}
                {years ? ` · ${years}` : ''}
              </small>
              {link.status === 'PENDING' && (
                <small>
                  Quản trị viên đề nghị đây là hồ sơ của bạn. Hãy kiểm tra tên, năm sinh trước khi
                  xác nhận.
                </small>
              )}
              {(confirm.isError || revoke.isError) && (
                <WorkspaceProblem error={confirm.error ?? revoke.error} scope="liên kết" compact />
              )}
            </div>
            <div className="api-account-link-actions">
              {link.status === 'PENDING' ? (
                <>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate(link)}
                  >
                    <Check size={15} aria-hidden="true" />
                    {confirm.isPending ? 'Đang xác nhận…' : 'Đúng là tôi'}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => setRevoking({ id: link.id, version: link.version, name })}
                  >
                    <X size={15} aria-hidden="true" />
                    Không phải tôi
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => setRevoking({ id: link.id, version: link.version, name })}
                >
                  <Unlink size={15} aria-hidden="true" />
                  Gỡ liên kết
                </button>
              )}
            </div>
          </article>
        );
      })}
      <ConfirmDialog
        open={Boolean(revoking)}
        title="Gỡ liên kết với hồ sơ này?"
        confirmLabel="Gỡ liên kết"
        danger
        pending={revoke.isPending}
        error={revoke.isError ? revoke.error : undefined}
        onConfirm={() => revoking && revoke.mutate(revoking)}
        onClose={() => {
          setRevoking(null);
          revoke.reset();
        }}
      >
        <p>
          Tài khoản của bạn sẽ không còn gắn với hồ sơ <strong>{revoking?.name}</strong>. Hồ sơ
          trong cây gia phả vẫn giữ nguyên; quản trị viên có thể gửi lại liên kết khi cần.
        </p>
      </ConfirmDialog>
    </>
  );
}

const passwordRules = [
  { test: (value: string) => value.length >= 8 && value.length <= 100, text: '8–100 ký tự' },
  { test: (value: string) => /[A-Z]/.test(value), text: 'Có chữ in hoa' },
  { test: (value: string) => /[a-z]/.test(value), text: 'Có chữ thường' },
  { test: (value: string) => /[0-9]/.test(value), text: 'Có chữ số' },
];

function PasswordSection() {
  const { signOut } = useSession();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const valid = passwordSchema.safeParse(next).success;
  const mismatch = again.length > 0 && again !== next;
  const same = next.length > 0 && next === current;
  const change = useMutation({
    mutationFn: () =>
      backendAccountRepository.password({ currentPassword: current, newPassword: next }),
    onSuccess: async () => {
      markClean();
      // The server ends every session after a password change; sign in again with the new one.
      await signOut().catch(() => undefined);
      navigate('/login?notice=password', { replace: true });
    },
  });
  const { markClean } = useUnsavedChanges({
    dirty: Boolean(current || next || again),
    pending: change.isPending,
    description: 'Mật khẩu mới chưa được lưu.',
  });
  const wrongCurrent = change.error instanceof ApiError && change.error.status === 401;
  return (
    <section className="card privacy-section">
      <SectionHeading
        icon={<KeyRound size={21} aria-hidden="true" />}
        title="Đổi mật khẩu"
        text="Sau khi đổi, mọi thiết bị đang đăng nhập sẽ được đăng xuất để bảo vệ tài khoản."
      />
      <form
        className="api-account-form"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (current && valid && !mismatch && again && !same) change.mutate();
        }}
      >
        <label className="field">
          Mật khẩu hiện tại
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={current}
            aria-invalid={(tried && !current) || wrongCurrent}
            onChange={(event) => {
              setCurrent(event.target.value);
              change.reset();
            }}
          />
          {wrongCurrent ? (
            <span className="field-error">Mật khẩu hiện tại chưa đúng.</span>
          ) : tried && !current ? (
            <span className="field-error">Hãy nhập mật khẩu hiện tại.</span>
          ) : null}
        </label>
        <div className="form-grid">
          <label className="field">
            Mật khẩu mới
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={next}
              aria-invalid={tried && (!valid || same)}
              onChange={(event) => setNext(event.target.value)}
            />
            {tried && !next ? (
              <span className="field-error">Hãy nhập mật khẩu mới.</span>
            ) : tried && !valid ? (
              <span className="field-error">
                Mật khẩu mới chưa đáp ứng đủ các yêu cầu bên dưới.
              </span>
            ) : tried && same ? (
              <span className="field-error">Mật khẩu mới phải khác mật khẩu hiện tại.</span>
            ) : null}
          </label>
          <label className="field">
            Nhập lại mật khẩu mới
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={again}
              aria-invalid={mismatch || (tried && !again)}
              onChange={(event) => setAgain(event.target.value)}
            />
            {mismatch ? (
              <span className="field-error">Mật khẩu nhập lại chưa trùng khớp.</span>
            ) : tried && !again ? (
              <span className="field-error">Hãy nhập lại mật khẩu mới để xác nhận.</span>
            ) : null}
          </label>
        </div>
        <ul className="api-password-rules" aria-label="Yêu cầu mật khẩu">
          {passwordRules.map((rule) => {
            const met = next.length > 0 && rule.test(next);
            return (
              <li key={rule.text} className={met ? 'is-met' : ''}>
                {met ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  <span className="api-password-dot" aria-hidden="true" />
                )}
                {rule.text}
              </li>
            );
          })}
          <li className={next && !same ? 'is-met' : ''}>
            {next && !same ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <span className="api-password-dot" aria-hidden="true" />
            )}
            Khác mật khẩu hiện tại
          </li>
        </ul>
        {change.isError && !wrongCurrent && (
          <WorkspaceProblem error={change.error} scope="mật khẩu" compact />
        )}
        <div className="inline-actions">
          <button type="submit" className="button button-primary" disabled={change.isPending}>
            <LogOut size={16} aria-hidden="true" />
            {change.isPending ? 'Đang đổi…' : 'Đổi mật khẩu và đăng nhập lại'}
          </button>
        </div>
      </form>
    </section>
  );
}

function PhoneSection({
  account,
  onDone,
}: {
  account: BackendAccount;
  onDone: (text: string) => void;
}) {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const [phone, setPhone] = useState(account.phone ?? '');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () => backendAccountRepository.phoneOtp(phone),
    onSuccess: () => setSentTo(phone.trim()),
  });
  const verify = useMutation({
    mutationFn: () => backendAccountRepository.phoneVerify(code),
    onSuccess: () => {
      setSentTo(null);
      setCode('');
      void client.invalidateQueries({ queryKey: ['api', userId, 'me'] });
      onDone('Đã xác minh số điện thoại.');
    },
  });
  const verified = account.phoneVerified && account.phone && account.phone === phone.trim();
  // V6-12: a Vietnamese mobile number (spaces, dots and dashes allowed between digits).
  const phoneValid = /^(0|\+84)\d{9}$/.test(phone.replace(/[\s.-]/g, ''));
  const phoneProblem =
    phone.trim() && !phoneValid
      ? 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0 (hoặc +84), ví dụ 0912 345 678.'
      : '';
  return (
    <section className="card privacy-section">
      <SectionHeading
        icon={<Phone size={21} aria-hidden="true" />}
        title="Số điện thoại"
        text="Xác minh bằng mã gửi qua tin nhắn để quản trị viên liên hệ khi cần."
      />
      <form
        className="api-account-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (phone.trim() && phoneValid) send.mutate();
        }}
      >
        <label className="field">
          <span className="api-account-label">
            Số điện thoại
            {verified && (
              <Badge tone="green">
                <BadgeCheck size={12} aria-hidden="true" /> Đã xác minh
              </Badge>
            )}
          </span>
          <div className="api-account-inline">
            <input
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Ví dụ: 0912 345 678"
              value={phone}
              maxLength={40}
              aria-invalid={phoneProblem ? true : undefined}
              aria-describedby={phoneProblem ? 'api-account-phone-problem' : undefined}
              onChange={(event) => {
                setPhone(event.target.value);
                send.reset();
                setSentTo(null);
              }}
            />
            <button
              type="submit"
              className="button button-secondary"
              disabled={!phone.trim() || !phoneValid || send.isPending || Boolean(verified)}
            >
              {send.isPending ? 'Đang gửi…' : sentTo ? 'Gửi lại mã' : 'Gửi mã xác minh'}
            </button>
          </div>
          {phoneProblem && (
            <span id="api-account-phone-problem" className="field-error">
              {phoneProblem}
            </span>
          )}
        </label>
        {send.isError && (
          <WorkspaceProblem
            error={send.error}
            scope="mã xác minh"
            compact
            title={
              send.error instanceof ApiError && send.error.status === 409
                ? 'Số này đã được tài khoản khác xác minh'
                : isUnavailableFeature(send.error) || isServiceOutage(send.error)
                  ? 'Dịch vụ gửi mã SMS hiện chưa kích hoạt'
                  : problemKind(send.error) === 'other'
                    ? 'Chưa gửi được mã xác minh'
                    : undefined
            }
            description={
              isUnavailableFeature(send.error) || isServiceOutage(send.error)
                ? 'Hệ thống chưa gửi được tin nhắn nên chưa có mã nào được gửi. Số điện thoại của bạn chưa thay đổi.'
                : undefined
            }
          />
        )}
      </form>
      {sentTo && (
        <form
          className="api-account-form api-account-otp"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.trim().length >= 4) verify.mutate();
          }}
        >
          <p className="muted">
            Đã gửi mã tới <strong>{sentTo}</strong>. Nhập mã trong tin nhắn để hoàn tất.
          </p>
          <div className="api-account-inline">
            <input
              className="input api-account-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Mã gồm 6 số"
              value={code}
              maxLength={10}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
            <button
              type="submit"
              className="button button-primary"
              disabled={code.length < 4 || verify.isPending}
            >
              {verify.isPending ? 'Đang xác minh…' : 'Xác minh'}
            </button>
          </div>
          {verify.isError && <WorkspaceProblem error={verify.error} scope="mã xác minh" compact />}
        </form>
      )}
    </section>
  );
}

function ClansCard({ mine, ready }: { mine: { id: number; name: string }[]; ready: boolean }) {
  const { choose, clanId } = useApiClan();
  const navigate = useNavigate();
  return (
    <section className="card privacy-links api-account-clans">
      <h2>Dòng họ của bạn</h2>
      {!ready ? (
        <p>Đang tải…</p>
      ) : mine.length ? (
        <ul>
          {mine.map((clan) => (
            <li key={clan.id}>
              <button
                type="button"
                onClick={() => {
                  choose(clan.id);
                  navigate('/dashboard');
                }}
              >
                <Users size={16} aria-hidden="true" />
                <span>{clan.name}</span>
                {clan.id === clanId ? (
                  <Badge tone="green">Đang xem</Badge>
                ) : (
                  <ChevronRight size={16} aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Bạn chưa tham gia dòng họ nào.</p>
      )}
      <Link className="button button-secondary" to="/join">
        <Mail size={16} aria-hidden="true" />
        Nhập mã mời hoặc tạo dòng họ
      </Link>
    </section>
  );
}

function DeactivateCard({
  account,
  mine,
  clansReady,
}: {
  account: BackendAccount;
  mine: { id: number; name: string }[];
  clansReady: boolean;
}) {
  const { signOut } = useSession();
  const { userId, isOwner, clan } = useApiClan();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  // Owning the selected clan already settles it; otherwise every clan of the account is checked,
  // the selected one included (it shares the sidebar's cached answer).
  const ownsSelected = isOwner === true && clan ? [{ id: clan.id, name: clan.name }] : [];
  const ownerProbes = useQueries({
    queries: mine.map((item) => ({
      queryKey: apiKeys.owner(userId, item.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => probeClanOwner(item.id, signal),
      enabled: clansReady && !ownsSelected.length,
      retry: false,
      staleTime: 60_000,
    })),
  });
  const ownedClans = ownsSelected.length
    ? ownsSelected
    : mine.filter((_, index) => ownerProbes[index]?.data === true);
  // An answer that failed is not a "no": the account may still own that clan.
  const uncheckedClans = ownsSelected.length
    ? []
    : mine.filter((_, index) => ownerProbes[index]?.isError);
  const checkingOwners =
    !ownsSelected.length &&
    (!clansReady || ownerProbes.some((probe) => probe.isPending && probe.fetchStatus !== 'idle'));
  const blockedByOwnership = ownedClans.length > 0;
  const deactivate = useMutation({
    mutationFn: () => backendAccountRepository.deactivate(account.id),
    onSuccess: async () => {
      await signOut().catch(() => undefined);
      navigate('/', { replace: true });
    },
  });
  const matches = typed.trim().toLowerCase() === account.email.toLowerCase();
  return (
    <section className="card api-account-danger">
      <h2>
        <ShieldAlert size={18} aria-hidden="true" />
        Ngừng sử dụng tài khoản
      </h2>
      {blockedByOwnership ? (
        <>
          <p role="status">
            Bạn đang là chủ quản trị của{' '}
            <strong>{ownedClans.map((item) => item.name).join(', ')}</strong>. Hãy chuyển quyền chủ
            dòng họ trước khi vô hiệu hóa tài khoản để dòng họ không mất người quản trị.
          </p>
          <div className="inline-actions">
            <Link className="button button-secondary" to="/settings/privacy#transfer-ownership">
              Chuyển quyền chủ dòng họ
            </Link>
            <button type="button" className="button button-ghost" disabled>
              <Trash2 size={15} aria-hidden="true" />
              Vô hiệu hóa tài khoản
            </button>
          </div>
        </>
      ) : uncheckedClans.length ? (
        <>
          <p role="status">
            Chưa kiểm được quyền của bạn ở{' '}
            <strong>{uncheckedClans.map((item) => item.name).join(', ')}</strong> nên chưa thể vô
            hiệu hóa tài khoản. Hãy kiểm tra kết nối rồi thử lại.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                for (const probe of ownerProbes) if (probe.isError) void probe.refetch();
              }}
            >
              Kiểm tra lại
            </button>
            <button type="button" className="button button-ghost" disabled>
              <Trash2 size={15} aria-hidden="true" />
              Vô hiệu hóa tài khoản
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Tài khoản sẽ bị vô hiệu hóa và không đăng nhập được nữa. Hồ sơ gia phả do dòng họ ghi
            vẫn được giữ.
          </p>
          <button
            type="button"
            className="button button-ghost"
            disabled={checkingOwners}
            onClick={() => setOpen(true)}
          >
            <Trash2 size={15} aria-hidden="true" />
            {checkingOwners ? 'Đang kiểm tra quyền dòng họ…' : 'Vô hiệu hóa tài khoản'}
          </button>
        </>
      )}
      <ConfirmDialog
        open={open && !blockedByOwnership}
        title="Vô hiệu hóa tài khoản?"
        confirmLabel={matches ? 'Vô hiệu hóa' : 'Nhập đúng email để tiếp tục'}
        danger
        pending={deactivate.isPending}
        confirmDisabled={!matches}
        error={deactivate.isError ? deactivate.error : undefined}
        onConfirm={() => matches && deactivate.mutate()}
        onClose={() => {
          setOpen(false);
          setTyped('');
          deactivate.reset();
        }}
      >
        <p>
          Bạn sẽ được đăng xuất và không đăng nhập lại được bằng tài khoản này; thao tác không tự
          hoàn tác được. Hồ sơ gia phả vẫn được giữ.
        </p>
        <p>
          Nhập email <strong>{account.email}</strong> để xác nhận.
        </p>
        <input
          className="input"
          value={typed}
          autoComplete="off"
          aria-label="Nhập email để xác nhận"
          onChange={(event) => setTyped(event.target.value)}
        />
      </ConfirmDialog>
    </section>
  );
}
