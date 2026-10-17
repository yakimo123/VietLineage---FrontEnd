import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  FileCheck2,
  GitBranch,
  Mail,
  QrCode,
  Search,
  Settings,
  Shield,
  Star,
  Users,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import {
  useNotifications,
  useNotificationPreferences,
  useReadNotifications,
  useSaveNotificationPreferences,
} from './repository';
import { categoryLabels, filterNotifications, notificationGroup } from './notification-utils';
import type { ClanNotification, NotificationFilter, NotificationPreferences } from './types';
import './notifications.css';

function Preferences({ initial }: { initial: NotificationPreferences }) {
  const [values, setValues] = useState(initial);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const save = useSaveNotificationPreferences();
  const submitting = useRef(false);
  const guard = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Bạn đang chỉnh cài đặt thông báo.',
  });
  return (
    <section className="card notification-side-card">
      <h2>Cài đặt thông báo</h2>
      {(
        [
          ['inApp', 'Thông báo trong hệ thống', 'Hiển thị thông báo trong ứng dụng'],
          ['email', 'Thông báo qua email', 'Bản tóm tắt qua địa chỉ email'],
          ['events', 'Nhắc lịch sự kiện', 'Nhắc trước các dịp quan trọng'],
          ['approvals', 'Yêu cầu phê duyệt', 'Khi có chỉnh sửa hồ sơ mới'],
          ['contributions', 'Cập nhật đóng góp', 'Khi thư viện có tư liệu mới'],
        ] as const
      ).map(([key, title, description]) => (
        <label className="notification-preference" key={key}>
          <span>
            <strong>{title}</strong>
            <small>{description}</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={values[key]}
            disabled={save.isPending}
            onChange={(event) => {
              if (submitting.current) return;
              setValues((current) => ({ ...current, [key]: event.target.checked }));
              save.reset();
            }}
          />
        </label>
      ))}
      <button
        className="button button-primary full-width"
        type="button"
        disabled={!dirty || save.isPending}
        onClick={async () => {
          if (submitting.current || !dirty) return;
          submitting.current = true;
          try {
            await save.mutateAsync({ ...values });
            guard.markClean();
          } catch {
            /* Display mutation error below. */
          } finally {
            submitting.current = false;
          }
        }}
      >
        {save.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
      </button>
      {save.isSuccess && !dirty && (
        <p className="notification-feedback" role="status">
          Đã lưu lựa chọn trên trình duyệt.
        </p>
      )}
      {save.isError && (
        <p className="field-error" role="alert">
          {save.error.message}
        </p>
      )}
      <Link className="button button-secondary full-width" to="/settings/privacy">
        <Settings size={16} />
        Quản lý quyền riêng tư
      </Link>
      <p className="notification-local-note">
        Kênh email chưa được kích hoạt. Lựa chọn sẽ được sử dụng khi dịch vụ gửi email sẵn sàng.
      </p>
    </section>
  );
}
function NotificationIcon({ item }: { item: ClanNotification }) {
  if (item.id.includes('qr')) return <QrCode size={20} />;
  if (item.category === 'event') return <CalendarDays size={20} />;
  if (item.category === 'contribution') return <Star size={20} />;
  if (item.needsAction) return <FileCheck2 size={20} />;
  return item.category === 'genealogy' ? <GitBranch size={20} /> : <Shield size={20} />;
}

