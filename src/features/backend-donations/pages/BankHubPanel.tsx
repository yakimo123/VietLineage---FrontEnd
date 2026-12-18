import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { Badge } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { sepayApi, type BankAccount, type LinkPurpose } from '../sepay-repository';
import { BankTransactionsPanel } from './BankTransactionsPanel';
import type { Donation } from '../model';
import { BankHostedDialog } from './BankHostedDialog';

export function BankProblem({ error, retry }: { error: unknown; retry?: () => void }) {
  const code = error instanceof ApiError ? error.errorCode : null;
  const description =
    code === 'DONATION_BANK_LINK_REQUIRED'
      ? 'Quản trị viên cần liên kết và cho phép sử dụng tài khoản ngân hàng trước khi nhận đóng góp.'
      : code === 'DONATION_BANK_LINK_CONFLICT'
        ? 'Thông tin liên kết vừa thay đổi hoặc đang có yêu cầu khác. Tải lại rồi kiểm tra trước khi gửi lại.'
        : code === 'DONATION_BANK_UNAVAILABLE' || code === 'DONATION_SEPAY_UNAVAILABLE'
          ? 'Kết nối ngân hàng hiện chưa sẵn sàng. Hãy thử lại sau; chưa có xác nhận liên kết thành công.'
          : undefined;
  return (
    <WorkspaceProblem
      error={error}
      scope="kết nối ngân hàng"
      compact
      description={description}
      retry={retry}
    />
  );
}

const states: Record<BankAccount['state'], string> = {
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Chưa hoạt động',
  UNLINKED: 'Đã ngắt liên kết',
  SUSPENDED: 'Tạm dừng',
};

