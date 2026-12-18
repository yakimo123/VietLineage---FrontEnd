import { TransactionStatusButton } from './TransactionStatusButton';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel, type Donation } from '../model';
import { sepayApi, type BankTransaction } from '../sepay-repository';

const statusLabels: Record<BankTransaction['status'], string> = {
  RECEIVED: 'Đang xử lý',
  CONFIRMED: 'Đã ghi nhận',
  REVIEW_REQUIRED: 'Cần đối chiếu',
  IGNORED: 'Đã bỏ qua',
};
const reasonLabels: Record<string, string> = {
  SANDBOX_REFUND_CONFIRMED: 'Đã đối soát hoàn tiền',
  REFUND_AWAITING_BANK_TIME: 'Đang chờ thời gian giao dịch ngân hàng hợp lệ',
  REFUND_ACCOUNT_MISMATCH: 'Tài khoản nguồn hoàn tiền chưa khớp',
  REFUND_TRANSACTION_MISMATCH: 'Giao dịch hoặc số tiền hoàn chưa khớp',
  REFUND_TIME_MISMATCH: 'Giao dịch ngoài thời hạn lần hoàn tiền',
  REFUND_ALREADY_COMPLETED: 'Lần hoàn tiền này đã được xử lý',
  AMBIGUOUS_REFUND_CODE: 'Nội dung có nhiều mã hoàn tiền',
  REFUND_CODE_MISMATCH: 'Nội dung chưa khớp mã hoàn tiền',
  MISSING_PAYMENT_CODE: 'Chưa tìm thấy mã đóng góp',
  UNKNOWN_PAYMENT_CODE: 'Chưa tìm thấy khoản đóng góp',
  AMBIGUOUS_PAYMENT_CODE: 'Nội dung có nhiều mã đóng góp',
  AMOUNT_MISMATCH: 'Số tiền chưa khớp',
  ACCOUNT_MISMATCH: 'Tài khoản nhận chưa khớp',
  EXPIRED: 'Giao dịch ngoài thời hạn mã',
  NOT_PENDING: 'Khoản đóng góp đã được xử lý',
  CAMPAIGN_CLOSED: 'Đợt đóng góp đã đóng',
  CAMPAIGN_CANCELLED: 'Đợt đóng góp đã hủy',
  INVALID_BANK_TIME: 'Thời gian giao dịch chưa hợp lệ',
  DUPLICATE_TRANSACTION: 'Giao dịch đã được ghi nhận',
};
export function BankTransactionsPanel({
  donations,
  connected = true,
  onUpdated,
}: {
  donations: Donation[];
  connected?: boolean;
  onUpdated: () => void;
}) {
  const { clanId, userId } = useActiveClan();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<BankTransaction | null>(null);
  const [decision, setDecision] = useState<'MATCH' | 'IGNORE'>('MATCH');
  const [donationId, setDonationId] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const transactions = useQuery({
    queryKey: ['api', userId, 'donation-bank-transactions', clanId, page],
    queryFn: ({ signal }) => sepayApi.transactions(clanId, page, signal),
    retry: false,
  });
  const review = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('Hãy chọn giao dịch cần đối chiếu.');
      return sepayApi.review(clanId, selected.id, {
        expectedVersion: selected.version,
        decision,
        reason,
        ...(decision === 'MATCH' ? { donationId: Number(donationId) } : {}),
      });
    },
    onSuccess: () => {
      setNotice(
        decision === 'MATCH'
          ? 'Đã ghi nhận giao dịch cho khoản đóng góp đã chọn.'
          : 'Đã bỏ qua giao dịch trong hàng đối chiếu. Không có tiền nào được hoàn hay chuyển đi.',
      );
      setSelected(null);
      setReason('');
      setDonationId('');
      void transactions.refetch();
      onUpdated();
    },
    onError: () => {
      setSelected(null);
      void transactions.refetch();
    },
  });
  const items = transactions.data?.content ?? [];
  const compactEmpty =
    !connected && !transactions.isPending && !transactions.isError && items.length === 0;
  return (
    <section
      className={`card sepay-bank-panel${compactEmpty ? ' is-compact-empty' : ''}`}
      aria-labelledby="sepay-transactions-title"
    >
      <div className="donation-section-heading">
        <div>
          <h2 id="sepay-transactions-title" className="sepay-panel-title">
            <ArrowLeftRight size={19} aria-hidden="true" />
            Đối soát giao dịch ngân hàng
          </h2>
          <p>
            {compactEmpty
              ? 'Giao dịch ngân hàng sẽ tự động đồng bộ tại đây sau khi bạn liên kết tài khoản SePay ở trên.'
              : 'Giao dịch đúng thông tin được ghi nhận tự động. Kiểm tra các khoản cần đối chiếu trước khi xử lý.'}
          </p>
        </div>
        {!compactEmpty && (
          <TransactionStatusButton
            label="Tải lại giao dịch"
            busy={transactions.isFetching}
            disabled={review.isPending}
            updatedAt={transactions.dataUpdatedAt}
            onCheck={() => {
              setSelected(null);
              void transactions.refetch();
            }}
          />
        )}
      </div>
      {compactEmpty ? null : transactions.isPending ? (
        <p role="status">Đang tải giao dịch…</p>
      ) : transactions.isError ? (
        <WorkspaceProblem
          error={transactions.error}
          scope="giao dịch ngân hàng"
          retry={() => void transactions.refetch()}
        />
      ) : !items.length ? (
        <p className="sepay-empty-note">Chưa có giao dịch ngân hàng.</p>
      ) : (
        <ul className="sepay-accounts sepay-transactions">
          {items.map((item) => {
            const credit = item.direction === 'credit';
            // The bank feed carries no sender; a transfer matched to a donation shows its donor.
            const donor = donations.find((entry) => entry.id === item.donationId)?.donorName;
            const party = donor
              ? credit
                ? donor
                : `Hoàn cho ${donor}`
              : credit
                ? 'Chưa rõ người gửi'
                : 'Chưa rõ người nhận';
            const reasonText = item.reason
              ? (reasonLabels[item.reason] ??
                (item.status === 'REVIEW_REQUIRED'
                  ? 'Cần kiểm tra chi tiết và đối chiếu với khoản đăng ký.'
                  : null))
              : null;
            return (
              <li
                key={item.id}
                className={`sepay-transaction ${credit ? 'is-credit' : 'is-debit'}`}
              >
                <span className="sepay-transaction-icon" aria-hidden="true">
                  {credit ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                </span>
                <div className="sepay-transaction-main">
                  <div className="sepay-transaction-line">
                    <strong>{party}</strong>
                    <span className="sepay-transaction-amount">
                      {credit ? '+' : '−'}
                      {moneyLabel(item.amount)}
                    </span>
                  </div>
                  <span className="sepay-transaction-content">
                    {item.content ? `Nội dung: ${item.content}` : 'Không có nội dung chuyển khoản'}
                  </span>
                  <small>
                    {credit ? 'Tiền vào' : 'Tiền ra'} ·{' '}
                    {formatServerDateTime(item.bankOccurredAt, 'vietnam')} ·{' '}
                    <span className={`sepay-transaction-status is-${item.status.toLowerCase()}`}>
                      {statusLabels[item.status]}
                    </span>
                  </small>
                  {reasonText && <small>{reasonText}</small>}
                </div>
                {item.status === 'REVIEW_REQUIRED' && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={review.isPending || transactions.isFetching}
                    onClick={() => {
                      review.reset();
                      setSelected(item);
                      setReason('');
                      setDonationId('');
                      setDecision('MATCH');
                      setNotice('');
                    }}
                  >
                    Đối chiếu giao dịch
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {transactions.data && transactions.data.totalPages > 1 && (
        <div className="sepay-account-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={!page || review.isPending}
            onClick={() => {
              setSelected(null);
              setPage(page - 1);
            }}
          >
            Trang trước
          </button>
          <span>
            Trang {page + 1} / {transactions.data.totalPages}
          </span>
          <button
            type="button"
            className="button button-secondary"
            disabled={transactions.data.last || review.isPending}
            onClick={() => {
              setSelected(null);
              setPage(page + 1);
            }}
          >
            Trang sau
          </button>
        </div>
      )}
      {selected && (
        <form
          className="donation-form sepay-confirmation"
          onSubmit={(event) => {
            event.preventDefault();
            review.mutate();
          }}
        >
          <h3>Đối chiếu {moneyLabel(selected.amount)}</h3>
          <p>{selected.content}</p>
          <fieldset className="api-donation-fields" disabled={review.isPending}>
            <label className="field">
              Cách xử lý
              <select
                className="select"
                value={decision}
                onChange={(event) => setDecision(event.target.value as 'MATCH' | 'IGNORE')}
              >
                <option value="MATCH">Ghi nhận vào khoản đóng góp</option>
                <option value="IGNORE">Bỏ qua giao dịch</option>
              </select>
            </label>
            {decision === 'MATCH' && (
              <label className="field">
                Khoản đóng góp
                <select
                  className="select"
                  required
                  value={donationId}
                  onChange={(event) => setDonationId(event.target.value)}
                >
                  <option value="">Chọn khoản chờ đối chiếu cùng số tiền</option>
                  {donations
                    .filter(
                      (item) =>
                        item.status === 'PENDING' && item.declaredAmount === selected.amount,
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        Khoản #{item.id} · {moneyLabel(item.declaredAmount)} ·{' '}
                        {formatServerDateTime(item.createdAt, 'utc')}
                      </option>
                    ))}
                </select>
                <small>
                  Danh sách lấy từ các khoản đã tải trong sổ bên dưới. Có thể tải thêm khoản cũ hơn.
                  Hệ thống vẫn kiểm tra tài khoản nhận, thời hạn và trạng thái.
                </small>
              </label>
            )}
            <label className="field">
              Lý do đối chiếu
              <textarea
                className="input"
                required
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <p>
              {decision === 'MATCH'
                ? 'Xác nhận sẽ cập nhật sổ đóng góp khi thông tin hợp lệ.'
                : 'Bỏ qua chỉ đóng việc đối chiếu này, không hoàn tiền cho người chuyển.'}
            </p>
            <div className="donation-dialog-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setSelected(null)}
              >
                Hủy đối chiếu
              </button>
              <button className="button button-primary" type="submit">
                {review.isPending ? 'Đang xử lý…' : 'Xác nhận đối chiếu'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {review.isError && (
        <WorkspaceProblem
          error={review.error}
          scope="đối chiếu giao dịch"
          description="Chưa xác nhận được kết quả. Danh sách đã được tải lại; kiểm tra trạng thái và chọn lại giao dịch trước khi gửi yêu cầu tiếp theo."
          compact
        />
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
