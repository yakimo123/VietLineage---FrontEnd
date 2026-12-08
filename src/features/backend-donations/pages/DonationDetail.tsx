import { TransactionStatusButton } from './TransactionStatusButton';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, History, Landmark, ReceiptText } from 'lucide-react';
import { MoneyInput } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { useEventDetail } from '@/features/backend-events/pages/queries';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { donationApi } from '../repository';
import { financialCommand } from '../idempotency';
import { donationImageProblem, sendDonationImage } from '../donation-images';
import { hasControlCharacter } from '../forms';
import {
  assertDonationScope,
  moneyLabel,
  parseMoney,
  type Campaign,
  type Donation,
} from '../model';
import {
  bankTime,
  donationLabel,
  donationTone,
  donorText,
  entryText,
  groupDigits,
} from './donation-text';
import { DonationDialog } from './DonationDialogs';
import { DateTimeField } from '@/features/backend-common/DateTimeField';

const stateTexts: Record<NonNullable<Donation['status']>, string> = {
  PENDING:
    'Đang chờ xác nhận giao dịch. Giao dịch đúng mã và số tiền sẽ được ghi nhận tự động; khoản chưa khớp cần được kiểm tra. Mở mã QR hay bấm chuyển khoản chưa có nghĩa là tiền đã được ghi nhận.',
  SUCCESS: 'Khoản đóng góp đã được xác nhận nhận tiền.',
  FAILED: 'Quản trị viên không ghi nhận khoản này. Lý do có trong lịch sử bên dưới.',
  REFUNDED: 'Khoản này đã được hoàn tiền.',
};

type Decision = 'confirm' | 'reject';

/**
 * Read the current donation while the dialog is open. SePay receipts arrive independently
 * of the ledger snapshot; manually recorded transfers retain their evidence/review flow.
 */
