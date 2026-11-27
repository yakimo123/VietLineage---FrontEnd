import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleHelp,
  Clock3,
  Crown,
  HardDrive,
  Info,
  Layers3,
  LockKeyhole,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useSession } from '@/features/auth/session';
import { appConfig } from '@/shared/config/env';
import {
  findPlan,
  formatMoney,
  planPrice,
  proposedPlans,
  subscriptionReceiptAmount,
  subscriptionStatus,
} from './model';
import type { BillingCycle, PlanId, SubscriptionOrder, SubscriptionState } from './model';
import { useSubscription, useSubscriptionAction } from './repository';
import { useSubscriptionNow } from './subscription-clock';
import './subscription.css';

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleDateString('vi-VN') : 'Không thời hạn';
}
const orderLabels = {
  pending: 'Chờ xác nhận',
  activated: 'Đã kích hoạt mô phỏng',
  cancelled: 'Đã hủy',
} as const;

function CheckoutDialog({
  planId,
  cycle,
  order,
  orders,
  canManage,
  onClose,
}: {
  planId: PlanId;
  cycle: BillingCycle;
  order?: SubscriptionOrder;
  orders: SubscriptionOrder[];
  canManage: boolean;
  onClose: () => void;
}) {
  const { session } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [accepted, setAccepted] = useState(false);
  const [orderId, setOrderId] = useState(order?.id);
  // Keep only identity locally. Status and receipt values come from the latest query snapshot.
  const saved = orderId ? orders.find((entry) => entry.id === orderId) : undefined;
  const action = useSubscriptionAction();
  const plan = findPlan(saved?.planId ?? planId);
  const displayCycle = saved?.cycle ?? cycle;
  const owned = !orderId || saved?.createdBy === session?.user.id;
  const missingOrder = Boolean(orderId && !saved);
  const resolved = Boolean(saved && saved.status !== 'pending');
  const canAct = !missingOrder && !resolved && canManage && owned;
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);
  async function submit(kind: 'create' | 'activate' | 'cancel') {
    if (action.isPending || !canAct) return;
    if (kind !== 'cancel' && !accepted) return;
    try {
      const result = await action.mutateAsync(
        kind === 'create' ? { kind, planId, cycle } : { kind, orderId: saved!.id },
      );
      if (kind === 'create') setOrderId(result.orders[0].id);
      setAccepted(false);
    } catch {
      /* Mutation error is announced below and the form stays available for retry. */
    }
  }
  return (
    <dialog
      className="subscription-dialog"
      ref={ref}
      aria-labelledby="subscription-checkout-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!action.isPending) onClose();
      }}
    >
      <div className="subscription-dialog-top">
        <span className="subscription-dialog-icon">
          <ReceiptText size={24} aria-hidden="true" />
        </span>
        <button
          className="button button-ghost"
          type="button"
          aria-label="Đóng hộp thoại gói dịch vụ"
          disabled={action.isPending}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <p className="eyebrow">Chỉ lưu trên trình duyệt này</p>
      <h2 id="subscription-checkout-title">
        {resolved || missingOrder
          ? 'Chi tiết đơn mô phỏng'
          : saved
            ? 'Xác nhận đơn mô phỏng'
            : 'Đăng ký gói dịch vụ'}
      </h2>
      <p className="muted">
        Không nhập thông tin thẻ, không chuyển tiền. Đây là luồng FE để nhóm kiểm tra trước khi kết
        nối BE.
      </p>
      <div className="subscription-checkout-summary">
        <div>
          <strong>{plan.name}</strong>
          <span>{displayCycle === 'yearly' ? 'Chu kỳ 12 tháng' : 'Chu kỳ 1 tháng'}</span>
        </div>
        <strong>
          {missingOrder
            ? 'Không khả dụng'
            : formatMoney(subscriptionReceiptAmount(saved, planId, cycle))}
        </strong>
      </div>
      <dl className="subscription-receipt">
        <div>
          <dt>Phương thức</dt>
          <dd>Mô phỏng trên thiết bị</dd>
        </div>
        {saved && (
          <>
            <div>
              <dt>Mã đơn</dt>
              <dd>{saved.id}</dd>
            </div>
            <div>
              <dt>Người tạo</dt>
              <dd>{saved.createdByName}</dd>
            </div>
            <div>
              <dt>Ngày tạo</dt>
              <dd>{dateLabel(saved.createdAt)}</dd>
            </div>
            <div>
              <dt>Trạng thái</dt>
              <dd>
                <Badge
                  tone={
                    saved.status === 'pending'
                      ? 'gold'
                      : saved.status === 'cancelled'
                        ? 'neutral'
                        : 'green'
                  }
                >
                  {orderLabels[saved.status]}
                </Badge>
              </dd>
            </div>
          </>
        )}
      </dl>
      <div className="subscription-notice">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          Đơn này không phải hóa đơn hoặc chứng từ thanh toán. Kích hoạt chỉ thay đổi giao diện gói
          trên thiết bị, không cấp quyền dịch vụ thật.
        </p>
      </div>
      {missingOrder && (
        <p className="form-error" role="alert">
          Đơn không còn trong bản lưu được phép xem. Đã tạm ngưng thao tác; hãy đóng chi tiết và
          kiểm tra lại lịch sử đơn.
        </p>
      )}
      {canAct && (
        <label className="subscription-consent">
          <input
            type="checkbox"
            checked={accepted}
            disabled={action.isPending}
            onChange={(event) => setAccepted(event.target.checked)}
          />
          <span>Tôi hiểu đây là đơn và giá minh họa, không phát sinh thanh toán thật.</span>
        </label>
      )}
      {!resolved && !missingOrder && !owned && (
        <p className="muted">
          Đơn do quản trị viên khác tạo. Chỉ tài khoản đó được xác nhận hoặc hủy đơn mô phỏng này.
        </p>
      )}
      {action.isError && !resolved && !missingOrder && (
        <p className="form-error" role="alert">
          {action.error.message}
        </p>
      )}
      {saved?.status === 'activated' && (
        <p className="subscription-success" role="status">
          <Check size={18} aria-hidden="true" />
          Đã lưu kích hoạt mô phỏng. Bạn có thể xem ngày hết hạn tại Gói hiện tại.
        </p>
      )}
      {saved?.status === 'cancelled' && (
        <p className="muted" role="status">
          Đơn đã hủy. Gói hiện tại không thay đổi.
        </p>
      )}
      <div className="subscription-dialog-actions">
        {canAct ? (
          <>
            <button
              className="button button-secondary"
              type="button"
              disabled={action.isPending}
              onClick={() => (saved ? void submit('cancel') : onClose())}
            >
              {saved ? 'Hủy đơn mô phỏng' : 'Để sau'}
            </button>
            <button
              className="button button-primary"
              type="button"
              disabled={!accepted || action.isPending}
              onClick={() => void submit(saved ? 'activate' : 'create')}
            >
              {action.isPending ? 'Đang lưu…' : saved ? 'Kích hoạt mô phỏng' : 'Tạo đơn mô phỏng'}
            </button>
          </>
        ) : (
          <button className="button button-primary" type="button" onClick={onClose}>
            Đóng chi tiết
          </button>
        )}
      </div>
    </dialog>
  );
}

