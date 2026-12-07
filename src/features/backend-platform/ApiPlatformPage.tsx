import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, ShieldCheck } from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { NativeNotice, NativePager, useNativeCommand } from '@/features/backend-common';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import {
  label,
  membershipLabels,
  orderLabels,
  paymentLabels,
  reportLabels,
  roleLabels,
  statusLabels,
  statusReasons,
  userStatuses,
  vnd,
  wallDateTime,
  type AdminPlan,
  type EditablePlan,
  type AdminUser,
  type PlatformDailyPoint,
  type StatusReason,
  type UserStatus,
} from './model';
import { platformRepository as repository } from './repository';
import {
  usePlatformAdmin,
  usePlatformAudit,
  usePlatformClan,
  usePlatformClans,
  usePlatformOrders,
  usePlatformPayments,
  usePlatformPlans,
  usePlatformSettings,
  usePlatformStats,
  usePlatformUser,
  usePlatformUsers,
  useRefreshPlatform,
  useShowPlatformUser,
} from './queries';
import { Table } from './ui';
import {
  ClanPlanFacts,
  HistoryDialog,
  PlanEditor,
  RestorationAdmin,
  SettingsEditor,
} from './SubscriptionAdmin';
import './platform.css';
import { ApiPlatformLayout } from './ApiPlatformLayout';
import { platformSections as tabs } from './platform-navigation';
import { WebsiteThemeAdmin } from './WebsiteThemeAdmin';
type Tab = (typeof tabs)[number]['key'];

/**
 * Quản trị hệ thống: for accounts the server confirms as platform administrators (`/admin/me`).
 * Nothing here is guessed from a role name, and nothing about clan content is shown.
 */
export function ApiPlatformPage() {
  const admin = usePlatformAdmin();
  return (
    <ApiPlatformLayout>
      <div className="api-platform-page">
        <PageHeading
          eyebrow="VIETLINEAGE"
          title="Quản trị hệ thống"
          description="Quản lý tài khoản, dòng họ, gói dịch vụ, theme website và nhật ký toàn hệ thống."
        />
        {admin.isPending ? (
          <WorkspaceSkeleton rows={4} label="Đang kiểm tra quyền quản trị…" />
        ) : admin.isError ? (
          <WorkspaceProblem
            error={admin.error}
            scope="quyền quản trị hệ thống"
            retry={() => void admin.refetch()}
          />
        ) : admin.data === null ? (
          <EmptyState
            title="Bạn chưa có quyền quản trị hệ thống"
            description="Trang này dành cho người vận hành VietLineage. Quyền được cấp riêng cho từng tài khoản, không theo chức danh trong dòng họ."
          />
        ) : (
          <Console me={admin.data} />
        )}
      </div>
    </ApiPlatformLayout>
  );
}

