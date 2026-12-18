import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  KeyRound,
  Mail,
  PlusCircle,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Brand } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useSession } from '@/features/auth/session';
import {
  ApiClanProvider,
  useApiClan,
  useClanDirectory,
} from '@/features/backend-workspace/clan-context';
import { givenName } from '@/features/backend-workspace/names';
import { backendClanRepository } from '@/features/backend-clan/repository';
import {
  formatServerDateTime,
  type BackendClan,
  type BackendInvitation,
} from '@/features/backend-clan/model';
import { vietnamWallClock } from '@/features/backend-events/model';
import {
  clanCodeProblem,
  clanMatches,
  inviteCodeProblem,
  normaliseInviteCode,
  suggestClanCode,
} from './join-text';
import '@/features/auth/join.css';
import './api-join.css';

/** “Tham gia dòng họ” for a signed-in account: accept an invitation code, find a clan, or create one. */
export function ApiJoinPage() {
  return (
    <ApiClanProvider>
      <JoinScreen />
    </ApiClanProvider>
  );
}

type Found = { invitation: BackendInvitation; clan: BackendClan | null };
type DialogKind = 'accept' | 'create' | null;

function inviteProblem(error: unknown, email: string) {
  if (error instanceof ApiError && error.status === 404)
    return 'Không tìm thấy lời mời với mã này. Kiểm tra lại từng ký tự hoặc xin mã mới từ quản trị viên dòng họ.';
  if (error instanceof ApiError && error.status === 403)
    return `Lời mời này không dành cho tài khoản ${email}. Hãy đăng nhập bằng đúng email đã được mời.`;
  if (error instanceof ApiError && error.status === 409)
    return 'Tài khoản của bạn đã có trong dòng họ này (đang hoạt động hoặc đang chờ xác nhận).';
  if (error instanceof ApiError && error.status === 400)
    return 'Lời mời đã hết hạn hoặc đã được dùng. Hãy xin quản trị viên dòng họ gửi mã mới.';
  return error instanceof Error ? error.message : 'Chưa kiểm tra được mã mời. Vui lòng thử lại.';
}

