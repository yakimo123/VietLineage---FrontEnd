import { lazy, Suspense, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Database,
  GitFork,
  List,
  RefreshCw,
  Search,
  ShieldCheck,
  Trees,
  UserRound,
} from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { ApiError } from '@/shared/api/client';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { NativeError, NativeNotice, useNativeCommand } from '@/features/backend-common';
import {
  BackendClanPanel,
  BackendClanCreate,
  BackendInvitationPanel,
  BackendAccountPanel,
} from '@/features/backend-clan';
import { BackendEventsPanel, BackendNotificationsPanel } from '@/features/backend-events';
import { BackendWebsitePanel } from '@/features/backend-website';
import { backendWorkspaceRepository as repository } from './repository';
import {
  describeRelationship,
  edgePath,
  formatGenealogyDate,
  graphBirthLabel,
  layoutBackendGraph,
  lifeStatusLabels,
  NODE_HEIGHT,
  NODE_WIDTH,
} from './model';
import type {
  BackendClan,
  BackendGraph,
  BackendNode,
  BackendTree,
  GraphOptions,
  KinshipOptions,
} from './model';
import './workspace.css';
import './product-shell.css';
import {
  BackendWorkspaceShell,
  workspaceSections,
  type WorkspaceSection,
} from './BackendWorkspaceShell';

const BackendGenealogyPanel = lazy(() =>
  import('@/features/backend-genealogy').then((m) => ({ default: m.BackendGenealogyPanel })),
);
const BackendDonationsPanel = lazy(() =>
  import('@/features/backend-donations').then((m) => ({ default: m.BackendDonationsPanel })),
);
const BackendReportsPanel = lazy(() =>
  import('@/features/backend-reports').then((m) => ({ default: m.BackendReportsPanel })),
);