function Console({ me }: { me: number }) {
  const [params, setParams] = useSearchParams();
  const tab: Tab = tabs.find((item) => item.key === params.get('tab'))?.key ?? 'overview';
  const show = (next: Tab) =>
    setParams(next === 'overview' ? {} : { tab: next }, { replace: true });
  return (
    <>
      <div className="api-platform-tabs" role="tablist" aria-label="Khu vực quản trị">
        {tabs.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`platform-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls={`platform-panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            onClick={() => show(item.key)}
            onKeyDown={(event) => {
              const next = nextTabIndex(event.key, index, tabs.length);
              if (next === null) return;
              event.preventDefault();
              show(tabs[next]!.key);
              document.getElementById(`platform-tab-${tabs[next]!.key}`)?.focus();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <section
        key={tab}
        className="api-platform-panel"
        id={`platform-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`platform-tab-${tab}`}
      >
        {tab === 'overview' ? (
          <Overview />
        ) : tab === 'users' ? (
          <Users me={me} />
        ) : tab === 'clans' ? (
          <Clans />
        ) : tab === 'subscription' ? (
          <Subscription />
        ) : tab === 'payments' ? (
          <Payments />
        ) : tab === 'restoration' ? (
          <RestorationAdmin />
        ) : tab === 'themes' ? (
          <WebsiteThemeAdmin />
        ) : (
          <Audit />
        )}
      </section>
    </>
  );
}

function Breakdown({
  values,
  labels,
}: {
  values: Record<string, number>;
  labels: Record<string, string>;
}) {
  const entries = Object.entries(values).filter(([, value]) => value > 0);
  if (!entries.length) return <p className="api-platform-empty">Chưa có</p>;
  return (
    <ul className="api-platform-breakdown">
      {entries.map(([key, value]) => (
        <li key={key}>
          <span>{label(labels, key)}</span>
          <strong>{value}</strong>
        </li>
      ))}
    </ul>
  );
}

function Overview() {
  const stats = usePlatformStats();
  if (stats.isPending)
    return <WorkspaceSkeleton variant="cards" rows={4} label="Đang tải tổng quan…" />;
  if (stats.isError)
    return (
      <WorkspaceProblem
        error={stats.error}
        scope="tổng quan hệ thống"
        retry={() => void stats.refetch()}
      />
    );
  const { users, content, subscription, reports, revenue, restorations, dailyStats } = stats.data;
  return (
    <>
      <div className="api-platform-cards">
        <article className="api-platform-card">
          <h2>Doanh thu</h2>
          <p className="api-platform-number">{vnd(revenue?.totalRevenueVnd ?? 0)}</p>
          <ul className="api-platform-breakdown">
            <li>
              <span>Hôm nay</span>
              <strong>{vnd(revenue?.todayRevenueVnd ?? 0)}</strong>
            </li>
            <li>
              <span>Tháng này</span>
              <strong>{vnd(revenue?.monthRevenueVnd ?? 0)}</strong>
            </li>
            <li>
              <span>Đơn đã thanh toán</span>
              <strong>{revenue?.paidOrders ?? 0}</strong>
            </li>
            <li>
              <span>Kỳ đang hiệu lực</span>
              <strong>{subscription.activePeriods}</strong>
            </li>
          </ul>
        </article>
        <article className="api-platform-card">
          <h2>Tài khoản</h2>
          <p className="api-platform-number">{users.total}</p>
          <ul className="api-platform-breakdown">
            <li>
              <span>Đang hoạt động</span>
              <strong>{users.active}</strong>
            </li>
            <li>
              <span>Tạm ngừng</span>
              <strong>{users.inactive}</strong>
            </li>
            <li>
              <span>Chờ kích hoạt</span>
              <strong>{users.pending}</strong>
            </li>
            <li>
              <span>Đã khóa</span>
              <strong>{users.banned}</strong>
            </li>
            <li>
              <span>Quản trị hệ thống</span>
              <strong>{users.platformAdmins}</strong>
            </li>
          </ul>
        </article>
        <article className="api-platform-card">
          <h2>Nội dung</h2>
          <p className="api-platform-number">{content.clans}</p>
          <ul className="api-platform-breakdown">
            <li>
              <span>Dòng họ</span>
              <strong>{content.clans}</strong>
            </li>
            <li>
              <span>Cây gia phả</span>
              <strong>{content.familyTrees}</strong>
            </li>
            <li>
              <span>Hồ sơ thành viên</span>
              <strong>{content.members}</strong>
            </li>
            <li>
              <span>Sự kiện</span>
              <strong>{content.events}</strong>
            </li>
          </ul>
        </article>
        <article className="api-platform-card">
          <h2>Gói dịch vụ</h2>
          <p className="api-platform-number">{subscription.total}</p>
          <p className="api-platform-sub">
            đơn mua · {subscription.activePeriods} kỳ đang hiệu lực
          </p>
          <Breakdown values={subscription.ordersByState} labels={orderLabels} />
        </article>
        <article className="api-platform-card">
          <h2>Phản ánh</h2>
          <p className="api-platform-number">{reports.total}</p>
          <Breakdown values={reports.byStatus} labels={reportLabels} />
        </article>
        <article className="api-platform-card">
          <h2>Phục hồi ảnh AI</h2>
          <p className="api-platform-number">{restorations?.total ?? 0}</p>
          <ul className="api-platform-breakdown">
            <li>
              <span>Hoàn tất</span>
              <strong>{restorations?.done ?? 0}</strong>
            </li>
            <li>
              <span>Không thành công</span>
              <strong>{restorations?.failed ?? 0}</strong>
            </li>
          </ul>
        </article>
      </div>
      {dailyStats && dailyStats.length > 0 && <DailyCharts points={dailyStats} />}
      {stats.data.evaluatedAt && (
        <p className="api-platform-note">Số liệu lúc {wallDateTime(stats.data.evaluatedAt)}.</p>
      )}
    </>
  );
}

function DailyCharts({ points }: { points: PlatformDailyPoint[] }) {
  const shortDate = (iso: string) => {
    const [, m, d] = iso.split('-');
    return d && m ? `${d}/${m}` : iso;
  };
  return (
    <div className="api-platform-charts">
      <BarChartCard
        title="Doanh thu theo ngày (VNĐ)"
        subtitle="Tổng doanh thu ghi nhận từ các đơn đã thanh toán"
        points={points}
        valueOf={(p) => p.dailyRevenueVnd}
        formatValue={(v) => vnd(v)}
        labelOf={(p) => shortDate(p.date)}
        tone="gold"
      />
      <BarChartCard
        title="Tăng trưởng tài khoản mới"
        subtitle="Số tài khoản đăng ký mới mỗi ngày"
        points={points}
        valueOf={(p) => p.newUsers}
        secondaryOf={(p) => p.newClans}
        secondaryLabel="Dòng họ mới"
        primaryLabel="Tài khoản mới"
        formatValue={(v) => `${v}`}
        labelOf={(p) => shortDate(p.date)}
        tone="emerald"
      />
      <BarChartCard
        title="Yêu cầu phục hồi ảnh AI"
        subtitle="Số lượt gửi phục hồi ảnh mỗi ngày"
        points={points}
        valueOf={(p) => p.dailyRestorations}
        formatValue={(v) => `${v} lượt`}
        labelOf={(p) => shortDate(p.date)}
        tone="ink"
      />
    </div>
  );
}

function BarChartCard({
  title,
  subtitle,
  points,
  valueOf,
  secondaryOf,
  primaryLabel,
  secondaryLabel,
  formatValue,
  labelOf,
  tone,
}: {
  title: string;
  subtitle: string;
  points: PlatformDailyPoint[];
  valueOf: (point: PlatformDailyPoint) => number;
  secondaryOf?: (point: PlatformDailyPoint) => number;
  primaryLabel?: string;
  secondaryLabel?: string;
  formatValue: (value: number) => string;
  labelOf: (point: PlatformDailyPoint) => string;
  tone: 'gold' | 'emerald' | 'ink';
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const max = Math.max(
    1,
    ...points.map((p) => Math.max(valueOf(p), secondaryOf ? secondaryOf(p) : 0)),
  );
  const width = 480;
  const height = 185;
  const padLeft = 54;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 26;
  const chartH = height - padTop - padBottom;
  const slot = (width - padLeft - padRight) / Math.max(1, points.length);
  const barW = secondaryOf ? Math.max(5, Math.min(13, slot * 0.34)) : Math.max(8, Math.min(22, slot * 0.56));
  const labelStep = points.length > 8 ? 2 : 1;
  const activePoint = activeIndex !== null ? points[activeIndex] : undefined;
  const compactAxis = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return `${val}`;
  };

  return (
    <article className="api-platform-chart-card">
      <div className="api-platform-chart-head">
        <div>
          <h3>{title}</h3>
          <p>
            {activePoint
              ? `${labelOf(activePoint)}: ${formatValue(valueOf(activePoint))}${
                  secondaryOf ? ` · ${secondaryLabel}: ${secondaryOf(activePoint)}` : ''
                }`
              : subtitle}
          </p>
        </div>
        {secondaryOf && (
          <div className="api-platform-chart-legend">
            <span data-tone={tone}>{primaryLabel}</span>
            <span data-tone="secondary">{secondaryLabel}</span>
          </div>
        )}
      </div>
      <svg
        className="api-platform-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        onMouseLeave={() => setActiveIndex(null)}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + chartH * (1 - ratio);
          const tickVal = Math.round(max * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className={ratio === 0 ? 'chart-axis' : 'chart-grid'}
              />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" className="chart-label">
                {compactAxis(tickVal)}
              </text>
            </g>
          );
        })}
        {points.map((point, index) => {
          const val = valueOf(point);
          const sec = secondaryOf ? secondaryOf(point) : 0;
          const h1 = val > 0 ? Math.max(4, (val / max) * chartH) : 2;
          const xCenter = padLeft + index * slot + slot / 2;
          const x1 = secondaryOf ? xCenter - barW - 1 : xCenter - barW / 2;
          const y1 = padTop + chartH - h1;
          return (
            <g
              key={point.date}
              onMouseEnter={() => setActiveIndex(index)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={padLeft + index * slot}
                y={padTop}
                width={slot}
                height={chartH}
                fill="transparent"
              />
              <rect
                x={x1}
                y={y1}
                width={barW}
                height={h1}
                rx={3}
                className={`chart-bar chart-bar-${tone}`}
                opacity={activeIndex !== null && activeIndex !== index ? 0.55 : 1}
              >
                <title>{`${labelOf(point)}: ${formatValue(val)}`}</title>
              </rect>
              {val > 0 && !secondaryOf && (
                <text x={xCenter} y={y1 - 5} textAnchor="middle" className="chart-value">
                  {compactAxis(val)}
                </text>
              )}
              {secondaryOf && (
                <rect
                  x={xCenter + 1}
                  y={padTop + chartH - (sec > 0 ? Math.max(4, (sec / max) * chartH) : 2)}
                  width={barW}
                  height={sec > 0 ? Math.max(4, (sec / max) * chartH) : 2}
                  rx={3}
                  className="chart-bar chart-bar-secondary"
                  opacity={activeIndex !== null && activeIndex !== index ? 0.55 : 1}
                >
                  <title>{`${labelOf(point)} (${secondaryLabel}): ${sec}`}</title>
                </rect>
              )}
              {index % labelStep === 0 && (
                <text x={xCenter} y={height - 6} textAnchor="middle" className="chart-label">
                  {labelOf(point)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </article>
  );
}

/** A search box whose value reaches the server once typing settles. */
function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

function Users({ me }: { me: number }) {
  const [page, setPage] = useState(0);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [role, setRole] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const searchId = useId();
  const word = useSettled(email);
  const users = usePlatformUsers(page, {
    email: word || undefined,
    status: status || undefined,
    role: role || undefined,
  });
  useEffect(() => setPage(0), [word, status, role]);
  return (
    <>
      <div className="api-platform-filters">
        <label className="api-platform-search" htmlFor={searchId}>
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Tìm theo email</span>
          <input
            id={searchId}
            className="input"
            type="search"
            value={email}
            maxLength={255}
            placeholder="Tìm theo email…"
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field">
          Trạng thái
          <select
            className="select"
            value={status}
            onChange={(event) => setStatus(event.target.value as UserStatus | '')}
          >
            <option value="">Tất cả</option>
            {userStatuses.map((item) => (
              <option key={item} value={item}>
                {statusLabels[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Quyền hệ thống
          <select className="select" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">Tất cả</option>
            <option value="USER">{roleLabels.USER}</option>
            <option value="PLATFORM_ADMIN">{roleLabels.PLATFORM_ADMIN}</option>
          </select>
        </label>
      </div>
      {users.isPending ? (
        <WorkspaceSkeleton rows={5} label="Đang tải tài khoản…" />
      ) : users.isError ? (
        <WorkspaceProblem
          error={users.error}
          scope="danh sách tài khoản"
          retry={() => void users.refetch()}
        />
      ) : users.data.content.length === 0 ? (
        <EmptyState title="Không có tài khoản nào khớp" description="Thử bỏ bớt điều kiện lọc." />
      ) : (
        <>
          <p className="api-platform-note">{users.data.totalElements} tài khoản</p>
          <Table
            caption="Tài khoản"
            head={['Tài khoản', 'Trạng thái', 'Quyền hệ thống', 'Email', 'Ngày tạo', '']}
          >
            {users.data.content.map((user) => (
              <tr key={user.id}>
                <td>
                  <strong>{user.fullName || 'Chưa có tên'}</strong>
                  <small>{user.email}</small>
                </td>
                <td>
                  <span className={`api-platform-badge is-${user.status.toLowerCase()}`}>
                    {label(statusLabels, user.status)}
                  </span>
                </td>
                <td>{label(roleLabels, user.platformRole)}</td>
                <td>{user.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}</td>
                <td>{wallDateTime(user.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-label={`Xem ${user.fullName || user.email}`}
                    onClick={() => setOpen(user.id)}
                  >
                    Xem
                  </button>
                </td>
              </tr>
            ))}
          </Table>
          {users.data.totalPages > 1 && (
            <NativePager
              page={page}
              last={users.data.last}
              busy={users.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      {open !== null && <UserDialog userId={open} me={me} onClose={() => setOpen(null)} />}
    </>
  );
}

function UserDialog({ userId, me, onClose }: { userId: number; me: number; onClose: () => void }) {
  const user = usePlatformUser(userId);
  const refresh = useRefreshPlatform();
  const showUser = useShowPlatformUser();
  const command = useNativeCommand();
  const [reason, setReason] = useState<StatusReason | ''>('');
  const [next, setNext] = useState<UserStatus | null>(null);
  const [done, setDone] = useState('');
  const self = userId === me;
  const apply = (account: AdminUser, status: UserStatus) =>
    command.run(
      () => repository.changeStatus(account.id, status, reason as StatusReason),
      (changed) => {
        showUser(changed);
        setNext(null);
        setDone(`Đã chuyển tài khoản sang “${statusLabels[status]}”.`);
        void refresh();
      },
    );
  return (
    <PanelDialog
      eyebrow="TÀI KHOẢN"
      title={user.data?.fullName || user.data?.email || 'Tài khoản'}
      busy={command.pending}
      onClose={onClose}
    >
      {user.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang tải tài khoản…" />
      ) : user.isError ? (
        <WorkspaceProblem
          error={user.error}
          scope="tài khoản này"
          compact
          retry={() => void user.refetch()}
        />
      ) : (
        <div className="api-platform-detail">
          <dl className="api-platform-facts">
            <div>
              <dt>Email</dt>
              <dd>{user.data.email}</dd>
            </div>
            <div>
              <dt>Trạng thái</dt>
              <dd>{label(statusLabels, user.data.status)}</dd>
            </div>
            <div>
              <dt>Quyền hệ thống</dt>
              <dd>{label(roleLabels, user.data.platformRole)}</dd>
            </div>
            <div>
              <dt>Xác minh email</dt>
              <dd>{user.data.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}</dd>
            </div>
            <div>
              <dt>Dòng họ làm chủ</dt>
              <dd>{user.data.counts?.ownedClans ?? 0}</dd>
            </div>
            <div>
              <dt>Đang tham gia</dt>
              <dd>{user.data.counts?.activeMemberships ?? 0} dòng họ</dd>
            </div>
            <div>
              <dt>Đơn mua gói</dt>
              <dd>{user.data.counts?.orders ?? 0}</dd>
            </div>
            <div>
              <dt>Tạo lúc</dt>
              <dd>{wallDateTime(user.data.createdAt)}</dd>
            </div>
          </dl>
          {done && <NativeNotice success>{done}</NativeNotice>}
          {self ? (
            <p className="api-platform-note">Bạn không tự đổi trạng thái tài khoản của mình.</p>
          ) : (
            <div className="api-platform-actions">
              <label className="field">
                Lý do ghi vào nhật ký
                <select
                  className="select"
                  value={reason}
                  disabled={command.pending}
                  onChange={(event) => setReason(event.target.value as StatusReason)}
                >
                  <option value="">Chọn lý do…</option>
                  {statusReasons.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="inline-actions">
                {user.data.status !== 'BANNED' && (
                  <button
                    type="button"
                    className="button button-danger"
                    disabled={!reason || command.pending}
                    onClick={() => setNext('BANNED')}
                  >
                    Khóa tài khoản
                  </button>
                )}
                {user.data.status !== 'ACTIVE' && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={!reason || command.pending}
                    onClick={() => setNext('ACTIVE')}
                  >
                    Mở lại tài khoản
                  </button>
                )}
              </div>
            </div>
          )}
          <ConfirmDialog
            open={next !== null}
            title={next === 'BANNED' ? 'Khóa tài khoản này?' : 'Mở lại tài khoản này?'}
            confirmLabel={next === 'BANNED' ? 'Khóa tài khoản' : 'Mở lại'}
            cancelLabel="Để sau"
            danger={next === 'BANNED'}
            pending={command.pending}
            error={command.error}
            onClose={() => {
              setNext(null);
              command.clear();
            }}
            onConfirm={() => next && void apply(user.data, next)}
          >
            <p>
              {next === 'BANNED'
                ? `${user.data.email} sẽ không dùng được VietLineage từ lần thao tác tiếp theo. Dữ liệu dòng họ của tài khoản vẫn được giữ.`
                : `${user.data.email} sẽ dùng lại được VietLineage.`}{' '}
              Lý do: {statusReasons.find((item) => item.code === reason)?.label ?? 'chưa chọn'}.
            </p>
          </ConfirmDialog>
        </div>
      )}
    </PanelDialog>
  );
}

function Clans() {
  const [page, setPage] = useState(0);
  const [name, setName] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const searchId = useId();
  const word = useSettled(name);
  const clans = usePlatformClans(page, word);
  useEffect(() => setPage(0), [word]);
  return (
    <>
      <div className="api-platform-filters">
        <label className="api-platform-search" htmlFor={searchId}>
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Tìm dòng họ theo tên</span>
          <input
            id={searchId}
            className="input"
            type="search"
            value={name}
            maxLength={255}
            placeholder="Tìm dòng họ theo tên…"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </div>
      {clans.isPending ? (
        <WorkspaceSkeleton rows={5} label="Đang tải dòng họ…" />
      ) : clans.isError ? (
        <WorkspaceProblem
          error={clans.error}
          scope="danh sách dòng họ"
          retry={() => void clans.refetch()}
        />
      ) : clans.data.content.length === 0 ? (
        <EmptyState title="Không có dòng họ nào khớp" />
      ) : (
        <>
          <p className="api-platform-note">{clans.data.totalElements} dòng họ</p>
          <Table
            caption="Dòng họ"
            head={['Dòng họ', 'Chủ dòng họ', 'Thành viên đang tham gia', 'Ngày tạo', '']}
          >
            {clans.data.content.map((clan) => (
              <tr key={clan.id}>
                <td>
                  <strong>{clan.name}</strong>
                  {clan.code && <small>Mã {clan.code}</small>}
                </td>
                <td>{clan.ownerId ? `Tài khoản số ${clan.ownerId}` : 'Chưa rõ'}</td>
                <td>{clan.activeMembers ?? 0}</td>
                <td>{wallDateTime(clan.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-label={`Xem ${clan.name}`}
                    onClick={() => setOpen(clan.id)}
                  >
                    Xem
                  </button>
                </td>
              </tr>
            ))}
          </Table>
          {clans.data.totalPages > 1 && (
            <NativePager
              page={page}
              last={clans.data.last}
              busy={clans.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      {open !== null && <ClanDialog clanId={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ClanDialog({ clanId, onClose }: { clanId: number; onClose: () => void }) {
  const clan = usePlatformClan(clanId);
  return (
    <PanelDialog eyebrow="DÒNG HỌ" title={clan.data?.name ?? 'Dòng họ'} onClose={onClose}>
      {clan.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang tải dòng họ…" />
      ) : clan.isError ? (
        <WorkspaceProblem
          error={clan.error}
          scope="dòng họ này"
          compact
          retry={() => void clan.refetch()}
        />
      ) : (
        <div className="api-platform-detail">
          {clan.data.description && <p className="api-platform-note">{clan.data.description}</p>}
          <dl className="api-platform-facts">
            <div>
              <dt>Mã dòng họ</dt>
              <dd>{clan.data.code || 'Chưa có'}</dd>
            </div>
            <div>
              <dt>Chủ dòng họ</dt>
              <dd>{clan.data.ownerId ? `Tài khoản số ${clan.data.ownerId}` : 'Chưa rõ'}</dd>
            </div>
            <div>
              <dt>Cây gia phả</dt>
              <dd>{clan.data.treeCount}</dd>
            </div>
            <div>
              <dt>Tạo lúc</dt>
              <dd>{wallDateTime(clan.data.createdAt)}</dd>
            </div>
          </dl>
          <ClanPlanFacts clanId={clanId} />
          <h3>Thành viên theo trạng thái</h3>
          <Breakdown values={clan.data.memberCounts} labels={membershipLabels} />
          <p className="api-platform-note">
            Trang quản trị không mở cây gia phả hay hồ sơ của dòng họ.
          </p>
        </div>
      )}
    </PanelDialog>
  );
}

function Subscription() {
  const settings = usePlatformSettings();
  const [planPage, setPlanPage] = useState(0);
  const plans = usePlatformPlans(planPage);
  const terms = settings.data?.terms;
  const onOff = (value: boolean) => (value ? 'Đang bật' : 'Đang tắt');
  const [dialog, setDialog] = useState<'settings' | 'settings-history' | null>(null);
  const [planEdit, setPlanEdit] = useState<EditablePlan | 'new' | null>(null);
  const [planHistory, setPlanHistory] = useState<AdminPlan | null>(null);
  const [notice, setNotice] = useState('');
  const done = (text: string) => {
    setDialog(null);
    setPlanEdit(null);
    setPlanHistory(null);
    setNotice(text);
  };
  return (
    <div className="api-platform-stack">
      {notice && <NativeNotice success>{notice}</NativeNotice>}
      <section className="api-platform-block">
        <div className="api-platform-block-head">
          <h2>Cấu hình gói dịch vụ</h2>
          {settings.data && (
            <span className="inline-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setDialog('settings-history')}
              >
                Lịch sử thay đổi
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  setNotice('');
                  setDialog('settings');
                }}
              >
                Sửa cấu hình
              </button>
            </span>
          )}
        </div>
        {settings.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải cấu hình…" />
        ) : settings.isError ? (
          <WorkspaceProblem
            error={settings.error}
            scope="cấu hình gói dịch vụ"
            compact
            retry={() => void settings.refetch()}
          />
        ) : (
          terms && (
            <dl className="api-platform-facts is-grid">
              <div>
                <dt>Gói miễn phí: số cây</dt>
                <dd>{terms.freeMaxTrees}</dd>
              </div>
              <div>
                <dt>Gói miễn phí: số hồ sơ</dt>
                <dd>{terms.freeMaxMembers}</dd>
              </div>
              <div>
                <dt>Nhận đơn mới</dt>
                <dd>{onOff(terms.newOrdersEnabled)}</dd>
              </div>
              <div>
                <dt>Gia hạn cùng gói</dt>
                <dd>{onOff(terms.renewalsEnabled)}</dd>
              </div>
              <div>
                <dt>Thời hạn chờ thanh toán</dt>
                <dd>{terms.checkoutTtlMinutes} phút</dd>
              </div>
              <div>
                <dt>Nhận yêu cầu phục hồi ảnh</dt>
                <dd>{onOff(terms.retroRequestsEnabled)}</dd>
              </div>
            </dl>
          )
        )}
      </section>
      <section className="api-platform-block">
        <div className="api-platform-block-head">
          <h2>Các gói</h2>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setNotice('');
              setPlanEdit('new');
            }}
          >
            Tạo gói
          </button>
        </div>
        {plans.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải các gói…" />
        ) : plans.isError ? (
          <WorkspaceProblem
            error={plans.error}
            scope="các gói"
            compact
            retry={() => void plans.refetch()}
          />
        ) : plans.data.content.length === 0 ? (
          <p className="api-platform-note">Chưa có gói trả phí nào.</p>
        ) : (
          <>
            <Table
              caption="Các gói"
              head={['Gói', 'Giá', 'Thời hạn', 'Quyền lợi', 'Bán', 'Thao tác']}
            >
              {plans.data.content.map((plan) => (
                <tr key={plan.id}>
                  <td>
                    <strong>{plan.terms?.name ?? `Gói ${plan.code}`}</strong>
                    <small>Mã {plan.code}</small>
                    {(!plan.terms || plan.validationErrors.length > 0) && (
                      <small className="api-platform-warning">
                        Điều khoản gói chưa hợp lệ. Cần kiểm tra lại trước khi sử dụng.
                      </small>
                    )}
                  </td>
                  <td>{plan.terms ? vnd(plan.terms.price) : 'Chưa đọc được'}</td>
                  <td>
                    {plan.terms
                      ? plan.terms.maxTrees === 0 &&
                        plan.terms.maxMembers === 0 &&
                        plan.terms.maxRetroRestorations > 0
                        ? 'Đến hết kỳ hiện tại'
                        : `${plan.terms.durationDays} ngày`
                      : 'Chưa đọc được'}
                  </td>
                  <td>
                    {plan.terms
                      ? plan.terms.maxTrees === 0 &&
                        plan.terms.maxMembers === 0 &&
                        plan.terms.maxRetroRestorations > 0
                        ? `Gói phục hồi · ${plan.terms.maxRetroRestorations} lượt`
                        : `${plan.terms.maxTrees} cây · ${plan.terms.maxMembers} hồ sơ · ${plan.terms.maxRetroRestorations} lượt phục hồi ảnh`
                      : 'Chưa đọc được'}
                  </td>
                  <td>
                    {plan.terms
                      ? plan.terms.saleEnabled
                        ? 'Đang bán'
                        : 'Ngừng bán'
                      : 'Chưa đọc được'}
                  </td>
                  <td>
                    <span className="api-platform-row-actions">
                      {plan.terms && (
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-label={`Sửa gói ${plan.terms.name}`}
                          onClick={() => {
                            setNotice('');
                            if (plan.terms) setPlanEdit({ ...plan, terms: plan.terms });
                          }}
                        >
                          Sửa
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-label={`Lịch sử gói ${plan.terms?.name ?? plan.code}`}
                        onClick={() => setPlanHistory(plan)}
                      >
                        Lịch sử
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </Table>
            {plans.data.totalPages > 1 && (
              <NativePager
                page={planPage}
                last={plans.data.last}
                busy={plans.isPlaceholderData}
                onChange={setPlanPage}
              />
            )}
          </>
        )}
      </section>
      {dialog === 'settings' && settings.data && (
        <SettingsEditor settings={settings.data} onClose={() => setDialog(null)} onSaved={done} />
      )}
      {dialog === 'settings-history' && settings.data && (
        <HistoryDialog settings={settings.data} onClose={() => setDialog(null)} onRestored={done} />
      )}
      {planEdit && (
        <PlanEditor
          plan={planEdit === 'new' ? undefined : planEdit}
          onClose={() => setPlanEdit(null)}
          onSaved={done}
        />
      )}
      {planHistory && (
        <HistoryDialog
          plan={planHistory}
          onClose={() => setPlanHistory(null)}
          onRestored={done}
        />
      )}
    </div>
  );
}

function Payments() {
  const [orderPage, setOrderPage] = useState(0);
  const [orderState, setOrderState] = useState('');
  const orders = usePlatformOrders(orderPage, orderState);
  const [payPage, setPayPage] = useState(0);
  const [payResult, setPayResult] = useState('');
  const payments = usePlatformPayments(payPage, payResult);
  return (
    <div className="api-platform-stack">
      <section className="api-platform-block">
        <div className="api-platform-block-head">
          <h2>Đơn mua gói</h2>
          <label className="field">
            Trạng thái
            <select
              className="select"
              value={orderState}
              onChange={(event) => {
                setOrderState(event.target.value);
                setOrderPage(0);
              }}
            >
              <option value="">Tất cả</option>
              {Object.entries(orderLabels).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        </div>
        {orders.isPending ? (
          <WorkspaceSkeleton rows={3} label="Đang tải đơn…" />
        ) : orders.isError ? (
          <WorkspaceProblem
            error={orders.error}
            scope="danh sách đơn"
            compact
            retry={() => void orders.refetch()}
          />
        ) : orders.data.content.length === 0 ? (
          <p className="api-platform-note">Chưa có đơn nào.</p>
        ) : (
          <>
            <Table
              caption="Đơn mua gói"
              head={['Mã đơn', 'Dòng họ', 'Gói', 'Số tiền', 'Trạng thái', 'Tạo lúc']}
            >
              {orders.data.content.map((order) => (
                <tr key={order.id}>
                  <td>
                    <code>{order.orderCode}</code>
                  </td>
                  <td>Dòng họ số {order.clanId}</td>
                  <td>{order.planCodeSnapshot ?? 'Chưa rõ'}</td>
                  <td>{vnd(order.amount)}</td>
                  <td>{label(orderLabels, order.effectiveState)}</td>
                  <td>{wallDateTime(order.createdAt)}</td>
                </tr>
              ))}
            </Table>
            {orders.data.totalPages > 1 && (
              <NativePager
                page={orderPage}
                last={orders.data.last}
                busy={orders.isPlaceholderData}
                onChange={setOrderPage}
              />
            )}
          </>
        )}
      </section>
      <section className="api-platform-block">
        <div className="api-platform-block-head">
          <h2>Kết quả thanh toán</h2>
          <label className="field">
            Kết quả
            <select
              className="select"
              value={payResult}
              onChange={(event) => {
                setPayResult(event.target.value);
                setPayPage(0);
              }}
            >
              <option value="">Tất cả</option>
              {Object.entries(paymentLabels).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        </div>
        {payments.isPending ? (
          <WorkspaceSkeleton rows={3} label="Đang tải kết quả thanh toán…" />
        ) : payments.isError ? (
          <WorkspaceProblem
            error={payments.error}
            scope="kết quả thanh toán"
            compact
            retry={() => void payments.refetch()}
          />
        ) : payments.data.content.length === 0 ? (
          <p className="api-platform-note">Chưa có kết quả thanh toán nào.</p>
        ) : (
          <>
            <Table
              caption="Kết quả thanh toán"
              head={['Đơn', 'Kết quả', 'Số tiền', 'Ghi chú đối soát', 'Lúc']}
            >
              {payments.data.content.map((event) => (
                <tr key={event.id}>
                  <td>{event.orderId ? `Đơn số ${event.orderId}` : 'Chưa rõ'}</td>
                  <td>{label(paymentLabels, event.result)}</td>
                  <td>{vnd(event.amount)}</td>
                  <td>{event.reviewReason || '—'}</td>
                  <td>{wallDateTime(event.createdAt)}</td>
                </tr>
              ))}
            </Table>
            {payments.data.totalPages > 1 && (
              <NativePager
                page={payPage}
                last={payments.data.last}
                busy={payments.isPlaceholderData}
                onChange={setPayPage}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}

const auditActions: Record<string, string> = {
  ADMIN_USER_STATUS_UPDATE: 'Đổi trạng thái tài khoản',
  PLATFORM_ROLE_CHANGE: 'Đổi quyền hệ thống',
  SUBSCRIPTION_ORDER_CREATE: 'Tạo đơn mua gói',
  SUBSCRIPTION_ORDER_CANCEL: 'Hủy đơn mua gói',
  SUBSCRIPTION_ORDER_EXPIRED: 'Đơn hết hạn thanh toán',
  SUBSCRIPTION_SETTINGS_INITIALIZE: 'Khởi tạo cấu hình gói',
  SUBSCRIPTION_SETTINGS_UPDATE: 'Sửa cấu hình gói',
  SUBSCRIPTION_PLAN_UPDATE: 'Sửa gói dịch vụ',
  WEBSITE_CREATE: 'Tạo trang dòng họ',
  WEBSITE_UPDATE: 'Sửa trang dòng họ',
  WEBSITE_PUBLISH: 'Công bố trang dòng họ',
  WEBSITE_UNPUBLISH: 'Ngừng công bố trang dòng họ',
  WEBSITE_CODE_CREATE: 'Tạo mã truy cập trang',
  WEBSITE_CODE_REVOKE: 'Thu hồi mã truy cập trang',
  WEBSITE_GRANT_ISSUE: 'Cấp lượt xem trang',
  POST_CREATE: 'Tạo bài viết',
  POST_UPDATE: 'Sửa bài viết',
  POST_PUBLISH: 'Đăng bài viết',
  POST_HIDE: 'Ẩn bài viết',
  RESTORATION_UPLOAD_CREATE: 'Tải ảnh để phục hồi',
  RESTORATION_UPLOAD_VERIFIED: 'Xác nhận ảnh phục hồi',
  RESTORATION_ADMITTED: 'Nhận yêu cầu phục hồi ảnh',
  RESTORATION_CANCELLED_BEFORE_DISPATCH: 'Hủy yêu cầu phục hồi ảnh',
  RESTORATION_COMPLETED: 'Hoàn tất phục hồi ảnh',
  RESTORATION_FAILED: 'Phục hồi ảnh không thành công',
  SUBSCRIPTION_PAYMENT_APPLIED: 'Ghi nhận thanh toán gói',
};

function Audit() {
  const [page, setPage] = useState(0);
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const logs = usePlatformAudit(page, {
    action: action || undefined,
    from: from || undefined,
    to: to || undefined,
  });
  useEffect(() => setPage(0), [action, from, to]);
  return (
    <>
      <div className="api-platform-filters">
        <label className="field">
          Thao tác
          <select
            className="select"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          >
            <option value="">Tất cả</option>
            {Object.entries(auditActions).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Từ ngày
          <input
            className="input"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="field">
          Đến ngày
          <input
            className="input"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
      </div>
      {logs.isPending ? (
        <WorkspaceSkeleton rows={5} label="Đang tải nhật ký…" />
      ) : logs.isError ? (
        <WorkspaceProblem error={logs.error} scope="nhật ký" retry={() => void logs.refetch()} />
      ) : logs.data.content.length === 0 ? (
        <EmptyState
          title="Chưa có thao tác nào khớp"
          description="Thử đổi khoảng ngày hoặc loại thao tác."
        />
      ) : (
        <>
          <Table
            caption="Nhật ký thao tác"
            head={['Lúc', 'Người thực hiện', 'Thao tác', 'Đối tượng', 'Chi tiết']}
          >
            {logs.data.content.map((entry) => (
              <tr key={entry.id}>
                <td>{wallDateTime(entry.createdAt)}</td>
                <td>{entry.actorId ? `Tài khoản số ${entry.actorId}` : 'Hệ thống'}</td>
                <td>{auditActions[entry.action] ?? 'Thao tác khác'}</td>
                <td>{entry.entityId ? `Số ${entry.entityId}` : '—'}</td>
                <td className="api-platform-details" title={entry.details ?? undefined}>
                  {entry.details ? <code>{entry.details}</code> : '—'}
                </td>
              </tr>
            ))}
          </Table>
          {logs.data.totalPages > 1 && (
            <NativePager
              page={page}
              last={logs.data.last}
              busy={logs.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      <p className="api-platform-note">
        <ShieldCheck size={15} aria-hidden="true" /> Nhật ký chỉ đọc; không ai sửa hay xóa được từ
        trang này.
      </p>
    </>
  );
}
