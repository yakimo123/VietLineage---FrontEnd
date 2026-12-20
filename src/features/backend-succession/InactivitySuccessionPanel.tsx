import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { ApiError } from '@/shared/api/client';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import { inactivityRepository } from './inactivity-repository';
import './inactivity-succession.css';

export function InactivitySuccessionPanel({
  clanId,
  owner = false,
}: {
  clanId: number;
  owner?: boolean;
}) {
  const { userId } = useApiClan();
  return <Panel key={userId + ':' + clanId} clanId={clanId} userId={userId} owner={owner} />;
}
function Panel({ clanId, userId, owner }: { clanId: number; userId: string; owner: boolean }) {
  const client = useQueryClient();
  const key = ['api', userId, 'inactivity-succession', clanId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => inactivityRepository.get(clanId),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const [inactiveDays, setInactiveDays] = useState('');
  const [graceDays, setGraceDays] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [notice, setNotice] = useState('');
  const command = useMutation({
    mutationFn: (action: 'configure' | 'accept' | 'withdraw' | 'disable' | 'check-in') => {
      if (!query.data) throw new Error('Hãy tải cấu hình trước khi thực hiện.');
      const version = query.data.version;
      if (action === 'configure')
        return inactivityRepository.configure(
          clanId,
          Number(inactiveDays),
          Number(graceDays),
          version,
        );
      if (action === 'disable') return inactivityRepository.disable(clanId, version);
      if (action === 'check-in') return inactivityRepository.checkIn(clanId);
      return inactivityRepository.consent(clanId, action === 'accept', version);
    },
    onSuccess: (row, action) => {
      client.setQueryData(key, row);
      setAgreed(false);
      setNotice(
        action === 'configure'
          ? 'Đã lưu. Người kế nhiệm cần xác nhận các thời hạn này trong hộp thư.'
          : action === 'check-in'
            ? 'Đã xác nhận bạn đang quản lý. Thời gian không hoạt động được tính lại.'
            : action === 'accept'
              ? 'Đã đồng ý nhận quyền tự động theo các thời hạn trên.'
              : 'Đã dừng chuyển giao tự động.',
      );
      void client.invalidateQueries({ queryKey: ['api', userId, 'personal-inbox'] });
    },
    onError: () => {
      void query.refetch();
    },
  });
  const row = query.data;
  const active = row && ['PENDING', 'ACTIVE', 'WAITING'].includes(row.status);
  const candidate = row?.candidateId === Number(userId);
  const busy = command.isPending || query.isFetching || query.isError;
  const valid = (value: string) =>
    value.trim() !== '' &&
    Number.isInteger(Number(value)) &&
    Number(value) >= 1 &&
    Number(value) <= 36500;
  const labels = {
    NONE: 'Chưa bật',
    PENDING: 'Chờ người kế nhiệm đồng ý',
    ACTIVE: 'Đang theo dõi hoạt động',
    WAITING: 'Đang trong thời gian chờ trước chuyển giao',
    DISABLED: 'Đã tắt',
    BLOCKED: 'Đã dừng vì người nhận hoặc chủ dòng họ không còn đủ điều kiện',
    INVALIDATED: 'Cấu hình đã hết hiệu lực do thay đổi quyền sở hữu hoặc chỉ định',
    COMPLETED: 'Đã tự động chuyển quyền',
  };
  const errors: Record<string, string> = {
    INACTIVITY_ACCEPTED_PLAN_REQUIRED:
      'Hãy chỉ định người kế nhiệm chính cho toàn dòng họ và chờ họ đồng ý trước khi bật.',
    INACTIVITY_CANDIDATE_UNAVAILABLE:
      'Người nhận cần có tài khoản đã xác minh email và đang hoạt động trong dòng họ.',
    INACTIVITY_PLAN_CHANGED: 'Chỉ định đã thay đổi. Chủ dòng họ cần cấu hình và xin xác nhận lại.',
    INACTIVITY_NOT_ENABLED: 'Cấu hình đã dừng hoặc được xử lý. Hãy xem trạng thái mới nhất.',
    INACTIVITY_ALREADY_ACCEPTED: 'Bạn đã đồng ý với cấu hình này.',
    VERSION_CONFLICT: 'Cấu hình đã thay đổi. Hãy kiểm tra thông tin vừa tải lại rồi thực hiện lại.',
  };
  if (!owner && row?.status === 'NONE') return null;
  return (
    <section className="card inactivity-succession-panel">
      <h2>Chuyển quyền khi chủ dòng họ không hoạt động</h2>
      <p>
        Chủ dòng họ chọn số ngày không hoạt động và số ngày chờ sau cảnh báo. Quyền sẽ tự chuyển cho
        người kế nhiệm chính đã đồng ý. Mỗi ngày được tính đủ 24 giờ.
      </p>
      <p>
        Đăng nhập hoặc thao tác chủ động trên ứng dụng được tính là hoạt động. Để trang mở hay tự
        tải lại dữ liệu nền không làm mới thời gian.
      </p>
      {query.isPending && <p role="status">Đang tải cấu hình…</p>}
      {query.isError && (
        <WorkspaceProblem error={query.error} retry={() => void query.refetch()} compact />
      )}
      {row && (
        <>
          <p>
            <strong>{labels[row.status]}</strong>
          </p>
          {row.inactiveDays != null && (
            <p>
              Không hoạt động {row.inactiveDays} ngày → cảnh báo → chờ thêm {row.graceDays} ngày →
              tự chuyển quyền cho tài khoản #{row.candidateId}.
            </p>
          )}
          {row.lastActivityAt && (
            <p>Mốc tính không hoạt động {formatVietnamDateTime(row.lastActivityAt, 'utc')}.</p>
          )}
          {row.transferAfter && (
            <p role="status">
              Có thể chuyển quyền từ {formatVietnamDateTime(row.transferAfter, 'utc')} nếu chủ dòng
              họ vẫn chưa hoạt động trở lại.
            </p>
          )}
        </>
      )}
      {owner && row?.canManage && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (agreed && valid(inactiveDays) && valid(graceDays)) command.mutate('configure');
          }}
        >
          <div className="inactivity-succession-fields">
            <label className="field">
              Số ngày không hoạt động
              <input
                className="input"
                type="number"
                min="1"
                max="36500"
                step="1"
                required
                value={inactiveDays}
                disabled={command.isPending}
                onChange={(e) => {
                  setInactiveDays(e.target.value);
                  setAgreed(false);
                }}
              />
            </label>
            <label className="field">
              Số ngày chờ sau cảnh báo
              <input
                className="input"
                type="number"
                min="1"
                max="36500"
                step="1"
                required
                value={graceDays}
                disabled={command.isPending}
                onChange={(e) => {
                  setGraceDays(e.target.value);
                  setAgreed(false);
                }}
              />
            </label>
          </div>
          <label className="inactivity-consent">
            <input
              type="checkbox"
              checked={agreed}
              disabled={command.isPending}
              onChange={(e) => setAgreed(e.target.checked)}
            />{' '}
            Tôi đồng ý tự chuyển toàn bộ quyền chủ dòng họ nếu không hoạt động qua cả hai thời hạn.
          </label>
          <button
            className="button button-primary"
            disabled={!row || busy || !agreed || !valid(inactiveDays) || !valid(graceDays)}
          >
            Lưu cấu hình không hoạt động
          </button>
          <p>
            Đổi thời hạn sẽ yêu cầu người kế nhiệm xác nhận lại. Thời gian bắt đầu tính từ lúc cấu
            hình được họ chấp nhận.
          </p>
        </form>
      )}
      {owner && row?.canManage && active && (
        <div className="inline-actions">
          <button
            className="button button-secondary"
            disabled={busy}
            onClick={() => command.mutate('check-in')}
          >
            Tôi vẫn đang quản lý
          </button>
          <button
            className="button button-secondary"
            disabled={busy}
            onClick={() => command.mutate('disable')}
          >
            Tắt chuyển giao tự động
          </button>
        </div>
      )}
      {candidate && active && (
        <div className="inline-actions">
          {row.status === 'PENDING' && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() => command.mutate('accept')}
            >
              Đồng ý nhận quyền tự động
            </button>
          )}
          <button
            className="button button-secondary"
            disabled={busy}
            onClick={() => command.mutate('withdraw')}
          >
            {row.acceptedAt ? 'Rút đồng ý nhận quyền tự động' : 'Từ chối nhận quyền tự động'}
          </button>
        </div>
      )}
      <p>
        Cảnh báo được gửi vào hộp thư trong ứng dụng. Khi chủ dòng họ hoạt động trở lại, thời gian
        chờ bị hủy. Hệ thống kiểm tra mỗi giờ nên chuyển giao có thể diễn ra sau mốc đủ hạn. Nếu hệ
        thống tạm dừng trước cảnh báo, thời gian chờ chỉ bắt đầu khi cảnh báo được ghi nhận.
      </p>
      {command.error && (
        <WorkspaceProblem
          compact
          error={command.error}
          description={
            command.error instanceof ApiError ? errors[command.error.errorCode ?? ''] : undefined
          }
        />
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