function CurrentPlan({
  state,
  now,
  preview,
  onRenew,
  canManage,
}: {
  state: SubscriptionState;
  now: Date;
  preview: string;
  onRenew: () => void;
  canManage: boolean;
}) {
  const plan = findPlan(state.current.planId);
  const actual = subscriptionStatus(state, now);
  const displayStatus = preview === 'actual' ? actual : preview;
  const expired = displayStatus === 'expired';
  const pending = displayStatus === 'pending';
  const active = displayStatus === 'active';
  return (
    <section
      className={`card subscription-current ${expired ? 'subscription-current-expired' : ''}`}
      aria-label="Gói hiện tại"
    >
      <div className="subscription-current-info">
        <span className="subscription-crown">
          <Crown size={25} aria-hidden="true" />
        </span>
        <div>
          <p className="subscription-overline">Gói hiện tại của dòng họ</p>
          <h2>
            {plan.name}
            <Badge tone={expired || pending ? 'gold' : 'green'}>
              {expired ? 'Đã hết hạn' : pending ? 'Chờ xác nhận' : 'Đang sử dụng'}
            </Badge>
          </h2>
          <p>
            {preview !== 'actual'
              ? 'Bản xem trước giao diện · không thay đổi dữ liệu gói.'
              : plan.id === 'roots'
                ? 'Không gian khởi đầu miễn phí · chưa đăng ký gói trả phí.'
                : `Hiệu lực mô phỏng đến ${dateLabel(state.current.expiresAt)} · không tự động gia hạn.`}
          </p>
        </div>
      </div>
      {canManage && preview === 'actual' && plan.id !== 'roots' && (
        <button className="button button-secondary" type="button" onClick={onRenew}>
          <CalendarDays size={17} aria-hidden="true" />
          {actual === 'expired' ? 'Đăng ký lại gói' : 'Gia hạn gói'}
        </button>
      )}
      {!active && (
        <div className="subscription-state-note">
          <Info size={18} aria-hidden="true" />
          <p>
            {expired
              ? 'Đề xuất xử lý khi hết hạn: tiếp tục xem và tải dữ liệu cũ, tạm dừng bổ sung dữ liệu vượt hạn mức và AI. Không tự xóa gia phả. Đây chưa phải chính sách được nhóm chốt hoặc hạn chế đã áp dụng ở các module khác.'
              : 'Đơn chờ xác nhận chưa thay thế gói hiện tại. Chỉ kích hoạt khi kiểm tra thành công; khi nối BE, kết quả phải do máy chủ xác nhận.'}
          </p>
        </div>
      )}
    </section>
  );
}

