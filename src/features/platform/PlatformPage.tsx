import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Building2,
  Check,
  CircleHelp,
  LayoutDashboard,
  LogOut,
  Search,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { Badge, Brand, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { platformRepository, workspaceStatusLabels, type PlatformWorkspace } from './repository';
import './platform.css';

type Action =
  | { kind: 'workspace'; workspace: PlatformWorkspace }
  | { kind: 'service'; key: 'registration' | 'restoration'; enabled: boolean; version: number };
const tabs = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'workspaces', label: 'Không gian dòng họ', icon: Building2 },
  { id: 'services', label: 'Cấu hình dịch vụ', icon: Settings2 },
  { id: 'activity', label: 'Nhật ký nền tảng', icon: Activity },
] as const;
const queryKey = ['platform', 'console'] as const;

export function PlatformPage() {
  const { session, signOut } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const active = tabs.find((tab) => tab.id === requested)?.id ?? 'overview';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [action, setAction] = useState<Action | null>(null);
  const [status, setStatus] = useState<PlatformWorkspace['status']>('active');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const client = useQueryClient();
  const state = useQuery({ queryKey, queryFn: () => platformRepository.read(), retry: false });
  const mutation = useMutation({
    mutationFn: async (input: {
      action: Action;
      status: PlatformWorkspace['status'];
      reason: string;
      confirmed: boolean;
    }) => {
      if (!input.confirmed) throw new Error('Bạn cần xác nhận phạm vi thao tác mô phỏng.');
      return input.action.kind === 'workspace'
        ? platformRepository.changeWorkspace(
            input.action.workspace.id,
            input.status,
            input.reason,
            input.action.workspace.version,
          )
        : platformRepository.updateService(
            input.action.key,
            input.action.enabled,
            input.reason,
            input.action.version,
          );
    },
    onSuccess: (data) => {
      guard.markClean();
      client.setQueryData(queryKey, data);
      setAction(null);
      setFeedback(
        'Đã lưu thay đổi và nhật ký mô phỏng trên trình duyệt. Không tác động dịch vụ hay dữ liệu gia phả thực tế.',
      );
    },
  });
  const guard = useUnsavedChanges({
    dirty:
      action !== null &&
      (reason.trim().length > 0 ||
        confirmed ||
        (action.kind === 'workspace' &&
          status !== (action.workspace.status === 'active' ? 'suspended' : 'active'))),
    pending: mutation.isPending,
    description: 'Nội dung xác nhận thay đổi nền tảng chưa được lưu.',
  });
  useEffect(() => {
    document.title = `${tabs.find((tab) => tab.id === active)!.label} · Quản trị nền tảng · VietLineage`;
  }, [active]);
  useEffect(() => {
    if (action) dialog.current?.showModal();
    else {
      dialog.current?.close();
      opener.current?.focus();
    }
  }, [action]);
  function open(next: Action) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    mutation.reset();
    setReason('');
    setConfirmed(false);
    setFeedback('');
    if (next.kind === 'workspace')
      setStatus(next.workspace.status === 'active' ? 'suspended' : 'active');
    setAction(next);
  }
  function close() {
    if (mutation.isPending) return;
    guard.confirmDiscard(() => {
      guard.markClean();
      setAction(null);
    });
  }
  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      await signOut();
      navigate('/');
    } catch {
      setLogoutError('Chưa đăng xuất được. Vui lòng thử lại.');
    } finally {
      setLoggingOut(false);
    }
  }
  const current = state.data;
  const workspaces = current?.workspaces ?? [];
  const filtered = workspaces.filter(
    (item) =>
      `${item.name} ${item.region} ${item.administrator}`
        .toLocaleLowerCase('vi')
        .includes(search.trim().toLocaleLowerCase('vi')) &&
      (statusFilter === 'all' || item.status === statusFilter),
  );
  return (
    <div className="platform-console">
      <a className="skip-link" href="#platform-main">
        Đến nội dung chính
      </a>
      <aside className="platform-sidebar">
        <Brand />
        <span className="platform-area-label">
          <ShieldCheck size={15} /> NỀN TẢNG
        </span>
        <nav aria-label="Điều hướng quản trị nền tảng">
          {tabs.map(({ id, label, icon: Icon }) => (
            <Link
              key={id}
              to={`/platform?view=${id}`}
              className={`nav-item ${active === id ? 'active' : ''}`}
              aria-current={active === id ? 'page' : undefined}
            >
              <Icon size={20} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="platform-account">
          <strong>{session?.user.fullName}</strong>
          <span>Platform Administrator</span>
          <button
            className="button button-secondary"
            onClick={() => guard.confirmDiscard(() => void logout())}
            disabled={loggingOut}
          >
            <LogOut size={17} />
            {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
          {logoutError && (
            <p role="alert" className="field-error">
              {logoutError}
            </p>
          )}
        </div>
      </aside>
      <main id="platform-main" className="platform-main">
        <div className="platform-topline">
          <span>
            <ShieldCheck size={17} /> Không gian quản trị hệ thống
          </span>
          <Badge tone="gold">Dữ liệu mô phỏng</Badge>
        </div>
        <PageHeading
          eyebrow="VẬN HÀNH VIETLINEAGE"
          title={
            active === 'overview'
              ? 'Quản trị nền tảng'
              : tabs.find((tab) => tab.id === active)!.label
          }
          description="Quản lý trạng thái dịch vụ và không gian dòng họ. Quyền này không bao gồm xem hay sửa gia phả riêng tư."
          actions={
            <button
              className="button button-secondary"
              disabled={state.isFetching}
              onClick={() => void state.refetch()}
            >
              <Activity size={16} />
              Tải lại dữ liệu
            </button>
          }
        />
        <div className="platform-tabs" role="tablist" aria-label="Khu vực quản trị nền tảng">
          {tabs.map(({ id, label }, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`platform-demo-tab-${id}`}
              aria-selected={active === id}
              aria-controls={`platform-demo-panel-${id}`}
              tabIndex={active === id ? 0 : -1}
              onClick={() => setParams({ view: id })}
              onKeyDown={(event) => {
                const next = nextTabIndex(event.key, index, tabs.length);
                if (next === null) return;
                event.preventDefault();
                const target = tabs[next]!;
                setParams({ view: target.id });
                document.getElementById(`platform-demo-tab-${target.id}`)?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <section
          role="tabpanel"
          id={`platform-demo-panel-${active}`}
          aria-labelledby={`platform-demo-tab-${active}`}
          tabIndex={0}
        >
          <div className="platform-disclosure">
            <CircleHelp size={20} />
            <p>
              Đây là luồng FE dùng dữ liệu hư cấu. Các thao tác chỉ lưu trên trình duyệt; không tạm
              ngưng website thật, không bật AI và không thay đổi quyền tài khoản.
            </p>
          </div>
          {feedback && (
            <p className="platform-feedback" role="status">
              <Check size={18} />
              {feedback}
            </p>
          )}
          {state.isPending ? (
            <PageLoading embedded />
          ) : state.error ? (
            <EmptyState
              title="Chưa tải được dữ liệu quản trị"
              description={state.error.message}
              action={
                <button className="button button-primary" onClick={() => void state.refetch()}>
                  Thử lại
                </button>
              }
            />
          ) : (
            current && (
              <>
                {active === 'overview' && (
                  <>
                    <section className="platform-metrics" aria-label="Tổng quan không gian dòng họ">
                      {(['active', 'pending', 'suspended'] as const).map((value) => (
                        <article className="card" key={value}>
                          <span>{workspaceStatusLabels[value]}</span>
                          <strong>
                            {workspaces.filter((item) => item.status === value).length}
                          </strong>
                          <button
                            className="text-link"
                            onClick={() => {
                              setStatusFilter(value);
                              setParams({ view: 'workspaces' });
                            }}
                          >
                            Xem danh sách <ArrowRight size={15} />
                          </button>
                        </article>
                      ))}
                    </section>
                    <section className="card platform-boundary">
                      <div>
                        <p className="eyebrow">RANH GIỚI QUẢN TRỊ</p>
                        <h2>Mỗi dòng họ giữ quyền quản trị dữ liệu của mình</h2>
                        <p>
                          Platform Administrator vận hành nền tảng. Clan Administrator duyệt hồ sơ
                          và quản lý dòng họ. Không có nút truy cập cây hoặc mượn danh tính thành
                          viên trong khu vực này.
                        </p>
                      </div>
                      <ShieldCheck size={74} strokeWidth={1.2} />
                    </section>
                    <section className="card platform-panel">
                      <div className="card-header">
                        <h2>Hoạt động gần đây</h2>
                        <Link className="text-link" to="/platform?view=activity">
                          Xem nhật ký <ArrowRight size={15} />
                        </Link>
                      </div>
                      {current.activity.length ? (
                        <p>
                          {current.activity[0].actorName} · {current.activity[0].target} ·{' '}
                          {current.activity[0].action}
                        </p>
                      ) : (
                        <p className="muted">
                          Chưa có thay đổi. Thao tác xác nhận đầu tiên sẽ xuất hiện tại đây.
                        </p>
                      )}
                    </section>
                  </>
                )}
                {active === 'workspaces' && (
                  <section className="card platform-panel">
                    <div className="platform-filters">
                      <label className="field">
                        <span>
                          <Search size={16} /> Tìm không gian dòng họ
                        </span>
                        <input
                          className="input"
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                          placeholder="Tên, địa phương hoặc quản trị viên"
                        />
                      </label>
                      <label className="field">
                        <span>Trạng thái không gian</span>
                        <select
                          className="input"
                          value={statusFilter}
                          onChange={(event) => setStatusFilter(event.target.value)}
                        >
                          <option value="all">Tất cả trạng thái</option>
                          {Object.entries(workspaceStatusLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {filtered.length ? (
                      <div className="platform-table-scroll">
                        <table className="platform-table">
                          <thead>
                            <tr>
                              <th>Dòng họ</th>
                              <th>Quản trị dòng họ</th>
                              <th>Ngày tạo</th>
                              <th>Trạng thái</th>
                              <th>Thao tác</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filtered.map((item) => (
                              <tr key={item.id}>
                                <td>
                                  <strong>{item.name}</strong>
                                  <small>{item.region}</small>
                                </td>
                                <td>{item.administrator}</td>
                                <td>{item.createdAt.split('-').reverse().join('/')}</td>
                                <td>
                                  <Badge
                                    tone={
                                      item.status === 'active'
                                        ? 'green'
                                        : item.status === 'pending'
                                          ? 'gold'
                                          : 'neutral'
                                    }
                                  >
                                    {workspaceStatusLabels[item.status]}
                                  </Badge>
                                </td>
                                <td>
                                  <button
                                    className="button button-secondary"
                                    onClick={() => open({ kind: 'workspace', workspace: item })}
                                  >
                                    Đổi trạng thái
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <EmptyState
                        title="Không tìm thấy dòng họ"
                        description="Thử tên khác hoặc đặt lại bộ lọc."
                        action={
                          <button
                            className="button button-secondary"
                            onClick={() => {
                              setSearch('');
                              setStatusFilter('all');
                            }}
                          >
                            Đặt lại bộ lọc
                          </button>
                        }
                      />
                    )}
                  </section>
                )}
                {active === 'services' && (
                  <section className="card platform-panel">
                    <h2>Cấu hình vận hành thử</h2>
                    <p className="muted">
                      Các cờ này chỉ kiểm thử giao diện cấu hình. Chúng chưa điều khiển đăng ký, AI
                      hay quyền sử dụng ở các module khác.
                    </p>
                    {(['registration', 'restoration'] as const).map((key) => (
                      <div className="platform-service" key={key}>
                        <div>
                          <h3>
                            {key === 'registration'
                              ? 'Tiếp nhận tài khoản mới'
                              : 'Dịch vụ phục hồi ảnh AI'}
                          </h3>
                          <p>
                            {key === 'registration'
                              ? 'Cờ tiếp nhận đăng ký trong mô hình vận hành.'
                              : 'Bật cờ không tạo kết nối hay kết quả AI thật.'}
                          </p>
                        </div>
                        <Badge tone={current.services[key] ? 'green' : 'neutral'}>
                          {current.services[key] ? 'Cờ đang bật' : 'Cờ đang tắt'}
                        </Badge>
                        <button
                          className="button button-secondary"
                          onClick={() =>
                            open({
                              kind: 'service',
                              key,
                              enabled: !current.services[key],
                              version: current.serviceVersion,
                            })
                          }
                        >
                          {current.services[key] ? 'Tắt cờ mô phỏng' : 'Bật cờ mô phỏng'}
                        </button>
                      </div>
                    ))}
                  </section>
                )}
                {active === 'activity' && (
                  <section className="card platform-panel">
                    <h2>Lịch sử thao tác</h2>
                    <p className="muted">
                      Nhật ký cục bộ lưu cùng thay đổi, không phải audit log bất biến trên máy chủ.
                    </p>
                    {current.activity.length ? (
                      <ol className="platform-history">
                        {current.activity.map((item) => (
                          <li key={item.id}>
                            <span className="platform-history-dot" />
                            <div>
                              <strong>{item.target}</strong>
                              <p>{item.action}</p>
                              <p>{item.reason}</p>
                              <small>
                                {item.actorName} · {new Date(item.at).toLocaleString('vi-VN')}
                              </small>
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <EmptyState
                        title="Chưa có hoạt động"
                        description="Sau khi bạn xác nhận thay đổi mô phỏng, danh tính, lý do và thời gian sẽ được lưu tại đây."
                      />
                    )}
                  </section>
                )}
              </>
            )
          )}
        </section>
      </main>
      <dialog
        ref={dialog}
        className="platform-dialog"
        aria-labelledby="platform-action-title"
        onKeyDown={cycleDialogFocus}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) close();
        }}
      >
        {action && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!mutation.isPending) mutation.mutate({ action, status, reason, confirmed });
            }}
          >
            <div className="card-header">
              <h2 id="platform-action-title">Xác nhận thay đổi mô phỏng</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Đóng xác nhận"
                disabled={mutation.isPending}
                onClick={close}
              >
                <X size={20} />
              </button>
            </div>
            <p>
              {action.kind === 'workspace'
                ? action.workspace.name
                : action.key === 'registration'
                  ? 'Tiếp nhận tài khoản mới'
                  : 'Dịch vụ phục hồi ảnh AI'}
            </p>
            <fieldset disabled={mutation.isPending} className="platform-form-fields">
              {action.kind === 'workspace' && (
                <label className="field">
                  <span>Trạng thái mới</span>
                  <select
                    className="input"
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as PlatformWorkspace['status'])
                    }
                  >
                    {Object.entries(workspaceStatusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span>Lý do thay đổi</span>
                <textarea
                  className="input"
                  rows={3}
                  value={reason}
                  minLength={10}
                  maxLength={500}
                  required
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <label className="platform-consent">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                Tôi hiểu đây chỉ là thay đổi mô phỏng, không tác động dịch vụ hay gia phả thực tế.
              </label>
            </fieldset>
            {mutation.error && (
              <p className="field-error" role="alert">
                {mutation.error.message}
              </p>
            )}
            <div className="inline-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={mutation.isPending}
                onClick={close}
              >
                Hủy bỏ
              </button>
              <button className="button button-primary" disabled={mutation.isPending || !confirmed}>
                {mutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi mô phỏng'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
