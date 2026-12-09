import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { backendEventsRepository as repository } from './repository';
import { typeLabels } from './model';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import type { EventType } from './model';
import { EventError, EventLoading, EventPagination } from './ui';
import './events.css';

export function BackendNotificationsPanel(props: { identity: string; clanId?: number }) {
  return <Notifications key={props.identity} identity={props.identity} />;
}
function Notifications({ identity }: { identity: string }) {
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState('');
  const prefix = ['backend-notifications', identity];
  const inbox = useQuery({
    queryKey: [...prefix, 'inbox', page],
    queryFn: ({ signal }) => repository.inbox(page, signal),
    retry: false,
  });
  const preferences = useQuery({
    queryKey: [...prefix, 'preferences'],
    queryFn: ({ signal }) => repository.preferences(signal),
    retry: false,
  });
  const read = useMutation({
    mutationFn: repository.read,
    onSuccess: async () => {
      setMessage('Máy chủ đã đánh dấu thông báo này là đã đọc.');
      await cache.invalidateQueries({ queryKey: [...prefix, 'inbox'] });
    },
  });
  const preference = useMutation({
    mutationFn: ({ type, enabled }: { type: EventType; enabled: boolean }) =>
      repository.preference(type, enabled),
    onSuccess: async () => {
      setMessage('Đã lưu tùy chọn nhắc lịch trong ứng dụng.');
      await cache.invalidateQueries({ queryKey: [...prefix, 'preferences'] });
    },
  });
  return (
    <section className="bke" aria-label="Thông báo từ máy chủ">
      <header className="bke-header">
        <div>
          <span className="bke-eyebrow">Không bỏ lỡ kết nối</span>
          <h2>Hộp thư nhắc lịch</h2>
          <p>Thông báo cá nhân từ tất cả dòng họ bạn tham gia.</p>
        </div>
        <Bell size={32} aria-hidden="true" />
      </header>
      <p className="bke-note">
        API hộp thư không lọc theo dòng họ đang chọn. Chỉ đọc từng thông báo; không có thao tác đọc
        tất cả hoặc đánh dấu chưa đọc.
      </p>
      {message && (
        <p className="bke-success" role="status">
          {message}
        </p>
      )}
      <div className="bke-notification-layout">
        <div className="bke-card">
          <h3>Thông báo của bạn</h3>
          {inbox.isPending ? (
            <EventLoading />
          ) : inbox.isError ? (
            <EventError error={inbox.error} retry={() => void inbox.refetch()} />
          ) : (
            <>
              {inbox.data.content.length === 0 && (
                <div className="bke-empty">
                  <Bell size={32} aria-hidden="true" />
                  <h4>Chưa có thông báo</h4>
                  <p>Khi có lời nhắc sự kiện mới từ dòng họ, thông báo sẽ xuất hiện ở đây.</p>
                </div>
              )}
              {inbox.data.content.map((item) => (
                <article
                  className={`bke-notification ${item.status === 'READ' ? 'is-read' : ''}`}
                  key={item.id}
                >
                  <span className="bke-notification-icon">
                    <Bell size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h4>{item.title}</h4>
                    <p>
                      {formatVietnamDateTime(item.createdAt, 'utc') ?? 'Chưa rõ'} · Sự kiện #
                      {item.eventId}
                    </p>
                    <span className="bke-note">
                      {
                        (
                          {
                            PENDING: 'Đang chờ',
                            SENT: 'Đã tạo/gửi trong ứng dụng',
                            FAILED: 'Không gửi được',
                            READ: 'Đã đọc',
                          } as const
                        )[item.status]
                      }
                    </span>
                  </div>
                  {item.status !== 'READ' ? (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={read.isPending}
                      onClick={() => read.mutate(item.id)}
                    >
                      Đánh dấu đã đọc
                    </button>
                  ) : (
                    <CheckCheck aria-label="Đã đọc" size={21} />
                  )}
                </article>
              ))}
              <EventPagination
                page={page}
                last={inbox.data.last}
                pending={inbox.isFetching || read.isPending}
                change={setPage}
              />
            </>
          )}
          {read.isError && <EventError error={read.error} />}
        </div>
        <aside className="bke-card">
          <h3>Tùy chọn nhắc lịch</h3>
          <p className="bke-note">
            Tùy chọn này áp dụng cho thông báo ngay trong ứng dụng VietLineage.
          </p>
          {preferences.isPending ? (
            <EventLoading />
          ) : preferences.isError ? (
            <EventError error={preferences.error} retry={() => void preferences.refetch()} />
          ) : (
            <div className="bke-preferences">
              {(Object.keys(typeLabels) as EventType[]).map((type) => {
                const saved = preferences.data.find((item) => item.eventType === type);
                return (
                  <div className="bke-preference" key={type}>
                    <div>
                      <strong>{typeLabels[type]}</strong>
                      <p>
                        {saved
                          ? saved.enabled
                            ? 'Đang bật'
                            : 'Đang tắt'
                          : 'Chưa có tùy chọn nhắc lịch'}
                      </p>
                    </div>
                    <div className="bke-actions">
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={preference.isPending || saved?.enabled === true}
                        onClick={() => preference.mutate({ type, enabled: true })}
                      >
                        Bật
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={preference.isPending || saved?.enabled === false}
                        onClick={() => preference.mutate({ type, enabled: false })}
                      >
                        Tắt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {preference.isError && <EventError error={preference.error} />}
        </aside>
      </div>
    </section>
  );
}