export function DonationDetailDialog({
  donation: listedDonation,
  targetIssueId,
  campaign,
  owner,
  mine,
  onClose,
  onChanged,
  onPayment,
}: {
  donation: Donation;
  targetIssueId?: number;
  campaign?: Campaign;
  /** A clan manager, who may confirm or decline a waiting donation. */
  owner: boolean;
  /** The signed-in account made this donation. */
  mine: boolean;
  onClose: () => void;
  onChanged: (text: string) => void;
  onPayment: () => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [epoch] = useState(tokenSessionEpoch);
  const [openedAt] = useState(Date.now);
  function assertSession() {
    if (tokenSessionEpoch() !== epoch)
      throw new ApiError('Phiên tài khoản đã thay đổi. Hãy mở lại khoản đóng góp.', 401);
  }
  const detail = useQuery({
    queryKey: ['api', userId, 'donations', 'detail', clanId, listedDonation.id, epoch],
    queryFn: async ({ signal }) => {
      assertSession();
      return assertDonationScope(await donationApi.detail(listedDonation.id, signal), {
        id: listedDonation.id,
        clanId,
      });
    },
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.status === 'PENDING' &&
      !query.state.error &&
      tokenSessionEpoch() === epoch &&
      Date.now() < openedAt + 35 * 60_000
        ? 4000
        : false,
    refetchOnWindowFocus: false,
  });
  const donation = detail.data ?? listedDonation;
  const waiting = donation.origin === 'MVP_RECORDED' && donation.status === 'PENDING';
  useEffect(() => {
    if (
      !detail.isSuccess ||
      (detail.data.version === listedDonation.version &&
        detail.data.status === listedDonation.status)
    )
      return;
    void client.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'api' &&
        query.queryKey[1] === userId &&
        (query.queryKey[2] === 'donation-summary' ||
          (query.queryKey[2] === 'donations' &&
            ['clan', 'mine'].includes(String(query.queryKey[3])))),
    });
  }, [
    client,
    detail.data,
    detail.isSuccess,
    listedDonation.status,
    listedDonation.version,
    userId,
  ]);
  const history = useQuery({
    queryKey: ['api', userId, 'donations', 'history', clanId, donation.id, donation.version, epoch],
    queryFn: ({ signal }) => {
      assertSession();
      return donationApi.history(donation.id, 0, signal);
    },
    enabled: detail.isSuccess,
    retry: false,
  });
  const issue = useQuery({
    queryKey: ['api', userId, 'donation-notice-issue', donation.id, targetIssueId, epoch],
    enabled: detail.isSuccess && targetIssueId !== undefined,
    queryFn: async ({ signal }) => {
      assertSession();
      for (let page = 0; page < 100; page += 1) {
        const result = await donationApi.issues(donation.id, page, signal);
        const target = result.content.find((entry) => entry.id === targetIssueId);
        if (target) return target;
        if (result.last) break;
      }
      throw new Error('Không tìm thấy phản ánh từ thông báo.');
    },
    retry: false,
  });
  const bank = useQuery({
    queryKey: ['api', userId, 'donations', 'instructions', clanId, donation.id, epoch],
    queryFn: ({ signal }) => {
      assertSession();
      return donationApi.instructions(donation.id, signal);
    },
    enabled: detail.isSuccess && mine && waiting,
    retry: false,
    staleTime: 60_000,
  });
  const sepayTransfer = bank.data?.verificationBasis === 'SEPAY_LINKED_ACCOUNT';
  const sepayReceipt = history.data?.content.some((entry) => entry.kind === 'SEPAY_RECEIPT');
  const event = useEventDetail(clanId, campaign?.eventId ?? null);

  const [receipt, setReceipt] = useState<File | null>(null);
  const [decision, setDecision] = useState<Decision>('confirm');
  const [statement, setStatement] = useState<File | null>(null);
  const [amount, setAmount] = useState(String(donation.declaredAmount));
  const [reference, setReference] = useState('');
  const [receivedAt, setReceivedAt] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  // A statement already kept with this donation is not sent again on a retry.
  const kept = useRef<{ file: File; id: number } | null>(null);
  // A note about the last attempt goes away as soon as the form changes.
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setProblem('');
      set(value);
    };
  const dirty = Boolean(receipt || statement || reference || receivedAt || note.trim());

  const sendReceipt = useMutation({
    mutationFn: (file: File) => sendDonationImage(donation, 'receipt', file),
    onSuccess: () => {
      markClean();
      onChanged('Đã gửi ảnh biên nhận. Quản trị viên sẽ đối chiếu sao kê rồi xác nhận.');
    },
  });
  const review = useMutation({
    mutationFn: async (choice: Decision) => {
      const path = `/donations/${donation.id}/reviews`;
      if (choice === 'reject') {
        const body = {
          expectedVersion: donation.version,
          decision: 'REJECT_CLAIM',
          reason: note.trim(),
        };
        return financialCommand(userId, path, body, (key) =>
          donationApi.command(donation.id, 'review', body, key),
        );
      }
      const proofId =
        kept.current?.file === statement
          ? kept.current.id
          : (await sendDonationImage(donation, 'proof', statement!)).id;
      kept.current = { file: statement!, id: proofId };
      // Keeping the image may move the donation on; confirm against the version it has now.
      const current = await donationApi.detail(donation.id);
      const body = {
        expectedVersion: current.version,
        decision: 'CONFIRM_RECEIPT',
        amount: parseMoney(amount),
        proofId,
        bankReference: reference.trim(),
        bankOccurredAt: bankTime(receivedAt),
        reason: note.trim(),
      };
      return financialCommand(userId, path, body, (key) =>
        donationApi.command(donation.id, 'review', body, key),
      );
    },
    onSuccess: (_, choice) => {
      markClean();
      onChanged(
        choice === 'confirm'
          ? `Đã xác nhận nhận ${moneyLabel(parseMoney(amount))}; khoản này được tính vào tổng đã nhận.`
          : 'Đã ghi là không nhận được khoản này; người đóng góp sẽ thấy lý do.',
      );
    },
  });
  const busy = sendReceipt.isPending || review.isPending;
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Thông tin đối chiếu chưa được gửi.',
  });

  const checkReview = (): string => {
    const reason = note.trim();
    if (!reason)
      return decision === 'confirm' ? 'Hãy ghi chú đã đối chiếu thế nào.' : 'Hãy ghi lý do.';
    if (reason.length > 2000 || hasControlCharacter(reason)) return 'Ghi chú tối đa 2.000 ký tự.';
    if (decision === 'reject') return '';
    const image = donationImageProblem(statement);
    if (image)
      return image === 'Hãy chọn một ảnh.'
        ? 'Hãy chọn ảnh sao kê hoặc biên nhận ngân hàng.'
        : image;
    let value: number;
    try {
      value = parseMoney(amount);
    } catch {
      return 'Hãy nhập số tiền đã nhận là số nguyên đồng.';
    }
    if (value !== donation.declaredAmount)
      return 'Số tiền thực nhận phải khớp số đã đăng ký. Hãy nhập đúng số đã đăng ký hoặc ghi là chưa nhận được để đối chiếu lại với người đóng góp.';
    const ref = reference.trim();
    if (!ref || ref.length > 128 || hasControlCharacter(ref))
      return 'Hãy nhập mã giao dịch trên sao kê (tối đa 128 ký tự).';
    if (!bankTime(receivedAt)) return 'Hãy chọn ngày giờ tiền vào tài khoản.';
    return '';
  };

  const campaignName =
    campaign?.name ?? (donation.campaignId == null ? 'Quỹ chung của dòng họ' : 'Đợt đóng góp');
  if (tokenSessionEpoch() !== epoch || detail.isPending || detail.isError)
    return (
      <DonationDialog title="Chi tiết khoản đóng góp" onClose={onClose}>
        {tokenSessionEpoch() !== epoch ? (
          <p role="alert">Phiên tài khoản đã thay đổi. Hãy đóng và mở lại khoản đóng góp.</p>
        ) : detail.isError ? (
          <WorkspaceProblem
            error={detail.error}
            scope="khoản đóng góp"
            retry={() => void detail.refetch()}
          />
        ) : (
          <WorkspaceSkeleton rows={3} label="Đang cập nhật khoản đóng góp…" />
        )}
      </DonationDialog>
    );
  return (
    <DonationDialog
      title="Chi tiết khoản đóng góp"
      eyebrow="SỔ ĐÓNG GÓP"
      busy={busy}
      closing={exit.closing}
      onClose={() => confirmDiscard(exit.requestClose)}
    >
      <dl className="donation-detail-facts">
        <div>
          <dt>Đợt đóng góp</dt>
          <dd>{campaignName}</dd>
        </div>
        <div>
          <dt>Cho sự kiện</dt>
          <dd>
            {!campaign?.eventId ? (
              'Không gắn với sự kiện'
            ) : event.data ? (
              <Link to={`/events/${event.data.id}`}>{event.data.name}</Link>
            ) : event.isPending ? (
              'Đang tải…'
            ) : (
              'Sự kiện của dòng họ'
            )}
          </dd>
        </div>
        <div>
          <dt>Người đóng góp</dt>
          <dd>{donorText(donation, mine)}</dd>
        </div>
        <div>
          <dt>Ngày đăng ký</dt>
          <dd>{formatServerDateTime(donation.createdAt, 'utc') ?? 'Chưa rõ'}</dd>
        </div>
        <div>
          <dt>Số tiền đăng ký</dt>
          <dd>{moneyLabel(donation.declaredAmount)}</dd>
        </div>
        <div>
          <dt>Đã xác nhận nhận</dt>
          <dd>
            {(donation.confirmedAmount ?? 0) > 0
              ? moneyLabel(donation.confirmedAmount)
              : 'Chưa xác nhận'}
          </dd>
        </div>
        <div className="donation-detail-wide">
          <dt>Trạng thái</dt>
          <dd>
            <span
              className={`donation-status donation-status-${donation.status ? donationTone[donation.status] : 'draft'}`}
            >
              <i aria-hidden="true" />
              {donationLabel(donation)}
            </span>
            <span className="donation-detail-state">
              {donation.origin === 'LEGACY_UNRECONCILED'
                ? 'Khoản ghi từ dữ liệu cũ, chưa được đối chiếu.'
                : donation.status === 'SUCCESS' && sepayReceipt
                  ? 'Hệ thống đã tự động đối chiếu giao dịch ngân hàng và ghi nhận khoản đóng góp.'
                  : donation.status
                    ? stateTexts[donation.status]
                    : ''}
            </span>
          </dd>
        </div>
      </dl>

      {mine && waiting && (
        <section className="donation-detail-section" aria-labelledby="donation-receipt-title">
          <h3 id="donation-receipt-title">
            <ReceiptText size={17} aria-hidden="true" />
            {sepayTransfer ? 'Theo dõi chuyển khoản ngân hàng' : 'Chuyển khoản và gửi biên nhận'}
          </h3>
          {bank.data ? (
            <p className="donation-bank-line">
              <Landmark size={16} aria-hidden="true" />
              <span>
                {bank.data.bankSource} · <strong>{groupDigits(bank.data.accountNumber)}</strong> ·{' '}
                {bank.data.holderName}
              </span>
            </p>
          ) : bank.isPending ? (
            <WorkspaceSkeleton rows={1} label="Đang tải thông tin chuyển khoản…" />
          ) : (
            <WorkspaceProblem error={bank.error} scope="thông tin chuyển khoản" compact />
          )}
          {sepayTransfer ? (
            <>
              <p>
                Giao dịch đúng mã và số tiền được xác nhận tự động. Trạng thái tại đây sẽ cập nhật
                khi hệ thống ghi nhận tiền.
              </p>
              <div className="donation-dialog-actions">
                <TransactionStatusButton
                  busy={detail.isFetching || history.isFetching}
                  updatedAt={detail.dataUpdatedAt}
                  onCheck={() => {
                    void detail.refetch();
                    void history.refetch();
                  }}
                />
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => confirmDiscard(onPayment)}
                >
                  Xem mã chuyển khoản
                </button>
              </div>
            </>
          ) : bank.isSuccess ? (
            <>
              <label className="field">
                Ảnh biên nhận chuyển khoản (JPG, PNG hoặc WebP, dưới 5 MB)
                <input
                  className="input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(event) => {
                    setProblem('');
                    setReceipt(event.target.files?.[0] ?? null);
                  }}
                />
              </label>
              <div className="donation-dialog-actions">
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busy}
                  onClick={() => {
                    const issue = donationImageProblem(receipt);
                    setProblem(issue === 'Hãy chọn một ảnh.' ? 'Hãy chọn ảnh biên nhận.' : issue);
                    if (!issue) sendReceipt.mutate(receipt!);
                  }}
                >
                  {sendReceipt.isPending ? 'Đang gửi…' : 'Gửi biên nhận'}
                </button>
              </div>
              {sendReceipt.isError && (
                <WorkspaceProblem error={sendReceipt.error} scope="ảnh biên nhận" compact />
              )}
            </>
          ) : null}
        </section>
      )}

      {owner && waiting && (
        <section className="donation-detail-section" aria-labelledby="donation-review-title">
          <h3 id="donation-review-title">
            <CircleCheck size={17} aria-hidden="true" />
            Đối chiếu khoản này
          </h3>
          {mine && (
            <p className="donation-detail-hint">
              Đây là khoản của chính bạn; sổ sẽ ghi là bạn tự đối chiếu.
            </p>
          )}
          <form
            className="donation-form"
            noValidate
            onSubmit={(submit) => {
              submit.preventDefault();
              const issue = checkReview();
              setProblem(issue);
              if (!issue) review.mutate(decision);
            }}
          >
            <fieldset className="donation-decision" disabled={busy}>
              <legend>Kết quả đối chiếu</legend>
              <label>
                <input
                  type="radio"
                  name="donation-decision"
                  checked={decision === 'confirm'}
                  onChange={() => {
                    setDecision('confirm');
                    setProblem('');
                  }}
                />
                Đã nhận được tiền
              </label>
              <label>
                <input
                  type="radio"
                  name="donation-decision"
                  checked={decision === 'reject'}
                  onChange={() => {
                    setDecision('reject');
                    setProblem('');
                  }}
                />
                Không nhận được tiền
              </label>
            </fieldset>
            <fieldset className="api-donation-fields" disabled={busy}>
              {decision === 'confirm' && (
                <>
                  <label className="field">
                    Ảnh sao kê hoặc biên nhận ngân hàng
                    <input
                      className="input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => edit(setStatement)(event.target.files?.[0] ?? null)}
                    />
                  </label>
                  <label className="field">
                    Số tiền đã nhận
                    <MoneyInput
                      value={amount}
                      maxDigits={12}
                      suffix="VNĐ"
                      noun="Số tiền đã nhận"
                      onChange={edit(setAmount)}
                    />
                  </label>
                  <label className="field">
                    Mã giao dịch trên sao kê
                    <input
                      className="input"
                      value={reference}
                      maxLength={128}
                      autoComplete="off"
                      placeholder="Ví dụ: FT26315123456"
                      onChange={(event) => edit(setReference)(event.target.value)}
                    />
                  </label>
                  <DateTimeField
                    label="Ngày giờ tiền vào tài khoản"
                    value={receivedAt}
                    onChange={(value) => edit(setReceivedAt)(value)}
                  />
                </>
              )}
              <label className="field donation-detail-wide">
                {decision === 'confirm' ? 'Ghi chú đối chiếu' : 'Lý do không ghi nhận'}
                <textarea
                  className="input"
                  rows={2}
                  maxLength={2000}
                  value={note}
                  placeholder={
                    decision === 'confirm'
                      ? 'Ví dụ: Đã đối chiếu sao kê tài khoản quỹ ngày 10/11.'
                      : 'Ví dụ: Không thấy khoản chuyển nào khớp số tiền và nội dung.'
                  }
                  onChange={(event) => edit(setNote)(event.target.value)}
                />
              </label>
            </fieldset>
            <div className="donation-dialog-actions">
              <button type="submit" className="button button-primary" disabled={busy}>
                {review.isPending
                  ? 'Đang gửi…'
                  : decision === 'confirm'
                    ? 'Xác nhận đã nhận tiền'
                    : 'Ghi là không nhận được'}
              </button>
            </div>
          </form>
          {review.isError &&
            (review.error instanceof ApiError &&
            review.error.errorCode === 'DONATION_BANK_POLICY_UNAPPROVED' ? (
              // The server keeps every bank match closed until the clan's bank source is approved.
              <WorkspaceProblem
                error={review.error}
                scope="kết quả đối chiếu"
                compact
                title="Chưa thể ghi nhận đối chiếu sao kê"
                description="Tài khoản ngân hàng nhận đóng góp của dòng họ chưa được phê duyệt nên hệ thống chưa ghi nhận được tiền vào. Chưa có thay đổi nào được ghi cho khoản này; ảnh sao kê đã gửi vẫn được giữ."
              />
            ) : (
              <WorkspaceProblem error={review.error} scope="kết quả đối chiếu" compact />
            ))}
        </section>
      )}

      {problem && (
        <p className="donation-form-error" role="alert">
          {problem}
        </p>
      )}

      {targetIssueId && (
        <section className="donation-detail-section" aria-label="Phản ánh từ thông báo">
          <h3>Phản ánh từ thông báo</h3>
          {issue.isPending ? (
            <p>Đang tải phản ánh…</p>
          ) : issue.isError ? (
            <WorkspaceProblem error={issue.error} scope="phản ánh" />
          ) : (
            issue.data && (
              <div>
                <strong>{entryText(issue.data.kind)}</strong>
                {issue.data.reason && <p>{issue.data.reason}</p>}
              </div>
            )
          )}
        </section>
      )}
      <section className="donation-detail-section" aria-labelledby="donation-history-title">
        <h3 id="donation-history-title">
          <History size={17} aria-hidden="true" />
          Lịch sử khoản đóng góp
        </h3>
        {history.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải lịch sử…" />
        ) : history.isError ? (
          <WorkspaceProblem
            error={history.error}
            scope="lịch sử khoản đóng góp"
            compact
            retry={() => void history.refetch()}
          />
        ) : history.data.content.length ? (
          <ol className="donation-history">
            {history.data.content.map((entry) => (
              <li key={entry.id}>
                <strong>
                  {entryText(entry.kind)}
                  {entry.selfReviewed ? ' (người đóng góp tự đối chiếu)' : ''}
                </strong>
                <span>
                  {[
                    formatServerDateTime(entry.recordedAt, 'utc'),
                    entry.amount != null ? moneyLabel(entry.amount) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {entry.reason && <p>{entry.reason}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Chưa có cập nhật nào.</p>
        )}
      </section>
    </DonationDialog>
  );
}
