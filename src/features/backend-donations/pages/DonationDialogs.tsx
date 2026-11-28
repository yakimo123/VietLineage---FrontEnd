import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CircleCheck, CircleDashed, HandHeart, Landmark, X } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { donationApi } from '../repository';
import { clearReconciledCommand, financialCommand } from '../idempotency';
import { buildCampaignBody, hasControlCharacter, type CampaignDraft } from '../forms';
import { moneyLabel, parseMoney, type Campaign, type FundAccount } from '../model';
import { useCampaignEvents } from './queries';
import { groupDigits } from './donation-text';

/** Stitch donation dialog shell. Escape and the close button never interrupt a request. */
export function DonationDialog({
  title,
  eyebrow = 'ĐÓNG GÓP DÒNG HỌ',
  busy = false,
  closing = false,
  className = '',
  onClose,
  children,
}: {
  title: string;
  eyebrow?: string;
  busy?: boolean;
  /** Settling out before the page removes it (useDialogExit in the caller). */
  closing?: boolean;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element?.open) element?.showModal();
    return () => {
      element?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`donation-dialog ${className}`.trim()}
      aria-labelledby={titleId}
      aria-busy={busy}
      data-closing={closing ? '' : undefined}
      inert={closing || undefined}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="donation-dialog-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button
          type="button"
          className="button button-ghost donation-icon-button"
          aria-label="Đóng"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

const quickAmounts = [100_000, 200_000, 500_000, 1_000_000];
/** The server rejected these before writing anything, so a different request may start over. */
const notWritten = new Set([
  'DONATION_BANK_POLICY_UNAPPROVED',
  'DONATION_STATE_CONFLICT',
  'DONATION_VERSION_CONFLICT',
  'DONATION_BANK_LINK_REQUIRED',
]);
const bankPolicyClosed = new ApiError('', 409, 'DONATION_BANK_POLICY_UNAPPROVED');

/** A member pledges an amount; the clan's bank details come back only when the server allows. */
export function DonateDialog({
  campaign,
  knownUnavailable = false,
  onClose,
  onDone,
  onUnavailable,
}: {
  campaign: Campaign;
  /** An earlier attempt in this session already learned that online pledging is closed. */
  knownUnavailable?: boolean;
  onClose: () => void;
  onDone: (text: string, donationId: number) => void;
  /** Called when online pledging is still closed for this clan (bank policy not approved). */
  onUnavailable: () => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId, userId } = useActiveClan();
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // Online pledging is closed for this clan; nothing typed here can be sent, so nothing is lost.
  const [unavailable, setUnavailable] = useState(knownUnavailable);
  const path = `/clans/${clanId}/donation-campaigns/${campaign.id}/donations`;
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: !unavailable && Boolean(amount || message.trim()),
    pending: busy,
    description: 'Đăng ký đóng góp chưa được gửi.',
  });
  const create = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: async () => {
      const body = {
        amount: parseMoney(amount),
        currency: 'VND',
        ...(message.trim() ? { message: message.trim() } : {}),
        expectedCampaignVersion: campaign.version,
        expectedFundAccountVersion: campaign.fundAccountVersion ?? 0,
      };
      const result = await financialCommand(userId, path, body, (key) =>
        donationApi.create(clanId, campaign.id, body, key),
      );
      return result;
    },
    onSuccess: (result) => {
      markClean();
      onDone(
        `Đã lưu đăng ký ${moneyLabel(result.donation.declaredAmount)}. Chuyển khoản theo hướng dẫn để hệ thống đối chiếu.`,
        result.donation.id,
      );
    },
    onError: (error) => {
      if (error instanceof ApiError && notWritten.has(error.errorCode ?? '')) {
        try {
          clearReconciledCommand(userId, path);
        } catch {
          /* The saved key stays; an identical retry is still safe. */
        }
        if (error.errorCode === 'DONATION_BANK_POLICY_UNAPPROVED') {
          setUnavailable(true);
          onUnavailable();
        }
      }
    },
  });
  const value = Number(amount);
  return (
    <DonationDialog
      closing={exit.closing}
      title="Chung tay với đợt đóng góp"
      busy={busy}
      onClose={() => (unavailable ? exit.requestClose() : confirmDiscard(exit.requestClose))}
    >
      <p className="donation-dialog-intro">
        <strong>{campaign.name}</strong>
        {campaign.purpose ? ` — ${campaign.purpose}` : ''}
      </p>
      <form
        className="donation-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setProblem('');
          try {
            parseMoney(amount);
          } catch {
            setProblem('Hãy nhập số tiền là số nguyên đồng, từ 1 đồng đến 999.999.999.999 đồng.');
            return;
          }
          if (message.trim().length > 255 || hasControlCharacter(message)) {
            setProblem('Lời nhắn tối đa 255 ký tự.');
            return;
          }
          if (!agreed) {
            setProblem('Hãy đánh dấu ô xác nhận trước khi gửi.');
            return;
          }
          create.mutate();
        }}
      >
        <fieldset
          disabled={busy || unavailable}
          hidden={knownUnavailable && unavailable}
          className="api-donation-fields"
        >
          <label className="field">
            Số tiền dự định đóng góp
            <span className="donation-amount-input">
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                value={amount}
                placeholder="500000"
                aria-describedby="donation-amount-hint"
                onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 12))}
              />
              <span aria-hidden="true">VNĐ</span>
            </span>
            <small id="donation-amount-hint" className="api-donation-hint">
              {value > 0 ? `Tức là ${moneyLabel(value)}` : 'Nhập số nguyên, không cần dấu chấm.'}
            </small>
          </label>
          <div className="donation-quick-amounts" aria-label="Số tiền gợi ý">
            {quickAmounts.map((option) => (
              <button
                key={option}
                type="button"
                className="button button-secondary"
                aria-pressed={value === option}
                onClick={() => setAmount(String(option))}
              >
                {option.toLocaleString('vi-VN')}
              </button>
            ))}
          </div>
          <label className="field">
            Lời nhắn (không bắt buộc)
            <input
              className="input"
              value={message}
              maxLength={255}
              placeholder="Ví dụ: Gia đình anh Minh góp quỹ khuyến học"
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <label className="donation-acknowledgement">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <span>
              Tôi hiểu đây là đăng ký đóng góp. Khoản tiền chỉ được tính sau khi giao dịch ngân hàng
              được đối chiếu; VietLineage không giữ hay chuyển tiền.
            </span>
          </label>
        </fieldset>
        {problem && (
          <p className="donation-form-error" role="alert">
            {problem}
          </p>
        )}
        {(create.isError || unavailable) && (
          <WorkspaceProblem
            error={unavailable ? bankPolicyClosed : create.error}
            scope="đăng ký đóng góp"
            compact
            title={unavailable ? 'Đăng ký trực tuyến đang hoàn thiện' : undefined}
            description={
              unavailable
                ? `Ngân hàng nhận đóng góp của dòng họ chưa được phê duyệt nên chưa thể ghi nhận trực tuyến. Chưa có khoản nào được ghi.${campaign.supportContact ? ` Bạn có thể liên hệ ${campaign.supportContact}.` : ''}`
                : undefined
            }
          />
        )}
        <div className="donation-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => (unavailable ? exit.requestClose() : confirmDiscard(exit.requestClose))}
          >
            {unavailable ? 'Đóng' : 'Để sau'}
          </button>
          {unavailable && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                create.reset();
                setUnavailable(false);
                setProblem('');
              }}
            >
              Thử đăng ký lại
            </button>
          )}
          {!unavailable && (
            <button type="submit" className="button button-primary" disabled={busy}>
              <HandHeart size={17} aria-hidden="true" />
              {busy ? 'Đang gửi…' : 'Gửi đăng ký'}
            </button>
          )}
        </div>
      </form>
    </DonationDialog>
  );
}