function JoinScreen() {
  const { session, signOut } = useSession();
  const { choose, refresh } = useApiClan();
  const directory = useClanDirectory();
  const navigate = useNavigate();
  const confirmNavigation = useConfirmNavigation();
  const [params] = useSearchParams();
  const linkCode = params.get('code');
  const [code, setCode] = useState(() => normaliseInviteCode(linkCode ?? ''));
  const [codeError, setCodeError] = useState('');
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState('');
  const [searched, setSearched] = useState<{ query: string; place: string } | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(
    params.get('tab') === 'create' ? 'create' : null,
  );
  const [notice, setNotice] = useState('');
  const [leaving, setLeaving] = useState(false);
  const email = session?.user.email ?? '';
  const lookup = useMutation({
    mutationFn: async (value: string): Promise<Found> => {
      const invitation = await backendClanRepository.lookupInvitation(value);
      const clan = await backendClanRepository.detail(invitation.clanId).catch(() => null);
      return { invitation, clan };
    },
  });
  const decline = useMutation({
    mutationFn: (value: string) => backendClanRepository.respondInvitation(value, 'decline'),
    onSuccess: () => {
      lookup.reset();
      setNotice('Đã từ chối lời mời. Quản trị viên dòng họ có thể gửi lời mời mới khi cần.');
    },
  });
  const checkCode = (value: string) => {
    const normal = normaliseInviteCode(value);
    setCode(normal);
    setNotice('');
    const problem = inviteCodeProblem(normal);
    setCodeError(problem ?? '');
    if (!problem) lookup.mutate(normal);
  };
  // A join link (/join?code=…) checks its code once, as soon as the page opens.
  const linkChecked = useRef(false);
  const lookupCode = lookup.mutate;
  useEffect(() => {
    if (linkChecked.current || !linkCode) return;
    linkChecked.current = true;
    const normal = normaliseInviteCode(linkCode);
    if (!inviteCodeProblem(normal)) lookupCode(normal);
  }, [linkCode, lookupCode]);
  const mine = directory.mine;
  const mineIds = new Set(mine.map((clan) => clan.id));
  const open = (clanId: number) => {
    choose(clanId);
    navigate('/dashboard');
  };
  const results = searched
    ? directory.clans.filter((clan) => clanMatches(clan, searched.query, searched.place))
    : [];
  const queryClient = useQueryClient();
  const logout = async () => {
    setLeaving(true);
    try {
      await signOut();
      queryClient.clear();
      navigate('/', { replace: true });
    } finally {
      setLeaving(false);
    }
  };
  const name = session?.user.fullName ?? '';
  return (
    <div className="join-page">
      <div className="join-container">
        <header className="join-header">
          <Brand />
          <div className="join-identity">
            <div>
              <strong>{name}</strong>
              <button
                type="button"
                className="text-link"
                disabled={leaving}
                onClick={() => confirmNavigation(() => void logout())}
              >
                Đăng xuất
              </button>
            </div>
            <span className="join-avatar" aria-hidden="true">
              {(givenName(name) || name).slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>
        <nav className="join-progress" aria-label="Các bước thiết lập tài khoản">
          <div className="join-progress-step">
            <CheckCircle2 size={19} aria-hidden="true" />
            <span>Tạo tài khoản</span>
          </div>
          <span className="join-progress-line" aria-hidden="true" />
          <div
            className={`join-progress-step ${mine.length ? '' : 'join-progress-current'}`}
            aria-current={mine.length ? undefined : 'step'}
          >
            {mine.length ? (
              <CheckCircle2 size={19} aria-hidden="true" />
            ) : (
              <span className="join-step-number">2</span>
            )}
            <span>Kết nối dòng họ</span>
          </div>
          <span
            className={`join-progress-line ${mine.length ? '' : 'join-progress-line-muted'}`}
            aria-hidden="true"
          />
          <div
            className={`join-progress-step ${mine.length ? 'join-progress-current' : ''}`}
            aria-current={mine.length ? 'step' : undefined}
          >
            <span className={`join-step-number ${mine.length ? '' : 'join-step-upcoming'}`}>3</span>
            <span>Khám phá gia phả</span>
          </div>
        </nav>
        <section className="join-intro">
          <span className="join-final-step">
            <BadgeCheck size={14} aria-hidden="true" />
            Kết nối cội nguồn
          </span>
          <h1>Tham gia dòng họ</h1>
          <p>
            Kết nối tài khoản của bạn với một dòng họ để xem cây gia phả, sự kiện và lưu giữ câu
            chuyện gia đình.
          </p>
          <p className="join-intro-secondary">
            Tham gia bằng mã mời do quản trị viên gửi, hoặc tạo không gian mới cho dòng họ của bạn.
          </p>
        </section>
        {mine.length > 0 && (
          <section className="api-join-mine" aria-labelledby="join-mine-title">
            <h2 id="join-mine-title">
              <Users size={20} aria-hidden="true" />
              Dòng họ của bạn
            </h2>
            <ul>
              {mine.map((clan) => (
                <li key={clan.id}>
                  <span className="api-join-letter" aria-hidden="true">
                    {clan.name
                      .replace(/^(dòng\s+)?họ\s+/i, '')
                      .slice(0, 1)
                      .toUpperCase()}
                  </span>
                  <div>
                    <strong>{clan.name}</strong>
                    {clan.description && <small>{clan.description}</small>}
                  </div>
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => open(clan.id)}
                  >
                    Mở dòng họ
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {notice && (
          <p className="join-feedback" role="status">
            {notice}
          </p>
        )}
        <div className="join-options">
          <section className="join-option-card">
            <div className="join-option-copy">
              <span className="join-option-icon">
                <KeyRound size={24} aria-hidden="true" />
              </span>
              <h2>Tham gia bằng mã mời</h2>
              <p>
                Quản trị viên dòng họ gửi mã gồm 12 chữ và số tới email <strong>{email}</strong>.
                Nhập mã để xem lời mời.
              </p>
            </div>
            <form
              className="join-invite-form"
              onSubmit={(event) => {
                event.preventDefault();
                checkCode(code);
              }}
            >
              <label htmlFor="join-invite-code">Mã mời tham gia</label>
              <input
                className="input api-join-code-input"
                id="join-invite-code"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  setCodeError('');
                  lookup.reset();
                }}
                placeholder="Ví dụ: 7A0B120276D3"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={20}
                aria-invalid={Boolean(codeError)}
              />
              <button
                className="button button-primary full-width"
                type="submit"
                disabled={lookup.isPending}
              >
                <Check size={18} aria-hidden="true" />
                {lookup.isPending ? 'Đang kiểm tra…' : 'Kiểm tra mã mời'}
              </button>
              {codeError && (
                <p className="field-error" role="alert">
                  {codeError}
                </p>
              )}
              {lookup.isError && (
                <p className="join-feedback api-join-problem" role="alert">
                  {inviteProblem(lookup.error, email)}
                </p>
              )}
            </form>
          </section>
          <section className="join-option-card">
            <div className="join-option-copy">
              <span className="join-option-icon">
                <Search size={24} aria-hidden="true" />
              </span>
              <h2>Tìm dòng họ đã có</h2>
              <p>
                Tìm theo tên, mã hoặc quê quán. Để tham gia, bạn cần mã mời từ quản trị viên của
                dòng họ đó.
              </p>
            </div>
            <form
              className="join-search-form"
              onSubmit={(event) => {
                event.preventDefault();
                setSearched({ query: query.trim(), place: place.trim() });
              }}
            >
              <div>
                <label htmlFor="join-search-name">Tên hoặc mã dòng họ</label>
                <input
                  className="input"
                  id="join-search-name"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Ví dụ: Lê Đình"
                  maxLength={100}
                  required
                />
              </div>
              <div>
                <label htmlFor="join-search-province">Quê quán (tùy chọn)</label>
                <input
                  className="input"
                  id="join-search-province"
                  value={place}
                  onChange={(event) => setPlace(event.target.value)}
                  placeholder="Ví dụ: Hà Tĩnh"
                  maxLength={100}
                />
              </div>
              <button className="button button-secondary full-width" type="submit">
                <Search size={18} aria-hidden="true" />
                Tìm kiếm dòng họ
              </button>
            </form>
          </section>
        </div>
        {lookup.data && (
          <InvitationCard
            found={lookup.data}
            member={mineIds.has(lookup.data.invitation.clanId)}
            declining={decline.isPending}
            declineError={decline.isError ? inviteProblem(decline.error, email) : ''}
            onAccept={() => setDialog('accept')}
            onDecline={() => decline.mutate(lookup.data!.invitation.inviteCode)}
            onOpen={() => open(lookup.data!.invitation.clanId)}
          />
        )}
        {searched && (
          <section className="api-join-results" aria-live="polite" aria-label="Kết quả tìm kiếm">
            {directory.pending ? (
              <p className="join-feedback" role="status">
                Đang tải danh sách dòng họ…
              </p>
            ) : results.length ? (
              <>
                <p className="api-join-count">
                  {results.length > 8
                    ? `Có ${results.length} dòng họ phù hợp, đang hiện 8. Gõ cụ thể hơn để thu hẹp.`
                    : `Tìm thấy ${results.length} dòng họ.`}
                </p>
                <ul>
                  {results.slice(0, 8).map((clan) => (
                    <li key={clan.id}>
                      <span className="api-join-letter" aria-hidden="true">
                        {clan.name
                          .replace(/^(dòng\s+)?họ\s+/i, '')
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                      <div>
                        <strong>{clan.name}</strong>
                        <small>
                          {[clan.code && `Mã ${clan.code}`, clan.description]
                            .filter(Boolean)
                            .join(' · ') || 'Dòng họ trên VietLineage'}
                        </small>
                      </div>
                      {mineIds.has(clan.id) ? (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => open(clan.id)}
                        >
                          Đã tham gia · Mở
                        </button>
                      ) : (
                        <span className="api-join-need-code">
                          <Mail size={15} aria-hidden="true" />
                          Cần mã mời
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="api-join-hint">
                  <Clock3 size={15} aria-hidden="true" />
                  Để bảo vệ quyền riêng tư của dòng họ, việc tham gia cần mã mời do quản trị viên
                  dòng họ gửi trực tiếp tới {email}.
                </p>
              </>
            ) : (
              <p className="join-feedback" role="status">
                Không tìm thấy dòng họ phù hợp. Thử tên khác, bỏ dấu hoặc bỏ trống quê quán.
              </p>
            )}
          </section>
        )}
        <section className="join-create-section">
          <div className="join-create-card">
            <h2>Dòng họ của bạn chưa có trên VietLineage?</h2>
            <p>
              Tạo không gian riêng cho dòng họ. Bạn sẽ là quản trị viên, sau đó lập cây gia phả và
              mời người thân tham gia.
            </p>
            <button
              className="button join-create-button"
              type="button"
              onClick={() => setDialog('create')}
            >
              <PlusCircle size={18} aria-hidden="true" />
              Tạo dòng họ mới
            </button>
          </div>
        </section>
        <footer className="join-footer">
          <div>
            <Link to="/legal/terms">Điều khoản sử dụng</Link>
            <span>•</span>
            <Link to="/legal/privacy">Chính sách quyền riêng tư</Link>
          </div>
          <p>© 2026 VietLineage. Gìn giữ bản sắc &amp; cội nguồn gia phả Việt Nam.</p>
        </footer>
      </div>
      {dialog === 'accept' && lookup.data && (
        <AcceptDialog
          found={lookup.data}
          onClose={() => setDialog(null)}
          onJoined={(clanId) => {
            refresh();
            setDialog(null);
            open(clanId);
          }}
          email={email}
        />
      )}
      {dialog === 'create' && (
        <CreateClanDialog
          onClose={() => setDialog(null)}
          onCreated={(clan) => {
            refresh();
            setDialog(null);
            choose(clan.id);
            navigate('/tree');
          }}
        />
      )}
    </div>
  );
}

function expired(invitation: BackendInvitation) {
  return Boolean(
    invitation.expiredAt && invitation.expiredAt.slice(0, 19) < vietnamWallClock(new Date()),
  );
}

function InvitationCard({
  found,
  member,
  declining,
  declineError,
  onAccept,
  onDecline,
  onOpen,
}: {
  found: Found;
  member: boolean;
  declining: boolean;
  declineError: string;
  onAccept: () => void;
  onDecline: () => void;
  onOpen: () => void;
}) {
  const { invitation, clan } = found;
  const pending = invitation.status === 'PENDING' && !expired(invitation);
  const state = member
    ? 'Bạn đã ở trong dòng họ này.'
    : invitation.status === 'ACCEPTED'
      ? 'Lời mời đã được dùng.'
      : invitation.status === 'DECLINED'
        ? 'Bạn đã từ chối lời mời này.'
        : !pending
          ? 'Lời mời đã hết hạn. Hãy xin quản trị viên gửi mã mới.'
          : `Mời ${invitation.inviteeEmail} tham gia với tư cách thành viên · hết hạn ${formatServerDateTime(invitation.expiredAt, 'utc') ?? 'sau 7 ngày'}`;
  return (
    <section
      className="join-clan-result api-join-invite"
      aria-label="Lời mời tìm thấy"
      tabIndex={-1}
    >
      <span className="join-result-icon">
        <Users size={25} aria-hidden="true" />
      </span>
      <div>
        <span className="join-result-label">Lời mời tham gia</span>
        <h2>{clan?.name ?? 'Dòng họ trên VietLineage'}</h2>
        {clan?.description && <p className="api-join-description">{clan.description}</p>}
        <p>{state}</p>
        {declineError && (
          <p className="field-error" role="alert">
            {declineError}
          </p>
        )}
      </div>
      {member ? (
        <button type="button" className="button button-primary" onClick={onOpen}>
          Mở dòng họ
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      ) : pending ? (
        <div className="api-join-invite-actions">
          <button type="button" className="button button-primary" onClick={onAccept}>
            Tham gia dòng họ
            <ChevronRight size={17} aria-hidden="true" />
          </button>
          <button type="button" className="text-link" disabled={declining} onClick={onDecline}>
            {declining ? 'Đang từ chối…' : 'Từ chối lời mời'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** Native <dialog> in the Stitch join style; `onClose` is already guarded by the caller. */
function JoinDialog({
  title,
  busy,
  onClose,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const exit = useDialogExit(onClose);
  const close = () => {
    if (!busy) exit.requestClose();
  };
  return (
    <dialog
      ref={ref}
      className="join-dialog"
      data-closing={exit.closing ? '' : undefined}
      inert={exit.closing || undefined}
      aria-labelledby="api-join-dialog-title"
      aria-busy={busy}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (isDialogBackdropClick(event)) close();
      }}
    >
      <div className="join-dialog-header">
        <h2 id="api-join-dialog-title">{title}</h2>
        <button type="button" aria-label="Đóng hộp thoại" disabled={busy} onClick={close}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function AcceptDialog({
  found,
  email,
  onClose,
  onJoined,
}: {
  found: Found;
  email: string;
  onClose: () => void;
  onJoined: (clanId: number) => void;
}) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const { markClean } = useUnsavedChanges({ dirty: false, pending: busy });
  const accept = useMutation({
    mutationFn: () =>
      backendClanRepository.respondInvitation(found.invitation.inviteCode, 'accept'),
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    onSuccess: (row) => {
      // Release the navigation guard first: the next step opens the clan.
      markClean();
      onJoined(row.clanId);
    },
  });
  return (
    <JoinDialog title="Xác nhận tham gia dòng họ" busy={accept.isPending} onClose={onClose}>
      <form
        className="join-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (consent) accept.mutate();
        }}
      >
        <p className="join-dialog-description">
          Bạn sẽ tham gia <strong>{found.clan?.name ?? 'dòng họ'}</strong> với tư cách thành viên.
          Quản trị viên có thể liên kết tài khoản với hồ sơ của bạn trong cây gia phả; bạn xác nhận
          liên kết đó ở trang Hồ sơ cá nhân.
        </p>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={consent}
            disabled={accept.isPending}
            onChange={(event) => setConsent(event.target.checked)}
          />
          Tôi xác nhận đây là dòng họ muốn tham gia và đồng ý quy định của dòng họ.
        </label>
        {accept.isError && (
          <p className="field-error" role="alert">
            {inviteProblem(accept.error, email)}
          </p>
        )}
        <button
          className="button button-primary full-width"
          type="submit"
          disabled={!consent || accept.isPending}
        >
          {accept.isPending ? 'Đang kết nối…' : 'Xác nhận tham gia'}
        </button>
      </form>
    </JoinDialog>
  );
}

function CreateClanDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (clan: BackendClan) => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const finalCode = codeTouched ? code : suggestClanCode(name);
  const nameProblem =
    name.trim().length < 2
      ? 'Tên dòng họ cần ít nhất 2 ký tự.'
      : name.trim().length > 255
        ? 'Tên dòng họ tối đa 255 ký tự.'
        : '';
  const codeProblem = clanCodeProblem(finalCode);
  const [busy, setBusy] = useState(false);
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: Boolean(name || description || consent),
    pending: busy,
    description: 'Thông tin dòng họ mới chưa được tạo.',
  });
  const create = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: () =>
      backendClanRepository.create({
        name: name.trim(),
        code: finalCode,
        description: description.trim(),
        avatarUrl: '',
        coverUrl: '',
      }),
    onSuccess: (clan) => {
      markClean();
      onCreated(clan);
    },
  });
  const duplicate = create.error instanceof ApiError && create.error.status === 409;
  return (
    <JoinDialog
      title="Tạo dòng họ mới"
      busy={create.isPending}
      onClose={() => confirmDiscard(onClose)}
    >
      <form
        className="join-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (!nameProblem && !codeProblem && consent) create.mutate();
        }}
      >
        <p className="join-dialog-description">
          Bạn sẽ là quản trị viên của không gian này: lập cây gia phả, mời người thân và duyệt các
          đề xuất chỉnh sửa.
        </p>
        <label className="field" htmlFor="api-new-clan-name">
          Tên dòng họ
          <input
            className="input"
            id="api-new-clan-name"
            value={name}
            disabled={create.isPending}
            onChange={(event) => setName(event.target.value)}
            maxLength={255}
            placeholder="Ví dụ: Dòng họ Trịnh Nguyễn"
            aria-invalid={tried && Boolean(nameProblem)}
          />
          {tried && nameProblem && <span className="field-error">{nameProblem}</span>}
        </label>
        <label className="field" htmlFor="api-new-clan-code">
          Mã dòng họ
          <input
            className="input"
            id="api-new-clan-code"
            value={finalCode}
            disabled={create.isPending}
            onChange={(event) => {
              setCodeTouched(true);
              setCode(event.target.value.toUpperCase().replace(/\s+/g, '-'));
            }}
            maxLength={50}
            placeholder="Ví dụ: TRINH-NGUYEN"
            aria-invalid={(tried && Boolean(codeProblem)) || duplicate}
          />
          {tried && codeProblem ? (
            <span className="field-error">{codeProblem}</span>
          ) : duplicate ? (
            <span className="field-error">Mã này đã có dòng họ khác dùng. Hãy chọn mã khác.</span>
          ) : (
            <span className="api-join-field-help">
              Mã ngắn để nhận diện dòng họ; không đổi được sau khi tạo.
            </span>
          )}
        </label>
        <label className="field" htmlFor="api-new-clan-description">
          Giới thiệu ngắn (tùy chọn)
          <textarea
            className="textarea"
            id="api-new-clan-description"
            value={description}
            disabled={create.isPending}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Quê gốc, chi phái, người khởi lập…"
          />
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={consent}
            disabled={create.isPending}
            onChange={(event) => setConsent(event.target.checked)}
          />
          Tôi đại diện dòng họ tạo không gian này và sẽ chỉ ghi thông tin người thân khi được đồng
          ý.
        </label>
        {tried && !consent && (
          <p className="field-error" role="alert">
            Hãy đánh dấu xác nhận trước khi tạo.
          </p>
        )}
        {create.isError && !duplicate && (
          <p className="field-error" role="alert">
            {create.error instanceof Error ? create.error.message : 'Chưa tạo được dòng họ.'}
          </p>
        )}
        <button
          className="button button-primary full-width"
          type="submit"
          disabled={create.isPending}
        >
          {create.isPending ? 'Đang tạo…' : 'Tạo dòng họ'}
        </button>
      </form>
    </JoinDialog>
  );
}
