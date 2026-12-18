import { TransactionStatusButton } from './TransactionStatusButton';
import { parseServerTime } from '@/shared/lib/vietnam-time';
import { useEffect, useState } from 'react';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { assertDonationScope, moneyLabel } from '../model';
import { donationApi } from '../repository';
import { DonationDialog } from './DonationDialogs';
import { donationStatusText } from './donation-text';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { SandboxPaymentForm } from './SandboxPaymentForm';

/** Bank Hub returns business-local dates, unlike its hosted-link UTC expirations. */
export const paymentDeadline = (value: string) => parseServerTime(value, 'vietnam');

export function PaymentDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  const [copyState, setCopyState] = useState('');
  const [epoch] = useState(tokenSessionEpoch);
  const [sandboxDirty, setSandboxDirty] = useState(false);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const sandboxKey = ['api', userId, 'donation-sandbox-payment', clanId, id, epoch];
  const sandboxFetching = useIsFetching({ queryKey: sandboxKey, exact: true }) > 0;
  const changes = useUnsavedChanges({
    dirty: sandboxDirty,
    pending: sandboxBusy,
    description: 'Giao dịch thử nghiệm chưa được gửi.',
  });
  const close = () => {
    if (!sandboxBusy) changes.confirmDiscard(onClose);
  };
  function assertSession() {
    if (tokenSessionEpoch() !== epoch)
      throw new Error('Phiên tài khoản đã thay đổi. Hãy mở lại khoản đóng góp.');
  }
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const detail = useQuery({
    queryKey: ['api', userId, 'donations', 'payment', clanId, id],
    queryFn: async ({ signal }) => {
      assertSession();
      return assertDonationScope(await donationApi.detail(id, signal), { id, clanId });
    },
    retry: false,
    refetchInterval: (query) => {
      const saved = client.getQueryData<Awaited<ReturnType<typeof donationApi.instructions>>>([
        'api',
        userId,
        'donation-instructions',
        clanId,
        id,
      ]);
      const until = saved?.expiresAt ? paymentDeadline(saved.expiresAt) : started + 35 * 60_000;
      return query.state.data?.status === 'PENDING' &&
        !query.state.error &&
        Date.now() < Math.min(until, started + 35 * 60_000)
        ? 4000
        : false;
    },
    refetchOnWindowFocus: false,
  });
  const bank = useQuery({
    queryKey: ['api', userId, 'donation-instructions', clanId, id],
    queryFn: ({ signal }) => {
      assertSession();
      return donationApi.instructions(id, signal);
    },
    enabled: detail.isSuccess && detail.data.status === 'PENDING',
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (detail.data?.status && detail.data.status !== 'PENDING') {
      void client.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === 'api' &&
          query.queryKey[1] === userId &&
          ['donations', 'donation-summary'].includes(String(query.queryKey[2])) &&
          query.queryKey[3] !== 'payment',
      });
    }
  }, [client, detail.data?.status, userId]);
  const instruction = bank.data;
  const expires = instruction?.expiresAt ? paymentDeadline(instruction.expiresAt) : null;
  const expired = expires != null && (!Number.isFinite(expires) || now >= expires);
  const amountMismatch =
    instruction?.amount != null && instruction.amount !== detail.data?.declaredAmount;
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState(`Đã sao chép ${label}.`);
    } catch {
      setCopyState('Chưa sao chép được. Hãy chọn và sao chép trực tiếp thông tin bên dưới.');
    }
  }
  return (
    <DonationDialog title="Chuyển khoản đóng góp" busy={sandboxBusy} onClose={close}>
      {tokenSessionEpoch() !== epoch ? (
        <p role="alert">Phiên tài khoản đã thay đổi. Hãy đóng và mở lại khoản đóng góp.</p>
      ) : detail.isPending ? (
        <p role="status">Đang tải khoản đóng góp…</p>
      ) : detail.isError ? (
        <WorkspaceProblem
          error={detail.error}
          scope="khoản đóng góp"
          retry={() => void detail.refetch()}
        />
      ) : detail.data.status !== 'PENDING' ? (
        <div className="sepay-payment-result" role="status">
          <h3>{detail.data.status ? donationStatusText[detail.data.status] : 'Đang cập nhật'}</h3>
          {detail.data.status === 'SUCCESS' && (
            <p>{moneyLabel(detail.data.confirmedAmount)} đã được ghi nhận.</p>
          )}
          <p>Trạng thái được cập nhật từ sổ đóng góp của dòng họ.</p>
        </div>
      ) : bank.isPending ? (
        <p role="status">Đang lấy thông tin chuyển khoản…</p>
      ) : bank.isError ? (
        <WorkspaceProblem
          error={bank.error}
          scope="thông tin chuyển khoản"
          retry={() => void bank.refetch()}
        />
      ) : amountMismatch ? (
        <p role="alert">
          Thông tin số tiền chưa khớp. Chưa thể hiển thị hướng dẫn; hãy tải lại hoặc liên hệ quản
          trị viên.
        </p>
      ) : instruction ? (
        <>
          <p className="donation-dialog-intro">
            Khoản đăng ký đã được lưu. Chuyển đúng số tiền và giữ nguyên nội dung để hệ thống đối
            chiếu.
          </p>
          {instruction.verificationBasis === 'SEPAY_LINKED_ACCOUNT' && !expired && (
            <img
              className="sepay-payment-qr"
              src={instruction.qrUrl ?? undefined}
              alt="QR chuyển khoản đóng góp"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.hidden = true;
                setCopyState(
                  'Chưa tải được QR. Bạn vẫn có thể chuyển khoản bằng thông tin bên dưới.',
                );
              }}
            />
          )}
          {expired ? (
            <p className="donation-form-error" role="status">
              Mã chuyển khoản đã hết hạn. Không tiếp tục chuyển theo mã này. Nếu đã chuyển, hãy chờ
              ghi nhận hoặc liên hệ quản trị viên; đừng chuyển lại.
            </p>
          ) : (
            <dl className="sepay-payment-details">
              <dt>Ngân hàng</dt>
              <dd>{instruction.bankSource}</dd>
              <dt>Chủ tài khoản</dt>
              <dd>{instruction.holderName}</dd>
              <dt>Số tài khoản</dt>
              <dd>
                <span>{instruction.accountNumber}</span>
                <button
                  type="button"
                  className="donation-text-button"
                  onClick={() => void copy('số tài khoản', instruction.accountNumber)}
                >
                  Sao chép số tài khoản
                </button>
              </dd>
              <dt>Số tiền</dt>
              <dd>
                <strong>{moneyLabel(instruction.amount ?? detail.data.declaredAmount)}</strong>
                <button
                  type="button"
                  className="donation-text-button"
                  onClick={() =>
                    void copy('số tiền', String(instruction.amount ?? detail.data.declaredAmount))
                  }
                >
                  Sao chép số tiền
                </button>
              </dd>
              {instruction.transferContent && (
                <>
                  <dt>Nội dung chuyển khoản</dt>
                  <dd>
                    <strong>{instruction.transferContent}</strong>
                    <button
                      type="button"
                      className="donation-text-button"
                      onClick={() =>
                        void copy('nội dung chuyển khoản', instruction.transferContent!)
                      }
                    >
                      Sao chép nội dung
                    </button>
                  </dd>
                </>
              )}
            </dl>
          )}
          {instruction.verificationBasis === 'SEPAY_LINKED_ACCOUNT' && (
            <SandboxPaymentForm
              id={id}
              version={detail.data.version}
              amount={instruction.amount ?? detail.data.declaredAmount}
              paymentCode={instruction.paymentCode}
              expired={expired}
              onDirty={setSandboxDirty}
              onBusy={setSandboxBusy}
            />
          )}
          {instruction.expiresAt && (
            <p>
              Hiệu lực đến {formatServerDateTime(instruction.expiresAt, 'vietnam')} (giờ Việt Nam).
            </p>
          )}
          <p role="status">
            {!expired && now < started + 35 * 60_000
              ? 'Đang chờ đối chiếu giao dịch ngân hàng…'
              : 'Đã dừng kiểm tra tự động. Bạn có thể kiểm tra lại bên dưới.'}
          </p>
          <p>
            Bạn có thể đóng cửa sổ và xem lại trong sổ đóng góp. Việc quét QR hoặc chuyển sang ứng
            dụng ngân hàng chưa xác nhận tiền đã nhận.
          </p>
        </>
      ) : null}
      {copyState && <p role="status">{copyState}</p>}
      <div className="donation-dialog-actions">
        <TransactionStatusButton
          label="Kiểm tra trạng thái giao dịch"
          busy={detail.isFetching || bank.isFetching || sandboxFetching}
          disabled={sandboxBusy || tokenSessionEpoch() !== epoch}
          updatedAt={detail.dataUpdatedAt}
          onCheck={() => {
            void detail.refetch();
            void client.refetchQueries({ queryKey: sandboxKey, exact: true, type: 'active' });
            if (detail.data?.status === 'PENDING' && bank.isError) void bank.refetch();
          }}
        />
        <button
          className="button button-primary"
          type="button"
          disabled={sandboxBusy}
          onClick={close}
        >
          Đóng cửa sổ
        </button>
      </div>
    </DonationDialog>
  );
}
