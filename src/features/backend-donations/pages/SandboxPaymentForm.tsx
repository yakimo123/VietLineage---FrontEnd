import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { financialCommand } from '../idempotency';
import { sandboxPaymentApi, sandboxPaymentPath } from '../sandbox-payment-repository';
import { moneyLabel } from '../model';

export function SandboxPaymentForm({
  id,
  version,
  amount,
  paymentCode,
  expired,
  onDirty,
  onBusy,
}: {
  id: number;
  version: number;
  amount: number;
  paymentCode?: string | null;
  expired: boolean;
  onDirty: (value: boolean) => void;
  onBusy: (value: boolean) => void;
}) {
  const { userId, clanId } = useActiveClan();
  const client = useQueryClient();
  const [epoch] = useState(tokenSessionEpoch);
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
        throw new Error('Chưa thể gửi giao dịch lúc này. Hãy kiểm tra lại trạng thái.');
      const body = { expectedVersion: version };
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
      onDirty(false);
      setProblem('');
    },
    onError: (error) => {
      if (tokenSessionEpoch() !== epoch) return;
      setProblem(error.message);
      // A failed response cannot prove the provider did not create the transaction.
      setUncertain(true);
      onDirty(false);
      void state.refetch();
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
  if (state.isPending) return <p role="status">Đang kiểm tra cổng chuyển khoản…</p>;
  if (state.isError)
    return (
      <WorkspaceProblem error={state.error} scope="thanh toán" retry={() => void state.refetch()} />
    );
  if (!state.data.enabled || state.data.environment !== 'SANDBOX') return null;
  const attempt = state.data.attempt;
  return (
    <section className="sandbox-payment-form" aria-label="Thanh toán">
      <span className="sandbox-payment-badge">SEPAY SANDBOX</span>
      <h3>Thanh toán</h3>
      <p>Tạo giao dịch qua SePay Sandbox.</p>
      <dl className="sandbox-payment-summary">
        <dt>Số tiền</dt>
        <dd>
          <strong>{moneyLabel(attempt?.amount ?? amount)}</strong>
        </dd>
        {paymentCode && (
          <>
            <dt>Mã giao dịch</dt>
            <dd className="sandbox-payment-code">{paymentCode}</dd>
          </>
        )}
        <dt>Loại giao dịch</dt>
        <dd className="sandbox-payment-credit">Tiền vào (Credit)</dd>
      </dl>
      {attempt || uncertain ? (
        <>
          <p role="status">
            {attempt?.status === 'SUBMITTED'
              ? 'Đã gửi giao dịch thử tới SePay. Đang chờ xác nhận và đối soát.'
              : 'Chưa có kết quả chắc chắn. Đang chờ đối soát; không gửi thêm giao dịch cho khoản này.'}
          </p>
          <button
            type="button"
            className="button button-secondary"
            disabled={state.isFetching || submit.isPending}
            onClick={() => void state.refetch()}
          >
            Kiểm tra trạng thái giao dịch
          </button>
        </>
      ) : expired ? (
        <p>Mã đã hết hạn, không thể gửi giao dịch.</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setProblem('');
            if (!submit.isPending) submit.mutate();
          }}
        >
          <button
            className="button button-primary"
            type="submit"
            disabled={submit.isPending || state.isFetching}
          >
            {submit.isPending ? 'Đang gửi giao dịch…' : 'Giao dịch'}
          </button>
          <p>Chờ SePay xác nhận và đối soát tự động.</p>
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