export function BankHubPanel({
  donations,
  onUpdated,
  fundsPanel,
}: {
  donations: Donation[];
  onUpdated: () => void;
  fundsPanel?: ReactNode;
}) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [epoch] = useState(tokenSessionEpoch);
  const [watchUntil, setWatchUntil] = useState(0);
  const [hosted, setHosted] = useState<{
    url: string;
    expiresAt: number;
    purpose: LinkPurpose;
    accountId?: number;
    versions: Map<number, number>;
  } | null>(null);
  const [hostedOpen, setHostedOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    purpose: LinkPurpose;
    account?: BankAccount;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [opened] = useState(() => Date.now());
  const [now, setNow] = useState(opened);
  const expiryChecked = useRef<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const key = ['api', userId, 'donation-bank-hub', clanId] as const;
  const status = useQuery({
    queryKey: [...key, 'status'],
    queryFn: ({ signal }) => sepayApi.status(clanId, signal),
    retry: false,
    refetchInterval: (query) =>
      !query.state.error &&
      query.state.data?.enabled &&
      Date.now() <
        Math.max(
          watchUntil,
          Math.min(Date.parse(query.state.data.pendingUntil ?? ''), opened + 600_000) || 0,
        )
        ? 5000
        : false,
  });
  const pendingUntil = status.data?.state === 'PENDING' ? status.data.pendingUntil : null;
  useEffect(() => {
    if (
      status.isSuccess &&
      pendingUntil &&
      now >= Date.parse(pendingUntil) &&
      expiryChecked.current !== pendingUntil
    ) {
      // A session can outlast the bounded polling window, including after a page reload.
      // Ask BE once at expiry; the client clock must never unlock a new request by itself.
      expiryChecked.current = pendingUntil;
      void status.refetch();
    }
  }, [now, pendingUntil, status.isSuccess, status.refetch]);
  const accounts = useInfiniteQuery({
    queryKey: [...key, 'accounts'],
    enabled: status.data?.enabled === true,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => sepayApi.accounts(clanId, pageParam, signal),
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
    refetchInterval: () =>
      Date.now() <
      Math.max(
        watchUntil,
        Math.min(Date.parse(status.data?.pendingUntil ?? ''), opened + 600_000) || 0,
      )
        ? 5000
        : false,
  });
  const list = accounts.data?.pages.flatMap((page) => page.content) ?? [];
  const verifiedKey = list.map((account) => `${account.id}:${account.version}`).join(',');
  useEffect(() => {
    if (!hosted) return;
    const current = accounts.data?.pages.flatMap((page) => page.content) ?? [];
    const changed = current.some((account) => {
      if (hosted.purpose === 'UNLINK_BANK_ACCOUNT')
        return account.id === hosted.accountId && ['UNLINKED', 'INACTIVE'].includes(account.state);
      return (
        (hosted.accountId == null || account.id === hosted.accountId) &&
        account.state === 'ACTIVE' &&
        account.authorizedByCurrentOwner &&
        account.version > (hosted.versions.get(account.id) ?? -1)
      );
    });
    if (changed) {
      setHostedOpen(false);
      setHosted(null);
      setWatchUntil(0);
      setNotice(
        hosted.purpose === 'UNLINK_BANK_ACCOUNT'
          ? 'Ngân hàng đã xác nhận ngắt liên kết.'
          : 'Tài khoản ngân hàng đã được xác minh và cấp quyền nhận đóng góp.',
      );
    }
  }, [accounts.data, hosted]);
  useEffect(() => {
    // Newly verified provider accounts materialize as selectable receiving funds on the server.
    void client.invalidateQueries({ queryKey: ['api', userId, 'donation-funds', clanId] });
  }, [clanId, client, userId, verifiedKey]);
  async function reload() {
    await Promise.all([status.refetch(), accounts.refetch()]);
  }
  const command = useMutation({
    gcTime: 0,
    mutationFn: async (input: { purpose: LinkPurpose; account?: BankAccount }) => {
      if (!status.data?.enabled) throw new Error('Kết nối ngân hàng chưa được bật.');
      const result = await sepayApi.link(
        clanId,
        status.data.version,
        input.purpose,
        status.data.environment,
        input.account?.id,
      );
      if (tokenSessionEpoch() !== epoch) return;
      setHosted({
        url: result.hostedLinkUrl,
        expiresAt: Date.parse(result.expiresAt),
        purpose: input.purpose,
        accountId: input.account?.id,
        versions: new Map(list.map((account) => [account.id, account.version])),
      });
      setHostedOpen(true);
      setWatchUntil(Math.min(Date.parse(result.expiresAt), Date.now() + 10 * 60_000));
      setConfirmation(null);
      setNotice(
        input.purpose === 'UNLINK_BANK_ACCOUNT'
          ? 'Đã yêu cầu ngắt liên kết và tạm dừng nhận mới. Mở trang SePay để hoàn tất.'
          : 'Hoàn tất liên kết trong cửa sổ SePay. Tài khoản chỉ nhận đóng góp sau khi hệ thống xác minh từ ngân hàng.',
      );
      await reload();
      onUpdated();
    },
    onError: () => {
      setHosted(null);
      setConfirmation(null);
      void reload();
    },
  });
  const refresh = useMutation({
    mutationFn: (account: BankAccount) => sepayApi.refresh(clanId, account.id, account.version),
    onSettled: () => {
      void reload();
      onUpdated();
    },
  });
  const busy = command.isPending || refresh.isPending;
  const compactDisabled = status.isSuccess && !status.data.enabled;
  const stateLabel =
    status.data?.state === 'CONNECTED'
      ? 'Đã kết nối'
      : status.data?.state === 'PENDING'
        ? 'Đang chờ hoàn tất liên kết'
        : status.data?.state === 'REAUTHORIZATION_REQUIRED'
          ? 'Cần cấp quyền lại'
          : 'Chưa liên kết';
  const stateTone =
    status.data?.state === 'CONNECTED'
      ? 'green'
      : status.data?.state === 'PENDING' || status.data?.state === 'REAUTHORIZATION_REQUIRED'
        ? 'gold'
        : 'neutral';
  const showCheckButton =
    status.isSuccess &&
    (status.data.state !== 'DISCONNECTED' || hosted !== null || list.length > 0);
  const showAuthNotice =
    status.isSuccess &&
    status.data.authorizationRequired &&
    (status.data.state === 'REAUTHORIZATION_REQUIRED' || list.length > 0);
  return (
    <div className="api-banking-workspace">
      <div className="api-banking-grid">
        <section
          className={`card sepay-bank-panel${compactDisabled ? ' is-compact-disabled' : ''}`}
          aria-labelledby="sepay-bank-title"
        >
          {compactDisabled ? (
            <div className="sepay-bank-compact-row">
              <strong id="sepay-bank-title">Kết nối ngân hàng tự động (SePay)</strong>
              <span>
                Kết nối SePay chưa được bật. Bạn vẫn có thể khai báo tài khoản nhận và ghi nhận đối
                chiếu thủ công.
              </span>
            </div>
          ) : (
            <div className="donation-section-heading sepay-bank-head">
              <div>
                <div className="sepay-bank-title-row">
                  <h2 id="sepay-bank-title" className="sepay-panel-title">
                    <ShieldCheck size={19} aria-hidden="true" />
                    Ngân hàng nhận đóng góp
                  </h2>
                  {status.isSuccess && status.data.enabled && (
                    <Badge tone={stateTone}>{stateLabel}</Badge>
                  )}
                </div>
                <p>Liên kết qua SePay để tự động ghi nhận chuyển khoản đúng mã và số tiền.</p>
              </div>
            </div>
          )}
          {status.isPending ? (
            <p role="status">Đang kiểm tra kết nối ngân hàng…</p>
          ) : status.isError ? (
            <BankProblem error={status.error} retry={() => void status.refetch()} />
          ) : !status.data.enabled ? null : (
            <>
              <p className="sepay-provider-line">
                <strong>Cổng thanh toán SePay</strong> ·{' '}
                {status.data.state === 'CONNECTED'
                  ? 'Tự động đồng bộ và đối chiếu giao dịch'
                  : 'Liên kết tài khoản ngân hàng của dòng họ để bật đối chiếu tự động'}
              </p>
              {showAuthNotice && (
                <p className="sepay-auth-note" role="status">
                  Chủ dòng họ hiện tại cần cấp quyền cho tài khoản nhận đóng góp.
                </p>
              )}
              {pendingUntil && (
                <div className="sepay-confirmation" role="status">
                  <p>
                    Phiên liên kết trước vẫn đang chờ hoàn tất. Hạn chờ:{' '}
                    {formatServerDateTime(pendingUntil, 'utc')} (giờ Việt Nam).
                  </p>
                  {!hosted && (
                    <p>
                      Bạn đã rời trang hoặc tải lại nên trang không còn link tạm của phiên trước.
                      Nếu cửa sổ SePay vẫn mở, hãy hoàn tất tại đó; nếu đã đóng, chờ phiên hết hạn
                      để tạo liên kết mới.
                    </p>
                  )}
                  <p>
                    {now < Date.parse(pendingUntil)
                      ? `Còn khoảng ${Math.ceil((Date.parse(pendingUntil) - now) / 60_000)} phút. Hệ thống sẽ kiểm tra lại khi hết hạn.`
                      : 'Đã đến hạn chờ. Hệ thống đang kiểm tra lại; nếu chưa cập nhật, bấm Kiểm tra kết nối.'}
                  </p>
                </div>
              )}
              {accounts.isPending ? (
                <p role="status">Đang tải tài khoản đã liên kết…</p>
              ) : accounts.isError ? (
                <BankProblem error={accounts.error} retry={() => void accounts.refetch()} />
              ) : !list.length ? (
                <p className="sepay-empty-note">Chưa có tài khoản ngân hàng đã liên kết.</p>
              ) : (
                <ul className="sepay-accounts">
                  {list.map((account) => (
                    <li key={account.id}>
                      <div>
                        <strong>
                          {account.bankCode} · {account.maskedAccountNumber}
                        </strong>
                        <span>{account.holderName}</span>
                        <small>
                          {states[account.state]} ·{' '}
                          {account.authorizedByCurrentOwner
                            ? 'Đã được chủ dòng họ cấp quyền'
                            : 'Cần chủ dòng họ cấp quyền'}
                        </small>
                      </div>
                      <div className="sepay-account-actions">
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={busy}
                          onClick={() => refresh.mutate(account)}
                        >
                          Đồng bộ tài khoản
                        </button>
                        {account.state === 'ACTIVE' && account.authorizedByCurrentOwner ? (
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={busy}
                            onClick={() => {
                              setHosted(null);
                              setConfirmation({ purpose: 'UNLINK_BANK_ACCOUNT', account });
                            }}
                          >
                            Ngắt liên kết
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={busy}
                            onClick={() => {
                              setHosted(null);
                              setConfirmation({ purpose: 'REACTIVATE_BANK_ACCOUNT', account });
                            }}
                          >
                            Cấp quyền lại
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {accounts.hasNextPage && (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={accounts.isFetchingNextPage}
                  onClick={() => void accounts.fetchNextPage()}
                >
                  Xem thêm tài khoản
                </button>
              )}
              <div className="sepay-account-actions">
                {/* “Tạo đợt đóng góp” is the page's one bold button. */}
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy || status.data.state === 'PENDING'}
                  onClick={() => {
                    setHosted(null);
                    setConfirmation(null);
                    command.mutate({ purpose: 'LINK_BANK_ACCOUNT' });
                  }}
                >
                  {command.isPending ? 'Đang tạo liên kết…' : 'Liên kết ngân hàng'}
                </button>
                {showCheckButton && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy || status.isFetching || accounts.isFetching}
                    onClick={() => void reload()}
                  >
                    Kiểm tra kết nối
                  </button>
                )}
              </div>
              {confirmation && (
                <div
                  className="sepay-confirmation"
                  role="group"
                  aria-label="Xác nhận yêu cầu ngân hàng"
                >
                  <p>
                    {confirmation.purpose === 'UNLINK_BANK_ACCOUNT'
                      ? 'Ngắt liên kết sẽ tạm dừng nhận đăng ký mới qua tài khoản này ngay khi yêu cầu được chấp nhận. Các khoản đã chuyển vẫn cần được đối chiếu.'
                      : 'Bạn sẽ mở trang SePay để cho phép quản lý giao dịch. VietLineage không yêu cầu mật khẩu ngân hàng.'}
                  </p>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => command.mutate(confirmation)}
                  >
                    {busy ? 'Đang tạo yêu cầu…' : 'Tiếp tục qua SePay'}
                  </button>{' '}
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => setConfirmation(null)}
                  >
                    Hủy
                  </button>
                </div>
              )}
              {hosted && hosted.expiresAt > now && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setHostedOpen(true)}
                >
                  Tiếp tục phiên liên kết
                </button>
              )}
              {hosted && hosted.expiresAt <= now && (
                <p role="status">
                  Trang liên kết đã hết hạn. Kiểm tra kết nối trước khi tạo yêu cầu mới.
                </p>
              )}
              {notice && (
                <p className="sepay-hosted-notice" role="status">
                  {notice}
                </p>
              )}
              {command.isError && <BankProblem error={command.error} />}
              {refresh.isError && <BankProblem error={refresh.error} />}
            </>
          )}
        </section>
        {fundsPanel}
      </div>
      {status.isSuccess && status.data.enabled && (
        <BankTransactionsPanel
          donations={donations}
          connected={status.data.state !== 'DISCONNECTED'}
          onUpdated={onUpdated}
        />
      )}
      {hostedOpen && hosted && status.isSuccess && accounts.isSuccess && status.data.enabled && (
        <BankHostedDialog
          key={hosted.url}
          url={hosted.url}
          expiresAt={hosted.expiresAt}
          environment={status.data.environment}
          onClose={() => setHostedOpen(false)}
          onSync={() => void reload()}
        />
      )}
    </div>
  );
}
