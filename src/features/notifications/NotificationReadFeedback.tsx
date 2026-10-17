import { useState } from 'react';
import { useMutationState } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import {
  notificationReadMutationKey,
  useReadNotifications,
  type ReadNotificationVariables,
} from './repository';
import { unresolvedReadFeedback } from './read-feedback';

/** Read-state feedback follows the destination; React Query remains the only async state owner. */
export function NotificationsReadFeedback() {
  const { session } = useSession();
  const retry = useReadNotifications();
  const [dismissed, setDismissed] = useState<number[]>([]);
  const records = useMutationState({
    filters: {
      mutationKey: notificationReadMutationKey(session?.user.id),
      exact: true,
    },
    select: (mutation) => ({
      id: mutation.mutationId,
      submittedAt: mutation.state.submittedAt,
      status: mutation.state.status,
      paused: mutation.state.isPaused,
      variables: mutation.state.variables as ReadNotificationVariables | undefined,
      error: mutation.state.error,
    }),
  });
  const unresolved = unresolvedReadFeedback(records).filter(
    (record) => !dismissed.includes(record.id),
  );
  const latest = unresolved[0];
  if (!session || !latest) return null;
  const failed = latest.status === 'error';
  return (
    <section
      className={`notice notification-read-feedback ${failed ? 'field-error' : ''}`}
      aria-label="Trạng thái đọc thông báo"
      role={failed ? 'alert' : 'status'}
    >
      <p>
        {failed
          ? 'Nội dung đã mở, nhưng chưa lưu được trạng thái đã đọc. Bạn có thể thử lại.'
          : latest.paused
            ? 'Nội dung đã mở. Trạng thái đã đọc chưa được lưu; đang chờ kết nối.'
            : 'Đang lưu trạng thái đã đọc của thông báo…'}
      </p>
      {unresolved.length > 1 && (
        <p>Còn {unresolved.length} lần mở thông báo chưa lưu xong trạng thái đọc.</p>
      )}
      {failed && (
        <>
          <p>{latest.error instanceof Error ? latest.error.message : 'Vui lòng thử lại.'}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => retry.mutate(latest.variables)}
          >
            Thử lưu trạng thái đã đọc
          </button>
        </>
      )}
      <button
        className="button button-ghost"
        type="button"
        onClick={() => setDismissed((ids) => [...ids, latest.id])}
      >
        Ẩn thông báo trạng thái
      </button>
    </section>
  );
}