const toInput = (value?: string | null) => (value ? value.slice(0, 16) : '');
function draftOf(campaign: Campaign | null, fund: FundAccount | undefined): CampaignDraft {
  return {
    name: campaign?.name ?? '',
    purpose: campaign?.purpose ?? '',
    cancellationRules: campaign?.cancellationRules ?? '',
    supportContact: campaign?.supportContact ?? '',
    eventId: campaign?.eventId ? String(campaign.eventId) : '',
    fundAccountId: fund ? String(fund.id) : '',
    fundVersion: fund ? String(fund.version) : '',
    targetAmount: campaign?.targetAmount ? String(campaign.targetAmount) : '',
    opensAt: toInput(campaign?.opensAt),
    closesAt: toInput(campaign?.closesAt),
  };
}

/** Create or edit a campaign. Once opened, only the support contact can change. */
export function CampaignDialog({
  campaign,
  funds,
  onClose,
  onSaved,
}: {
  campaign: Campaign | null;
  funds: FundAccount[];
  onClose: () => void;
  onSaved: (saved: Campaign, text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId } = useActiveClan();
  // The campaign keeps a snapshot of the account; it matches only while the account is unchanged.
  const currentFund = campaign?.fundAccountVersionId
    ? funds.find((fund) => fund.snapshotId === campaign.fundAccountVersionId)
    : undefined;
  const fundChanged = Boolean(campaign?.fundAccountVersionId && !currentFund);
  const [initial] = useState(() => draftOf(campaign, currentFund));
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const closesAtRef = useRef<HTMLInputElement>(null);
  const supportRef = useRef<HTMLInputElement>(null);
  const locked = Boolean(campaign && campaign.status !== 'DRAFT');
  const dateOrderError = !locked
    ? draft.closesAt && !draft.opensAt
      ? 'Cần chọn thời điểm bắt đầu trước khi đặt thời điểm kết thúc.'
      : draft.opensAt && draft.closesAt && draft.closesAt <= draft.opensAt
        ? 'Thời điểm kết thúc phải sau thời điểm bắt đầu.'
        : ''
    : '';
  const events = useCampaignEvents(clanId, !locked);
  const dirty = (Object.keys(draft) as (keyof CampaignDraft)[]).some(
    (key) => draft[key].trim() !== initial[key].trim(),
  );
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Đợt đóng góp chưa được lưu.',
  });
  const save = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: () => {
      // An untouched account choice keeps the snapshot the campaign already has.
      const keep =
        currentFund &&
        draft.fundAccountId === initial.fundAccountId &&
        draft.fundVersion === initial.fundVersion;
      return donationApi.saveCampaign(
        clanId,
        buildCampaignBody(keep ? { ...draft, fundAccountId: '' } : draft, campaign),
        campaign?.id,
      );
    },
    onSuccess: (saved) => {
      markClean();
      onSaved(
        saved,
        campaign
          ? 'Đã lưu đợt đóng góp.'
          : 'Đã tạo bản nháp. Bổ sung đủ thông tin rồi bấm “Mở tiếp nhận” để thành viên cùng chung tay.',
      );
    },
    onError: (error) => setProblem(error instanceof ApiError ? '' : error.message),
  });
  const set = (key: keyof CampaignDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setProblem('');
  };
  const eventOptions = events.data?.content ?? [];
  const keepsUnlistedEvent =
    draft.eventId && !eventOptions.some((item) => String(item.id) === draft.eventId);
  return (
    <DonationDialog
      closing={exit.closing}
      title={campaign ? 'Sửa đợt đóng góp' : 'Tạo đợt đóng góp'}
      eyebrow="QUẢN TRỊ ĐÓNG GÓP"
      busy={busy}
      onClose={() => confirmDiscard(exit.requestClose)}
    >
      <p className="donation-dialog-intro">
        {locked
          ? 'Đợt đã mở tiếp nhận nên chỉ đổi được người liên hệ hỗ trợ; các thông tin khác được giữ nguyên để mọi người cùng theo dõi minh bạch.'
          : 'Bản nháp chỉ quản trị viên nhìn thấy. Khi đủ mục đích, cách xử lý nếu hủy, người liên hệ, thời gian và tài khoản nhận, bạn có thể mở tiếp nhận.'}
      </p>
      <form
        className="donation-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!locked && !draft.name.trim()) {
            setProblem('Hãy đặt tên cho đợt đóng góp.');
            nameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            nameRef.current?.focus({ preventScroll: true });
            return;
          }
          if (dateOrderError) {
            setProblem(dateOrderError);
            closesAtRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            closesAtRef.current?.focus({ preventScroll: true });
            return;
          }
          if (locked && !draft.supportContact.trim()) {
            setProblem('Hãy nhập người liên hệ hỗ trợ.');
            supportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            supportRef.current?.focus({ preventScroll: true });
            return;
          }
          save.mutate();
        }}
      >
        <fieldset disabled={busy} className="api-donation-fields">
          {!locked && (
            <>
              <label className="field">
                Tên đợt đóng góp *
                <input
                  ref={nameRef}
                  className="input"
                  value={draft.name}
                  maxLength={255}
                  aria-invalid={problem === 'Hãy đặt tên cho đợt đóng góp.'}
                  placeholder="Ví dụ: Quỹ khuyến học năm 2026"
                  onChange={(event) => set('name', event.target.value)}
                />
                {problem === 'Hãy đặt tên cho đợt đóng góp.' && (
                  <span className="field-error" role="alert">
                    {problem}
                  </span>
                )}
              </label>
              <label className="field">
                Mục đích
                <textarea
                  className="textarea"
                  rows={3}
                  value={draft.purpose}
                  maxLength={2000}
                  placeholder="Số tiền sẽ dùng vào việc gì, ai được hưởng…"
                  onChange={(event) => set('purpose', event.target.value)}
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  Mục tiêu (không bắt buộc)
                  <span className="donation-amount-input">
                    <input
                      className="input"
                      inputMode="numeric"
                      value={draft.targetAmount}
                      placeholder="Ví dụ: 50.000.000"
                      onChange={(event) =>
                        set('targetAmount', event.target.value.replace(/\D/g, '').slice(0, 12))
                      }
                    />
                    <span aria-hidden="true">VNĐ</span>
                  </span>
                  {draft.targetAmount && (
                    <small className="api-donation-hint">
                      {moneyLabel(Number(draft.targetAmount))}
                    </small>
                  )}
                </label>
                <label className="field">
                  Gắn với sự kiện (không bắt buộc)
                  <select
                    className="select"
                    value={draft.eventId}
                    onChange={(event) => set('eventId', event.target.value)}
                  >
                    <option value="">Không gắn sự kiện</option>
                    {keepsUnlistedEvent && <option value={draft.eventId}>Sự kiện đang gắn</option>}
                    {eventOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <small className="api-donation-hint">
                    Chỉ hiện sự kiện đã công bố trong ba năm tới.
                  </small>
                </label>
              </div>
              <div className="form-grid">
                <label className="field">
                  Bắt đầu nhận
                  <input
                    className="input"
                    type="datetime-local"
                    value={draft.opensAt}
                    onChange={(event) => set('opensAt', event.target.value)}
                  />
                </label>
                <label className="field">
                  Kết thúc (không bắt buộc)
                  <input
                    ref={closesAtRef}
                    className="input"
                    type="datetime-local"
                    value={draft.closesAt}
                    min={draft.opensAt || undefined}
                    aria-invalid={Boolean(dateOrderError)}
                    onChange={(event) => set('closesAt', event.target.value)}
                  />
                  {dateOrderError && (
                    <span className="field-error" role="alert">
                      {dateOrderError}
                    </span>
                  )}
                </label>
              </div>
              <label className="field">
                Tài khoản nhận đóng góp
                <select
                  className="select"
                  value={draft.fundAccountId}
                  onChange={(event) => {
                    const fund = funds.find((item) => String(item.id) === event.target.value);
                    setDraft((current) => ({
                      ...current,
                      fundAccountId: event.target.value,
                      fundVersion: fund ? String(fund.version) : '',
                    }));
                    setProblem('');
                  }}
                >
                  <option value="">{fundChanged ? 'Chọn lại tài khoản nhận' : 'Chưa chọn'}</option>
                  {funds.map((fund) => (
                    <option key={fund.id} value={fund.id} disabled={!fund.enabled}>
                      {fund.bankSource} · {groupDigits(fund.accountNumber)} · {fund.holderName}
                      {fund.enabled ? '' : ' (tạm ngưng)'}
                    </option>
                  ))}
                </select>
                <small className="api-donation-hint">
                  {!funds.length
                    ? 'Liên kết ngân hàng qua SePay để có tài khoản nhận đóng góp tự động.'
                    : fundChanged
                      ? 'Tài khoản đang gắn đã được sửa thông tin sau khi gắn. Hãy chọn lại để dùng thông tin mới nhất.'
                      : 'Chọn tài khoản đã liên kết SePay để nhận đóng góp tự động. Tài khoản khai báo thủ công chưa được ngân hàng xác minh.'}
                </small>
              </label>
              <label className="field">
                Nếu đợt bị hủy
                <textarea
                  className="textarea"
                  rows={2}
                  value={draft.cancellationRules}
                  maxLength={2000}
                  placeholder="Ví dụ: Hoàn lại cho người đóng góp trong 30 ngày, hoặc chuyển sang quỹ chung nếu người đóng góp đồng ý."
                  onChange={(event) => set('cancellationRules', event.target.value)}
                />
              </label>
            </>
          )}
          <label className="field">
            Người liên hệ hỗ trợ
            <input
              ref={supportRef}
              className="input"
              value={draft.supportContact}
              maxLength={500}
              aria-invalid={problem === 'Hãy nhập người liên hệ hỗ trợ.'}
              placeholder="Ví dụ: Anh Lê Đình Minh · 0912 345 678"
              onChange={(event) => set('supportContact', event.target.value)}
            />
          </label>
        </fieldset>
        {problem && problem !== 'Hãy đặt tên cho đợt đóng góp.' && problem !== dateOrderError && (
          <p className="donation-form-error" role="alert">
            {problem}
          </p>
        )}
        {save.error instanceof ApiError && (
          <WorkspaceProblem error={save.error} scope="đợt đóng góp" compact />
        )}
        <div className="donation-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => confirmDiscard(exit.requestClose)}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || Boolean(dateOrderError) || (Boolean(campaign) && !dirty)}
          >
            {busy ? 'Đang lưu…' : campaign ? 'Lưu thay đổi' : 'Tạo bản nháp'}
          </button>
        </div>
      </form>
    </DonationDialog>
  );
}