function LoadingState({ label }: { label: string }) {
  return (
    <div className="bw-loading" role="status">
      <span className="bw-loading-line" />
      <span>{label}</span>
    </div>
  );
}
function ErrorState({
  error,
  retry,
  scope,
}: {
  error: unknown;
  retry: () => void;
  scope?: string;
}) {
  const denied = error instanceof ApiError && (error.status === 403 || error.status === 404);
  const expired = error instanceof ApiError && error.status === 401;
  return (
    <div className="bw-error" role="alert">
      <ShieldCheck size={22} aria-hidden="true" />
      <div>
        <strong>
          {denied
            ? 'Không thể mở nội dung này'
            : expired
              ? 'Phiên đăng nhập cần được xác thực lại'
              : 'Chưa tải được dữ liệu'}
        </strong>
        <p>
          {denied
            ? `Máy chủ chưa cho phép tài khoản hiện tại đọc ${scope ?? 'nội dung này'}, hoặc dữ liệu không còn tồn tại. Không có dữ liệu mẫu thay thế.`
            : error instanceof Error
              ? error.message
              : 'Hãy kiểm tra kết nối và thử lại.'}
        </p>
        {expired ? (
          <Link className="button button-secondary" to="/login?returnTo=%2Fworkspace">
            Đăng nhập lại
          </Link>
        ) : (
          <button type="button" className="button button-secondary" onClick={retry}>
            Thử lại
          </button>
        )}
      </div>
    </div>
  );
}
function Pagination({
  page,
  last,
  busy,
  onChange,
  label,
}: {
  page: number;
  last: boolean;
  busy: boolean;
  onChange: (page: number) => void;
  label: string;
}) {
  return (
    <nav className="bw-pagination" aria-label={label}>
      <button
        type="button"
        className="button button-secondary"
        disabled={!page || busy}
        onClick={() => onChange(page - 1)}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        type="button"
        className="button button-secondary"
        disabled={last || busy}
        onClick={() => onChange(page + 1)}
      >
        Sau
        <ArrowRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}

export function BackendWorkspacePage() {
  const { session, signOut } = useSession();
  const confirm = useConfirmNavigation();
  const queryClient = useQueryClient();
  const [section, setSection] = useState<WorkspaceSection>('tree');
  const [choosingClan, setChoosingClan] = useState(false);
  const identity = session?.user.id ?? '';
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<{ identity: string; clan: BackendClan } | null>(null);
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const selected = selection?.identity === identity ? selection.clan : null;
  const showClanChooser =
    choosingClan ||
    (!selected && workspaceSections.find((item) => item.id === section)?.group === 'family');
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['backend-workspace', identity] });
  };
  const chooseClan = (clan: BackendClan) =>
    confirm(() => {
      setSelection({ identity, clan });
      setChoosingClan(false);
    });
  const catalogue = useQuery({
    queryKey: ['backend-workspace', identity, 'clans', page],
    queryFn: ({ signal }) => repository.clans(page, signal),
    enabled: Boolean(session && session.mode === 'api'),
    retry: false,
    staleTime: 0,
  });
  const logout = async () => {
    setSignOutError('');
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      setSignOutError('Đăng xuất gặp lỗi kết nối. Hãy đăng nhập lại nếu cần tiếp tục.');
    } finally {
      setSigningOut(false);
    }
  };
  return (
    <BackendWorkspaceShell
      section={section}
      name={session?.name ?? 'Tài khoản'}
      clanName={selected?.name}
      choosingClan={showClanChooser}
      onChooseClan={() => setChoosingClan(!showClanChooser)}
      onSection={(next) => {
        if (next !== section)
          confirm(() => {
            setSection(next);
            setChoosingClan(false);
          });
      }}
      signingOut={signingOut}
      onLogout={() =>
        confirm(() => {
          void logout();
        })
      }
    >
      <main id="backend-main-content" className="bw-main" tabIndex={-1}>
        <section className="bw-intro">
          <div>
            <p className="bw-eyebrow">GÌN GIỮ CỘI NGUỒN · KẾT NỐI CÁC THẾ HỆ</p>
            <h1>
              {section === 'tree'
                ? 'Không gian gia phả'
                : workspaceSections.find((item) => item.id === section)?.label}
            </h1>
            <p>{selected?.name ?? 'Chọn không gian gia đình để bắt đầu lưu giữ và kết nối.'}</p>
          </div>
          <div className="bw-intro-icon" aria-hidden="true">
            <Trees size={42} />
          </div>
        </section>
        <details className="bw-connection-note">
          <summary>
            <ShieldCheck size={15} aria-hidden="true" />
            Dữ liệu và quyền truy cập
          </summary>
          <p>
            Dữ liệu được đọc và ghi trực tiếp qua API. Quyền xem, sửa và duyệt do máy chủ kiểm tra ở
            từng dòng họ và cây. Không dùng dữ liệu mô phỏng thay thế khi kết nối gặp lỗi. Không suy
            quyền từ tên vai trò.
          </p>
        </details>
        {signOutError && (
          <p className="bw-inline-error" role="alert">
            {signOutError}
          </p>
        )}
        <div className="bw-workspace-grid">
          {showClanChooser && (
            <section id="backend-clan-chooser" className="bw-clan-panel" aria-label="Chọn dòng họ">
              <div className="bw-section-heading">
                <div>
                  <p className="bw-eyebrow">KHÔNG GIAN GIA ĐÌNH</p>
                  <h2>Danh mục dòng họ</h2>
                </div>
                <Database size={22} aria-hidden="true" />
              </div>
              <p className="bw-help">
                Danh mục máy chủ không phải danh sách dòng họ bạn đã tham gia. Chỉ những cây được
                máy chủ cho phép mới mở được.
              </p>
              {catalogue.isPending && <LoadingState label="Đang tải danh mục…" />}
              {catalogue.isError && (
                <ErrorState
                  error={catalogue.error}
                  retry={() => {
                    void catalogue.refetch();
                  }}
                />
              )}
              {catalogue.isSuccess && (
                <>
                  <div className="bw-clan-list">
                    {catalogue.data.content.map((clan) => (
                      <button
                        key={clan.id}
                        type="button"
                        aria-pressed={selected?.id === clan.id}
                        className={`bw-clan-choice${selected?.id === clan.id ? ' selected' : ''}`}
                        onClick={() => chooseClan(clan)}
                      >
                        <span className="bw-clan-avatar" aria-hidden="true">
                          {clan.name.trim().slice(0, 1) || 'H'}
                        </span>
                        <span>
                          <strong>{clan.name}</strong>
                          <small>{clan.code || `Mã dòng họ #${clan.id}`}</small>
                        </span>
                        {selected?.id === clan.id ? (
                          <Check size={17} aria-hidden="true" />
                        ) : (
                          <ArrowRight size={17} aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                  {!catalogue.data.content.length && (
                    <div className="bw-empty">
                      <Trees size={28} aria-hidden="true" />
                      <h3>Chưa có dòng họ trong danh mục</h3>
                      <p>Máy chủ chưa trả về dữ liệu ở trang này.</p>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          void catalogue.refetch();
                        }}
                      >
                        Tải lại danh mục
                      </button>
                    </div>
                  )}
                  <Pagination
                    label="Phân trang danh mục dòng họ"
                    page={page}
                    last={catalogue.data.last}
                    busy={catalogue.isFetching}
                    onChange={(next) => confirm(() => setPage(next))}
                  />
                </>
              )}
            </section>
          )}
          <section className="bw-tree-panel" aria-label="Cây gia phả theo dòng họ">
            <Suspense fallback={<LoadingState label="Đang mở chức năng…" />}>
              {section === 'notifications' ? (
                <BackendNotificationsPanel key={identity} identity={identity} />
              ) : section === 'account' ? (
                <BackendAccountPanel key={identity} identity={identity} />
              ) : section === 'invitations' ? (
                <BackendInvitationPanel
                  key={identity}
                  identity={identity}
                  onJoined={() => {
                    refresh();
                    setSection('tree');
                  }}
                />
              ) : section === 'create' ? (
                <BackendClanCreate
                  key={identity}
                  identity={identity}
                  onCreated={(clan) => {
                    refresh();
                    setSelection({ identity, clan });
                    setSection('clan');
                    setChoosingClan(false);
                  }}
                />
              ) : section === 'availability' ? (
                <BackendAvailability />
              ) : selected ? (
                <div key={`${identity}:${selected.id}:${section}`} className="bw-module-content">
                  {section === 'tree' ? (
                    <ClanTrees identity={identity} clan={selected} />
                  ) : section === 'clan' ? (
                    <BackendClanPanel
                      identity={identity}
                      clanId={selected.id}
                      onChanged={refresh}
                    />
                  ) : section === 'events' ? (
                    <BackendEventsPanel identity={identity} clanId={selected.id} />
                  ) : section === 'website' ? (
                    <BackendWebsitePanel identity={identity} clanId={selected.id} />
                  ) : section === 'donations' ? (
                    <BackendDonationsPanel identity={identity} clanId={selected.id} />
                  ) : (
                    <BackendReportsPanel identity={identity} clanId={selected.id} />
                  )}
                </div>
              ) : (
                <div className="bw-empty bw-select-empty">
                  <div className="bw-empty-mark">
                    <GitFork size={38} aria-hidden="true" />
                  </div>
                  <p className="bw-eyebrow">GÌN GIỮ CỘI NGUỒN</p>
                  <h2>Mỗi kết nối là một câu chuyện</h2>
                  <p>
                    Chọn một dòng họ trong danh mục để kiểm tra quyền và xem những cây gia phả mà
                    máy chủ cho phép tài khoản của bạn truy cập.
                  </p>
                </div>
              )}
            </Suspense>
          </section>
        </div>
      </main>
    </BackendWorkspaceShell>
  );
}

function ClanTrees({ identity, clan }: { identity: string; clan: BackendClan }) {
  const confirm = useConfirmNavigation();
  const [mode, setMode] = useState<'graph' | 'manage'>('graph');
  const [page, setPage] = useState(0);
  const [selectedTree, setSelectedTree] = useState<BackendTree | null>(null);
  const trees = useQuery({
    queryKey: ['backend-workspace', identity, 'trees', clan.id, page],
    queryFn: ({ signal }) => repository.trees(clan.id, page, signal),
    retry: false,
    staleTime: 0,
  });
  return (
    <>
      <div className="bw-section-heading">
        <div>
          <p className="bw-eyebrow">BƯỚC 02 · KIỂM TRA QUYỀN</p>
          <h2>{clan.name}</h2>
        </div>
        <button
          className="button button-secondary"
          type="button"
          disabled={trees.isFetching}
          onClick={() => {
            confirm(() => {
              setSelectedTree(null);
              void trees.refetch();
            });
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Tải lại
        </button>
      </div>
      {clan.description && <p className="bw-clan-description">{clan.description}</p>}
      <TreeMaintenance
        key={`${identity}:${clan.id}`}
        clanId={clan.id}
        tree={selectedTree}
        onCreated={(tree) => {
          setSelectedTree(tree);
          setPage(0);
          void trees.refetch();
        }}
        onDeleted={() => {
          setSelectedTree(null);
          void trees.refetch();
        }}
      />
      {trees.isPending && <LoadingState label="Máy chủ đang kiểm tra quyền truy cập…" />}
      {trees.isError && (
        <ErrorState
          error={trees.error}
          scope="các cây của dòng họ này"
          retry={() => {
            void trees.refetch();
          }}
        />
      )}
      {trees.isSuccess && (
        <>
          {!trees.data.content.length && (
            <div className="bw-empty">
              <GitFork size={32} aria-hidden="true" />
              <h3>Dòng họ chưa có cây gia phả</h3>
              <p>Yêu cầu đã được máy chủ xử lý nhưng chưa trả về cây ở trang này.</p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  void trees.refetch();
                }}
              >
                Kiểm tra lại
              </button>
            </div>
          )}
          {trees.data.content.length > 0 && (
            <div className="bw-tree-choices" aria-label="Chọn cây gia phả">
              {trees.data.content.map((tree) => (
                <button
                  className={`bw-tree-choice${selectedTree?.id === tree.id ? ' selected' : ''}`}
                  key={tree.id}
                  aria-pressed={selectedTree?.id === tree.id}
                  type="button"
                  onClick={() => confirm(() => setSelectedTree(tree))}
                >
                  <GitFork size={20} aria-hidden="true" />
                  <span>
                    <strong>{tree.name}</strong>
                    <small>
                      Cây #{tree.id} · Phiên bản {tree.version}
                    </small>
                  </span>
                  {selectedTree?.id === tree.id && <Check size={17} aria-hidden="true" />}
                </button>
              ))}
            </div>
          )}
          {trees.data.totalPages > 1 && (
            <Pagination
              label="Phân trang cây gia phả"
              page={page}
              last={trees.data.last}
              busy={trees.isFetching}
              onChange={(next) => {
                confirm(() => {
                  setSelectedTree(null);
                  setPage(next);
                });
              }}
            />
          )}
          {selectedTree && (
            <div>
              <nav className="bw-module-nav bw-tree-mode" aria-label="Chế độ cây gia phả">
                <button
                  type="button"
                  aria-pressed={mode === 'graph'}
                  onClick={() => confirm(() => setMode('graph'))}
                >
                  Sơ đồ & tra cứu
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'manage'}
                  onClick={() => confirm(() => setMode('manage'))}
                >
                  Hồ sơ, quan hệ & duyệt thay đổi
                </button>
              </nav>
              {mode === 'manage' ? (
                <BackendGenealogyPanel
                  key={`${identity}:${clan.id}:${selectedTree.id}`}
                  identity={identity}
                  clanId={clan.id}
                  treeId={selectedTree.id}
                  onChanged={() => {
                    void trees.refetch();
                  }}
                />
              ) : (
                <TreeReader
                  key={`${identity}:${clan.id}:${selectedTree.id}`}
                  identity={identity}
                  clanId={clan.id}
                  tree={selectedTree}
                />
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

function TreeMaintenance({
  clanId,
  tree,
  onCreated,
  onDeleted,
}: {
  clanId: number;
  tree: BackendTree | null;
  onCreated: (tree: BackendTree) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [ack, setAck] = useState(false);
  const command = useNativeCommand();
  const guard = useUnsavedChanges({
    dirty: Boolean(name || description || confirmation || ack),
    pending: command.pending,
    description: 'Thông tin tạo hoặc xóa cây chưa hoàn tất.',
  });
  return (
    <details className="bw-tree-maintenance">
      <summary>Chủ dòng họ · tạo và quản lý cây</summary>
      <div className="native-stack">
        <p className="bw-help">
          Một dòng họ có thể có nhiều cây. Quyền tạo/xóa vẫn được backend kiểm tra; giao diện không
          tự cấp quyền chủ sở hữu.
        </p>
        <form
          className="native-form"
          onSubmit={(event) => {
            event.preventDefault();
            void command.run(
              () => repository.createTree(clanId, name, description),
              (result) => {
                guard.markClean();
                setName('');
                setDescription('');
                onCreated(result);
              },
            );
          }}
        >
          <label>
            Tên cây mới
            <input
              minLength={2}
              maxLength={255}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Mô tả cây
            <textarea
              maxLength={2000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <button className="button button-primary" disabled={command.pending}>
            Tạo cây gia phả
          </button>
        </form>
        {tree && (
          <details className="native-card" key={tree.id}>
            <summary>Vùng cần thận trọng · xóa cây #{tree.id}</summary>
            <NativeNotice>
              Chỉ thực hiện khi đã có bản sao cần thiết. Backend có thể từ chối cây đang có ràng
              buộc; không tự xóa dây chuyền hồ sơ hoặc tài liệu.
            </NativeNotice>
            <form
              className="native-form"
              onSubmit={(event) => {
                event.preventDefault();
                void command.run(
                  () => {
                    if (confirmation !== tree.name || !ack)
                      throw new Error(
                        'Gõ đúng tên cây và xác nhận đã kiểm tra dữ liệu trước khi xóa.',
                      );
                    return repository.deleteTree(tree.id);
                  },
                  () => {
                    guard.markClean();
                    setConfirmation('');
                    setAck(false);
                    onDeleted();
                  },
                );
              }}
            >
              <label>
                Gõ đúng tên: {tree.name}
                <input
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </label>
              <label className="native-check">
                <input
                  type="checkbox"
                  required
                  checked={ack}
                  onChange={(event) => setAck(event.target.checked)}
                />
                Tôi đã kiểm tra đúng cây và hiểu thao tác xóa
              </label>
              <button
                className="button button-secondary"
                disabled={command.pending || confirmation !== tree.name || !ack}
              >
                Xóa cây đã xác nhận
              </button>
            </form>
          </details>
        )}
        {command.error != null && <NativeError error={command.error} />}
        {command.success && <NativeNotice success>{command.success}</NativeNotice>}
      </div>
    </details>
  );
}

function BackendAvailability() {
  return (
    <section className="native-stack">
      <p className="bw-eyebrow">HỢP ĐỒNG API HIỆN TẠI</p>
      <h2>Kết nối rõ ràng, không giả lập kết quả</h2>
      <p className="bw-help">
        Các mục trong không gian này dùng API thật. Những khả năng dưới đây còn cần nhóm backend
        hoặc cấu hình dịch vụ; dữ liệu mẫu của bản frontend cũ không được dùng thay.
      </p>
      <div className="native-card">
        <h3>Đăng nhập mạng xã hội</h3>
        <p>
          Backend đã có Google ID-token, nhưng chưa có cấu hình GIS của nhóm. Facebook chưa có
          endpoint xác thực. Không hiển thị đăng nhập thành công giả.
        </p>
      </div>
      <div className="native-card">
        <h3>AI, gói dịch vụ & quản trị nền tảng</h3>
        <p>
          Chưa có hợp đồng API hoàn chỉnh cho phục hồi ảnh AI, thanh toán/gia hạn gói và console
          quản trị nền tảng. Không thu phí, trừ credit hoặc cấp quyền trên trình duyệt.
        </p>
      </div>
      <div className="native-card">
        <h3>Quyền truy cập & chính sách vận hành</h3>
        <p>
          Backend hiện phân quyền theo chủ sở hữu và thành viên. Không tự quy đổi Clan Manager thành
          chủ dòng họ. Chia sẻ website, tiếp nhận phản ánh, ngân hàng và chứng từ có thể bị khóa bởi
          chính sách máy chủ.
        </p>
      </div>
      <div className="native-card">
        <h3>Nhắc lịch, tệp & tham dự</h3>
        <p>
          Giao diện đã nối các hợp đồng hiện có. Gửi thông báo cần worker/dịch vụ chạy; tải tệp cần
          storage được cấu hình. RSVP, quyên góp qua cổng thanh toán và danh sách tham dự chưa có
          endpoint tương ứng.
        </p>
      </div>
    </section>
  );
}

function TreeReader({
  identity,
  clanId,
  tree,
}: {
  identity: string;
  clanId: number;
  tree: BackendTree;
}) {
  const [options, setOptions] = useState<GraphOptions>({ direction: 'FAMILY', depth: 3 });
  const [draftFocus, setDraftFocus] = useState('');
  const [draftDirection, setDraftDirection] = useState<GraphOptions['direction']>('FAMILY');
  const [draftDepth, setDraftDepth] = useState('3');
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [view, setView] = useState<'graph' | 'list'>('graph');
  const graph = useQuery({
    queryKey: ['backend-workspace', identity, clanId, tree.id, 'graph', options],
    queryFn: async ({ signal }) => {
      const data = await repository.graph(tree.id, options, signal);
      if (data.treeId !== tree.id)
        throw new Error(
          'Máy chủ trả dữ liệu không thuộc cây đang chọn. Nội dung chưa được hiển thị.',
        );
      return data;
    },
    retry: false,
    staleTime: 0,
  });
  const data = graph.isSuccess ? graph.data : null;
  const selected = data?.nodes.find((node) => node.id === selectedMemberId);
  return (
    <div className="bw-reader">
      <div className="bw-reader-title">
        <div>
          <p className="bw-eyebrow">BƯỚC 03 · HỒ SƠ ĐƯỢC PHÉP XEM</p>
          <h2>{tree.name}</h2>
        </div>
        <span className="bw-read-only">
          <ShieldCheck size={14} aria-hidden="true" />
          Chỉ đọc
        </span>
      </div>
      {tree.description && <p className="bw-help">{tree.description}</p>}
      <form
        className="bw-graph-filters"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const focus = String(values.get('focus') ?? '');
          const direction = values.get('direction') as GraphOptions['direction'];
          setSelectedMemberId(null);
          setOptions({
            direction: focus ? direction : 'FAMILY',
            depth: Number(values.get('depth')),
            ...(focus ? { focusMemberId: Number(focus) } : {}),
          });
        }}
      >
        <label>
          Hồ sơ làm tâm
          <select
            name="focus"
            aria-label="Hồ sơ làm tâm"
            value={draftFocus}
            onChange={(event) => setDraftFocus(event.target.value)}
          >
            <option value="">Toàn cảnh giới hạn 100 hồ sơ</option>
            {draftFocus && !data?.nodes.some((node) => String(node.id) === draftFocus) && (
              <option value={draftFocus}>Hồ sơ #{draftFocus}</option>
            )}
            {data?.nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName} · #{node.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hướng quan hệ
          <select
            name="direction"
            aria-label="Hướng quan hệ"
            value={draftDirection}
            onChange={(event) => setDraftDirection(event.target.value as GraphOptions['direction'])}
          >
            <option value="FAMILY">Gia đình</option>
            <option value="ANCESTORS">Tổ tiên</option>
            <option value="DESCENDANTS">Hậu duệ</option>
          </select>
        </label>
        <label>
          Độ sâu
          <input
            type="number"
            name="depth"
            aria-label="Độ sâu"
            min="0"
            max="20"
            step="1"
            value={draftDepth}
            onChange={(event) => setDraftDepth(event.target.value)}
            required
          />
        </label>
        <button className="button button-primary" type="submit" disabled={graph.isFetching}>
          <Search size={16} aria-hidden="true" />
          Xem phạm vi
        </button>
      </form>
      <p className="bw-help">
        Độ sâu và hướng chỉ áp dụng khi đã chọn hồ sơ làm tâm. Số lớp vẽ không phải số đời chính
        thức của gia phả.
      </p>
      {graph.isPending && <LoadingState label="Đang đọc cây gia phả từ máy chủ…" />}
      {graph.isError && (
        <ErrorState
          error={graph.error}
          scope="cây gia phả này"
          retry={() => {
            void graph.refetch();
          }}
        />
      )}
      {data && (
        <>
          <div className="bw-graph-meta">
            <span>
              <strong>{data.nodes.length}</strong> hồ sơ đã tải
            </span>
            <span>
              <strong>{data.edges.length}</strong> quan hệ đã tải
            </span>
            <span>
              Phiên bản cây <strong>{data.version}</strong>
            </span>
            <button
              type="button"
              className="button button-secondary"
              disabled={graph.isFetching}
              onClick={() => {
                void graph.refetch();
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Làm mới
            </button>
          </div>
          {(data.hasMore || data.limitReached) && (
            <div className="bw-notice" role="status">
              <strong>Đây chưa phải toàn bộ gia phả.</strong>{' '}
              {data.limitReached
                ? 'Phạm vi đã chạm giới hạn tải dữ liệu.'
                : 'Còn quan hệ nằm ngoài độ sâu đang xem.'}{' '}
              Chọn một hồ sơ làm tâm hoặc điều chỉnh độ sâu để xem tiếp. Nội dung không được cấp
              quyền không xuất hiện trong kết quả.
            </div>
          )}
          {!data.nodes.length ? (
            <div className="bw-empty">
              <UserRound size={30} aria-hidden="true" />
              <h3>Cây chưa có hồ sơ trong phạm vi được phép xem</h3>
              <p>Không tự tạo thành viên hay quan hệ thay cho dữ liệu máy chủ.</p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  void graph.refetch();
                }}
              >
                Tải lại cây
              </button>
            </div>
          ) : (
            <>
              <div className="bw-view-switch" aria-label="Cách hiển thị cây">
                <button
                  type="button"
                  aria-pressed={view === 'graph'}
                  className={view === 'graph' ? 'selected' : ''}
                  onClick={() => setView('graph')}
                >
                  <GitFork size={16} aria-hidden="true" />
                  Sơ đồ
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'list'}
                  className={view === 'list' ? 'selected' : ''}
                  onClick={() => setView('list')}
                >
                  <List size={16} aria-hidden="true" />
                  Danh sách hồ sơ
                </button>
              </div>
              {view === 'graph' ? (
                <NativeGraph
                  graph={data}
                  selectedMemberId={selectedMemberId}
                  onSelect={setSelectedMemberId}
                />
              ) : (
                <div className="bw-person-list">
                  {data.nodes.map((node) => (
                    <button
                      key={node.id}
                      className={`bw-person-row${selectedMemberId === node.id ? ' selected' : ''}`}
                      type="button"
                      onClick={() => setSelectedMemberId(node.id)}
                    >
                      <UserRound size={20} aria-hidden="true" />
                      <span>
                        <strong>{node.fullName}</strong>
                        <small>{graphBirthLabel(node)}</small>
                      </span>
                      <span>{lifeStatusLabels[node.lifeStatus]}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
              {selected && (
                <MemberDetail
                  key={`${identity}:${tree.id}:${data.version}:${selected.id}`}
                  identity={identity}
                  clanId={clanId}
                  treeId={tree.id}
                  node={selected}
                />
              )}
              <Relationships graph={data} />
              <KinshipLookup
                key={`${tree.id}:${data.version}:${data.nodes.map((node) => node.id).join(',')}:${options.focusMemberId ?? 'all'}:${options.direction}:${options.depth}`}
                identity={identity}
                clanId={clanId}
                treeId={tree.id}
                nodes={data.nodes}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function NativeGraph({
  graph,
  selectedMemberId,
  onSelect,
}: {
  graph: BackendGraph;
  selectedMemberId: number | null;
  onSelect: (id: number) => void;
}) {
  const layout = useMemo(() => layoutBackendGraph(graph), [graph]);
  const positions = new Map(layout.nodes.map((item) => [item.node.id, item]));
  return (
    <>
      <div className="bw-graph-legend">
        <span>
          <i />
          Cha/mẹ → con
        </span>
        <span>
          <i className="partnership" />
          Hôn phối / bạn đời
        </span>
        <span>
          <i className="other" />
          Quan hệ khác
        </span>
      </div>
      <div
        className="bw-graph-scroll"
        tabIndex={0}
        aria-label="Sơ đồ gia phả, có thể cuộn ngang và dọc; chọn hồ sơ để xem chi tiết"
      >
        <div className="bw-graph-canvas" style={{ width: layout.width, height: layout.height }}>
          <svg
            width={layout.width}
            height={layout.height}
            aria-hidden="true"
            className="bw-connectors"
          >
            <defs>
              <marker
                id={`bw-arrow-${graph.treeId}`}
                markerWidth="7"
                markerHeight="7"
                refX="6"
                refY="3.5"
                orient="auto"
              >
                <path d="M 0 0 L 7 3.5 L 0 7 Z" fill="currentColor" />
              </marker>
            </defs>
            {graph.edges.map((edge, index) => (
              <path
                key={edge.id}
                data-edge-id={edge.id}
                data-edge-type={edge.type}
                d={edgePath(
                  edge,
                  positions.get(edge.fromMemberId)!,
                  positions.get(edge.toMemberId)!,
                  index,
                )}
                className={
                  edge.type === 'PARENT_CHILD'
                    ? 'bw-parent-edge'
                    : edge.type === 'SPOUSE' || edge.type === 'PARTNER'
                      ? 'bw-partner-edge'
                      : 'bw-other-edge'
                }
                markerEnd={
                  edge.type === 'PARENT_CHILD' ? `url(#bw-arrow-${graph.treeId})` : undefined
                }
              >
                <title>
                  {describeRelationship(edge)} · #{edge.id}
                </title>
              </path>
            ))}
          </svg>
          {layout.nodes.map(({ node, x, y }) => (
            <button
              key={node.id}
              data-member-id={node.id}
              type="button"
              aria-pressed={node.id === selectedMemberId}
              className={`bw-graph-person${node.id === selectedMemberId ? ' selected' : ''}`}
              style={{ left: x, top: y, width: NODE_WIDTH, height: NODE_HEIGHT }}
              onClick={() => onSelect(node.id)}
            >
              <span className="bw-person-id">
                Hồ sơ #{node.id}
                {node.archived ? ' · Lưu trữ' : ''}
              </span>
              <strong>{node.fullName}</strong>
              <span>{lifeStatusLabels[node.lifeStatus]}</span>
              <small>
                {node.birthYear != null
                  ? `Năm sinh ghi nhận: ${node.birthYear}`
                  : 'Chưa rõ ngày sinh'}
              </small>
            </button>
          ))}
        </div>
      </div>
      <p className="bw-help">
        Đường mũi tên chỉ từ cha/mẹ đến con. Hôn phối cũ và mới đều được giữ, không mặc định một
        người chỉ có một người phối ngẫu. Xem bảng quan hệ để đọc đầy đủ loại, vai trò và thời gian.
        {layout.unsettled
          ? ' Một số liên kết không thể xếp theo lớp đơn giản; vị trí vẽ không khẳng định số đời.'
          : ''}
      </p>
    </>
  );
}

function MemberDetail({
  identity,
  clanId,
  treeId,
  node,
}: {
  identity: string;
  clanId: number;
  treeId: number;
  node: BackendNode;
}) {
  const detail = useQuery({
    queryKey: ['backend-workspace', identity, clanId, treeId, 'member', node.id],
    queryFn: async ({ signal }) => {
      const data = await repository.member(node.id, signal);
      if (data.familyTreeId !== treeId || data.id !== node.id)
        throw new Error('Hồ sơ phản hồi không thuộc cây đang xem.');
      return data;
    },
    retry: false,
    staleTime: 0,
  });
  return (
    <section className="bw-member-detail" aria-label={`Chi tiết ${node.fullName}`}>
      <div className="bw-section-heading">
        <h3>{node.fullName}</h3>
        <span className="bw-read-only">Hồ sơ #{node.id}</span>
      </div>
      {detail.isPending && <LoadingState label="Đang đọc hồ sơ được phép xem…" />}
      {detail.isError && (
        <ErrorState
          error={detail.error}
          scope="hồ sơ này"
          retry={() => {
            void detail.refetch();
          }}
        />
      )}
      {detail.isSuccess && (
        <>
          <dl className="bw-detail-grid">
            <div>
              <dt>Ngày sinh theo nguồn</dt>
              <dd>{formatGenealogyDate(detail.data.birthDate, detail.data.dateOfBirth)}</dd>
            </div>
            <div>
              <dt>Tình trạng</dt>
              <dd>{lifeStatusLabels[detail.data.lifeStatus]}</dd>
            </div>
            <div>
              <dt>Ngày mất theo nguồn</dt>
              <dd>{formatGenealogyDate(detail.data.deathDate, detail.data.dateOfDeath)}</dd>
            </div>
            <div>
              <dt>Ngày giỗ ghi nhận</dt>
              <dd>{formatGenealogyDate(detail.data.deathAnniversary)}</dd>
            </div>
            <div>
              <dt>Quê quán</dt>
              <dd>{detail.data.hometown || 'Chưa ghi nhận'}</dd>
            </div>
            <div>
              <dt>Quyền hiển thị</dt>
              <dd>
                {detail.data.visibility === 'RESTRICTED'
                  ? 'Hạn chế theo máy chủ'
                  : 'Thành viên dòng họ'}
              </dd>
            </div>
          </dl>
          {detail.data.biography && (
            <div className="bw-biography">
              <h4>Tiểu sử</h4>
              <p>{detail.data.biography}</p>
            </div>
          )}
          <p className="bw-help">
            Phiên bản hồ sơ {detail.data.version}. Ngày chưa rõ được giữ nguyên, không tự gán ngày
            01/01.
          </p>
        </>
      )}
    </section>
  );
}

function boundsLabel(bounds: BackendGraph['edges'][number]['validFrom']) {
  if (!bounds) return 'Chưa rõ';
  const labels = {
    EXACT: '',
    APPROXIMATE: 'Khoảng ',
    BEFORE: 'Trước ',
    AFTER: 'Sau ',
    RANGE: 'Khoảng ',
    UNKNOWN: 'Chưa rõ: ',
  };
  const calendar =
    bounds.calendar === 'LUNAR'
      ? ' · Âm lịch, chưa quy đổi'
      : bounds.calendar === 'UNSPECIFIED'
        ? ' · Chưa rõ lịch'
        : '';
  const range =
    bounds.earliest && bounds.earliest === bounds.latest
      ? bounds.earliest
      : bounds.earliest || bounds.latest
        ? `${bounds.earliest ?? '…'} – ${bounds.latest ?? '…'}`
        : 'Chưa có mốc chắc chắn';
  return `${labels[bounds.qualifier]}${range}${calendar}`;
}
function Relationships({ graph }: { graph: BackendGraph }) {
  const people = new Map(graph.nodes.map((node) => [node.id, node.fullName]));
  return (
    <section className="bw-relationships">
      <div className="bw-section-heading">
        <div>
          <h3>Quan hệ được ghi nhận</h3>
          <p className="bw-help">Từng cạnh do máy chủ trả về, không suy cha/mẹ từ hôn phối.</p>
        </div>
        <span className="bw-read-only">{graph.edges.length} quan hệ</span>
      </div>
      {graph.edges.length ? (
        <div className="bw-table-scroll">
          <table>
            <caption className="sr-only">Danh sách đầy đủ quan hệ trong phạm vi đã tải</caption>
            <thead>
              <tr>
                <th scope="col">Hai hồ sơ</th>
                <th scope="col">Loại và trạng thái</th>
                <th scope="col">Thời gian theo nguồn</th>
              </tr>
            </thead>
            <tbody>
              {graph.edges.map((edge) => (
                <tr key={edge.id}>
                  <td>
                    <strong>{people.get(edge.fromMemberId)}</strong>
                    <span className="bw-edge-direction">
                      {edge.type === 'SPOUSE' || edge.type === 'PARTNER' ? '↔' : '→'}
                    </span>
                    <strong>{people.get(edge.toMemberId)}</strong>
                    <small>
                      Quan hệ #{edge.id} · Phiên bản {edge.version}
                    </small>
                  </td>
                  <td>
                    {describeRelationship(edge)}
                    {edge.episode && <small>Giai đoạn: {edge.episode}</small>}
                    {edge.assertedGenerations != null && (
                      <small>Số thế hệ được ghi nhận: {edge.assertedGenerations}</small>
                    )}
                  </td>
                  <td>
                    <span>Từ: {boundsLabel(edge.validFrom)}</span>
                    <small>Đến: {boundsLabel(edge.validUntil)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="bw-help">
          Chưa có quan hệ được chấp nhận trong phạm vi này. Không có đường nối được tự tạo.
        </p>
      )}
    </section>
  );
}

function KinshipLookup({
  identity,
  clanId,
  treeId,
  nodes,
}: {
  identity: string;
  clanId: number;
  treeId: number;
  nodes: BackendNode[];
}) {
  const [request, setRequest] = useState<KinshipOptions | null>(null);
  const [validation, setValidation] = useState('');
  const lookup = useQuery({
    queryKey: ['backend-workspace', identity, clanId, treeId, 'kinship', request],
    queryFn: async ({ signal }) => {
      const data = await repository.kinship(treeId, request!, signal);
      if (
        data.treeId !== treeId ||
        data.fromMemberId !== request!.fromMemberId ||
        data.toMemberId !== request!.toMemberId ||
        data.mode !== request!.mode ||
        (request!.asOf && data.asOf !== request!.asOf)
      )
        throw new Error('Kết quả không khớp hai hồ sơ đã chọn.');
      return data;
    },
    enabled: Boolean(request),
    retry: false,
    staleTime: 0,
  });
  const names = new Map(nodes.map((node) => [node.id, node.fullName]));
  return (
    <section className="bw-kinship">
      <div className="bw-section-heading">
        <div>
          <p className="bw-eyebrow">TRA CỨU TỪ MÁY CHỦ</p>
          <h3>Hai người có quan hệ thế nào?</h3>
        </div>
        <Search size={22} aria-hidden="true" />
      </div>
      <p className="bw-help">
        Kết quả do BE tính trong cây được cấp quyền, không dùng thuật toán hoặc danh xưng mô phỏng
        của FE. Chọn trong các hồ sơ đã tải.
      </p>
      <form
        className="bw-kinship-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const fromMemberId = Number(form.get('from')),
            toMemberId = Number(form.get('to'));
          if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
            setValidation('Chọn hai hồ sơ khác nhau để tra cứu.');
            setRequest(null);
            return;
          }
          setValidation('');
          const next = {
            fromMemberId,
            toMemberId,
            mode: form.get('mode') as KinshipOptions['mode'],
            asOf: String(form.get('asOf') ?? ''),
          };
          if (request && JSON.stringify(request) === JSON.stringify(next)) {
            void lookup.refetch();
          } else setRequest(next);
        }}
      >
        <label>
          Người thứ nhất
          <select name="from" aria-label="Người thứ nhất" required defaultValue="">
            <option value="" disabled>
              Chọn hồ sơ
            </option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName} · #{node.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Người thứ hai
          <select name="to" aria-label="Người thứ hai" required defaultValue="">
            <option value="" disabled>
              Chọn hồ sơ
            </option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName} · #{node.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Phạm vi quan hệ
          <select name="mode" aria-label="Phạm vi quan hệ" defaultValue="BLOOD">
            <option value="BLOOD">Huyết thống</option>
            <option value="FAMILY">Gia đình (gồm nuôi dưỡng, hôn phối)</option>
          </select>
        </label>
        <label>
          Tại thời điểm (tùy chọn)
          <input type="date" name="asOf" />
        </label>
        <button
          type="submit"
          className="button button-primary"
          disabled={lookup.isFetching || nodes.length < 2}
        >
          <Search size={16} aria-hidden="true" />
          Tra cứu quan hệ
        </button>
      </form>
      {validation && (
        <p className="bw-inline-error" role="alert">
          {validation}
        </p>
      )}
      {lookup.isFetching && <LoadingState label="Đang tính quan hệ trên máy chủ…" />}
      {request && lookup.isError && (
        <ErrorState
          error={lookup.error}
          scope="kết quả quan hệ này"
          retry={() => {
            void lookup.refetch();
          }}
        />
      )}
      {request && lookup.isSuccess && !lookup.isFetching && (
        <div className="bw-kinship-results" aria-live="polite">
          <div className="bw-result-heading">
            <strong>
              {names.get(request.fromMemberId) ?? `#${request.fromMemberId}`} ↔{' '}
              {names.get(request.toMemberId) ?? `#${request.toMemberId}`}
            </strong>
            <span>Trạng thái máy chủ: {lookup.data.status}</span>
          </div>
          <p className="bw-help">
            Phạm vi đã tra cứu: {request.mode === 'BLOOD' ? 'Huyết thống' : 'Gia đình'} ·{' '}
            {request.asOf ? `Tại ngày ${request.asOf}` : 'Không chỉ định thời điểm'}
          </p>
          {lookup.data.message && <p>{lookup.data.message}</p>}
          {lookup.data.limitReached && (
            <div className="bw-notice">
              Đã chạm giới hạn tìm kiếm. Không thể kết luận đây là tất cả đường quan hệ.
            </div>
          )}
          {!lookup.data.relations.length && (
            <p className="bw-help">
              Máy chủ chưa xác định được quan hệ trong phạm vi này. Điều đó không khẳng định hai
              người không có quan hệ.
            </p>
          )}
          {lookup.data.relations.map((relation, index) => (
            <article className="bw-relation-result" key={`${relation.type}:${index}`}>
              <h4>{relation.fromCallsTo || relation.fromToDescription || relation.type}</h4>
              <p>
                <strong>Chiều ngược lại:</strong>{' '}
                {relation.toCallsFrom ||
                  relation.toFromDescription ||
                  'Chưa đủ thông tin để xác định'}
              </p>
              {relation.fromToDescription && <p>{relation.fromToDescription}</p>}
              <p className="bw-help">
                Loại: {relation.type}
                {relation.basis ? ` · Cơ sở: ${relation.basis}` : ''}
                {relation.temporalState ? ` · Thời gian: ${relation.temporalState}` : ''}
              </p>
              {relation.missingFacts.length > 0 && (
                <p className="bw-notice">Còn thiếu dữ kiện: {relation.missingFacts.join(' · ')}</p>
              )}
              {relation.explanationsTruncated && (
                <p className="bw-help">Máy chủ đã rút gọn phần giải thích.</p>
              )}
            </article>
          ))}
          <p className="bw-help">
            Phiên bản đồ thị {lookup.data.graphVersion} · Bộ quy tắc{' '}
            {lookup.data.ruleSetVersion || 'Chưa cung cấp'} · Giữ cách gọi theo cấu hình gia đình
            trên máy chủ.
          </p>
        </div>
      )}
    </section>
  );
}
