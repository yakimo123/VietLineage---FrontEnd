import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CircleHelp,
  Clock3,
  Copy,
  Crown,
  GitFork,
  Info,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Badge, PageHeading } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { clearReconciledCommand, financialCommand } from '@/features/backend-donations/idempotency';
import { useRestorationUsage } from '@/features/backend-restoration/queries';
import type { RestorationUsage } from '@/features/backend-restoration/model';
import {
  FREE_PLAN,
  checkoutUrl,
  formatCount,
  formatMoment,
  formatMoney,
  orderStateLabels,
  orderStateTones,
  planName,
  readPaymentReturn,
  usagePercent,
  withoutPaymentParams,
  type ClanSubscription,
  type PaymentReturn,
  type SubscriptionOrder,
  type SubscriptionPlan,
  type SubscriptionUsage,
} from './model';
import { subscriptionApi } from './repository';
import {
  subscriptionKeys,
  useClanSubscription,
  useClanSubscriptionOrders,
  useMySubscriptionOrders,
  useRestorationPackages,
  useSubscriptionPlans,
  useSubscriptionUsage,
} from './queries';
import '@/features/subscription/subscription.css';
import './api-subscription.css';

/** Lỗi máy chủ trả trước khi ghi đơn: bỏ mã chống trùng để lần sau là một yêu cầu mới. */
const notWritten = new Set([
  'SUBSCRIPTION_PAYMENT_UNAVAILABLE',
  'SUBSCRIPTION_PLAN_UNAVAILABLE',
  'SUBSCRIPTION_VERSION_CONFLICT',
  'SUBSCRIPTION_ORDER_STATE_CONFLICT',
  'SUBSCRIPTION_INVALID_REQUEST',
]);
/** Sau khi VNPay đưa người mua về, đọc lại đơn trong tối đa hai phút. */
const RETURN_WATCH_MS = 120_000;
const orderPath = (clanId: number, restorationPackage = false) =>
  `/clans/${clanId}/${restorationPackage ? 'restoration-package-orders' : 'subscription-orders'}`;
const isRestorationPackage = (plan: SubscriptionPlan) =>
  plan.maxTrees === 0 && plan.maxMembers === 0 && (plan.maxRetroRestorations ?? 0) > 0;
const orderIdentity = (
  userId: string,
  clanId: number,
  plan: SubscriptionPlan,
  restorationPackage: boolean,
) => `${userId}:${clanId}:${restorationPackage ? 'restore' : 'plan'}:${plan.code}:${plan.version}`;

/** Rời ứng dụng sang trang VNPay (đường dẫn đã qua `checkoutUrl`). */
function leaveFor(url: string) {
  window.location.assign(url);
}

