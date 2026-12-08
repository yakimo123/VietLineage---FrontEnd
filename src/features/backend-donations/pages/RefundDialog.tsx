import { TransactionStatusButton } from './TransactionStatusButton';
import { useState } from 'react';
import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoneyInput } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { ApiError } from '@/shared/api/client';
import { DonationDialog } from './DonationDialogs';
import { RefundReceiptPanel } from './RefundReceiptPanel';
import { donationApi } from '../repository';
import { sepayApi } from '../sepay-repository';
import { financialCommand, clearReconciledCommand } from '../idempotency';
import { moneyLabel, parseMoney, type Refund } from '../model';
import { hasControlCharacter } from '../forms';
import { refundableAmount, refundRequestBody } from '../refund-forms';

const labels: Record<string, string> = {
  REQUESTED: 'Chờ duyệt',
  APPROVED: 'Chờ hoàn tiền',
  PARTIALLY_COMPLETED: 'Đã ghi nhận hoàn một phần',
  COMPLETED: 'Đã ghi nhận đủ tiền hoàn',
  REJECTED: 'Đã từ chối',
  WITHDRAWN: 'Đã rút yêu cầu',
  RELEASED: 'Đã dừng hoàn',
  PARTIALLY_RELEASED: 'Đã hoàn một phần, phần còn lại đã dừng',
};
const bankNames: Record<string, string> = {
  MB: 'MBBank (MB)',
  VCB: 'Vietcombank (VCB)',
  TCB: 'Techcombank (TCB)',
  BIDV: 'BIDV',
  CTG: 'VietinBank (CTG)',
  ACB: 'ACB',
  VPB: 'VPBank (VPB)',
  TPB: 'TPBank (TPB)',
  OCB: 'OCB',
  MSB: 'MSB',
  STB: 'Sacombank (STB)',
  VIB: 'VIB',
  KLB: 'KienlongBank (KLB)',
  SHB: 'SHB',
  EIB: 'Eximbank (EIB)',
};
const banks = Object.keys(bankNames);
type Action = {
  kind: 'request' | 'approve' | 'reject' | 'withdraw' | 'simulate';
  request?: Refund;
};