/** The clan's receiving bank account, declared by the owner and not verified by any bank. */
export function FundDialog({
  fund,
  onClose,
  onSaved,
}: {
  fund: FundAccount | null;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId } = useActiveClan();
  const [bank, setBank] = useState(fund?.bankSource ?? '');
  const [account, setAccount] = useState(fund?.accountNumber ?? '');
  const [holder, setHolder] = useState(fund?.holderName ?? '');
  const [enabled, setEnabled] = useState(fund?.enabled ?? true);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = fund
    ? holder.trim() !== (fund.holderName ?? '') || enabled !== fund.enabled
    : Boolean(bank.trim() || account.trim() || holder.trim());
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Thông tin tài khoản nhận chưa được lưu.',
  });
  const save = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: () => {
      if (fund)
        return donationApi.updateFund(clanId, fund.id, {
          expectedVersion: fund.version,
          ...(holder.trim() !== fund.holderName ? { holderName: holder.trim() } : {}),
          ...(enabled !== fund.enabled ? { enabled } : {}),
        });
      return donationApi.createFund(clanId, {
        bankSource: bank.trim(),
        accountNumber: account.replace(/\s+/g, ''),
        holderName: holder.trim(),
        enabled,
      });
    },
    onSuccess: () => {
      markClean();
      onSaved(fund ? 'Đã cập nhật tài khoản nhận.' : 'Đã thêm tài khoản nhận đóng góp.');
    },
  });
  return (
    <DonationDialog
      closing={exit.closing}
      title={fund ? 'Sửa tài khoản nhận' : 'Thêm tài khoản nhận đóng góp'}
      eyebrow="QUẢN TRỊ ĐÓNG GÓP"
      busy={busy}
      onClose={() => confirmDiscard(exit.requestClose)}
    >
      <p className="donation-dialog-intro">
        Người đóng góp chuyển khoản thẳng vào tài khoản này; VietLineage không giữ tiền. Thông tin
        do bạn khai báo và chưa được ngân hàng xác minh.
      </p>
      <form
        className="donation-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!fund && (!bank.trim() || !account.trim()))
            return setProblem('Hãy nhập tên ngân hàng và số tài khoản.');
          if (!fund && !/^[\d\s]{6,40}$/.test(account.trim()))
            return setProblem('Số tài khoản chỉ gồm chữ số.');
          if (!holder.trim()) return setProblem('Hãy nhập tên chủ tài khoản.');
          setProblem('');
          save.mutate();
        }}
      >
        <fieldset disabled={busy} className="api-donation-fields">
          <div className="form-grid">
            <label className="field">
              Ngân hàng
              <input
                className="input"
                value={bank}
                maxLength={64}
                disabled={Boolean(fund)}
                placeholder="Ví dụ: Vietcombank"
                onChange={(event) => setBank(event.target.value)}
              />
            </label>
            <label className="field">
              Số tài khoản
              <input
                className="input"
                inputMode="numeric"
                value={fund ? groupDigits(account) : account}
                maxLength={40}
                disabled={Boolean(fund)}
                placeholder="Ví dụ: 0071000123456"
                onChange={(event) => setAccount(event.target.value)}
              />
            </label>
          </div>
          {fund && (
            <small className="api-donation-hint">
              Ngân hàng và số tài khoản không đổi được. Cần đổi thì thêm tài khoản mới rồi tạm ngưng
              tài khoản này.
            </small>
          )}
          <label className="field">
            Tên chủ tài khoản
            <input
              className="input"
              value={holder}
              maxLength={255}
              placeholder="Ví dụ: LE DINH MINH"
              onChange={(event) => setHolder(event.target.value)}
            />
          </label>
          <label className="donation-acknowledgement">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <span>Đang dùng để nhận đóng góp</span>
          </label>
        </fieldset>
        {problem && (
          <p className="donation-form-error" role="alert">
            {problem}
          </p>
        )}
        {save.isError && <WorkspaceProblem error={save.error} scope="tài khoản nhận" compact />}
        <div className="donation-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => confirmDiscard(exit.requestClose)}
          >
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy || !dirty}>
            <Landmark size={16} aria-hidden="true" />
            {busy ? 'Đang lưu…' : fund ? 'Lưu thay đổi' : 'Thêm tài khoản'}
          </button>
        </div>
      </form>
    </DonationDialog>
  );
}

