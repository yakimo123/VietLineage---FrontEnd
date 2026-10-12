import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  KeyRound,
  MapPin,
  PlusCircle,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Brand } from '@/shared/ui';
import { isMockMode } from '@/shared/config/env';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useSession } from './session';
import { updateOfflineUser } from './api/offline-accounts';
import {
  availableClan,
  findAvailableClan,
  invitedMembership,
  readOnboardingRequests,
  saveOnboardingRequest,
} from './onboarding';
import './join.css';

type DialogMode = 'invite' | 'clan' | 'info' | null;

export function JoinPage() {
  const { session } = useSession();
  // A storage event can switch accounts without changing this route. Never retain
  // the previous account's pending requests, invitation consent or form values.
  return <JoinAccountPage key={session?.user.id ?? 'signed-out'} />;
}

function JoinAccountPage() {
  const { session, signOut, refreshSession } = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [searchName, setSearchName] = useState('');
  const [province, setProvince] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [searchMessage, setSearchMessage] = useState('');
  const [result, setResult] = useState<'invite' | 'search' | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [info, setInfo] = useState({ title: '', body: '' });
  const [clanName, setClanName] = useState('');
  const [clanLocation, setClanLocation] = useState('');
  const [clanConsent, setClanConsent] = useState(false);
  const [inviteConsent, setInviteConsent] = useState(false);
  const [requests, setRequests] = useState(() =>
    session ? readOnboardingRequests(session.user.id) : [],
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialogMode && !dialog?.open) dialog?.showModal();
    if (!dialogMode && dialog?.open) dialog.close();
  }, [dialogMode]);

  function openDialog(mode: Exclude<DialogMode, null>) {
    setError('');
    if (mode === 'invite') setInviteConsent(false);
    setDialogMode(mode);
  }
  function showInfo(title: string, body: string) {
    setInfo({ title, body });
    openDialog('info');
  }
  function checkInvite() {
    setResult(null);
    try {
      if (!session) return;
      invitedMembership(session.user, inviteCode);
      setInviteMessage('Mã mời hợp lệ. Xác nhận dòng họ trước khi tham gia.');
      setResult('invite');
    } catch (failure) {
      setInviteMessage(failure instanceof Error ? failure.message : 'Không kiểm tra được mã mời.');
    }
  }
  function findClan() {
    setResult(null);
    if (!searchName.trim()) {
      setSearchMessage('Nhập tên dòng họ bạn muốn tìm.');
      return;
    }
    const found = findAvailableClan(searchName, province);
    setSearchMessage(
      found
        ? 'Tìm thấy 1 dòng họ.'
        : 'Không tìm thấy dòng họ phù hợp. Thử thay đổi tên hoặc tỉnh thành.',
    );
    if (found) setResult('search');
  }
  async function acceptInvitation() {
    if (!session || !inviteConsent) return;
    setBusy(true);
    setError('');
    try {
      const membership = invitedMembership(session.user, inviteCode);
      updateOfflineUser(session.user.id, membership);
      await refreshSession();
      client.clear();
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa tham gia được dòng họ.');
    } finally {
      setBusy(false);
    }
  }
  function requestClanCreation() {
    if (!session || !clanConsent) return;
    try {
      saveOnboardingRequest(session.user, { kind: 'create', clanName, location: clanLocation });
      setRequests(readOnboardingRequests(session.user.id));
      setDialogMode(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa lưu được yêu cầu.');
    }
  }
  async function logout() {
    setBusy(true);
    setError('');
    try {
      await signOut();
      client.clear();
      navigate('/', { replace: true });
    } catch {
      setError('Chưa đăng xuất được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="join-page">
      <div className="join-container">
        <header className="join-header">
          <Brand />
          <div className="join-identity">
            <div>
              <strong>{session?.user.fullName}</strong>
              <button
                type="button"
                className="text-link"
                disabled={busy}
                onClick={() => void logout()}
              >
                Đăng xuất
              </button>
            </div>
            <span className="join-avatar" aria-hidden="true">
              {session?.user.fullName.slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>
        <nav className="join-progress" aria-label="Các bước thiết lập tài khoản">
          <div className="join-progress-step">
            <CheckCircle2 size={19} />
            <span>Tạo tài khoản</span>
          </div>
          <span className="join-progress-line" aria-hidden="true" />
          <div className="join-progress-step join-progress-current" aria-current="step">
            <span className="join-step-number">2</span>
            <span>Kết nối dòng họ</span>
          </div>
          <span className="join-progress-line join-progress-line-muted" aria-hidden="true" />
          <div className="join-progress-step">
            <span className="join-step-number join-step-upcoming">3</span>
            <span>Khám phá gia phả</span>
          </div>
        </nav>
        <section className="join-intro">
          <span className="join-final-step">
            <BadgeCheck size={14} />
            Kết nối cội nguồn
          </span>
          <h1>Tham gia dòng họ</h1>
          <p>
            Kết nối tài khoản của bạn với một dòng họ để khám phá cây gia phả và lưu giữ câu chuyện
            gia đình.
          </p>
          <p className="join-intro-secondary">
            Tham gia bằng mã mời hoặc tìm kiếm dòng họ đã có trên VietLineage.
          </p>
        </section>
        {error && !dialogMode && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {session?.user.clanId ? (
          <section className="join-clan-result">
            <Users size={32} />
            <div>
              <h2>Bạn đã kết nối dòng họ</h2>
              <p>Tiếp tục vào không gian thành viên để xem gia phả và các hoạt động.</p>
            </div>
            <Link className="button button-primary" to="/dashboard">
              Vào không gian dòng họ
              <ChevronRight size={18} />
            </Link>
          </section>
        ) : !isMockMode ? (
          <section className="join-clan-result">
            <div>
              <h2>Đang chuẩn bị dịch vụ dòng họ</h2>
              <p>
                Chức năng mã mời, tìm kiếm và khởi tạo dòng họ cần được kết nối API trước khi sử
                dụng.
              </p>
            </div>
          </section>
        ) : (
          <>
            {requests.length > 0 && (
              <section className="join-requests" aria-label="Yêu cầu của bạn">
                <h2>
                  <Clock3 size={21} />
                  Yêu cầu đang chờ xử lý
                </h2>
                {requests.map((request) => (
                  <article key={request.id}>
                    <div>
                      <strong>{request.clanName}</strong>
                      <p>
                        {request.kind === 'create'
                          ? 'Đề nghị khởi tạo không gian dòng họ'
                          : 'Đề nghị xác minh quan hệ gia đình'}{' '}
                        · {request.id}
                      </p>
                    </div>
                    <span>Chờ xử lý</span>
                  </article>
                ))}
                <p className="muted">
                  Yêu cầu hiện được lưu trên thiết bị này; chưa chuyển đến máy chủ hoặc Ban liên
                  lạc. Bạn có thể dùng mã mời hợp lệ để tham gia dòng họ hiện có.
                </p>
              </section>
            )}
            <div className="join-options">
              <section className="join-option-card">
                <div className="join-option-copy">
                  <span className="join-option-icon">
                    <KeyRound size={24} />
                  </span>
                  <h2>Tham gia bằng mã mời</h2>
                  <p>
                    Nếu đã nhận mã từ quản trị viên dòng họ, nhập mã để tìm đúng không gian gia đình
                    của bạn.
                  </p>
                </div>
                <form
                  className="join-invite-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    checkInvite();
                  }}
                >
                  <label htmlFor="join-invite-code">Mã mời tham gia</label>
                  <input
                    className="input"
                    id="join-invite-code"
                    value={inviteCode}
                    onChange={(event) => {
                      setInviteCode(event.target.value);
                      setInviteMessage('');
                      setInviteConsent(false);
                      if (result === 'invite') setResult(null);
                    }}
                    placeholder="Nhập mã mời dòng họ"
                    autoCapitalize="characters"
                    maxLength={80}
                    required
                  />
                  <button className="button button-primary full-width" type="submit">
                    <Check size={18} />
                    Kiểm tra mã mời
                  </button>
                  {inviteMessage && (
                    <p className="join-feedback" role="status">
                      {inviteMessage}
                    </p>
                  )}
                </form>
              </section>
              <section className="join-option-card">
                <div className="join-option-copy">
                  <span className="join-option-icon">
                    <Search size={24} />
                  </span>
                  <h2>Tìm dòng họ đã có</h2>
                  <p>
                    Tìm kiếm theo tên dòng họ hoặc quê quán. Yêu cầu tham gia sẽ được xác minh trước
                    khi cấp quyền.
                  </p>
                </div>
                <form
                  className="join-search-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    findClan();
                  }}
                >
                  <div>
                    <label htmlFor="join-search-name">Tìm kiếm dòng họ</label>
                    <input
                      className="input"
                      id="join-search-name"
                      value={searchName}
                      onChange={(event) => {
                        setSearchName(event.target.value);
                        setSearchMessage('');
                        if (result === 'search') setResult(null);
                      }}
                      placeholder="Nhập tên dòng họ"
                      maxLength={100}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="join-search-province">Tỉnh hoặc thành phố (tùy chọn)</label>
                    <input
                      className="input"
                      id="join-search-province"
                      value={province}
                      onChange={(event) => {
                        setProvince(event.target.value);
                        setSearchMessage('');
                        if (result === 'search') setResult(null);
                      }}
                      placeholder="Ví dụ: Quảng Nam, Nam Định…"
                      maxLength={100}
                    />
                  </div>
                  <button className="button button-secondary full-width" type="submit">
                    <Search size={18} />
                    Tìm kiếm dòng họ
                  </button>
                  {searchMessage && (
                    <p className="join-feedback" role="status">
                      {searchMessage}
                    </p>
                  )}
                </form>
              </section>
            </div>
            {result && (
              <section className="join-clan-result" aria-label="Dòng họ tìm thấy">
                <span className="join-result-icon">
                  <Users size={25} />
                </span>
                <div>
                  <span className="join-result-label">Không gian gia đình</span>
                  <h2>{availableClan.name}</h2>
                  <p>
                    <MapPin size={15} />
                    {availableClan.location}
                    <span>·</span>
                    {result === 'invite'
                      ? 'Mời tham gia với vai trò Thành viên'
                      : 'Cần được xác minh quan hệ'}
                  </p>
                </div>
                {result === 'invite' ? (
                  <button className="button button-primary" onClick={() => openDialog('invite')}>
                    Tham gia dòng họ
                    <ChevronRight size={17} />
                  </button>
                ) : (
                  <Link className="button button-primary" to={`/families/${availableClan.id}/join`}>
                    Gửi yêu cầu tham gia
                    <ChevronRight size={17} />
                  </Link>
                )}
              </section>
            )}
            <section className="join-create-section">
              <div className="join-create-card">
                <h2>Dòng họ của bạn chưa có trên VietLineage?</h2>
                <p>Chuẩn bị thông tin để đề nghị khởi tạo không gian trực tuyến cho gia đình.</p>
                <button
                  className="button join-create-button"
                  type="button"
                  onClick={() => openDialog('clan')}
                >
                  <PlusCircle size={18} />
                  Tạo dòng họ mới
                </button>
              </div>
            </section>
          </>
        )}
        <footer className="join-footer">
          <div>
            <Link to="/legal/terms">Điều khoản sử dụng</Link>
            <span>•</span>
            <Link to="/legal/privacy">Chính sách quyền riêng tư</Link>
            <span>•</span>
            <button
              type="button"
              onClick={() =>
                showInfo(
                  'Hỗ trợ dòng họ',
                  'Tài khoản, yêu cầu và dữ liệu thử nghiệm được lưu trong trình duyệt này. Không nhập giấy tờ thật. Mã NGUYENDINH-2026 cho phép tham gia dòng họ hư cấu Nguyễn Đình với vai trò thành viên; không tự gán hồ sơ hoặc quyền quản trị. Khởi tạo dòng họ riêng đang chờ dịch vụ máy chủ.',
                )
              }
            >
              Hỗ trợ dòng họ
            </button>
          </div>
          <p>© 2026 VietLineage. Gìn giữ bản sắc &amp; cội nguồn gia phả Việt Nam.</p>
        </footer>
      </div>
      <dialog
        className="join-dialog"
        ref={dialogRef}
        onKeyDown={cycleDialogFocus}
        onClose={() => setDialogMode(null)}
        aria-labelledby="join-dialog-title"
      >
        <div className="join-dialog-header">
          <h2 id="join-dialog-title">
            {dialogMode === 'invite'
              ? 'Xác nhận tham gia dòng họ'
              : dialogMode === 'clan'
                ? 'Đề nghị khởi tạo dòng họ'
                : info.title}
          </h2>
          <button
            type="button"
            aria-label="Đóng hộp thoại"
            disabled={busy}
            onClick={() => setDialogMode(null)}
          >
            <X size={20} />
          </button>
        </div>
        {dialogMode === 'info' ? (
          <>
            <p className="join-dialog-description">{info.body}</p>
            <button
              className="button button-primary full-width"
              onClick={() => setDialogMode(null)}
            >
              Đã hiểu
            </button>
          </>
        ) : dialogMode === 'invite' ? (
          <form
            className="join-dialog-form"
            onSubmit={(event) => {
              event.preventDefault();
              void acceptInvitation();
            }}
          >
            <p className="join-dialog-description">
              Bạn sẽ tham gia {availableClan.name} tại {availableClan.location} với vai trò Thành
              viên. Hồ sơ gia phả riêng sẽ được đối chiếu trước khi liên kết với tài khoản.
            </p>
            <label className="checkbox-row">
              <input
                type="checkbox"
                required
                checked={inviteConsent}
                onChange={(event) => setInviteConsent(event.target.checked)}
              />
              Tôi xác nhận đây là dòng họ muốn tham gia và đồng ý quy định của dòng họ.
            </label>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary full-width" type="submit" disabled={busy}>
              {busy ? 'Đang kết nối…' : 'Xác nhận tham gia'}
            </button>
          </form>
        ) : dialogMode === 'clan' ? (
          <form
            className="join-dialog-form"
            onSubmit={(event) => {
              event.preventDefault();
              requestClanCreation();
            }}
          >
            <p className="join-dialog-description">
              Lưu đề nghị thiết lập riêng cho gia đình bạn. Yêu cầu chưa tạo không gian hoặc cấp
              quyền quản trị; cần dịch vụ máy chủ để hoàn tất.
            </p>
            <label className="field" htmlFor="new-clan-name">
              Tên dòng họ
              <input
                className="input"
                id="new-clan-name"
                value={clanName}
                onChange={(event) => setClanName(event.target.value)}
                required
                minLength={2}
                maxLength={120}
                placeholder="Ví dụ: Dòng họ Trịnh Nguyễn"
              />
            </label>
            <label className="field" htmlFor="new-clan-location">
              Quê quán (tùy chọn)
              <input
                className="input"
                id="new-clan-location"
                value={clanLocation}
                onChange={(event) => setClanLocation(event.target.value)}
                maxLength={120}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                required
                checked={clanConsent}
                onChange={(event) => setClanConsent(event.target.checked)}
              />
              Tôi đồng ý lưu thông tin để chuẩn bị khởi tạo dòng họ.
            </label>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary full-width" type="submit">
              Lưu đề nghị khởi tạo
            </button>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