export function RefundDialog({
  id,
  targetRequestId,
  owner,
  donor,
  onClose,
  onChanged,
}: {
  id: number;
  targetRequestId?: number;
  owner: boolean;
  donor: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { userId, clanId } = useActiveClan();
  const client = useQueryClient();
  const receiptQueries = {
    type: 'active' as const,
    predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
      queryKey[0] === 'api' &&
      queryKey[1] === userId &&
      queryKey[3] === id &&
      (queryKey[2] === 'refund-receipt-entries' || queryKey[2] === 'refund-receipt'),
  };
  const receiptsFetching = useIsFetching(receiptQueries) > 0;
  const exit = useDialogExit(onClose);
  const [page, setPage] = useState(0);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [bank, setBank] = useState('MB');
  const [account, setAccount] = useState('');
  const [holder, setHolder] = useState('');
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [values, setValues] = useState<Record<number, string>>({});
  const [acknowledged, setAcknowledged] = useState<Record<number, boolean>>({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [lastSimulationId, setLastSimulationId] = useState<number | null>(null);
  const [openedAt] = useState(() => Date.now());
  const query = useQuery({
    queryKey: ['api', userId, 'donation-refunds', id, page, targetRequestId],
    queryFn: async ({ signal }) => {
      const donation = await donationApi.detail(id, signal);
      let refunds = await donationApi.refunds(id, targetRequestId ? 0 : page, signal);
      if (targetRequestId) {
        for (
          let next = 1;
          next < 100 &&
          !refunds.last &&
          !refunds.content.some((request) => request.id === targetRequestId);
          next += 1
        ) {
          refunds = await donationApi.refunds(id, next, signal);
        }
        const target = refunds.content.find((request) => request.id === targetRequestId);
        if (!target) throw new Error('Không tìm thấy yêu cầu hoàn tiền từ thông báo.');
        refunds = { ...refunds, content: [target], last: true };
      }
      if (donation.clanId !== clanId) throw new Error('Khoản đóng góp thuộc dòng họ khác.');
      const transfers = await Promise.all(
        refunds.content.map(async (request) => ({
          requestId: request.id,
          attempts: await donationApi.sandboxTransfers(id, request.id, signal),
        })),
      );
      return { donation, refunds, transfers };
    },
    retry: false,
    refetchInterval: (query) =>
      !query.state.error &&
      Date.now() - openedAt < 10 * 60_000 &&
      query.state.data?.refunds.content.some((request) =>
        ['REQUESTED', 'APPROVED', 'PARTIALLY_COMPLETED'].includes(request.status),
      )
        ? 3000
        : false,
  });
  const connection = useQuery({
    queryKey: ['api', userId, 'refund-bank-environment', clanId],
    queryFn: ({ signal }) => sepayApi.status(clanId, signal),
    enabled: owner,
    retry: false,
  });
  const sandbox = connection.data?.enabled === true && connection.data.environment === 'SANDBOX';
  const available = query.data ? refundableAmount(query.data.donation) : 0;
  const currentPending = query.data?.refunds.content.some((r) => r.status === 'REQUESTED');
  const changes = useUnsavedChanges({
    dirty: Boolean(
      amount ||
      reason ||
      account ||
      holder ||
      Object.values(notes).some(Boolean) ||
      Object.values(values).some(Boolean),
    ),
    pending: busy,
    description: 'Thông tin hoàn tiền chưa được gửi.',
  });
  const mutation = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: async (action: Action) => {
      const data = query.data;
      if (!data || query.isError) throw new Error('Hãy tải lại thông tin hoàn tiền trước khi gửi.');
      const request = action.request;
      let path = `/donations/${id}/refund-requests`;
      if (action.kind === 'request') {
        const body = refundRequestBody(data.donation, { amount, reason, bank, account, holder });
        return financialCommand(userId, path, body, (key) =>
          donationApi.command(id, 'request-refund', body, key),
        );
      }
      if (!request) throw new Error('Chưa chọn yêu cầu hoàn tiền.');
      path += `/${request.id}`;
      if (action.kind === 'simulate') {
        if (!sandbox || !acknowledged[request.id])
          throw new Error('Hãy đánh dấu xác nhận trước khi gửi lệnh hoàn tiền.');
        const value = parseMoney(values[request.id] ?? String(request.outstandingAmount));
        if (value > request.outstandingAmount)
          throw new Error('Số tiền vượt phần được duyệt còn chờ hoàn.');
        const body = {
          expectedVersion: data.donation.version,
          expectedRequestVersion: request.version,
          amount: value,
        };
        path += '/sandbox-transfers';
        return financialCommand(userId, path, body, (key) =>
          donationApi.simulateRefund(id, request.id, body, key),
        );
      }
      const note =
        action.kind === 'withdraw'
          ? 'Người đóng góp rút yêu cầu hoàn tiền.'
          : (notes[request.id] ?? '').trim();
      if (!note || note.length > 2000 || hasControlCharacter(note))
        throw new Error('Nhập lý do duyệt hoặc từ chối, tối đa 2.000 ký tự.');
      const body: Record<string, unknown> = {
        expectedVersion: data.donation.version,
        expectedRequestVersion: request.version,
        reason: note,
      };
      const kind = action.kind === 'withdraw' ? 'withdraw-refund' : 'review-refund';
      path += action.kind === 'withdraw' ? '/withdraw' : '/review';
      if (action.kind !== 'withdraw') {
        body.decision = action.kind === 'approve' ? 'APPROVE' : 'REJECT';
        if (action.kind === 'approve') {
          const value = parseMoney(values[request.id] ?? String(request.requestedAmount));
          if (value > request.requestedAmount) throw new Error('Số tiền duyệt vượt đề nghị.');
          body.amount = value;
        }
      }
      try {
        return await financialCommand(userId, path, body, (key) =>
          donationApi.command(id, kind, body, key, request.id),
        );
      } catch (error) {
        if (error instanceof ApiError && error.errorCode === 'DONATION_VERSION_CONFLICT')
          clearReconciledCommand(userId, path);
        throw error;
      }
    },
    onSuccess: (result, action) => {
      setLastSimulationId(action.kind === 'simulate' && 'id' in result ? result.id : null);
      changes.markClean();
      setAmount('');
      setReason('');
      setAccount('');
      setHolder('');
      setNotes({});
      setValues({});
      setAcknowledged({});
      setNotice(
        action.kind === 'simulate'
          ? 'Đã gửi lệnh hoàn tiền. Chờ hệ thống ngân hàng đối soát; chưa xác nhận đã hoàn tiền.'
          : action.kind === 'request'
            ? 'Đã gửi yêu cầu hoàn tiền, đang chờ quản trị viên duyệt.'
            : 'Đã cập nhật yêu cầu hoàn tiền.',
      );
      void query.refetch();
      onChanged();
    },
    onError: (error) => {
      setProblem(error instanceof Error ? error.message : 'Chưa gửi được yêu cầu.');
      void query.refetch();
    },
  });
  function send(action: Action) {
    if (mutation.isPending) return;
    setProblem('');
    setNotice('');
    mutation.mutate(action);
  }
  return (
    <DonationDialog
      title="Hoàn tiền đóng góp"
      busy={mutation.isPending}
      closing={exit.closing}
      onClose={() => changes.confirmDiscard(exit.requestClose)}
    >
      <p className="donation-dialog-intro">
        Gửi đề nghị và theo dõi từng lần hoàn tiền. Tài khoản nhận hoàn do bạn khai báo, chưa được
        ngân hàng xác minh.
      </p>
      {problem && (
        <p role="alert" className="api-donation-problem">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status">
          {lastSimulationId !== null &&
          query.data?.transfers.some((r) =>
            r.attempts.some((a) => a.id === lastSimulationId && a.status === 'CONFIRMED'),
          )
            ? 'Đã đối soát tiền hoàn. Chờ người nhận xác nhận.'
            : notice}
        </p>
      )}
      {owner && connection.isError && (
        <WorkspaceProblem
          error={connection.error}
          scope="kết nối hoàn tiền"
          retry={() => void connection.refetch()}
        />
      )}
      {query.isPending ? (
        <p role="status">Đang tải thông tin hoàn tiền…</p>
      ) : query.isError ? (
        <WorkspaceProblem
          error={query.error}
          scope="hoàn tiền"
          retry={() => void query.refetch()}
        />
      ) : (
        query.data && (
          <>
            <div className="refund-totals">
              <span>
                Đã nhận <strong>{moneyLabel(query.data.donation.confirmedAmount)}</strong>
              </span>
              <span>
                Đã hoàn <strong>{moneyLabel(query.data.donation.refundedAmount)}</strong>
              </span>
              <span>
                Đang giữ để hoàn{' '}
                <strong>{moneyLabel(query.data.donation.reservedRefundAmount)}</strong>
              </span>
            </div>
            {!targetRequestId && donor && available > 0 && !currentPending && (
              <form
                className="donation-form refund-request-form"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  send({ kind: 'request' });
                }}
              >
                <h3>Yêu cầu hoàn tiền</h3>
                <p>Còn được phép đề nghị: {moneyLabel(available)}.</p>
                <fieldset className="api-donation-fields" disabled={mutation.isPending}>
                  <label className="field">
                    Số tiền muốn hoàn
                    <MoneyInput
                      value={amount}
                      maxDigits={12}
                      suffix="đ"
                      noun="Số tiền muốn hoàn"
                      onChange={setAmount}
                    />
                  </label>
                  <label className="field">
                    Ngân hàng nhận hoàn
                    <select
                      className="input"
                      value={bank}
                      onChange={(e) => setBank(e.target.value)}
                    >
                      {banks.map((code) => (
                        <option key={code} value={code}>
                          {bankNames[code] ?? code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Số tài khoản nhận hoàn
                    <input
                      className="input"
                      value={account}
                      maxLength={64}
                      autoComplete="off"
                      onChange={(e) => setAccount(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Tên chủ tài khoản nhận hoàn
                    <input
                      className="input"
                      value={holder}
                      maxLength={120}
                      autoComplete="off"
                      onChange={(e) => setHolder(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Lý do hoàn tiền
                    <textarea
                      className="input"
                      value={reason}
                      maxLength={2000}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <p>
                    Kiểm tra kỹ tài khoản trước khi gửi. Thông tin được cố định theo yêu cầu và chỉ
                    bạn cùng quản trị viên được xem.
                  </p>
                  <button type="submit" className="button button-primary">
                    {mutation.isPending ? 'Đang gửi…' : 'Gửi yêu cầu hoàn tiền'}
                  </button>
                </fieldset>
              </form>
            )}
            {donor && currentPending && (
              <p role="status">Bạn có yêu cầu đang chờ duyệt. Có thể rút yêu cầu bên dưới.</p>
            )}
            <section className="refund-requests" aria-label="Danh sách yêu cầu hoàn tiền">
              {!query.data.refunds.content.length && <p>Chưa có yêu cầu hoàn tiền.</p>}
              {query.data.refunds.content.map((request) => {
                const transfers =
                  query.data.transfers.find((r) => r.requestId === request.id)?.attempts ?? [];
                const pending = transfers.some((t) => t.status !== 'CONFIRMED');
                const approved = ['APPROVED', 'PARTIALLY_COMPLETED'].includes(request.status);
                return (
                  <article className="refund-request" key={request.id}>
                    <h3>
                      {labels[request.status] ?? 'Đang cập nhật'} ·{' '}
                      {moneyLabel(request.requestedAmount)}
                    </h3>
                    {request.requestReason && <p>Lý do đề nghị: {request.requestReason}</p>}
                    {request.decisionReason && (
                      <p>Phản hồi của quản trị viên: {request.decisionReason}</p>
                    )}
                    <p>
                      Được duyệt: {moneyLabel(request.approvedAmount)} · Đã hoàn:{' '}
                      {moneyLabel(request.completedAmount)}
                    </p>
                    {request.completedAmount > 0 && (
                      <RefundReceiptPanel
                        donationId={id}
                        donationVersion={query.data.donation.version}
                        requestId={request.id}
                        userId={userId}
                        onChanged={onChanged}
                      />
                    )}
                    {request.destinationAccountNumber ? (
                      <p className="refund-destination">
                        {request.destinationBankCode} · {request.destinationAccountNumber}
                        <br />
                        {request.destinationHolderName}
                      </p>
                    ) : (
                      <p>Yêu cầu cũ chưa có tài khoản nhận hoàn.</p>
                    )}
                    {transfers.length > 0 && (
                      <p>Các lần hoàn dưới đây được đối soát tự động qua hệ thống ngân hàng.</p>
                    )}
                    {transfers.map((t) => (
                      <p role="status" key={t.id}>
                        {moneyLabel(t.amount)} —{' '}
                        {t.status === 'CONFIRMED'
                          ? 'Đã đối soát hoàn tiền'
                          : t.status === 'UNKNOWN'
                            ? 'Chưa rõ kết quả, đang đối soát. Không tạo lần hoàn mới.'
                            : 'Đang chờ đối soát hoàn tiền'}
                      </p>
                    ))}
                    <fieldset className="api-donation-fields" disabled={mutation.isPending}>
                      {owner && (request.status === 'REQUESTED' || (approved && !pending)) && (
                        <>
                          <label className="field">
                            {approved ? 'Số tiền hoàn' : 'Số tiền duyệt hoàn'}
                            <MoneyInput
                              value={
                                values[request.id] ??
                                String(
                                  approved ? request.outstandingAmount : request.requestedAmount,
                                )
                              }
                              maxDigits={12}
                              suffix="đ"
                              noun={approved ? 'Số tiền hoàn' : 'Số tiền duyệt hoàn'}
                              onChange={(digits) =>
                                setValues({
                                  ...values,
                                  [request.id]: digits,
                                })
                              }
                            />
                          </label>
                          {request.status === 'REQUESTED' && (
                            <>
                              <label className="field">
                                Lý do duyệt hoặc từ chối
                                <textarea
                                  className="input"
                                  maxLength={2000}
                                  value={notes[request.id] ?? ''}
                                  onChange={(e) =>
                                    setNotes({ ...notes, [request.id]: e.target.value })
                                  }
                                />
                              </label>
                              <div className="api-donation-actions">
                                <button
                                  className="button button-primary"
                                  type="button"
                                  onClick={() => send({ kind: 'approve', request })}
                                >
                                  Duyệt hoàn tiền
                                </button>
                                <button
                                  className="button button-secondary"
                                  type="button"
                                  onClick={() => send({ kind: 'reject', request })}
                                >
                                  Từ chối yêu cầu
                                </button>
                              </div>
                            </>
                          )}
                          {approved && sandbox && request.destinationAccountNumber && (
                            <>
                              <label className="donation-acknowledgement">
                                <input
                                  type="checkbox"
                                  checked={acknowledged[request.id] ?? false}
                                  onChange={(e) =>
                                    setAcknowledged({
                                      ...acknowledged,
                                      [request.id]: e.target.checked,
                                    })
                                  }
                                />
                                Tôi xác nhận thực hiện lệnh hoàn tiền.
                              </label>
                              <button
                                type="button"
                                className="button button-primary"
                                disabled={!acknowledged[request.id]}
                                onClick={() => send({ kind: 'simulate', request })}
                              >
                                Xác nhận hoàn tiền
                              </button>
                            </>
                          )}
                          {approved && !sandbox && (
                            <p>
                              Hoàn tiền tự động hiện chưa khả dụng cho kết nối ngân hàng này. Vui
                              lòng chuyển khoản hoàn tiền trực tiếp cho người đóng góp.
                            </p>
                          )}
                        </>
                      )}
                      {donor && request.status === 'REQUESTED' && (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => send({ kind: 'withdraw', request })}
                        >
                          Rút yêu cầu hoàn tiền
                        </button>
                      )}
                    </fieldset>
                  </article>
                );
              })}
            </section>
            <div className="api-donation-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={page === 0 || mutation.isPending}
                onClick={() => setPage(page - 1)}
              >
                Trang trước
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={query.data.refunds.last || mutation.isPending}
                onClick={() => setPage(page + 1)}
              >
                Trang tiếp
              </button>
              <TransactionStatusButton
                label="Kiểm tra trạng thái hoàn tiền"
                busy={query.isFetching || receiptsFetching}
                disabled={mutation.isPending}
                updatedAt={query.dataUpdatedAt}
                onCheck={() => {
                  void query.refetch({ cancelRefetch: false });
                  void client.refetchQueries(receiptQueries, { cancelRefetch: false });
                  onChanged();
                }}
              />
            </div>
          </>
        )
      )}
    </DonationDialog>
  );
}
