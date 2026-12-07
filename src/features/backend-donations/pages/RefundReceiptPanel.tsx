import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { clearReconciledCommand, financialCommand } from '../idempotency';
import { donationApi } from '../repository';
import { moneyLabel, type Entry } from '../model';
import { hasControlCharacter } from '../forms';
import {
  readReceipt,
  writeReceipt,
  receiptLabels,
  receiptPath,
  type ReceiptCommand,
  type ReceiptState,
} from '../refund-receipt';

type Props = {
  donationId: number;
  requestId: number;
  userId: string;
  onChanged: () => void;
};

const actionLabels: Partial<Record<ReceiptState, string>> = {
  RECEIVED: 'Tôi đã nhận được tiền',
  NOT_RECEIVED: 'Tôi chưa nhận được tiền',
  UNDER_REVIEW: 'Bắt đầu đối soát',
  AWAITING_RECONFIRMATION: 'Gửi phản hồi, yêu cầu xác nhận lại',
};

function TransferReceipt({ donationId, requestId, userId, onChanged, entry }: Props & { entry: Entry }) {
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<ReceiptState | null>(null);
  const query = useQuery({
    queryKey: ['api', userId, 'refund-receipt', donationId, entry.id],
    queryFn: ({ signal }) => readReceipt(donationId, entry.id, requestId, signal),
    retry: false,
  });
  const path = receiptPath(donationId, entry.id);
  const mutation = useMutation({
    mutationFn: async (body: ReceiptCommand) => {
      try {
        return await financialCommand(userId, path, body, (key) =>
          writeReceipt(donationId, entry.id, requestId, body, key),
        );
      } catch (error) {
        if (
          error instanceof ApiError &&
          ['DONATION_VERSION_CONFLICT', 'DONATION_STATE_CONFLICT'].includes(error.errorCode ?? '')
        ) {
          clearReconciledCommand(userId, path);
        }
        throw error;
      }
    },
    onSuccess: () => {
      setReason('');
      setSelected(null);
      void query.refetch();
      onChanged();
    },
    onError: () => void query.refetch(),
  });
  if (query.isPending) return <p>Đang tải xác nhận nhận tiền…</p>;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="xác nhận nhận tiền"
        retry={() => void query.refetch()}
      />
    );
  const value = query.data;
  const note = reason.trim();
  const canSubmit =
    selected !== null &&
    value.allowedStates.includes(selected) &&
    (selected === 'RECEIVED' || (note.length > 0 && !hasControlCharacter(note))) &&
    !mutation.isPending;
  return (
    <section className="refund-request" aria-label={`Xác nhận giao dịch #${entry.id}`}>
      <h4>Giao dịch #{entry.id} · {moneyLabel(value.amount)}</h4>
      <p role="status">{receiptLabels[value.state]}</p>
      {value.source === 'SEPAY_SANDBOX' && (
        <p>Sandbox — giao dịch thử nghiệm, không phải tiền thật.</p>
      )}
      {value.allowedStates.length > 0 && (
        <>
          <p>Kiểm tra tài khoản nhận trước khi xác nhận. Không xác nhận thay người nhận.</p>
          <div className="api-donation-actions">
            {value.allowedStates.map((state) => (
              <button
                type="button"
                className="button button-secondary"
                key={state}
                aria-pressed={selected === state}
                disabled={mutation.isPending}
                onClick={() => { setSelected(state); mutation.reset(); }}
              >
                {actionLabels[state] ?? receiptLabels[state]}
              </button>
            ))}
          </div>
          {selected && (
            <div className="api-donation-fields">
              {selected === 'RECEIVED' ? (
                <p>Tôi xác nhận đã nhận đúng {moneyLabel(value.amount)} {value.source === 'SEPAY_SANDBOX' ? 'trong thử nghiệm.' : 'cho giao dịch này.'}</p>
              ) : (
                <label className="field">
                  Nội dung phản hồi
                  <textarea
                    value={reason}
                    maxLength={2000}
                    onChange={(event) => setReason(event.target.value)}
                    disabled={mutation.isPending}
                    rows={3}
                  />
                </label>
              )}
              {selected === 'NOT_RECEIVED' && (
                <p>Đính kèm ảnh minh chứng đang hoàn thiện. Không gửi thông tin tài khoản nhạy cảm trong nội dung.</p>
              )}
              <button
                type="button"
                className="button button-primary"
                disabled={!canSubmit}
                onClick={() => mutation.mutate({
                  expectedVersion: value.version,
                  state: selected,
                  ...(selected === 'RECEIVED' ? {} : { reason: note }),
                } as ReceiptCommand)}
              >
                {mutation.isPending ? 'Đang gửi…' : 'Xác nhận gửi'}
              </button>
            </div>
          )}
        </>
      )}
      {mutation.isError && (
        <p role="alert" className="api-donation-problem">
          {mutation.error instanceof Error ? mutation.error.message : 'Chưa xác định được kết quả. Hãy kiểm tra lại.'}
        </p>
      )}
      <button type="button" className="button button-secondary" onClick={() => void query.refetch()} disabled={query.isFetching || mutation.isPending}>
        Kiểm tra lại trạng thái
      </button>
      {value.history.length > 0 && (
        <details>
          <summary>Lịch sử xác nhận (tối đa 50 cập nhật mới nhất)</summary>
          <ul>
            {value.history.map((event) => (
              <li key={event.id}>
                {receiptLabels[event.state]} · {event.recordedAt} UTC
                {event.reason && <p>{event.reason}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function RefundReceiptPanel(props: Props) {
  const query = useQuery({
    queryKey: ['api', props.userId, 'refund-receipt-entries', props.donationId],
    queryFn: async ({ signal }) => {
      const entries: Entry[] = [];
      for (let page = 0; page < 100; page += 1) {
        const result = await donationApi.history(props.donationId, page, signal);
        entries.push(...result.content.filter((entry) =>
          ['REFUND_TRANSFER', 'SANDBOX_REFUND'].includes(entry.kind),
        ));
        if (result.last) return [...new Map(entries.map((entry) => [entry.id, entry])).values()];
      }
      throw new Error('Lịch sử quá dài. Chưa thể xác minh đầy đủ các giao dịch.');
    },
    retry: false,
  });
  if (query.isPending) return <p>Đang tải các lần hoàn tiền…</p>;
  if (query.isError)
    return (
      <WorkspaceProblem error={query.error} scope="lịch sử hoàn tiền" retry={() => void query.refetch()} />
    );
  const entries = query.data.filter((entry) => entry.refundRequestId === props.requestId);
  if (!entries.length) return <p>Chưa tải được giao dịch đã ghi nhận. <button type="button" onClick={() => void query.refetch()}>Kiểm tra lại</button></p>;
  return <>{entries.map((entry) => <TransferReceipt key={entry.id} {...props} entry={entry} />)}</>;
}
