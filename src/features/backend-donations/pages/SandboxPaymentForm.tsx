import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { financialCommand } from '../idempotency';
import {
  sandboxPaymentApi,
  sandboxPaymentPath,
  sandboxSender,
} from '../sandbox-payment-repository';

export function SandboxPaymentForm({
  id,
  version,
  expired,
  onDirty,
  onBusy,
}: {
  id: number;
  version: number;
  expired: boolean;
  onDirty: (value: boolean) => void;
  onBusy: (value: boolean) => void;
}) {
  const { userId, clanId } = useActiveClan();
  const client = useQueryClient();
  const [epoch] = useState(tokenSessionEpoch);
  const [sender, setSender] = useState('');
  const [problem, setProblem] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const queryKey = ['api', userId, 'donation-sandbox-payment', clanId, id, epoch];
  function assertSession() {
    if (tokenSessionEpoch() !== epoch)
      throw new Error('Phiên tài khoản đã thay đổi. Hãy mở lại khoản đóng góp.');
  }
  const state = useQuery({
    queryKey,
    queryFn: ({ signal }) => {
      assertSession();
      return sandboxPaymentApi.state(id, signal);
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
  const submit = useMutation({
    mutationFn: async () => {
      assertSession();
      if (
        !state.data?.enabled ||
        state.data.environment !== 'SANDBOX' ||
        state.isError ||
        state.data.attempt ||
        uncertain ||
        expired
      )
        throw new Error('Chưa thể tạo giao dịch thử. Hãy kiểm tra lại trạng thái.');
      const parsed = sandboxSender.safeParse(sender);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
      const body = { expectedVersion: version, senderAccountNumber: parsed.data };
      onBusy(true);
      return financialCommand(userId, sandboxPaymentPath(id), body, (key) => {
        assertSession();
        return sandboxPaymentApi.submit(id, body, key);
      });
    },
    onSuccess: (attempt) => {
      if (tokenSessionEpoch() !== epoch) return;
      client.setQueryData(
        queryKey,
        (old: Awaited<ReturnType<typeof sandboxPaymentApi.state>> | undefined) =>
          old ? { ...old, attempt } : old,
      );
      setSender('');
      onDirty(false);
      setProblem('');
    },
    onError: (error) => {
      if (tokenSessionEpoch() !== epoch) return;
      setProblem(error.message);
      // A failed response cannot prove the provider did not create the transaction.
      if (sandboxSender.safeParse(sender).success) {
        setUncertain(true);
        onDirty(false);
        void state.refetch();
      }
    },
    onSettled: () => onBusy(false),
  });
  useEffect(
    () => () => {
      onDirty(false);
      onBusy(false);
    },
    [onDirty, onBusy],
  );
  if (state.isPending) return <p role="status">Đang kiểm tra chế độ chuyển khoản thử…</p>;
  if (state.isError)
    return (
      <WorkspaceProblem
        error={state.error}
        scope="chuyển khoản thử"
        retry={() => void state.refetch()}
      />
    );
  if (!state.data.enabled || state.data.environment !== 'SANDBOX') return null;
  const attempt = state.data.attempt;
  return (
    <section className="sandbox-payment-form" aria-label="Chuyển khoản thử nghiệm">
      <h3>Chuyển khoản thử nghiệm qua SePay</h3>
      <p>
        Không chuyển tiền thật. Tài khoản gửi bên dưới chỉ là ghi chú giả lập, không được ngân hàng
        xác minh hoặc trừ tiền.
      </p>
      {attempt || uncertain ? (
        <>
          <p role="status">
            {attempt?.status === 'SUBMITTED'
              ? 'Đã gửi giao dịch thử tới SePay. Đang chờ ngân hàng báo kết quả hoặc đối soát xác nhận.'
              : 'Chưa có kết quả chắc chắn. Đang chờ đối soát; không tạo thêm giao dịch thử cho khoản này.'}
          </p>
          {attempt && <p>Tài khoản gửi giả lập: {attempt.senderAccountNumber}</p>}
          <button
            type="button"
            className="button button-secondary"
            disabled={state.isFetching || submit.isPending}
            onClick={() => void state.refetch()}
          >
            Kiểm tra giao dịch thử
          </button>
        </>
      ) : expired ? (
        <p>Mã đã hết hạn, không thể chuyển khoản thử.</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setProblem('');
            if (!submit.isPending) submit.mutate();
          }}
        >
          <label htmlFor={`sandbox-sender-${id}`}>Tài khoản gửi giả lập</label>
          <input
            id={`sandbox-sender-${id}`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={32}
            value={sender}
            disabled={submit.isPending}
            aria-describedby={`sandbox-hint-${id}`}
            onChange={(event) => {
              setSender(event.target.value);
              onDirty(Boolean(event.target.value));
              setProblem('');
            }}
          />
          <p id={`sandbox-hint-${id}`}>
            Nhập 6–32 chữ số, ví dụ 0000123456. Số tiền, tài khoản nhận và mã đóng góp giữ nguyên
            như trên.
          </p>
          <button
            className="button button-primary"
            type="submit"
            disabled={submit.isPending || state.isFetching}
          >
            {submit.isPending ? 'Đang gửi giao dịch thử…' : 'Chuyển khoản thử'}
          </button>
        </form>
      )}
      {problem && (
        <p role="alert" className="donation-form-error">
          {problem}
        </p>
      )}
    </section>
  );
}