function CurrentPlanCard({
  current,
  plans,
  onCancel,
}: {
  onCancel?: () => void;
  current: ClanSubscription;
  plans: readonly SubscriptionPlan[];
}) {
  const free = current.planCode === FREE_PLAN;
  const limits = `tối đa ${formatCount(current.maxTrees)} cây gia phả và ${formatCount(current.maxMembers)} hồ sơ`;
  return (
    <section className="card subscription-current" aria-label="Gói hiện tại">
      <div className="subscription-current-info">
        <span className="subscription-crown">
          <Crown size={25} aria-hidden="true" />
        </span>
        <div>
          <p className="subscription-overline">Gói hiện tại của dòng họ</p>
          <h2>
            {planName(current.planCode, plans)}
            <Badge tone="green">Đang sử dụng</Badge>
          </h2>
          <p>
            {free
              ? `Chưa có gói trả phí. Hạn mức miễn phí: ${limits}.`
              : `Hiệu lực từ ${formatMoment(current.startsAt)} đến ${formatMoment(current.endsAt)} · ${limits}.`}
          </p>
          {!free && current.paidThrough && (
            <p>Đã thanh toán đến {formatMoment(current.paidThrough)}.</p>
          )}
          {current.cancellationRequestedAt ? (
            <p role="status">
              Đã hẹn hủy khi hết hạn. Quyền lợi vẫn giữ đến {formatMoment(current.paidThrough)}.
            </p>
          ) : !free && onCancel ? (
            <button type="button" className="button button-secondary" onClick={onCancel}>
              Hủy gói khi hết hạn
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function UsageCards({
  usage,
  restoration,
}: {
  usage: SubscriptionUsage;
  restoration?: RestorationUsage;
}) {
  const items = [
    {
      icon: GitFork,
      label: 'Cây gia phả',
      used: usage.treeCount,
      max: usage.subscription.maxTrees,
      unit: 'cây',
      exceeded: usage.treesExceeded,
    },
    {
      icon: Users,
      label: 'Hồ sơ thành viên',
      used: usage.memberCount,
      max: usage.subscription.maxMembers,
      unit: 'hồ sơ',
      note: 'Tính cả hồ sơ đang lưu trữ trên mọi cây',
      exceeded: usage.membersExceeded,
    },
    ...(restoration && restoration.limit > 0
      ? [
          {
            icon: Sparkles,
            label: 'Phục hồi ảnh AI',
            used: Math.min(restoration.limit, restoration.consumed + restoration.reserved),
            max: restoration.limit,
            unit: 'lượt',
            exceeded: restoration.remaining < 1,
          },
        ]
      : []),
  ];
  return (
    <div className="subscription-usage-grid api-subscription-usage">
      {items.map(({ icon: Icon, label, used, max, unit, note, exceeded }) => (
        <div className="card subscription-usage" key={label}>
          <span>
            <Icon size={18} aria-hidden="true" />
            {label}
            {exceeded && <Badge tone="gold">Vượt hạn mức</Badge>}
          </span>
          <p>
            <strong>{formatCount(used)}</strong>
            <small>
              / {formatCount(max)} {unit}
            </small>
          </p>
          <div
            className="subscription-meter"
            role="meter"
            aria-label={`${label} đã dùng`}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={Math.min(used, max)}
          >
            <i style={{ width: `${usagePercent(used, max)}%` }} />
          </div>
          {note && <small className="muted">{note}</small>}
        </div>
      ))}
    </div>
  );
}

function ReturnNotice({
  pending,
  order,
  watching,
  clanId,
  onOpenClan,
}: {
  pending: PaymentReturn;
  order: SubscriptionOrder | undefined;
  watching: boolean;
  clanId: number;
  onOpenClan: (clanId: number) => void;
}) {
  const state = order?.state;
  // The order may belong to another clan the owner manages; the plan card below is the open one.
  const elsewhere = order !== undefined && order.clanId !== clanId;
  const tone =
    state === 'PAID'
      ? 'is-success'
      : state === 'PENDING' || (!state && watching)
        ? 'is-waiting'
        : 'is-stopped';
  const title =
    state === 'PAID'
      ? 'VietLineage đã nhận thanh toán, gói đã được kích hoạt.'
      : state === 'PAYMENT_REVIEW'
        ? 'Thanh toán cần đối soát thủ công nên gói chưa tự kích hoạt.'
        : state === 'CANCELLED' || state === 'EXPIRED'
          ? 'Đơn không còn chờ thanh toán; gói hiện tại không thay đổi.'
          : watching
            ? 'Đang chờ xác nhận thanh toán với VietLineage…'
            : 'VietLineage chưa nhận được xác nhận thanh toán.';
  const code =
    pending.orderCode.length > 12 ? `${pending.orderCode.slice(0, 12)}…` : pending.orderCode;
  const details = [
    `Đơn ${code}`,
    state ? orderStateLabels[state] : !watching ? 'chưa thấy trong lịch sử đơn của bạn' : '',
    pending.responseCode && pending.responseCode !== '00' && state !== 'PAID'
      ? 'Cổng thanh toán báo giao dịch chưa thành công'
      : '',
    elsewhere ? 'đơn này thuộc một dòng họ khác của bạn' : '',
  ].filter(Boolean);
  return (
    <div className={`api-subscription-return ${tone}`} role="status" aria-live="polite">
      {state === 'PAID' ? (
        <Check size={20} aria-hidden="true" />
      ) : (
        <Clock3 size={20} aria-hidden="true" />
      )}
      <div>
        <strong>{title}</strong>
        <small>
          {details.join(' · ')}. Trạng thái thanh toán được xác nhận từ hệ thống VietLineage.
        </small>
        {elsewhere && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onOpenClan(order.clanId)}
          >
            Mở dòng họ của đơn
          </button>
        )}
      </div>
    </div>
  );
}

function CheckoutDialog({
  plan,
  clanName,
  onClose,
  onPaymentClosed,
  onTransfer,
}: {
  plan: SubscriptionPlan;
  clanName: string;
  onClose: () => void;
  onPaymentClosed: () => void;
  onTransfer: (order: SubscriptionOrder) => void;
}) {
  const { clanId, userId } = useActiveClan();
  const queryClient = useQueryClient();
  const ref = useRef<HTMLDialogElement>(null);
  const { requestClose, exitProps } = useDialogExit(onClose);
  const [accepted, setAccepted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);
  const create = useMutation({
    mutationFn: async () => {
      const restorationPackage = isRestorationPackage(plan);
      const path = orderPath(clanId, restorationPackage);
      const identity = orderIdentity(userId, clanId, plan, restorationPackage);
      let order: SubscriptionOrder;
      try {
        order = await financialCommand(
          identity,
          path,
          { planCode: plan.code, planVersion: plan.version },
          (key) =>
            restorationPackage
              ? subscriptionApi.createRestorationPackageOrder(clanId, plan, key)
              : subscriptionApi.create(clanId, plan, key),
        );
      } catch (error) {
        if (error instanceof ApiError && notWritten.has(error.errorCode ?? ''))
          try {
            clearReconciledCommand(identity, path);
          } catch {
            /* An identical retry with the kept key is still safe. */
          }
        throw error;
      }
      // The order exists now; an unexpected link stops here and the order stays in history.
      if (order.paymentProvider === 'SEPAY' && !order.transfer)
        throw new Error('Chưa có thông tin chuyển khoản cho đơn này. Vui lòng thử lại sau.');
      if (order.paymentProvider !== 'SEPAY') checkoutUrl(order.paymentUrl);
      return order;
    },
    onSuccess: (order) => {
      if (order.paymentProvider === 'SEPAY' && order.transfer) {
        onTransfer(order);
        requestClose();
        return;
      }
      setLeaving(true);
      leaveFor(checkoutUrl(order.paymentUrl));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.orders(userId) });
      void queryClient.invalidateQueries({
        queryKey: ['api', userId, 'restoration', clanId, 'usage'],
      });
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      if (error.errorCode === 'SUBSCRIPTION_PAYMENT_UNAVAILABLE') onPaymentClosed();
      if (error.errorCode === 'SUBSCRIPTION_VERSION_CONFLICT')
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.plans(userId) });
      if (error.errorCode === 'SUBSCRIPTION_ORDER_STATE_CONFLICT')
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.current(userId, clanId) });
    },
  });
  const busy = create.isPending || leaving;
  return (
    <dialog
      className="subscription-dialog"
      {...exitProps}
      ref={ref}
      aria-labelledby="api-subscription-checkout-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) requestClose();
      }}
    >
      <div className="subscription-dialog-top">
        <span className="subscription-dialog-icon">
          <ReceiptText size={24} aria-hidden="true" />
        </span>
        <button
          className="button button-ghost"
          type="button"
          aria-label="Đóng hộp thoại mua gói"
          disabled={busy}
          onClick={requestClose}
        >
          <X size={21} />
        </button>
      </div>
      <p className="eyebrow">
        Thanh toán {isRestorationPackage(plan) ? 'gói lượt phục hồi' : 'gói dịch vụ'}
      </p>
      <h2 id="api-subscription-checkout-title">
        {isRestorationPackage(plan) ? 'Mua thêm lượt phục hồi' : `Mua gói cho ${clanName}`}
      </h2>
      <p className="muted">
        Sau khi tạo đơn, VietLineage sẽ hiển thị hướng dẫn chuyển khoản hoặc mở cổng thanh toán. Gói
        có hiệu lực sau khi hệ thống xác nhận thanh toán.
      </p>
      <div className="subscription-checkout-summary">
        <div>
          <strong>{plan.name}</strong>
          <span>
            {isRestorationPackage(plan)
              ? `${formatCount(plan.maxRetroRestorations ?? 0)} lượt · cộng ngay vào kỳ hiện tại`
              : `${formatCount(plan.durationDays)} ngày · tối đa ${formatCount(plan.maxTrees)} cây và ${formatCount(plan.maxMembers)} hồ sơ`}
          </span>
        </div>
        <strong>{formatMoney(plan.price, plan.currency)}</strong>
      </div>
      <div className="subscription-notice">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          Kiểm tra tài khoản nhận, số tiền, nội dung và môi trường thanh toán trên đơn trước khi trả
          tiền. {isRestorationPackage(plan) ? 'Lượt mua thêm hết hạn cùng kỳ gói hiện tại. ' : ''}
          Mỗi dòng họ chỉ có một đơn chờ thanh toán.
        </p>
      </div>
      <label className="subscription-consent">
        <input
          type="checkbox"
          checked={accepted}
          disabled={busy}
          onChange={(event) => setAccepted(event.target.checked)}
        />
        <span>Tôi hiểu gói chỉ kích hoạt khi VietLineage nhận được xác nhận thanh toán.</span>
      </label>
      {create.isError && (
        <p className="api-subscription-error" role="alert">
          {create.error.message}
        </p>
      )}
      <div className="subscription-dialog-actions">
        <button
          className="button button-secondary"
          type="button"
          disabled={busy}
          onClick={requestClose}
        >
          Để sau
        </button>
        <button
          className="button button-primary"
          type="button"
          disabled={!accepted || busy}
          onClick={() => create.mutate()}
        >
          {leaving
            ? 'Đang mở thanh toán…'
            : create.isPending
              ? 'Đang tạo đơn…'
              : 'Tạo đơn thanh toán'}
          {!busy && <ArrowUpRight size={16} aria-hidden="true" />}
        </button>
      </div>
    </dialog>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="button button-ghost api-subscription-copy"
      aria-label={`Sao chép ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        });
      }}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span>{copied ? 'Đã chép' : 'Chép'}</span>
    </button>
  );
}

function TransferDialog({
  order,
  plans,
  current,
  checking,
  onRefresh,
  onClose,
}: {
  order: SubscriptionOrder;
  plans: readonly SubscriptionPlan[];
  current?: ClanSubscription;
  checking: boolean;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { requestClose, exitProps } = useDialogExit(onClose);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);

  const state = order.state;
  const isPending = state === 'PENDING';
  const isPaid = state === 'PAID';
  const isReview = state === 'PAYMENT_REVIEW';
  const qrHref = (() => {
    if (!order.transfer?.qrUrl) return null;
    try {
      const qr = new URL(order.transfer.qrUrl);
      return qr.protocol === 'https:' && qr.hostname === 'vietqr.app' ? qr.href : null;
    } catch {
      return null;
    }
  })();

  const heading = isPaid
    ? 'Thanh toán thành công!'
    : isReview
      ? 'Giao dịch cần đối soát thủ công'
      : state === 'EXPIRED'
        ? 'Đơn đã hết hạn thanh toán'
        : state === 'CANCELLED'
          ? 'Đơn thanh toán đã bị hủy'
          : 'Thanh toán chuyển khoản';

  const subtitle = isPaid
    ? 'VietLineage đã nhận thanh toán và kích hoạt gói dịch vụ cho dòng họ.'
    : isReview
      ? 'Giao dịch lệch số tiền hoặc đến sau hạn thanh toán nên gói chưa tự kích hoạt.'
      : state === 'EXPIRED'
        ? 'Đơn này đã quá thời hạn thanh toán; gói hiện tại của dòng họ không thay đổi.'
        : state === 'CANCELLED'
          ? 'Đơn đã được hủy; gói hiện tại của dòng họ không thay đổi.'
          : 'Quét mã QR hoặc chuyển khoản đúng số tiền và nội dung. Hệ thống tự động kiểm tra và báo kết quả ngay tại đây.';

  const statusTone = isPaid ? 'is-success' : isPending || isReview ? 'is-waiting' : 'is-stopped';

  return (
    <dialog
      className="subscription-dialog api-subscription-transfer-dialog"
      {...exitProps}
      ref={ref}
      aria-labelledby="api-subscription-transfer-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <section aria-label="Thông tin chuyển khoản mua gói">
        <div className="subscription-dialog-top">
          <span className={`subscription-dialog-icon ${statusTone}`}>
            {isPaid ? (
              <Check size={24} aria-hidden="true" />
            ) : isReview || state === 'EXPIRED' || state === 'CANCELLED' ? (
              <AlertTriangle size={24} aria-hidden="true" />
            ) : (
              <ReceiptText size={24} aria-hidden="true" />
            )}
          </span>
          <div className="api-subscription-transfer-badges">
            <Badge tone={orderStateTones[state]}>{orderStateLabels[state]}</Badge>
            <button
              className="button button-ghost"
              type="button"
              aria-label="Đóng hộp thoại thanh toán"
              onClick={requestClose}
            >
              <X size={21} />
            </button>
          </div>
        </div>

        <p className="eyebrow">Thanh toán</p>
        <h2 id="api-subscription-transfer-title">{heading}</h2>
        <p className="muted">{subtitle}</p>

        <div className={`api-subscription-return ${statusTone}`} role="status" aria-live="polite">
          {isPaid ? (
            <Check size={20} aria-hidden="true" />
          ) : isPending ? (
            <Clock3 size={20} aria-hidden="true" />
          ) : (
            <AlertTriangle size={20} aria-hidden="true" />
          )}
          <div>
            <strong>
              {isPaid
                ? `Đã kích hoạt gói ${planName(order.planCode, plans)}`
                : isPending
                  ? 'Đang chờ VietLineage xác nhận giao dịch…'
                  : orderStateLabels[state]}
            </strong>
            <small>
              {isPaid
                ? 'Hạn mức và thời hạn gói của dòng họ đã được cập nhật.'
                : isPending
                  ? 'Trạng thái tự động làm mới mỗi 4 giây sau khi bạn chuyển khoản.'
                  : 'Bạn có thể đóng cửa sổ này và kiểm tra lại trong lịch sử đơn.'}
            </small>
          </div>
        </div>

        <dl className="subscription-receipt api-subscription-transfer-receipt">
          <div>
            <dt>Mã đơn hàng</dt>
            <dd className="api-subscription-copy-row">
              <strong>{order.orderCode}</strong>
              <CopyButton value={order.orderCode} label="mã đơn" />
            </dd>
          </div>
          <div>
            <dt>Gói dịch vụ</dt>
            <dd>
              <strong>{planName(order.planCode, plans)}</strong>
            </dd>
          </div>
          <div>
            <dt>Số tiền</dt>
            <dd className="api-subscription-copy-row">
              <strong>{formatMoney(order.amount, order.currency)}</strong>
              {isPending && <CopyButton value={String(order.amount)} label="số tiền" />}
            </dd>
          </div>
          {isPending && (
            <div>
              <dt>Hạn thanh toán</dt>
              <dd>{formatMoment(order.paymentExpiresAt)}</dd>
            </div>
          )}
          {isPaid && current && current.planCode === order.planCode && current.startsAt && (
            <>
              <div>
                <dt>Hiệu lực gói</dt>
                <dd>
                  {formatMoment(current.startsAt)} → {formatMoment(current.endsAt)}
                </dd>
              </div>
              <div>
                <dt>Hạn mức áp dụng</dt>
                <dd>
                  {formatCount(current.maxTrees)} cây · {formatCount(current.maxMembers)} hồ sơ
                </dd>
              </div>
            </>
          )}
        </dl>

        {isPending && order.transfer && (
          <div className="api-subscription-transfer-body">
            {qrHref && (
              <div className="api-subscription-qr-box">
                <img src={qrHref} alt="Mã QR chuyển khoản mua gói" width="220" height="220" />
                <small>Quét bằng ứng dụng ngân hàng (VietQR)</small>
              </div>
            )}
            <dl className="subscription-receipt api-subscription-bank-details">
              <div>
                <dt>Ngân hàng</dt>
                <dd>
                  <strong>{order.transfer.bankCode}</strong>
                </dd>
              </div>
              <div>
                <dt>Số tài khoản</dt>
                <dd className="api-subscription-copy-row">
                  <strong>{order.transfer.accountNumber}</strong>
                  <CopyButton value={order.transfer.accountNumber} label="số tài khoản" />
                </dd>
              </div>
              <div>
                <dt>Chủ tài khoản</dt>
                <dd>
                  <strong>{order.transfer.holderName}</strong>
                </dd>
              </div>
              <div>
                <dt>Nội dung chuyển khoản</dt>
                <dd className="api-subscription-copy-row">
                  <strong>{order.transfer.transferContent}</strong>
                  <CopyButton
                    value={order.transfer.transferContent}
                    label="nội dung chuyển khoản"
                  />
                </dd>
              </div>
            </dl>
          </div>
        )}

        <div className="subscription-dialog-actions">
          {isPending ? (
            <>
              <button
                type="button"
                className="button button-secondary"
                disabled={checking}
                onClick={onRefresh}
              >
                <RefreshCw size={15} aria-hidden="true" />
                {checking ? 'Đang kiểm tra…' : 'Kiểm tra ngay'}
              </button>
              <button type="button" className="button button-primary" onClick={requestClose}>
                Đóng thông tin chuyển khoản
              </button>
            </>
          ) : (
            <button type="button" className="button button-primary" onClick={requestClose}>
              {isPaid ? 'Hoàn tất' : 'Đóng'}
            </button>
          )}
        </div>
      </section>
    </dialog>
  );
}

export function ApiSubscriptionPage() {
  const { clanId, clan, isOwner, userId, choose } = useActiveClan();
  const owner = isOwner === true;
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  // Read the VNPay return once, then drop the vnp_* parameters from the address.
  const [returned] = useState(() => readPaymentReturn(location.search));
  const [watchExpired, setWatchExpired] = useState(false);
  const firstSearch = useRef(location.search);
  const stripped = useRef(false);
  useEffect(() => {
    if (!returned || stripped.current) return;
    stripped.current = true;
    navigate({ search: withoutPaymentParams(firstSearch.current) }, { replace: true });
  }, [returned, navigate]);
  useEffect(() => {
    if (!returned) return;
    const timer = setTimeout(() => setWatchExpired(true), RETURN_WATCH_MS);
    return () => clearTimeout(timer);
  }, [returned]);
  const [checkout, setCheckout] = useState<SubscriptionPlan | null>(null);
  const [paymentClosed, setPaymentClosed] = useState(false);
  const [transferOrder, setTransferOrder] = useState<SubscriptionOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ClanSubscription | null>(null);
  const [actionProblem, setActionProblem] = useState<unknown>(null);
  const plans = useSubscriptionPlans(userId);
  const restorationPackages = useRestorationPackages(userId);
  const current = useClanSubscription(userId, clanId);
  const usage = useSubscriptionUsage(userId, clanId, owner);
  const restorationUsage = useRestorationUsage(
    clanId,
    owner && Boolean(current.data) && current.data?.planCode !== FREE_PLAN,
  );
  const [orderSettled, setOrderSettled] = useState(false);
  const [watchingTransfer, setWatchingTransfer] = useState(false);
  const watching = (Boolean(returned) && !watchExpired && !orderSettled) || watchingTransfer;
  const personalOrders = useMySubscriptionOrders(userId, watching, Boolean(returned));
  const orders = useClanSubscriptionOrders(userId, clanId, watching);
  const allOrders = [...(orders.data?.content ?? []), ...(personalOrders.data?.content ?? [])];
  const clanOrders = orders.data?.content ?? [];
  const returnedOrder = returned
    ? allOrders.find((order) => order.orderCode === returned.orderCode)
    : undefined;
  const settledNow = Boolean(returnedOrder && returnedOrder.state !== 'PENDING');
  useEffect(() => {
    if (!settledNow || orderSettled) return;
    setOrderSettled(true);
    // The plan or its period may have changed: read them again from the server.
    void queryClient.invalidateQueries({ queryKey: subscriptionKeys.current(userId, clanId) });
    void queryClient.invalidateQueries({ queryKey: subscriptionKeys.usage(userId, clanId) });
    void queryClient.invalidateQueries({
      queryKey: ['api', userId, 'restoration', clanId, 'usage'],
    });
  }, [settledNow, orderSettled, queryClient, userId, clanId]);
  const pendingOrder = clanOrders.find((order) => order.state === 'PENDING');
  const transferCurrent =
    transferOrder && clanOrders.find((order) => order.id === transferOrder.id);
  const activeTransferOrder = transferOrder && transferCurrent ? transferCurrent : transferOrder;
  useEffect(() => {
    setWatchingTransfer(activeTransferOrder?.state === 'PENDING');
  }, [activeTransferOrder?.state]);
  useEffect(() => {
    if (!transferOrder || !transferCurrent || transferCurrent.state === 'PENDING') return;
    void queryClient.invalidateQueries({ queryKey: subscriptionKeys.current(userId, clanId) });
    void queryClient.invalidateQueries({ queryKey: subscriptionKeys.usage(userId, clanId) });
    void queryClient.invalidateQueries({
      queryKey: ['api', userId, 'restoration', clanId, 'usage'],
    });
    void queryClient.invalidateQueries({ queryKey: subscriptionKeys.orders(userId) });
  }, [transferOrder, transferCurrent, queryClient, userId, clanId]);
  const resume = useMutation({
    mutationFn: async (order: SubscriptionOrder) => {
      const fresh = await subscriptionApi.clanOrder(clanId, order.id);
      if (fresh.state !== 'PENDING')
        throw new Error('Đơn không còn chờ thanh toán. Lịch sử đơn đã được tải lại.');
      if (fresh.paymentProvider === 'SEPAY' && !fresh.transfer)
        throw new Error('Chưa có thông tin chuyển khoản cho đơn này. Vui lòng thử lại sau.');
      if (fresh.paymentProvider !== 'SEPAY') checkoutUrl(fresh.paymentUrl);
      return fresh;
    },
    onMutate: () => setActionProblem(null),
    onSuccess: (order) => {
      if (order.paymentProvider === 'SEPAY' && order.transfer) {
        setTransferOrder(order);
      } else {
        leaveFor(checkoutUrl(order.paymentUrl));
      }
    },
    onError: (error) => {
      setActionProblem(error);
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.orders(userId) });
    },
  });
  const cancel = useMutation({
    mutationFn: (order: SubscriptionOrder) =>
      subscriptionApi.cancel(clanId, order.id, order.version),
    onMutate: () => setActionProblem(null),
    onError: (error) => setActionProblem(error),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.orders(userId) });
    },
  });
  const cancelPlan = useMutation({
    mutationFn: (target: ClanSubscription) => {
      if (!target.lastPeriodId) throw new Error('Hãy tải lại thông tin gói trước khi hủy.');
      return subscriptionApi.cancelSubscription(target.clanId, target.lastPeriodId);
    },
    onSuccess: (value) => {
      queryClient.setQueryData(subscriptionKeys.current(userId, value.clanId), value);
      setCancelTarget(null);
    },
    onSettled: (_value, _error, target) => {
      void queryClient.invalidateQueries({
        queryKey: subscriptionKeys.current(userId, target.clanId),
      });
      void queryClient.invalidateQueries({
        queryKey: subscriptionKeys.usage(userId, target.clanId),
      });
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.orders(userId) });
    },
  });
  const plansList = plans.data ?? [];
  const packageList = restorationPackages.data ?? [];
  const isInternalTestPlan = (plan: SubscriptionPlan) =>
    /sandbox/i.test(plan.code) || /thử nghiệm backend/i.test(plan.description ?? '');
  const commercialPlans = plansList.filter((plan) => !isInternalTestPlan(plan));
  const visiblePlans = commercialPlans.length > 0 ? commercialPlans : plansList;
  const visiblePackages = packageList.filter((plan) => !isInternalTestPlan(plan));
  const runningPaid =
    current.data && current.data.planCode !== FREE_PLAN ? current.data.planCode : null;
  const knownPaymentClosed =
    paymentClosed || Boolean(pendingOrder && !pendingOrder.paymentUrl && !pendingOrder.transfer);
  const buyDisabledReason =
    isOwner === undefined
      ? 'Đang kiểm tra quyền của bạn trong dòng họ…'
      : !owner
        ? 'Chỉ chủ dòng họ mua hoặc gia hạn gói.'
        : knownPaymentClosed
          ? 'Thanh toán chưa được bật trên hệ thống này nên chưa mua được gói.'
          : pendingOrder
            ? 'Dòng họ đang có một đơn chờ thanh toán. Hãy tiếp tục hoặc hủy đơn đó trước.'
            : null;
  const packageDisabledReason =
    buyDisabledReason ??
    (!runningPaid ? 'Cần có gói trả phí đang hiệu lực để mua thêm lượt phục hồi.' : null);
  return (
    <div className="subscription-page api-subscription-page">
      <PageHeading
        eyebrow="GÓI DỊCH VỤ"
        title="Gói dịch vụ"
        description={`Hạn mức số cây gia phả và hồ sơ của ${clan.name}, do VietLineage tính và áp dụng.`}
      />
      {returned && (
        <ReturnNotice
          pending={returned}
          order={returnedOrder}
          watching={watching}
          clanId={clanId}
          onOpenClan={choose}
        />
      )}
      {current.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tải gói hiện tại…" />
      ) : current.isError ? (
        <WorkspaceProblem
          error={current.error}
          scope="gói hiện tại"
          retry={() => void current.refetch()}
        />
      ) : (
        <CurrentPlanCard
          current={current.data}
          plans={plansList}
          onCancel={
            owner && current.data.lastPeriodId
              ? () => {
                  cancelPlan.reset();
                  setCancelTarget(current.data);
                }
              : undefined
          }
        />
      )}
      <div className="subscription-usage-heading">
        <h2>Mức đã dùng</h2>
        <span>
          VietLineage đếm mọi cây và hồ sơ đang lưu, kể cả hồ sơ đã lưu trữ. Vượt hạn mức chỉ chặn
          tạo mới, không xóa dữ liệu.
        </span>
      </div>
      {isOwner === undefined || (owner && usage.isPending) ? (
        <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải mức đã dùng…" />
      ) : !owner ? (
        <p className="subscription-view-only">
          <LockKeyhole size={16} aria-hidden="true" />
          Chỉ chủ dòng họ xem được số cây và hồ sơ đã dùng.
        </p>
      ) : usage.isError ? (
        <WorkspaceProblem
          error={usage.error}
          scope="mức đã dùng"
          compact
          retry={() => void usage.refetch()}
        />
      ) : usage.data ? (
        <UsageCards usage={usage.data} restoration={restorationUsage.data} />
      ) : null}
      <section className="subscription-plans" aria-label="Các gói đang bán">
        <div className="subscription-section-heading">
          <div>
            <h2>Các gói đang bán</h2>
            <p className="muted">
              Giá, thời hạn và quyền lợi do VietLineage cung cấp. Thanh toán một lần, không tự gia
              hạn.
            </p>
          </div>
        </div>
        {buyDisabledReason && visiblePlans.length > 0 && (
          <p className="subscription-view-only">
            <LockKeyhole size={16} aria-hidden="true" />
            {buyDisabledReason}
          </p>
        )}
        {plans.isPending ? (
          <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải các gói…" />
        ) : plans.isError ? (
          <WorkspaceProblem
            error={plans.error}
            scope="các gói dịch vụ"
            retry={() => void plans.refetch()}
          />
        ) : visiblePlans.length === 0 ? (
          <div className="subscription-history-empty">
            <Crown size={29} aria-hidden="true" />
            <strong>Chưa có gói nào đang bán</strong>
            <p>Dòng họ tiếp tục dùng hạn mức miễn phí.</p>
          </div>
        ) : (
          <div className={`subscription-plan-grid${visiblePlans.length === 1 ? ' is-single' : ''}`}>
            {visiblePlans.map((plan) => {
              const renew = runningPaid === plan.code;
              const blockedBySwitch = runningPaid !== null && !renew;
              return (
                <article className="card subscription-plan" data-spotlight="" key={plan.code}>
                  <span className="subscription-plan-icon">
                    <Crown size={23} aria-hidden="true" />
                  </span>
                  <h3>{plan.name}</h3>
                  <p className="subscription-plan-description">
                    {plan.description || 'Gói dịch vụ cho không gian dòng họ.'}
                  </p>
                  <div className="subscription-plan-price">
                    <strong>{formatMoney(plan.price, plan.currency)}</strong>
                    <span>/ {formatCount(plan.durationDays)} ngày</span>
                  </div>
                  <p className="subscription-plan-price-note">
                    Thanh toán gói dịch vụ · không tự gia hạn
                  </p>
                  <ul>
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>
                        Tối đa <strong>{formatCount(plan.maxTrees)} cây gia phả</strong>
                      </span>
                    </li>
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>
                        Tối đa <strong>{formatCount(plan.maxMembers)} hồ sơ</strong> thành viên
                      </span>
                    </li>
                    {(plan.maxRetroRestorations ?? 0) > 0 && (
                      <li>
                        <Check size={17} aria-hidden="true" />
                        <span>
                          <strong>{formatCount(plan.maxRetroRestorations!)} lượt</strong> phục hồi
                          ảnh AI
                        </span>
                      </li>
                    )}
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>Hiệu lực {formatCount(plan.durationDays)} ngày từ khi thanh toán</span>
                    </li>
                  </ul>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={Boolean(buyDisabledReason) || blockedBySwitch}
                    onClick={() => setCheckout(plan)}
                  >
                    {renew ? 'Gia hạn gói này' : 'Mua gói này'}
                  </button>
                  {blockedBySwitch && (
                    <p className="api-subscription-plan-note">
                      Đổi gói được sau khi gói hiện tại hết hạn.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      {(restorationPackages.isPending ||
        restorationPackages.isError ||
        visiblePackages.length > 0) && (
        <section className="subscription-plans" aria-label="Gói mua thêm lượt phục hồi ảnh">
          <div className="subscription-section-heading">
            <div>
              <h2>Mua thêm lượt phục hồi ảnh</h2>
              <p className="muted">
                Lượt được cộng ngay khi thanh toán xác nhận và hết hạn cùng kỳ gói hiện tại.
              </p>
            </div>
          </div>
          {packageDisabledReason && (
            <p className="subscription-view-only">
              <LockKeyhole size={16} aria-hidden="true" />
              {packageDisabledReason}
            </p>
          )}
          {restorationPackages.isPending ? (
            <WorkspaceSkeleton rows={1} variant="cards" label="Đang tải gói lượt phục hồi…" />
          ) : restorationPackages.isError ? (
            <WorkspaceProblem
              error={restorationPackages.error}
              scope="gói lượt phục hồi"
              retry={() => void restorationPackages.refetch()}
            />
          ) : (
            <div
              className={`subscription-plan-grid${visiblePackages.length === 1 ? ' is-single' : ''}`}
            >
              {visiblePackages.map((plan) => (
                <article className="card subscription-plan" key={plan.code}>
                  <span className="subscription-plan-icon">
                    <Sparkles size={23} aria-hidden="true" />
                  </span>
                  <h3>{plan.name}</h3>
                  <p className="subscription-plan-description">
                    {plan.description || 'Gói bổ sung lượt phục hồi ảnh cho dòng họ.'}
                  </p>
                  <div className="subscription-plan-price">
                    <strong>{formatMoney(plan.price, plan.currency)}</strong>
                    <span>/ gói</span>
                  </div>
                  <ul>
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>
                        <strong>
                          {formatCount(plan.maxRetroRestorations ?? 0)} lượt phục hồi AI
                        </strong>
                      </span>
                    </li>
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>Cộng ngay sau khi thanh toán thành công</span>
                    </li>
                    <li>
                      <Check size={17} aria-hidden="true" />
                      <span>Dùng đến hết kỳ gói hiện tại</span>
                    </li>
                  </ul>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={Boolean(packageDisabledReason)}
                    onClick={() => setCheckout(plan)}
                  >
                    Mua thêm lượt
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      <section className="card subscription-history" aria-label="Đơn mua gói của dòng họ">
        <div className="subscription-section-heading">
          <div>
            <h2>
              <ReceiptText size={21} aria-hidden="true" />
              Đơn mua gói của dòng họ
            </h2>
            <p className="muted">20 đơn gần nhất của {clan.name}, kể cả đơn do chủ trước tạo.</p>
          </div>
          {orders.data && <Badge tone="neutral">{clanOrders.length} đơn</Badge>}
        </div>
        {pendingOrder && owner && (
          <div className="subscription-pending">
            <Clock3 size={20} aria-hidden="true" />
            <span>
              <strong>Có đơn chờ thanh toán</strong>
              <small>
                Hết hạn lúc {formatMoment(pendingOrder.paymentExpiresAt)}. Gói chỉ thay đổi khi
                VietLineage nhận xác nhận thanh toán.
              </small>
            </span>
            <button
              className="button button-primary"
              type="button"
              disabled={
                resume.isPending ||
                cancel.isPending ||
                (!pendingOrder.paymentUrl && !pendingOrder.transfer)
              }
              onClick={() => resume.mutate(pendingOrder)}
            >
              {resume.isPending ? 'Đang tải đơn…' : 'Tiếp tục thanh toán'}
            </button>
            <button
              className="button button-secondary"
              type="button"
              disabled={resume.isPending || cancel.isPending}
              onClick={() => cancel.mutate(pendingOrder)}
            >
              {cancel.isPending ? 'Đang hủy…' : 'Hủy đơn'}
            </button>
          </div>
        )}
        {actionProblem !== null && (
          <WorkspaceProblem error={actionProblem} scope="đơn mua gói" compact />
        )}
        {orders.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải lịch sử đơn…" />
        ) : orders.isError ? (
          <WorkspaceProblem
            error={orders.error}
            scope="lịch sử đơn"
            compact
            retry={() => void orders.refetch()}
          />
        ) : clanOrders.length ? (
          <div className="subscription-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Gói</th>
                  <th scope="col">Số tiền</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Hạn thanh toán</th>
                </tr>
              </thead>
              <tbody>
                {clanOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{planName(order.planCode, plansList)}</strong>
                      <small>
                        Mã đơn{' '}
                        {order.orderCode.length > 24
                          ? `${order.orderCode.slice(0, 24)}…`
                          : order.orderCode}
                      </small>
                    </td>
                    <td>{formatMoney(order.amount, order.currency)}</td>
                    <td>
                      <Badge tone={orderStateTones[order.state]}>
                        {orderStateLabels[order.state]}
                      </Badge>
                    </td>
                    {/* The deadline only matters while the order still waits for payment. */}
                    <td>
                      {order.state === 'PENDING' ? formatMoment(order.paymentExpiresAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="subscription-history-empty">
            <ReceiptText size={29} aria-hidden="true" />
            <strong>Chưa có đơn mua gói</strong>
            <p>
              {owner
                ? 'Chọn một gói phía trên để thanh toán.'
                : 'Chủ dòng họ là người mua gói cho dòng họ.'}
            </p>
          </div>
        )}
      </section>
      <section className="card subscription-policy api-subscription-rules">
        <h2>
          <CircleHelp size={21} aria-hidden="true" />
          Quy tắc gói dịch vụ
        </h2>
        <details open>
          <summary>Khi nào gói được kích hoạt?</summary>
          <p>
            Gói được kích hoạt khi VietLineage nhận được xác nhận thanh toán hợp lệ. Bạn có thể theo
            dõi trạng thái tại đây. Thanh toán lệch tiền hoặc đến muộn chuyển sang đối soát thủ
            công.
          </p>
        </details>
        <details>
          <summary>Gia hạn và đổi gói</summary>
          <p>
            Gia hạn cùng gói thì kỳ mới nối tiếp ngay sau kỳ đang dùng. Đổi sang gói khác khi kỳ
            hiện tại chưa hết hạn sẽ bị từ chối.
          </p>
        </details>
        <details>
          <summary>Khi gói hết hạn</summary>
          <p>
            Dòng họ quay về hạn mức miễn phí. Dữ liệu đã có được giữ nguyên; nếu đang vượt hạn mức
            thì chỉ chặn thêm cây hoặc hồ sơ mới.
          </p>
        </details>
      </section>
      <p className="api-subscription-footnote">
        <Info size={15} aria-hidden="true" />
        <span>
          Chủ dòng họ hiện tại quản lý gói và đơn mua, kể cả sau khi chuyển giao quyền sở hữu.
        </span>
      </p>
      <ConfirmDialog
        open={cancelTarget !== null && cancelTarget.clanId === clanId && owner}
        title="Hủy gói khi hết hạn?"
        confirmLabel="Xác nhận hủy cuối kỳ"
        pending={cancelPlan.isPending}
        error={cancelPlan.error}
        onConfirm={() => {
          if (cancelTarget) cancelPlan.mutate(cancelTarget);
        }}
        onClose={() => setCancelTarget(null)}
      >
        <p>
          Quyền lợi vẫn giữ đến {formatMoment(cancelTarget?.paidThrough)}, gồm mọi kỳ đã thanh toán
          trước. Sau đó dòng họ về gói miễn phí; dữ liệu đã lưu được giữ nguyên.
        </p>
        <p>
          Đơn gia hạn đang chờ sẽ được hủy. Thao tác này không hoàn tiền. Hệ thống không tự trừ tiền
          gia hạn; bạn vẫn có thể chủ động mua thêm sau này.
        </p>
      </ConfirmDialog>
      {checkout && (
        <CheckoutDialog
          key={`${checkout.code}:${checkout.version}`}
          plan={checkout}
          clanName={clan.name}
          onClose={() => setCheckout(null)}
          onPaymentClosed={() => setPaymentClosed(true)}
          onTransfer={setTransferOrder}
        />
      )}
      {activeTransferOrder && (
        <TransferDialog
          key={activeTransferOrder.id}
          order={activeTransferOrder}
          plans={[...plansList, ...packageList]}
          current={current.data}
          checking={orders.isFetching}
          onRefresh={() => void orders.refetch()}
          onClose={() => setTransferOrder(null)}
        />
      )}
    </div>
  );
}
