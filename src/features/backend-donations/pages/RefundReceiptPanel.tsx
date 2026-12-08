import { TransactionStatusButton } from './TransactionStatusButton';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import { useEffect, useRef, useState } from 'react';
import { downloadSignedFile, uploadSignedFile } from '@/shared/api/signed-transfer';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { createProofAttempt, continueProofUpload, type ProofAttempt } from '../proof-upload';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { clearReconciledCommand, financialCommand } from '../idempotency';
import { donationApi } from '../repository';
import { moneyLabel, type Entry } from '../model';
import { hasControlCharacter } from '../forms';
import {
  disputeProofApi,
  readReceipt,
  writeReceipt,
  receiptLabels,
  receiptPath,
  type ReceiptCommand,
  type ReceiptState,
} from '../refund-receipt';

type Props = {
  donationId: number;
  donationVersion: number;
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

function TransferReceipt({
  donationId,
  requestId,
  userId,
  onChanged,
  entry,
}: Props & { entry: Entry }) {
  const [reason, setReason] = useState('');
  const [openedAt] = useState(Date.now);
  const [selected, setSelected] = useState<ReceiptState | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [proofId, setProofId] = useState<number | null>(null);
  const [proofError, setProofError] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const attempt = useRef<ProofAttempt | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);
  useEffect(() => () => uploadAbort.current?.abort(), []);
  async function attachProof() {
    if (!file || proofBusy || proofId) return;
    const abort = new AbortController();
    uploadAbort.current = abort;
    const epoch = tokenSessionEpoch();
    setProofBusy(true);
    setProofError('');
    try {
      if (!attempt.current) {
        const donation = await donationApi.detail(donationId, abort.signal);
        if (abort.signal.aborted || tokenSessionEpoch() !== epoch) return;
        attempt.current = createProofAttempt({
          donationId,
          kind: 'receipt',
          expectedVersion: donation.version,
          file,
        });
      }
      const api = disputeProofApi(donationId, entry.id);
      const proof = await continueProofUpload(attempt.current, abort.signal, undefined, {
        ...api,
        upload: uploadSignedFile,
      });
      if (!abort.signal.aborted && tokenSessionEpoch() === epoch) setProofId(proof.id);
    } catch (error) {
      if (!abort.signal.aborted)
        setProofError(error instanceof Error ? error.message : 'Không tải được ảnh.');
    } finally {
      if (!abort.signal.aborted) setProofBusy(false);
    }
  }
  async function viewProof(id: number) {
    const epoch = tokenSessionEpoch();
    try {
      const blob = await downloadSignedFile(
        await disputeProofApi(donationId, entry.id).download(id),
      );
      if (tokenSessionEpoch() !== epoch) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'minh-chung-hoan-tien';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setProofError(error instanceof Error ? error.message : 'Không tải được minh chứng.');
    }
  }
  const query = useQuery({
    queryKey: ['api', userId, 'refund-receipt', donationId, entry.id],
    queryFn: ({ signal }) => readReceipt(donationId, entry.id, requestId, signal),
    retry: false,
    refetchInterval: (query) =>
      !selected &&
      !query.state.error &&
      query.state.data?.state !== 'RECEIVED' &&
      Date.now() - openedAt < 10 * 60_000
        ? 5000
        : false,
  });
  const path = receiptPath(donationId, entry.id);
  const mutation = useMutation({
    mutationFn: async (body: ReceiptCommand) => {
      const slot = path + '?version=' + body.expectedVersion;
      try {
        return await financialCommand(userId, slot, body, (key) =>
          writeReceipt(donationId, entry.id, requestId, body, key),
        );
      } catch (error) {
        if (
          error instanceof ApiError &&
          ['DONATION_VERSION_CONFLICT', 'DONATION_STATE_CONFLICT'].includes(error.errorCode ?? '')
        ) {
          clearReconciledCommand(userId, slot);
        }
        throw error;
      }
    },
    onSuccess: () => {
      setReason('');
      setProofId(null);
      setFile(null);
      attempt.current = null;
      setProofError('');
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
    !mutation.isPending &&
    !proofBusy &&
    (selected !== 'NOT_RECEIVED' || !file || proofId !== null);
  return (
    <section className="refund-request" aria-label={`Xác nhận giao dịch #${entry.id}`}>
      <h4>
        Giao dịch #{entry.id} · {moneyLabel(value.amount)}
      </h4>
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
                disabled={mutation.isPending || proofBusy}
                onClick={() => {
                  setSelected(state);
                  mutation.reset();
                }}
              >
                {actionLabels[state] ?? receiptLabels[state]}
              </button>
            ))}
          </div>
          {selected && (
            <div className="api-donation-fields">
              {selected === 'RECEIVED' ? (
                <p>
                  Tôi xác nhận đã nhận đúng {moneyLabel(value.amount)}{' '}
                  {value.source === 'SEPAY_SANDBOX' ? 'trong thử nghiệm.' : 'cho giao dịch này.'}
                </p>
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
                <div>
                  <label className="field">
                    Ảnh minh chứng (không bắt buộc, tối đa 5 MB)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={proofBusy || mutation.isPending || !!file}
                      onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    />
                  </label>
                  <p>Che thông tin tài khoản và giao dịch không liên quan trước khi gửi.</p>
                  {file && <p>{file.name}</p>}
                  {file && !proofId && (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={proofBusy || mutation.isPending}
                      onClick={() => void attachProof()}
                    >
                      {proofBusy ? 'Đang tải…' : 'Tải ảnh minh chứng'}
                    </button>
                  )}
                  {proofId && <p role="status">Ảnh đã được xác minh lưu trữ.</p>}
                  {file && (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={proofBusy || mutation.isPending}
                      onClick={() => {
                        setFile(null);
                        setProofId(null);
                        setProofError('');
                        attempt.current = null;
                      }}
                    >
                      Bỏ ảnh
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                className="button button-primary"
                disabled={!canSubmit}
                onClick={() =>
                  mutation.mutate({
                    expectedVersion: value.version,
                    state: selected,
                    ...(selected === 'RECEIVED' ? {} : { reason: note }),
                    ...(selected === 'NOT_RECEIVED' && proofId ? { proofId } : {}),
                  } as ReceiptCommand)
                }
              >
                {mutation.isPending ? 'Đang gửi…' : 'Xác nhận gửi'}
              </button>
            </div>
          )}
        </>
      )}
      {proofError && <p role="alert">{proofError}</p>}
      {mutation.isError && (
        <p role="alert" className="api-donation-problem">
          {mutation.error instanceof Error
            ? mutation.error.message
            : 'Chưa xác định được kết quả. Hãy kiểm tra lại.'}
        </p>
      )}
      <TransactionStatusButton
        busy={query.isFetching}
        disabled={mutation.isPending || proofBusy}
        updatedAt={query.dataUpdatedAt}
        onCheck={() => void query.refetch()}
      />
      {value.history.length > 0 && (
        <details>
          <summary>Lịch sử xác nhận (tối đa 50 cập nhật mới nhất)</summary>
          <ul>
            {value.history.map((event) => (
              <li key={event.id}>
                {receiptLabels[event.state]} ·{' '}
                {formatVietnamDateTime(event.recordedAt, 'utc') ?? 'Chưa rõ'}
                {event.reason && <p>{event.reason}</p>}
                {event.proofId != null && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => void viewProof(event.proofId!)}
                  >
                    Tải minh chứng
                  </button>
                )}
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
    queryKey: [
      'api',
      props.userId,
      'refund-receipt-entries',
      props.donationId,
      props.donationVersion,
    ],
    queryFn: async ({ signal }) => {
      const entries: Entry[] = [];
      for (let page = 0; page < 100; page += 1) {
        const result = await donationApi.history(props.donationId, page, signal);
        entries.push(
          ...result.content.filter((entry) =>
            ['REFUND_TRANSFER', 'SANDBOX_REFUND'].includes(entry.kind),
          ),
        );
        if (result.last) return [...new Map(entries.map((entry) => [entry.id, entry])).values()];
      }
      throw new Error('Lịch sử quá dài. Chưa thể xác minh đầy đủ các giao dịch.');
    },
    retry: false,
  });
  if (query.isPending) return <p>Đang tải các lần hoàn tiền…</p>;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="lịch sử hoàn tiền"
        retry={() => void query.refetch()}
      />
    );
  const entries = query.data.filter((entry) => entry.refundRequestId === props.requestId);
  if (!entries.length)
    return (
      <div>
        <p>Chưa tải được giao dịch đã ghi nhận.</p>
        <TransactionStatusButton
          busy={query.isFetching}
          updatedAt={query.dataUpdatedAt}
          onCheck={() => void query.refetch()}
        />
      </div>
    );
  return (
    <>
      {entries.map((entry) => (
        <TransferReceipt key={entry.id} {...props} entry={entry} />
      ))}
    </>
  );
}