export function SubscriptionPage() {
  const { session } = useSession();
  const query = useSubscription();
  const now = useSubscriptionNow(query.data?.current.expiresAt);
  const [cycle, setCycle] = useState<BillingCycle>('yearly');
  const [preview, setPreview] = useState('actual');
  const [checkout, setCheckout] = useState<{
    planId: PlanId;
    cycle: BillingCycle;
    accountId: string;
    clanId: string;
    order?: SubscriptionOrder;
  } | null>(null);
  const user = session?.user;
  const canManage = user?.role === 'clan-admin' && appConfig.dataMode === 'mock';
  const state = query.data;
  function openCheckout(planId: PlanId, order?: SubscriptionOrder) {
    if (!user?.clanId) return;
    setCheckout({
      planId,
      cycle: order?.cycle ?? cycle,
      order,
      accountId: user.id,
      clanId: user.clanId,
    });
  }
  if (!user?.clanId)
    return (
      <EmptyState
        title="Chưa chọn dòng họ"
        description="Tham gia một dòng họ để xem gói dịch vụ của dòng họ đó."
      />
    );
  if (query.isPending) return <PageLoading />;
  if (query.isError || !state)
    return (
      <EmptyState
        title="Chưa tải được gói dịch vụ"
        description={query.error?.message ?? 'Vui lòng thử lại.'}
        action={
          <button className="button button-primary" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        }
      />
    );
  const pendingOrder = state.orders.find((order) => order.status === 'pending');
  const plan = findPlan(state.current.planId);
  return (
    <div className="subscription-page">
      <PageHeading
        eyebrow="Gìn giữ hôm nay · Trao lại mai sau"
        title="Gói dịch vụ"
        description="Chọn không gian phù hợp để lưu giữ di sản của dòng họ qua nhiều thế hệ."
        actions={<Badge tone="gold">Giá và chính sách minh họa</Badge>}
      />
      <div className="subscription-prototype-notice">
        <Info size={19} aria-hidden="true" />
        <p>
          <strong>Chưa có thanh toán thật.</strong> Danh mục, giá và hạn mức dưới đây là cấu hình đề
          xuất cho FE; không phải kết luận của hội đồng. Hạn mức chưa được áp dụng vào cây gia phả
          hoặc AI.
        </p>
      </div>
      <CurrentPlan
        state={state}
        now={now}
        preview={preview}
        canManage={canManage}
        onRenew={() => openCheckout(state.current.planId)}
      />
      <div className="subscription-usage-heading">
        <h2>Không gian lưu giữ</h2>
        <span>Số liệu mẫu để xem giao diện · không phải thống kê thực</span>
      </div>
      <div className="subscription-usage-grid">
        {[
          {
            icon: Users,
            label: 'Thành viên',
            value: '74',
            limit: `${plan.members.toLocaleString('vi-VN')} hồ sơ`,
            percent: (74 / plan.members) * 100,
          },
          {
            icon: Layers3,
            label: 'Thế hệ',
            value: '3',
            limit: `${plan.generations} đời đề xuất`,
            percent: (3 / plan.generations) * 100,
          },
          {
            icon: HardDrive,
            label: 'Dung lượng',
            value: '0,24 GB',
            limit: `${plan.storageGb} GB`,
            percent: (0.24 / plan.storageGb) * 100,
          },
          {
            icon: Sparkles,
            label: 'Lượt AI mẫu',
            value: '0',
            limit: `${plan.aiCredits} lượt / chu kỳ`,
            percent: 0,
          },
        ].map(({ icon: Icon, label, value, limit, percent }) => (
          <div className="card subscription-usage" key={label}>
            <span>
              <Icon size={18} aria-hidden="true" />
              {label}
            </span>
            <p>
              <strong>{value}</strong>
              <small>/ {limit}</small>
            </p>
            <div className="subscription-meter" aria-hidden="true">
              <i style={{ width: `${Math.min(percent, 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
      <section className="subscription-plans" aria-label="So sánh gói dịch vụ">
        <div className="subscription-section-heading">
          <div>
            <h2>Một nơi lưu giữ, nhiều thế hệ kết nối</h2>
            <p className="muted">Chọn theo nhu cầu của dòng họ. Mọi mức giá đều là dữ liệu mẫu.</p>
          </div>
          <div className="subscription-cycle" role="group" aria-label="Chu kỳ dịch vụ">
            <button
              type="button"
              aria-pressed={cycle === 'monthly'}
              onClick={() => setCycle('monthly')}
            >
              1 tháng
            </button>
            <button
              type="button"
              aria-pressed={cycle === 'yearly'}
              onClick={() => setCycle('yearly')}
            >
              12 tháng <span>Giá mẫu ưu đãi</span>
            </button>
          </div>
        </div>
        {!canManage && (
          <p className="subscription-view-only">
            <LockKeyhole size={16} aria-hidden="true" />
            Bạn có thể xem gói. Chỉ Quản trị dòng họ được tạo và xác nhận đơn mô phỏng.
          </p>
        )}
        <div className="subscription-plan-grid">
          {proposedPlans.map((item) => {
            const current =
              item.id === state.current.planId && subscriptionStatus(state, now) === 'active';
            return (
              <article
                className={`card subscription-plan ${item.featured ? 'subscription-plan-featured' : ''}`}
                data-spotlight=""
                key={item.id}
              >
                {item.featured && (
                  <div className="subscription-plan-ribbon">
                    <Sparkles size={14} aria-hidden="true" />
                    Gợi ý cho dòng họ
                  </div>
                )}
                <span className="subscription-plan-icon">
                  {item.id === 'roots' ? (
                    <Layers3 size={23} aria-hidden="true" />
                  ) : item.id === 'heritage' ? (
                    <Crown size={23} aria-hidden="true" />
                  ) : (
                    <ShieldCheck size={23} aria-hidden="true" />
                  )}
                </span>
                <h3>{item.name}</h3>
                <p className="subscription-plan-description">{item.description}</p>
                <div className="subscription-plan-price">
                  <strong>{formatMoney(planPrice(item.id, cycle))}</strong>
                  <span>
                    {item.id === 'roots'
                      ? 'miễn phí'
                      : cycle === 'yearly'
                        ? '/ 12 tháng'
                        : '/ tháng'}
                  </span>
                </div>
                {item.id !== 'roots' && cycle === 'yearly' ? (
                  <p className="subscription-plan-price-note">
                    Tương đương {formatMoney(item.yearlyPrice / 12)} / tháng · thu theo năm
                  </p>
                ) : (
                  <p className="subscription-plan-price-note">
                    {item.id === 'roots'
                      ? 'Không yêu cầu phương thức thanh toán'
                      : 'Không tự động gia hạn'}
                  </p>
                )}
                <ul>
                  <li>
                    <Check size={17} aria-hidden="true" />
                    <span>
                      Tối đa <strong>{item.generations} thế hệ</strong> đề xuất
                    </span>
                  </li>
                  <li>
                    <Check size={17} aria-hidden="true" />
                    <span>
                      <strong>{item.members.toLocaleString('vi-VN')} hồ sơ</strong> thành viên
                    </span>
                  </li>
                  <li>
                    <Check size={17} aria-hidden="true" />
                    <span>
                      <strong>{item.storageGb} GB</strong> tư liệu
                    </span>
                  </li>
                  <li>
                    <Check size={17} aria-hidden="true" />
                    <span>
                      {item.aiCredits
                        ? `${item.aiCredits} lượt AI mẫu / chu kỳ`
                        : 'Chưa bao gồm lượt AI'}
                    </span>
                  </li>
                  <li>
                    <Check size={17} aria-hidden="true" />
                    <span>Giữ bản gốc và lịch sử thay đổi</span>
                  </li>
                </ul>
                <button
                  className={`button ${item.featured ? 'button-primary' : 'button-secondary'}`}
                  type="button"
                  disabled={!canManage || Boolean(pendingOrder) || (current && item.id === 'roots')}
                  onClick={() => openCheckout(item.id)}
                >
                  {current
                    ? item.id === 'roots'
                      ? 'Gói hiện tại'
                      : 'Gia hạn gói này'
                    : 'Chọn gói này'}
                  {(!current || item.id !== 'roots') && (
                    <ArrowUpRight size={16} aria-hidden="true" />
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </section>
      <section className="card subscription-history" aria-label="Lịch sử đơn gói dịch vụ">
        <div className="subscription-section-heading">
          <div>
            <h2>
              <ReceiptText size={21} aria-hidden="true" />
              Lịch sử đơn
            </h2>
            <p className="muted">Đơn mô phỏng của dòng họ được lưu trên trình duyệt này.</p>
          </div>
          <Badge tone="neutral">{state.orders.length} đơn hiển thị</Badge>
        </div>
        {pendingOrder && (
          <div className="subscription-pending">
            <Clock3 size={20} aria-hidden="true" />
            <span>
              <strong>Có đơn chờ xác nhận</strong>
              <small>Gói hiện tại chỉ thay đổi sau bước kích hoạt mô phỏng.</small>
            </span>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => openCheckout(pendingOrder.planId, pendingOrder)}
            >
              Xem đơn chờ
            </button>
          </div>
        )}
        {state.orders.length ? (
          <div className="subscription-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Gói / chu kỳ</th>
                  <th scope="col">Ngày tạo</th>
                  <th scope="col">Giá trị mẫu</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{findPlan(order.planId).name}</strong>
                      <small>{order.cycle === 'yearly' ? '12 tháng' : '1 tháng'}</small>
                    </td>
                    <td>{dateLabel(order.createdAt)}</td>
                    <td>{formatMoney(order.amount)}</td>
                    <td>
                      <Badge
                        tone={
                          order.status === 'pending'
                            ? 'gold'
                            : order.status === 'cancelled'
                              ? 'neutral'
                              : 'green'
                        }
                      >
                        {orderLabels[order.status]}
                      </Badge>
                    </td>
                    <td>
                      <button
                        className="button button-ghost"
                        type="button"
                        aria-label={`Xem đơn ${order.id}`}
                        onClick={() => openCheckout(order.planId, order)}
                      >
                        Chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="subscription-history-empty">
            <ReceiptText size={29} aria-hidden="true" />
            <strong>Chưa có đơn đăng ký</strong>
            <p>Chọn gói phía trên để trải nghiệm luồng đăng ký và kích hoạt mô phỏng.</p>
          </div>
        )}
      </section>
      <div className="subscription-bottom-grid">
        <section className="card subscription-policy">
          <h2>
            <CircleHelp size={21} aria-hidden="true" />
            Quy tắc cần thống nhất
          </h2>
          <details open>
            <summary>Khi gói hết hạn, dữ liệu có bị mất không?</summary>
            <p>
              Đề xuất: giữ dữ liệu đã có, cho phép xem và tải xuống; tạm dừng thao tác vượt hạn mức.
              Nhóm cần chốt thời gian lưu giữ và BE thực thi. FE chưa tự khóa hay xóa dữ liệu.
            </p>
          </details>
          <details>
            <summary>Lượt phục hồi ảnh AI được tính thế nào?</summary>
            <p>
              Các lượt trong bảng chỉ để xem giao diện. Chưa trừ lượt, chưa gửi ảnh đến dịch vụ.
              Nhóm cần thống nhất nhà cung cấp, giá mỗi lượt, thời điểm trừ/hoàn lượt và chính sách
              khi xử lý lỗi.
            </p>
          </details>
          <details>
            <summary>Nâng cấp, gia hạn và đổi gói khác nhau ra sao?</summary>
            <p>
              Mô phỏng hiện tại: gia hạn cùng gói cộng tiếp vào ngày hết hạn còn lại; gói đã hết hạn
              hoặc đổi sang gói khác bắt đầu từ ngày kích hoạt. Chưa tính bù trừ chênh lệch. Quy tắc
              chính thức cần được nhóm phê duyệt.
            </p>
          </details>
        </section>
        <section className="card subscription-preview">
          <h2>
            <Layers3 size={21} aria-hidden="true" />
            Xem trước trạng thái
          </h2>
          <p className="muted">
            Dành cho nhóm rà soát UI, không thay đổi quyền hay hạn sử dụng đã lưu.
          </p>
          <label htmlFor="subscription-preview">Trạng thái khối Gói hiện tại</label>
          <select
            className="select"
            id="subscription-preview"
            value={preview}
            onChange={(event) => setPreview(event.target.value)}
          >
            <option value="actual">Theo dữ liệu hiện tại</option>
            <option value="active">Đang sử dụng</option>
            <option value="pending">Chờ xác nhận</option>
            <option value="expired">Đã hết hạn · chỉ đọc đề xuất</option>
          </select>
          <p>
            <ShieldCheck size={17} aria-hidden="true" />
            Quyền sử dụng thật và thanh toán sẽ do BE xác nhận, không dựa vào trạng thái trên trình
            duyệt.
          </p>
        </section>
      </div>
      {checkout && checkout.accountId === user.id && checkout.clanId === user.clanId && (
        <CheckoutDialog
          key={checkout.order?.id ?? `${checkout.planId}-${checkout.cycle}`}
          planId={checkout.planId}
          cycle={checkout.cycle}
          order={checkout.order}
          orders={state.orders}
          canManage={canManage}
          onClose={() => setCheckout(null)}
        />
      )}
    </div>
  );
}
