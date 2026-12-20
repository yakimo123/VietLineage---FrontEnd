import { useMutation } from '@tanstack/react-query';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { backendEventsRepository } from '../repository';
import type { ServerEvent } from '../model';
export function EventAnnouncement({ event }: { event: ServerEvent }) {
  const key = `event_${event.clanId}_${event.id}_v${event.version}`;
  const send = useMutation({
    mutationFn: () => backendEventsRepository.announce(event.clanId, event.id, event.version, key),
    retry: false,
  });
  return (
    <section className="card event-detail-section">
      <h2>Thông báo sự kiện</h2>
      <p>
        {event.branchId
          ? 'Chỉ gửi đến tài khoản đang hoạt động, có liên kết hồ sơ đã xác nhận thuộc đúng chi và bật nhận thông báo cho loại sự kiện này.'
          : 'Gửi đến thành viên đủ điều kiện và bật nhận thông báo cho loại sự kiện này.'}
      </p>
      <p>
        Thông báo xuất hiện trong mục Thông báo, mở đến sự kiện. Công bố sự kiện không tự gửi thông
        báo.
      </p>
      {event.status === 'PUBLISHED' && (
        <button
          type="button"
          className="button button-secondary"
          disabled={send.isPending || send.isSuccess}
          onClick={() => {
            if (
              window.confirm(
                'Gửi thông báo sự kiện đến các thành viên đủ điều kiện? Mỗi phiên bản sự kiện chỉ gửi một lần.',
              )
            )
              send.mutate();
          }}
        >
          {send.isPending
            ? 'Đang xếp hàng…'
            : send.isSuccess
              ? 'Đã xếp hàng thông báo'
              : 'Gửi thông báo'}
        </button>
      )}
      {event.status === 'DRAFT' && <p>Công bố sự kiện trước khi gửi thông báo.</p>}
      {send.isSuccess && (
        <p role="status">Hệ thống đã nhận yêu cầu gửi. Chưa có số liệu xác nhận người nhận.</p>
      )}
      {send.isError && <WorkspaceProblem error={send.error} compact scope="gửi thông báo" />}
    </section>
  );
}