export function NotificationsPage() {
  const query = useNotifications();
  const preferences = useNotificationPreferences();
  const mark = useReadNotifications();
  const navigate = useNavigate();
  const confirmNavigation = useConfirmNavigation();
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [family, setFamily] = useState('all');
  const [search, setSearch] = useState('');
  const [oldest, setOldest] = useState(false);
  const [limit, setLimit] = useState(6);
  const [notice, setNotice] = useState('');
  const items = query.data ?? [];
  const unread = items.filter((item) => !item.read).length;
  const actionable = items.filter((item) => item.needsAction).length;
  const filtered = filterNotifications(items, filter, family, search, oldest);
  const visible = filtered.slice(0, limit);
  const groups = [...new Set(visible.map((item) => notificationGroup(item.createdAt)))];
  const showSummary = (value: NotificationFilter) => {
    setFilter(value);
    setFamily('all');
    setSearch('');
    setLimit(6);
  };
  async function setRead(ids: string[], read: boolean) {
    setNotice('');
    try {
      await mark.mutateAsync({ ids, read });
      setNotice(read ? 'Đã đánh dấu đã đọc trên trình duyệt này.' : 'Đã đánh dấu chưa đọc.');
    } catch {
      /* Mutation error is visible below. */
    }
  }
  function openNotification(item: ClanNotification) {
    // Confirm before changing the read flag, not after a blocked route has already written it.
    confirmNavigation(() => {
      if (!item.read) mark.mutate({ ids: [item.id], read: true, opening: true });
      navigate(item.target);
    });
  }
  if (query.isPending) return <PageLoading embedded />;
  if (query.isError)
    return (
      <EmptyState
        title="Không tải được thông báo"
        description={query.error.message}
        action={
          <button className="button button-primary" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        }
      />
    );
  return (
    <div className="notifications-page">
      <PageHeading
        title="Thông báo"
        description="Theo dõi cập nhật gia phả, hoạt động dòng họ và những việc cần bạn xử lý."
        actions={
          <button
            className="button button-secondary"
            type="button"
            disabled={!unread || mark.isPending}
            onClick={() =>
              void setRead(
                items.filter((item) => !item.read).map((item) => item.id),
                true,
              )
            }
          >
            <CheckCheck size={18} />
            Đánh dấu tất cả đã đọc
          </button>
        }
      />
      <div className="notification-layout">
        <section className="notification-main" aria-label="Danh sách thông báo">
          <div className="card notification-filters">
            <label>
              <Users size={19} />
              <span>Dòng họ đang xem</span>
              <select
                className="select"
                value={family}
                onChange={(event) => {
                  setFamily(event.target.value);
                  setLimit(6);
                }}
              >
                <option value="all">Tất cả dòng họ</option>
                <option value="nguyen-dinh">Dòng họ Nguyễn Đình</option>
                <option value="system">Hệ thống VietLineage</option>
              </select>
            </label>
            <select
              className="select notification-sort"
              aria-label="Sắp xếp thông báo"
              value={oldest ? 'oldest' : 'newest'}
              onChange={(event) => setOldest(event.target.value === 'oldest')}
            >
              <option value="newest">Mới nhất trước</option>
              <option value="oldest">Cũ nhất trước</option>
            </select>
          </div>
          <label className="notification-search">
            <Search size={18} />
            <input
              className="input"
              aria-label="Tìm thông báo"
              placeholder="Tìm trong thông báo…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(6);
              }}
            />
          </label>
          <div className="notification-tabs" aria-label="Lọc thông báo">
            {(
              [
                ['all', `Tất cả (${items.length})`],
                ['unread', `Chưa đọc (${unread})`],
                ['action', `Cần xử lý (${actionable})`],
                ['genealogy', 'Gia phả'],
                ['event', 'Sự kiện'],
                ['contribution', 'Đóng góp'],
                ['system', 'Hệ thống'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setLimit(6);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {notice && (
            <p className="notification-feedback" role="status">
              {notice}
            </p>
          )}
          {mark.isError && (
            <p className="field-error" role="alert">
              {mark.error.message}
            </p>
          )}
          <p className="notification-results" role="status" aria-live="polite">
            Hiển thị <strong>{visible.length}</strong> trong {filtered.length} thông báo phù hợp
          </p>
          <div className="card notification-list" aria-busy={mark.isPending}>
            {visible.length ? (
              groups.map((group) => (
                <section key={group} aria-label={group}>
                  <h2 className="notification-group-heading">
                    {group}
                    <span>
                      {
                        visible.filter(
                          (item) => notificationGroup(item.createdAt) === group && !item.read,
                        ).length
                      }{' '}
                      chưa đọc
                    </span>
                  </h2>
                  {visible
                    .filter((item) => notificationGroup(item.createdAt) === group)
                    .map((item) => (
                      <article
                        className={`notification-item ${item.read ? '' : 'notification-unread'}`}
                        key={item.id}
                      >
                        <div className="notification-symbol">
                          <NotificationIcon item={item} />
                        </div>
                        <div className="notification-body">
                          <div className="notification-meta">
                            <Badge
                              tone={
                                item.needsAction
                                  ? 'gold'
                                  : item.category === 'system'
                                    ? 'neutral'
                                    : 'green'
                              }
                            >
                              {item.needsAction ? 'Cần xử lý' : categoryLabels[item.category]}
                            </Badge>
                            <span>
                              {item.familyId === 'system'
                                ? 'Hệ thống VietLineage'
                                : 'Dòng họ Nguyễn Đình'}
                            </span>
                            {!item.read && (
                              <span className="notification-read-state">Chưa đọc</span>
                            )}
                            <time dateTime={item.createdAt}>
                              {new Date(item.createdAt).toLocaleString('vi-VN', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </time>
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.description}</p>
                          <div className="notification-item-actions">
                            <button
                              className={`button ${item.needsAction ? 'button-primary' : 'button-secondary'}`}
                              type="button"
                              onClick={() => openNotification(item)}
                            >
                              {item.actionLabel}
                            </button>
                            <button
                              className="button button-ghost"
                              type="button"
                              disabled={mark.isPending}
                              onClick={() => void setRead([item.id], !item.read)}
                            >
                              {item.read ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                </section>
              ))
            ) : (
              <EmptyState
                title={items.length ? 'Không có thông báo phù hợp' : 'Bạn chưa có thông báo'}
                description={
                  items.length
                    ? 'Thử đổi bộ lọc hoặc tìm bằng từ khóa khác.'
                    : 'Các cập nhật phù hợp với tài khoản sẽ xuất hiện tại đây.'
                }
                action={
                  items.length ? (
                    <button className="button button-secondary" onClick={() => showSummary('all')}>
                      Xem tất cả
                    </button>
                  ) : (
                    <Link className="button button-secondary" to="/dashboard">
                      Về tổng quan dòng họ
                    </Link>
                  )
                }
              />
            )}
          </div>
          {filtered.length > limit && (
            <button
              className="button button-ghost notification-load-more"
              type="button"
              onClick={() => setLimit((current) => current + 6)}
            >
              Xem thêm thông báo ({filtered.length - limit} còn lại)
            </button>
          )}
        </section>
        <aside className="notification-sidebar">
          <section className="card notification-side-card">
            <h2>Tổng quan</h2>
            <button
              className="notification-summary-row"
              type="button"
              aria-label={`Chưa đọc: ${unread} thông báo`}
              aria-pressed={filter === 'unread' && family === 'all' && !search}
              onClick={() => showSummary('unread')}
            >
              <span>
                <Mail size={18} />
                Chưa đọc
              </span>
              <strong>{unread}</strong>
            </button>
            <button
              className="notification-summary-row"
              type="button"
              aria-label={`Cần xử lý: ${actionable} thông báo`}
              aria-pressed={filter === 'action' && family === 'all' && !search}
              onClick={() => showSummary('action')}
            >
              <span>
                <FileCheck2 size={18} />
                Cần xử lý
              </span>
              <strong>{actionable}</strong>
            </button>
            <button
              className="notification-summary-row"
              type="button"
              aria-label={`Cập nhật sự kiện: ${items.filter((item) => item.category === 'event').length} thông báo`}
              aria-pressed={filter === 'event' && family === 'all' && !search}
              onClick={() => showSummary('event')}
            >
              <span>
                <Bell size={18} />
                Cập nhật sự kiện
              </span>
              <strong>{items.filter((item) => item.category === 'event').length}</strong>
            </button>
          </section>
          {preferences.isPending ? (
            <section className="card notification-side-card">
              <p role="status">Đang tải cài đặt…</p>
            </section>
          ) : preferences.isError ? (
            <section className="card notification-side-card">
              <p className="field-error" role="alert">
                {preferences.error.message}
              </p>
              <button
                className="button button-secondary"
                onClick={() => void preferences.refetch()}
              >
                Thử lại
              </button>
            </section>
          ) : (
            <Preferences initial={preferences.data} />
          )}
        </aside>
      </div>
    </div>
  );
}