/** Open, close or cancel a campaign. Opening lists what is still missing first. */
export function CampaignStateDialog({
  campaign,
  action,
  gaps = [],
  onClose,
  onDone,
}: {
  campaign: Campaign;
  action: 'open' | 'close' | 'cancel';
  gaps?: string[];
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId } = useActiveClan();
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: () =>
      donationApi.campaignCommand(
        clanId,
        campaign.id,
        action,
        campaign.version,
        action === 'cancel' ? reason.trim() : undefined,
      ),
    onSuccess: () =>
      onDone(
        action === 'open'
          ? `Đã mở tiếp nhận “${campaign.name}”. Thành viên đã có thể cùng chung tay.`
          : action === 'close'
            ? `Đã khép lại “${campaign.name}”. Số liệu đã ghi nhận được giữ nguyên.`
            : `Đã hủy “${campaign.name}”. Người đã đóng góp sẽ nhận thông báo để chọn cách xử lý.`,
      ),
  });
  const blocked = action === 'open' && gaps.length > 0;
  // A new event's campaign opens only on an approved plan of that event (BE EventFinanceGate).
  const needsPlan =
    action === 'open' &&
    run.error instanceof ApiError &&
    run.error.errorCode === 'EVENT_FINANCE_STATE_CONFLICT';
  const title =
    action === 'open'
      ? 'Mở tiếp nhận đóng góp?'
      : action === 'close'
        ? 'Khép lại đợt đóng góp?'
        : 'Hủy đợt đóng góp?';
  return (
    <DonationDialog
      closing={exit.closing}
      title={title}
      eyebrow="QUẢN TRỊ ĐÓNG GÓP"
      busy={run.isPending}
      onClose={exit.requestClose}
    >
      <p className="donation-dialog-intro">
        <strong>{campaign.name}</strong> —{' '}
        {action === 'open'
          ? 'thành viên sẽ thấy đợt này và có thể đăng ký đóng góp. Sau khi mở, chỉ đổi được người liên hệ hỗ trợ.'
          : action === 'close'
            ? 'đợt sẽ ngừng nhận đăng ký mới. Các khoản đã ghi nhận vẫn được giữ và đối chiếu bình thường.'
            : 'đợt sẽ dừng hẳn. Việc hủy không tự hoàn tiền; người đóng góp sẽ được hỏi muốn hoàn lại hay chuyển mục đích.'}
      </p>
      <form
        className="donation-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (blocked || (action === 'cancel' && !reason.trim())) return;
          run.mutate();
        }}
      >
        {action === 'open' && (
          <ul className="api-donation-checklist" aria-label="Điều kiện mở tiếp nhận">
            {gaps.length ? (
              gaps.map((gap) => (
                <li key={gap} className="is-missing">
                  <CircleDashed size={16} aria-hidden="true" />
                  <span>Còn thiếu: {gap}</span>
                </li>
              ))
            ) : (
              <li>
                <CircleCheck size={16} aria-hidden="true" />
                <span>Đã đủ thông tin để mở tiếp nhận.</span>
              </li>
            )}
          </ul>
        )}
        {action === 'cancel' && (
          <label className="field">
            Lý do hủy (người đóng góp sẽ được thông báo)
            <textarea
              className="textarea"
              rows={3}
              value={reason}
              maxLength={2000}
              placeholder="Ví dụ: Dòng họ dời lễ trùng tu sang năm sau."
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        )}
        {needsPlan ? (
          <>
            <WorkspaceProblem
              error={run.error}
              compact
              title="Chưa mở được đợt đóng góp"
              description="Sự kiện cần dự toán đã duyệt và đang mở thu trước khi mở quyên góp. Hãy xem kế hoạch của sự kiện: dự toán đã được duyệt, cùng chế độ ghi nhận (chính thức hoặc kiểm thử) và mục tiêu của đợt không vượt tổng dự toán."
            />
            {campaign.eventId != null && (
              <Link
                className="button button-secondary donation-plan-link"
                to={`/events/${campaign.eventId}?tab=plan`}
              >
                Mở kế hoạch &amp; dự toán của sự kiện
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </>
        ) : (
          run.isError && <WorkspaceProblem error={run.error} scope="đợt đóng góp" compact />
        )}
        <div className="donation-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={run.isPending}
            onClick={exit.requestClose}
          >
            Để sau
          </button>
          <button
            type="submit"
            className={`button ${action === 'cancel' ? 'button-danger' : 'button-primary'}`}
            disabled={run.isPending || blocked || (action === 'cancel' && !reason.trim())}
          >
            {run.isPending
              ? 'Đang xử lý…'
              : action === 'open'
                ? 'Mở tiếp nhận'
                : action === 'close'
                  ? 'Khép lại đợt'
                  : 'Hủy đợt'}
          </button>
        </div>
      </form>
    </DonationDialog>
  );
}
