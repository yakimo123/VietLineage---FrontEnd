import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  Camera,
  CircleCheck,
  GitFork,
  Info,
  Languages,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { useSession } from '@/features/auth/session';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendTree } from '@/features/backend-workspace/model';
import { backendClanRepository } from '@/features/backend-clan/repository';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { overrideProblem, type Vocabulary } from './kinship-terms';
import '@/features/settings/settings.css';
import '@/features/backend-members/api-members.css';
import './api-settings.css';

const vocabularies: { value: Vocabulary; label: string }[] = [
  { value: 'NORTHERN', label: 'Miền Bắc' },
  { value: 'CENTRAL', label: 'Miền Trung' },
  { value: 'SOUTHERN', label: 'Miền Nam' },
];

export function ApiSettingsPage() {
  const { clan, clanId, tree, trees, setTreeId, isOwner } = useActiveClan();
  const owner = isOwner === true;
  // The handover section leaves the page with the right to use it, so its answer is kept up here.
  const [handover, setHandover] = useState<{ clanId: number; to: string } | null>(null);
  const handoverNote = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (handover) handoverNote.current?.focus();
  }, [handover]);
  return (
    <div className="privacy-page api-settings-page">
      <header className="privacy-header">
        <div>
          <div className="privacy-eyebrow">
            <span>CÀI ĐẶT DÒNG HỌ</span>
            <i aria-hidden="true">•</i>
            <span>{clan.name}</span>
          </div>
          <h1>Cài đặt dòng họ</h1>
          <p>Thông tin chung và quy ước cách xưng hô theo vùng miền của gia đình.</p>
        </div>
      </header>
      {handover?.clanId === clanId && (
        <div
          ref={handoverNote}
          tabIndex={-1}
          className="privacy-demo-notice api-transfer-done"
          role="status"
        >
          <CircleCheck size={18} aria-hidden="true" />
          <p>
            Đã bàn giao quyền chủ dòng họ <strong>{clan.name}</strong> cho{' '}
            <strong>{handover.to}</strong>. Bạn không còn là chủ của dòng họ này.
          </p>
        </div>
      )}
      {!owner && (
        <div className="privacy-demo-notice">
          <Info size={18} aria-hidden="true" />
          <p>
            Bạn đang xem các quy ước do quản trị viên dòng họ thiết lập. Nếu thấy chưa đúng với gia
            đình mình, hãy gửi phản ánh để quản trị viên điều chỉnh.
          </p>
        </div>
      )}
      <div className="privacy-layout">
        <div className="privacy-main">
          <ClanSection owner={owner} />
          {tree ? (
            <TreeSettings
              key={tree.id}
              treeId={tree.id}
              trees={trees}
              onSelectTree={setTreeId}
              owner={owner}
            />
          ) : (
            <section className="card privacy-section">
              <p className="muted">Dòng họ chưa có cây gia phả nên chưa có quy ước xưng hô.</p>
            </section>
          )}
          {owner && <TransferOwnershipSection onHanded={(to) => setHandover({ clanId, to })} />}
        </div>
        <aside className="privacy-sidebar">
          <SettingsSummary treeId={tree?.id} />
          <section className="card privacy-links">
            <h2>Liên quan</h2>
            <p>Xem kết quả xưng hô và các mục liên quan của dòng họ.</p>
            <Link className="button button-secondary" to="/relationships">
              <GitFork size={16} aria-hidden="true" />
              Tra xưng hô
            </Link>
            <Link className="button button-secondary" to="/events?type=MEMORIAL">
              <CalendarDays size={16} aria-hidden="true" />
              Lịch ngày giỗ
            </Link>
            <Link className="button button-secondary" to="/notifications">
              <Bell size={16} aria-hidden="true" />
              Thông báo của bạn
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

function useTreeSettings(treeId: number | undefined) {
  const { userId } = useActiveClan();
  return useQuery({
    queryKey: ['api', userId, 'tree-settings', treeId],
    queryFn: ({ signal }) => genealogyRepository.tree(treeId!, signal),
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 30_000,
  });
}

function SettingsSummary({ treeId }: { treeId?: number }) {
  const settings = useTreeSettings(treeId);
  const tree = settings.data;
  return (
    <section className="card privacy-summary">
      <h2>Quy ước hiện tại</h2>
      {tree ? (
        <dl>
          <div>
            <dt>Cây đang áp dụng</dt>
            <dd>{tree.name}</dd>
          </div>
          <div>
            <dt>Từ ngữ vùng miền</dt>
            <dd>
              {vocabularies.find((item) => item.value === tree.kinshipVocabulary)?.label ??
                'Miền Bắc'}
            </dd>
          </div>
          <div>
            <dt>Gọi người nhỏ tuổi</dt>
            <dd>{tree.kinshipJuniorAddress === 'CON' ? 'Con' : 'Cháu'}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">
          {settings.isPending && treeId ? 'Đang tải…' : 'Chưa có cây gia phả.'}
        </p>
      )}
    </section>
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

function ClanSection({ owner }: { owner: boolean }) {
  const { clan, clanId, refresh } = useActiveClan();
  const [name, setName] = useState(clan.name);
  const [description, setDescription] = useState(clan.description ?? '');
  const [avatar, setAvatar] = useState(clan.avatarUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty =
    name.trim() !== clan.name ||
    description.trim() !== (clan.description ?? '').trim() ||
    avatar !== (clan.avatarUrl ?? '');
  const nameProblem =
    name.trim().length < 2
      ? 'Tên dòng họ cần ít nhất 2 ký tự.'
      : name.trim().length > 255
        ? 'Tên tối đa 255 ký tự.'
        : '';
  const save = useMutation({
    mutationFn: () =>
      backendClanRepository.update(clanId, {
        name: name.trim(),
        description: description.trim(),
        avatarUrl: avatar,
        coverUrl: clan.coverUrl ?? '',
      }),
    onSuccess: () => {
      markClean();
      setSaved(true);
      refresh();
    },
  });
  const { markClean } = useUnsavedChanges({
    dirty: owner && dirty,
    pending: save.isPending || uploading,
    description: 'Thông tin dòng họ chưa được lưu.',
  });
  const choose = async (file?: File) => {
    if (!file) return;
    const issue = checkImage(file, 'CLAN_AVATAR');
    if (issue) return setProblem(issue);
    setProblem('');
    setUploading(true);
    try {
      setAvatar(await uploadImage(file, 'CLAN_AVATAR'));
      setSaved(false);
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status === 503
          ? 'Dịch vụ lưu trữ ảnh hiện chưa khả dụng. Vui lòng thử lại sau.'
          : error instanceof Error
            ? error.message
            : 'Chưa tải được ảnh.',
      );
    } finally {
      setUploading(false);
    }
  };
  const initial = clan.name
    .replace(/^(dòng\s+)?họ\s+/i, '')
    .slice(0, 1)
    .toUpperCase();
  return (
    <section className="card privacy-section api-settings-section">
      <SectionHeading
        icon={<Shield size={21} aria-hidden="true" />}
        title="Thông tin dòng họ"
        text="Tên, lời giới thiệu và biểu trưng hiện ở thanh bên, lời mời và trang dòng họ."
      />
      <div className="api-settings-clan">
        <div className="api-settings-emblem">
          {avatar ? (
            <img src={avatar} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true">{initial}</span>
          )}
          {owner && (
            <button
              type="button"
              aria-label="Đổi biểu trưng dòng họ"
              disabled={uploading || save.isPending}
              onClick={() => fileRef.current?.click()}
            >
              <Camera size={15} aria-hidden="true" />
            </button>
          )}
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
          <strong>{uploading ? 'Đang tải ảnh lên…' : 'Biểu trưng dòng họ'}</strong>
          <small>Mã dòng họ: {clan.code || 'chưa đặt'} · không đổi được</small>
          {owner && avatar && (
            <button type="button" className="text-link" onClick={() => setAvatar('')}>
              Gỡ biểu trưng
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
        className="api-settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (owner && dirty && !nameProblem) save.mutate();
        }}
      >
        <fieldset disabled={!owner || save.isPending}>
          <label className="field">
            Tên dòng họ
            <input
              className="input"
              value={name}
              maxLength={255}
              aria-invalid={Boolean(nameProblem)}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
            />
            {nameProblem && <span className="field-error">{nameProblem}</span>}
          </label>
          <label className="field">
            Giới thiệu ngắn
            <textarea
              className="textarea"
              value={description}
              maxLength={2000}
              rows={3}
              placeholder="Quê gốc, chi phái, người khởi lập…"
              onChange={(event) => {
                setDescription(event.target.value);
                setSaved(false);
              }}
            />
          </label>
        </fieldset>
        {save.isError && <WorkspaceProblem error={save.error} scope="thông tin dòng họ" compact />}
        {owner && (
          <div className="inline-actions">
            {saved && !dirty && (
              <span className="api-settings-saved" role="status">
                <SavedMark size={16} /> Đã lưu
              </span>
            )}
            <button
              type="submit"
              className="button button-primary"
              disabled={!dirty || Boolean(nameProblem) || save.isPending || uploading}
            >
              <Save size={16} aria-hidden="true" />
              {save.isPending ? 'Đang lưu…' : 'Lưu thông tin dòng họ'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

type HandoverCandidate = Awaited<ReturnType<typeof backendClanRepository.candidate>>;

function TransferOwnershipSection({ onHanded }: { onHanded: (to: string) => void }) {
  const { clan, clanId, refresh } = useActiveClan();
  const { session } = useSession();
  const { hash } = useLocation();
  const sectionRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(hash === '#transfer-ownership');
  const [email, setEmail] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [candidate, setCandidate] = useState<HandoverCandidate | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typedClanName, setTypedClanName] = useState('');
  const [searchError, setSearchError] = useState('');
  const [transferError, setTransferError] = useState('');

  // Arriving by the link on the account page: the settings above still load and push this section
  // down, so it is kept in sight until the reader moves on their own.
  useEffect(() => {
    const section = sectionRef.current;
    if (hash !== '#transfer-ownership' || !section) return;
    setOpen(true);
    const show = () => section.scrollIntoView({ block: 'start', behavior: 'instant' });
    show();
    const column = section.parentElement;
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(show);
    if (column) observer?.observe(column);
    const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const release = () => {
      observer?.disconnect();
      moves.forEach((name) => window.removeEventListener(name, release));
    };
    moves.forEach((name) => window.addEventListener(name, release, { passive: true }));
    return release;
  }, [hash]);

  const currentEmail = session?.user.email?.trim().toLowerCase() ?? '';
  const currentUserId = session?.user.id;

  const searchMutation = useMutation({
    mutationFn: (searchEmail: string) => backendClanRepository.candidate(clanId, searchEmail),
    onSuccess: (found, searchEmail) => {
      if (
        (currentUserId !== undefined && String(found.userId) === String(currentUserId)) ||
        found.email.trim().toLowerCase() === currentEmail
      ) {
        setCandidate(null);
        setSearchError(
          'Bạn hiện đang là chủ dòng họ này. Hãy nhập email của một thành viên khác trong dòng họ.',
        );
        return;
      }
      setCandidate(found);
      setCandidateEmail(searchEmail);
      setSearchError('');
      setConfirmed(false);
      setTransferError('');
    },
    onError: (err) => {
      setCandidate(null);
      setSearchError(err instanceof Error ? err.message : 'Không tìm thấy tài khoản.');
    },
  });

  const transferMutation = useMutation({
    mutationFn: (to: HandoverCandidate) =>
      backendClanRepository.transferOwnership(clanId, to.userId),
    onSuccess: (_clan, to) => {
      setConfirmOpen(false);
      setTypedClanName('');
      onHanded(to.fullName);
      refresh();
    },
    onError: (err) => {
      setTransferError(err instanceof Error ? err.message : 'Bàn giao quyền chủ thất bại.');
    },
  });

  const canConfirmTransfer =
    Boolean(candidate) && typedClanName.trim().toLowerCase() === clan.name.trim().toLowerCase();

  return (
    <section
      id="transfer-ownership"
      ref={sectionRef}
      className="card privacy-section api-settings-section api-settings-danger"
    >
      <div className="privacy-section-heading">
        <span className="privacy-section-icon api-settings-danger-icon">
          <ShieldAlert size={21} aria-hidden="true" />
        </span>
        <div>
          <h2>Bàn giao quyền chủ dòng họ</h2>
          <p>Chuyển giao quyền chủ sở hữu cho một thành viên khác đang hoạt động trong dòng họ.</p>
        </div>
      </div>

      {!open ? (
        <div className="api-transfer-collapsed">
          <p className="muted">
            Chỉ thực hiện thao tác này khi bạn muốn chuyển giao toàn bộ quyền chủ sở hữu và điều
            hành dòng họ cho người kế nhiệm.
          </p>
          <button
            type="button"
            className="button button-secondary api-transfer-trigger"
            onClick={() => setOpen(true)}
          >
            Bắt đầu bàn giao dòng họ
          </button>
        </div>
      ) : (
        <div className="api-transfer-stack">
          <div className="api-transfer-warning" role="note">
            <p>
              <strong>Lưu ý quan trọng:</strong> Sau khi bàn giao thành công, quyền chủ sở hữu dòng
              họ <strong>{clan.name}</strong> sẽ thuộc về tài khoản nhận bàn giao và bạn sẽ không
              thể tự hoàn tác thao tác này.
            </p>
          </div>

          <form
            className="api-transfer-search"
            onSubmit={(e) => {
              e.preventDefault();
              const target = email.trim();
              if (!target) return;
              if (currentEmail && target.toLowerCase() === currentEmail) {
                setCandidate(null);
                setSearchError(
                  'Bạn hiện đang là chủ dòng họ này. Hãy nhập email của một thành viên khác trong dòng họ.',
                );
                return;
              }
              setSearchError('');
              searchMutation.mutate(target);
            }}
          >
            <div className="api-transfer-search-row">
              <label className="field">
                Email tài khoản nhận bàn giao
                <input
                  type="email"
                  className="input"
                  required
                  placeholder="nhap.email@example.com"
                  value={email}
                  disabled={searchMutation.isPending || transferMutation.isPending}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setCandidate(null);
                    setConfirmed(false);
                    setSearchError('');
                  }}
                />
              </label>
              <button
                type="submit"
                className="button button-secondary"
                disabled={!email.trim() || searchMutation.isPending || transferMutation.isPending}
              >
                <Search size={16} aria-hidden="true" />{' '}
                {searchMutation.isPending ? 'Đang tìm…' : 'Tra cứu'}
              </button>
            </div>
            {searchError && (
              <span className="field-error" role="alert">
                {searchError}
              </span>
            )}
          </form>

          {candidate && candidateEmail === email.trim() && (
            <div className="api-transfer-candidate">
              <p className="api-transfer-candidate-name">
                <strong>{candidate.fullName}</strong> <span>({candidate.email})</span>
              </p>
              {!candidate.alreadyMember || candidate.membershipStatus !== 'ACTIVE' ? (
                <p className="field-error">
                  Tài khoản này chưa phải là thành viên đang hoạt động trong dòng họ nên chưa thể
                  nhận bàn giao.
                </p>
              ) : (
                <div className="api-transfer-eligible">
                  <p className="api-transfer-ready">
                    Thành viên đang hoạt động trong dòng họ — đủ điều kiện nhận bàn giao.
                  </p>
                  <label className="api-transfer-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={transferMutation.isPending}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    <span>
                      Tôi xác nhận muốn chuyển giao quyền chủ dòng họ <strong>{clan.name}</strong>{' '}
                      cho tài khoản này.
                    </span>
                  </label>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="button button-danger"
                      disabled={!confirmed || transferMutation.isPending}
                      onClick={() => {
                        setTransferError('');
                        setTypedClanName('');
                        setConfirmOpen(true);
                      }}
                    >
                      Xác nhận chuyển quyền
                    </button>
                    <button
                      type="button"
                      className="button button-ghost"
                      disabled={transferMutation.isPending}
                      onClick={() => {
                        setCandidate(null);
                        setEmail('');
                        setOpen(false);
                      }}
                    >
                      Hủy bỏ
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {transferError && !confirmOpen && (
            <p className="field-error" role="alert">
              {transferError}
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Xác nhận bàn giao quyền chủ dòng họ"
        confirmLabel={transferMutation.isPending ? 'Đang bàn giao…' : 'Bàn giao ngay'}
        cancelLabel="Quay lại"
        danger
        pending={transferMutation.isPending}
        confirmDisabled={!canConfirmTransfer}
        error={transferMutation.error}
        onConfirm={() => {
          if (candidate && canConfirmTransfer) {
            transferMutation.mutate(candidate);
          }
        }}
        onClose={() => {
          setConfirmOpen(false);
          setTypedClanName('');
          transferMutation.reset();
        }}
      >
        <p>
          Bạn sắp chuyển toàn bộ quyền chủ dòng họ <strong>{clan.name}</strong> cho{' '}
          <strong>{candidate?.fullName}</strong> ({candidate?.email}).
        </p>
        <label className="field api-transfer-confirm-input">
          Nhập chính xác tên dòng họ để xác nhận: <strong>{clan.name}</strong>
          <input
            type="text"
            className="input"
            value={typedClanName}
            placeholder={clan.name}
            disabled={transferMutation.isPending}
            onChange={(event) => setTypedClanName(event.target.value)}
          />
        </label>
      </ConfirmDialog>
    </section>
  );
}

type Draft = {
  kinshipVocabulary: Vocabulary;
  kinshipJuniorAddress: string;
  overrides: Record<string, string>;
  anniversaryLeapPolicy: string;
  anniversaryDay30Policy: string;
};
function draftOf(tree: BackendTree): Draft {
  return {
    kinshipVocabulary: (tree.kinshipVocabulary as Vocabulary | null) ?? 'NORTHERN',
    kinshipJuniorAddress: tree.kinshipJuniorAddress ?? 'CHAU',
    overrides: { ...(tree.kinshipTermOverrides ?? {}) },
    anniversaryLeapPolicy: tree.anniversaryLeapPolicy ?? 'UNSPECIFIED',
    anniversaryDay30Policy: tree.anniversaryDay30Policy ?? 'UNSPECIFIED',
  };
}
const kinshipOverrideFields: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'PATERNAL_OLDER_BROTHER', label: 'Anh trai của cha' },
  { key: 'PATERNAL_OLDER_BROTHER_SPOUSE', label: 'Vợ của anh trai cha' },
  { key: 'PATERNAL_YOUNGER_BROTHER', label: 'Em trai của cha' },
  { key: 'PATERNAL_YOUNGER_BROTHER_SPOUSE', label: 'Vợ của em trai cha' },
  { key: 'PATERNAL_OLDER_SISTER', label: 'Chị gái của cha' },
  { key: 'PATERNAL_OLDER_SISTER_SPOUSE', label: 'Chồng của chị gái cha' },
  { key: 'PATERNAL_YOUNGER_SISTER', label: 'Em gái của cha' },
  { key: 'PATERNAL_YOUNGER_SISTER_SPOUSE', label: 'Chồng của em gái cha' },
  { key: 'MATERNAL_OLDER_BROTHER', label: 'Anh trai của mẹ' },
  { key: 'MATERNAL_OLDER_BROTHER_SPOUSE', label: 'Vợ của anh trai mẹ' },
  { key: 'MATERNAL_YOUNGER_BROTHER', label: 'Em trai của mẹ' },
  { key: 'MATERNAL_YOUNGER_BROTHER_SPOUSE', label: 'Vợ của em trai mẹ' },
  { key: 'MATERNAL_OLDER_SISTER', label: 'Chị gái của mẹ' },
  { key: 'MATERNAL_OLDER_SISTER_SPOUSE', label: 'Chồng của chị gái mẹ' },
  { key: 'MATERNAL_YOUNGER_SISTER', label: 'Em gái của mẹ' },
  { key: 'MATERNAL_YOUNGER_SISTER_SPOUSE', label: 'Chồng của em gái mẹ' },
];

function cleanOverrides(overrides: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(overrides)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value),
  );
}

function TreeSettings({
  treeId,
  trees,
  onSelectTree,
  owner,
}: {
  treeId: number;
  trees: readonly BackendTree[];
  onSelectTree: (id: number) => void;
  owner: boolean;
}) {
  const settings = useTreeSettings(treeId);
  // Kept outside the form: saving bumps the revision and remounts the form with fresh values.
  const [message, setMessage] = useState('');
  if (settings.isPending)
    return <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải quy ước…" />;
  if (settings.isError)
    return (
      <WorkspaceProblem
        error={settings.error}
        scope="quy ước của cây"
        retry={() => void settings.refetch()}
      />
    );
  return (
    <TreeSettingsForm
      key={settings.data.version}
      tree={settings.data}
      trees={trees}
      onSelectTree={onSelectTree}
      owner={owner}
      message={message}
      setMessage={setMessage}
    />
  );
}

function TreeSettingsForm({
  tree,
  trees,
  onSelectTree,
  owner,
  message,
  setMessage,
}: {
  tree: BackendTree;
  trees: readonly BackendTree[];
  onSelectTree: (id: number) => void;
  owner: boolean;
  message: string;
  setMessage: (text: string) => void;
}) {
  const { refresh } = useActiveClan();
  const saved = draftOf(tree);
  const [draft, setDraft] = useState(saved);
  const vocabularyGlide = useGlide<HTMLDivElement>(draft.kinshipVocabulary);
  const juniorGlide = useGlide<HTMLDivElement>(draft.kinshipJuniorAddress);
  const changes: Record<string, unknown> = {};
  for (const key of [
    'kinshipVocabulary',
    'kinshipJuniorAddress',
    'anniversaryLeapPolicy',
    'anniversaryDay30Policy',
  ] as const)
    if (draft[key] !== saved[key]) changes[key] = draft[key];
  const overrides = cleanOverrides(draft.overrides);
  if (JSON.stringify(overrides) !== JSON.stringify(cleanOverrides(saved.overrides)))
    changes.kinshipTermOverrides = overrides;
  const dirty = Object.keys(changes).length > 0;
  const invalid = Object.values(draft.overrides).some((value) => overrideProblem(value));
  const save = useMutation({
    mutationFn: () =>
      genealogyRepository.settings(tree.id, { expectedVersion: tree.version, ...changes }),
    onSuccess: () => {
      markClean();
      setMessage('Đã lưu quy ước. Kết quả xưng hô sẽ tính theo cài đặt mới.');
      refresh();
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: owner && dirty,
    pending: save.isPending,
    description: 'Quy ước xưng hô chưa được lưu.',
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setMessage('');
  };
  return (
    <form
      className="api-settings-tree-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (owner && dirty && !invalid) save.mutate();
      }}
    >
      <section className="card privacy-section api-settings-section">
        <div className="api-settings-section-head">
          <SectionHeading
            icon={<Languages size={21} aria-hidden="true" />}
            title="Cách xưng hô"
            text={`Áp dụng cho cây “${tree.name}”. Kết quả ở trang Tra xưng hô dựa trên lựa chọn này.`}
          />
          {trees.length > 1 && (
            <label className="api-settings-tree">
              Áp dụng cho cây
              <select
                className="select"
                value={tree.id}
                onChange={(event) => onSelectTree(Number(event.target.value))}
              >
                {trees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <fieldset disabled={!owner || save.isPending}>
          <div className="api-settings-pair">
            <div className="privacy-field">
              <span className="api-settings-label">Từ ngữ theo vùng miền</span>
              <div
                ref={vocabularyGlide.ref}
                className="api-segmented"
                role="radiogroup"
                aria-label="Từ ngữ theo vùng miền"
              >
                {vocabularies.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={draft.kinshipVocabulary === item.value}
                    onClick={() => set('kinshipVocabulary', item.value)}
                  >
                    {item.label}
                  </button>
                ))}
                {vocabularyGlide.pill}
              </div>
            </div>
            <div className="privacy-field">
              <span className="api-settings-label">Người lớn gọi người nhỏ tuổi là</span>
              <div
                ref={juniorGlide.ref}
                className="api-segmented"
                role="radiogroup"
                aria-label="Cách gọi người nhỏ tuổi"
              >
                {[
                  { value: 'CHAU', label: 'Cháu' },
                  { value: 'CON', label: 'Con' },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={draft.kinshipJuniorAddress === item.value}
                    onClick={() => set('kinshipJuniorAddress', item.value)}
                  >
                    {item.label}
                  </button>
                ))}
                {juniorGlide.pill}
              </div>
            </div>
          </div>
          <details style={{ marginTop: '1rem' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              Tùy chỉnh cách gọi từng vai vế (nâng cao)
            </summary>
            <p className="api-settings-hint" style={{ marginTop: '0.5rem' }}>
              Để trống nếu muốn dùng từ mặc định theo vùng miền đã chọn.
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.75rem',
                marginTop: '0.75rem',
              }}
            >
              {kinshipOverrideFields.map((item) => {
                const value = draft.overrides[item.key] ?? '';
                const problem = overrideProblem(value);
                return (
                  <label key={item.key} className="privacy-field">
                    <span className="api-settings-label">{item.label}</span>
                    <input
                      type="text"
                      className="input"
                      value={value}
                      placeholder="Mặc định theo vùng miền"
                      onChange={(event) => {
                        const next = event.target.value;
                        set('overrides', { ...draft.overrides, [item.key]: next });
                      }}
                    />
                    {problem && <span className="field-error">{problem}</span>}
                  </label>
                );
              })}
            </div>
          </details>
        </fieldset>
        {owner && (
          <footer className="api-settings-bar">
            <span role="status" aria-live="polite">
              {save.isPending ? (
                'Đang lưu…'
              ) : message ? (
                <span key={message} className="api-settings-bar-saved">
                  <SavedMark size={16} /> {message}
                </span>
              ) : dirty ? (
                'Có thay đổi chưa lưu'
              ) : (
                'Đã lưu'
              )}
            </span>
            {save.isError && <WorkspaceProblem error={save.error} scope="quy ước" compact />}
            <div className="inline-actions">
              <button
                type="button"
                className="button button-ghost"
                disabled={!dirty || save.isPending}
                onClick={() => confirmDiscard(() => setDraft(saved))}
              >
                <RotateCcw size={15} aria-hidden="true" />
                Hoàn tác
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={!dirty || invalid || save.isPending}
              >
                <Save size={16} aria-hidden="true" />
                {save.isPending ? 'Đang lưu…' : 'Lưu quy ước'}
              </button>
            </div>
          </footer>
        )}
        {!owner && (
          <p className="muted api-settings-readonly">
            <Badge tone="neutral">Chỉ xem</Badge> Quản trị viên dòng họ thay đổi được các quy ước
            này.
          </p>
        )}
      </section>
    </form>
  );
}
