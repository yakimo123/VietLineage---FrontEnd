import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { HandCoins, ReceiptText, ShieldCheck } from 'lucide-react';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { downloadSignedFile } from '@/shared/api/signed-transfer';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import {
  NativeError,
  NativeLoading,
  NativeNotice,
  NativePager,
  NativeEmpty,
  useNativeCommand,
} from '@/features/backend-common';
import { donationApi as api } from './repository';
import {
  campaignLabels,
  financialLabels,
  moneyLabel,
  donationStatusLabel,
  parseMoney,
  type Campaign,
  type Donation,
  type FinancialAction,
  type FundAccount,
} from './model';
import { financialCommand, clearReconciledCommand } from './idempotency';
import {
  hasControlCharacter,
  buildFinancialBody,
  emptyFinancialDraft,
  inputId,
  buildCampaignBody,
  type FinancialDraft,
} from './forms';
import { createProofAttempt, continueProofUpload, type ProofAttempt } from './proof-upload';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
type Scope = { clanId: number; identity: string };
const tabs = [
  'Chiến dịch',
  'Tài khoản quỹ',
  'Khoản của tôi',
  'Sổ dòng họ',
  'Thông báo đóng góp',
] as const;
const keyOf = (scope: Scope) => ['backend-donations', scope.identity, scope.clanId];
function Feedback({ command }: { command: ReturnType<typeof useNativeCommand> }) {
  return (
    <>
      {command.error != null && <NativeError error={command.error} />}
      {command.success && <NativeNotice success>{command.success}</NativeNotice>}
    </>
  );
}
function QueryResult({
  query,
  children,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    isSuccess: boolean;
    refetch: () => unknown;
  };
  children: ReactNode;
}) {
  return (
    <>
      {query.isPending && <NativeLoading />}
      {query.isError && (
        <NativeError
          error={query.error}
          retry={() => {
            void query.refetch();
          }}
        />
      )}
      {query.isSuccess && children}
    </>
  );
}
export function BackendDonationsPanel(props: Scope) {
  return <DonationsWorkspace key={`${props.identity}:${props.clanId}`} {...props} />;
}
function DonationsWorkspace(scope: Scope) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Chiến dịch');
  const [selected, setSelected] = useState<number | null>(null);
  const confirm = useConfirmNavigation();
  const cache = useQueryClient();
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ['backend-donations', scope.identity] });
  };
  return (
    <section className="native-stack" aria-label="Đóng góp kết nối máy chủ">
      <div className="native-section-heading">
        <div>
          <p className="bw-eyebrow">SẺ CHIA · MINH BẠCH</p>
          <h2>
            <HandCoins size={25} aria-hidden="true" /> Đóng góp cho dòng họ
          </h2>
        </div>
      </div>
      <NativeNotice>
        Hệ thống ghi nhận và đối soát giao dịch bên ngoài, không giữ hoặc chuyển tiền. Tài khoản
        nhận, chứng từ và các thao tác tài chính phải được máy chủ cho phép.
      </NativeNotice>
      <nav className="native-tabs" aria-label="Các phần đóng góp">
        {tabs.map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={tab === item}
            onClick={() =>
              confirm(() => {
                setTab(item);
                setSelected(null);
              })
            }
          >
            {item}
          </button>
        ))}
      </nav>
      {selected != null ? (
        <>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => confirm(() => setSelected(null))}
          >
            ← Danh sách
          </button>
          <DonationDetail key={selected} {...scope} donationId={selected} refresh={refresh} />
        </>
      ) : tab === 'Chiến dịch' ? (
        <Campaigns {...scope} refresh={refresh} onDonation={setSelected} />
      ) : tab === 'Tài khoản quỹ' ? (
        <Funds {...scope} refresh={refresh} />
      ) : tab === 'Thông báo đóng góp' ? (
        <Notices {...scope} refresh={refresh} onSelect={setSelected} />
      ) : (
        <DonationList {...scope} mine={tab === 'Khoản của tôi'} onSelect={setSelected} />
      )}
    </section>
  );
}
function Funds(scope: Scope & { refresh: () => void }) {
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<FundAccount | null>(null);
  const [draft, setDraft] = useState({
    bankSource: '',
    accountNumber: '',
    holderName: '',
    enabled: true,
  });
  const [dirty, setDirty] = useState(false);
  const command = useNativeCommand();
  const confirm = useConfirmNavigation();
  const guard = useUnsavedChanges({
    dirty,
    pending: command.pending,
    description: 'Thông tin tài khoản quỹ chưa được lưu.',
  });
  const list = useQuery({
    queryKey: [...keyOf(scope), 'funds', page],
    queryFn: ({ signal }) => api.funds(scope.clanId, page, signal),
    retry: false,
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    void command.run(
      async () => {
        if (!draft.holderName.trim()) throw new Error('Nhập tên chủ tài khoản.');
        if (hasControlCharacter(draft.holderName))
          throw new Error('Tên chủ tài khoản không được chứa ký tự điều khiển.');
        if (
          !editing &&
          [draft.bankSource, draft.accountNumber].some(
            (value) => !value || value !== value.trim() || hasControlCharacter(value),
          )
        )
          throw new Error(
            'Mã ngân hàng và số tài khoản không được trống hoặc có khoảng trắng đầu/cuối.',
          );
        return editing
          ? api.updateFund(scope.clanId, editing.id, {
              expectedVersion: editing.version,
              holderName: draft.holderName,
              enabled: draft.enabled,
            })
          : api.createFund(scope.clanId, draft);
      },
      () => {
        guard.markClean();
        setDirty(false);
        setEditing(null);
        setDraft({ bankSource: '', accountNumber: '', holderName: '', enabled: true });
        scope.refresh();
      },
    );
  }
  return (
    <div className="native-stack">
      <h3>Tài khoản nhận của dòng họ</h3>
      <p className="bw-help">
        Chỉ chủ dòng họ quản lý được. Không thay đổi nguồn ngân hàng/số tài khoản của một định danh
        đã tạo. Thông tin chủ tài khoản do người quản lý khai báo, chưa được ngân hàng xác minh.
      </p>
      <QueryResult query={list}>
        {list.data?.content.length ? (
          list.data.content.map((item) => (
            <div className="native-card" key={item.id}>
              <strong>{item.holderName}</strong>
              <p>
                {item.bankSource} · {item.accountNumber}
              </p>
              <p>
                #{item.id} · Phiên bản {item.version} · {item.enabled ? 'Đang bật' : 'Đã tắt'}
              </p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() =>
                  confirm(() => {
                    setEditing(item);
                    setDraft({
                      bankSource: item.bankSource ?? '',
                      accountNumber: item.accountNumber ?? '',
                      holderName: item.holderName ?? '',
                      enabled: item.enabled,
                    });
                    setDirty(false);
                    command.clear();
                  })
                }
              >
                Cập nhật chủ tài khoản / trạng thái
              </button>
            </div>
          ))
        ) : (
          <NativeEmpty />
        )}
        {list.data && (
          <NativePager
            page={page}
            last={list.data.last}
            busy={list.isFetching}
            onChange={setPage}
          />
        )}
      </QueryResult>
      <form className="native-form" onSubmit={submit}>
        <h3>{editing ? `Cập nhật quỹ #${editing.id}` : 'Khai báo tài khoản nhận'}</h3>
        <div className="native-form-grid">
          {(['bankSource', 'accountNumber', 'holderName'] as const).map((field) => (
            <label key={field}>
              {
                {
                  bankSource: 'Mã nguồn ngân hàng',
                  accountNumber: 'Số tài khoản',
                  holderName: 'Tên chủ tài khoản',
                }[field]
              }
              <input
                required
                maxLength={field === 'holderName' ? 255 : 64}
                readOnly={editing != null && field !== 'holderName'}
                value={draft[field]}
                onChange={(event) => {
                  setDraft({ ...draft, [field]: event.target.value });
                  setDirty(true);
                }}
              />
            </label>
          ))}
        </div>
        <label className="native-check">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => {
              setDraft({ ...draft, enabled: event.target.checked });
              setDirty(true);
            }}
          />
          Cho phép dùng cho chiến dịch
        </label>
        <Feedback command={command} />
        <button className="button button-primary" disabled={command.pending}>
          {command.pending ? 'Đang kiểm tra chính sách…' : 'Gửi thông tin quỹ'}
        </button>
      </form>
    </div>
  );
}
function Campaigns(scope: Scope & { refresh: () => void; onDonation: (id: number) => void }) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [showForm, setShowForm] = useState(false);
  const confirm = useConfirmNavigation();
  const list = useQuery({
    queryKey: [...keyOf(scope), 'campaigns', page],
    queryFn: ({ signal }) => api.campaigns(scope.clanId, page, signal),
    retry: false,
  });
  if (selected != null)
    return (
      <CampaignDetail
        key={selected}
        {...scope}
        campaignId={selected}
        onBack={() => confirm(() => setSelected(null))}
      />
    );
  return (
    <div className="native-stack">
      <div className="native-toolbar">
        <h3>Chiến dịch của dòng họ</h3>
        <button
          type="button"
          className="button button-primary"
          onClick={() =>
            confirm(() => {
              setEditing(null);
              setShowForm(true);
            })
          }
        >
          Tạo chiến dịch
        </button>
      </div>
      <QueryResult query={list}>
        {list.data?.content.length ? (
          list.data.content.map((item) => (
            <article className="native-card" key={item.id}>
              <div className="native-toolbar">
                <strong>{item.name ?? `Chiến dịch #${item.id}`}</strong>
                <span className="native-badge">{campaignLabels[item.status]}</span>
              </div>
              <p>{item.purpose}</p>
              <p>
                Mục tiêu: {moneyLabel(item.targetAmount)} · Phiên bản {item.version}
              </p>
              <div className="native-toolbar">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => confirm(() => setSelected(item.id))}
                >
                  Xem chiến dịch
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={item.status === 'CANCELLED'}
                  onClick={() =>
                    confirm(() => {
                      setEditing(item);
                      setShowForm(true);
                    })
                  }
                >
                  Sửa thông tin
                </button>
              </div>
            </article>
          ))
        ) : (
          <NativeEmpty />
        )}
        {list.data && (
          <NativePager
            page={page}
            last={list.data.last}
            busy={list.isFetching}
            onChange={(next) => confirm(() => setPage(next))}
          />
        )}
      </QueryResult>
      {showForm && (
        <CampaignForm
          key={editing?.id ?? 'new'}
          {...scope}
          campaign={editing}
          onSaved={() => {
            setShowForm(false);
            scope.refresh();
          }}
        />
      )}
    </div>
  );
}
function CampaignForm(scope: Scope & { campaign: Campaign | null; onSaved: () => void }) {
  const item = scope.campaign;
  const [draft, setDraft] = useState({
    name: item?.name ?? '',
    purpose: item?.purpose ?? '',
    cancellationRules: item?.cancellationRules ?? '',
    supportContact: item?.supportContact ?? '',
    eventId: item?.eventId?.toString() ?? '',
    fundAccountId: '',
    fundVersion: item?.fundAccountVersion?.toString() ?? '',
    targetAmount: item?.targetAmount?.toString() ?? '',
    opensAt: item?.opensAt ?? '',
    closesAt: item?.closesAt ?? '',
  });
  const [dirty, setDirty] = useState(false);
  const command = useNativeCommand();
  const guard = useUnsavedChanges({
    dirty,
    pending: command.pending,
    description: 'Thông tin chiến dịch chưa lưu.',
  });
  const labels = {
    name: 'Tên chiến dịch',
    purpose: 'Mục đích sử dụng',
    cancellationRules: 'Quy tắc khi hủy',
    supportContact: 'Liên hệ hỗ trợ',
    eventId: 'Mã sự kiện (tùy chọn)',
    fundAccountId: 'Mã tài khoản quỹ',
    fundVersion: 'Phiên bản tài khoản quỹ',
    targetAmount: 'Mục tiêu VND (tùy chọn)',
    opensAt: 'Bắt đầu — giờ Việt Nam',
    closesAt: 'Kết thúc — giờ Việt Nam',
  };
  return (
    <form
      className="native-form"
      onSubmit={(event) => {
        event.preventDefault();
        void command.run(
          () => {
            const body = buildCampaignBody(draft, item);
            return api.saveCampaign(scope.clanId, body, item?.id);
          },
          () => {
            guard.markClean();
            setDirty(false);
            scope.onSaved();
          },
        );
      }}
    >
      <h3>{item ? 'Cập nhật chiến dịch' : 'Chiến dịch mới'}</h3>
      <p className="bw-help">
        {item && item.status !== 'DRAFT'
          ? 'Chiến dịch đã mở/đóng chỉ được cập nhật liên hệ hỗ trợ. Nội dung và tài khoản nhận được giữ nguyên.'
          : 'Có thể lưu bản nháp trước. Trước khi mở tiếp nhận cần hoàn thiện mục đích, quy tắc hủy, liên hệ, thời gian và tài khoản nhận. Để trống mã quỹ khi sửa để giữ tài khoản hiện tại.'}
      </p>
      <div className="native-form-grid">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((field) =>
          field.endsWith('At') ? (
            <DateTimeField
              key={field}
              label={labels[field]}
              disabled={item != null && item.status !== 'DRAFT'}
              value={draft[field]}
              onChange={(value) => {
                setDraft({ ...draft, [field]: value });
                setDirty(true);
              }}
            />
          ) : (
            <label key={field}>
              {labels[field]}
              <input
                type="text"
                disabled={item != null && item.status !== 'DRAFT' && field !== 'supportContact'}
                required={field === 'name'}
                maxLength={
                  ['purpose', 'cancellationRules'].includes(field)
                    ? 2000
                    : field === 'supportContact'
                      ? 500
                      : 255
                }
                value={draft[field]}
                onChange={(event) => {
                  setDraft({ ...draft, [field]: event.target.value });
                  setDirty(true);
                }}
              />
            </label>
          ),
        )}
      </div>
      <Feedback command={command} />
      <button className="button button-primary" disabled={command.pending}>
        {command.pending ? 'Đang lưu…' : 'Lưu chiến dịch'}
      </button>
    </form>
  );
}
function CampaignDetail(
  scope: Scope & {
    campaignId: number;
    onBack: () => void;
    refresh: () => void;
    onDonation: (id: number) => void;
  },
) {
  const item = useQuery({
    queryKey: [...keyOf(scope), 'campaign', scope.campaignId],
    queryFn: ({ signal }) => api.campaign(scope.clanId, scope.campaignId, signal),
    retry: false,
  });
  const summary = useQuery({
    queryKey: [...keyOf(scope), 'summary', scope.campaignId],
    queryFn: ({ signal }) => api.summary(scope.clanId, scope.campaignId, signal),
    retry: false,
  });
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const command = useNativeCommand();
  const guard = useUnsavedChanges({
    dirty: !!(amount || message || reason),
    pending: command.pending,
    description: 'Khai báo đóng góp hoặc lý do chưa gửi.',
  });
  const operationPath = `campaign:${scope.clanId}:${scope.campaignId}:declare`;
  return (
    <div className="native-stack">
      <button type="button" className="button button-secondary" onClick={scope.onBack}>
        ← Chiến dịch
      </button>
      <QueryResult query={item}>
        {item.isSuccess && (
          <>
            <h3>{item.data.name ?? `Chiến dịch #${item.data.id}`}</h3>
            <span className="native-badge">{campaignLabels[item.data.status]}</span>
            <p>{item.data.purpose}</p>
            <p>Quy tắc hủy: {item.data.cancellationRules || 'Chưa có thông tin'}</p>
            <p>Hỗ trợ: {item.data.supportContact || 'Chưa cung cấp'}</p>
            <QueryResult query={summary}>
              {summary.isSuccess && (
                <dl className="native-definition">
                  <dt>Đã đối soát</dt>
                  <dd>{moneyLabel(summary.data.originalReceived)}</dd>
                  <dt>Đã hoàn thực tế</dt>
                  <dd>{moneyLabel(summary.data.completedRefund)}</dd>
                  <dt>Đang giữ để hoàn</dt>
                  <dd>{moneyLabel(summary.data.refundReserved)}</dd>
                  <dt>Số ròng ghi nhận</dt>
                  <dd>{moneyLabel(summary.data.netRecordedReceived)}</dd>
                  <dt>Cơ sở tổng hợp</dt>
                  <dd>{summary.data.basis}</dd>
                </dl>
              )}
            </QueryResult>
            <form
              className="native-form"
              onSubmit={(event) => {
                event.preventDefault();
                void command.run(
                  () => {
                    if (item.data.fundAccountVersion == null)
                      throw new Error(
                        'Máy chủ chưa trả phiên bản tài khoản nhận. Chưa gửi khai báo.',
                      );
                    const body = {
                      amount: parseMoney(amount),
                      currency: 'VND',
                      ...(message ? { message } : {}),
                      expectedCampaignVersion: item.data.version,
                      expectedFundAccountVersion: item.data.fundAccountVersion,
                    };
                    return financialCommand(scope.identity, operationPath, body, (key) =>
                      api.create(scope.clanId, item.data.id, body, key),
                    );
                  },
                  (result) => {
                    guard.markClean();
                    scope.refresh();
                    scope.onDonation(result.donation.id);
                  },
                );
              }}
            >
              <h3>Khai báo khoản đóng góp</h3>
              <NativeNotice>
                Đây là khai báo để đối soát, chưa phải biên nhận đã thu tiền. Xem hướng dẫn chuyển
                khoản sau khi máy chủ tiếp nhận.
              </NativeNotice>
              <label>
                Số tiền VND
                <input
                  inputMode="numeric"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <label>
                Lời nhắn
                <input
                  maxLength={255}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
              <button
                className="button button-primary"
                disabled={command.pending || item.data.status !== 'OPEN'}
              >
                Gửi khai báo
              </button>
            </form>
            <details className="native-card">
              <summary>Chủ dòng họ · vòng đời chiến dịch</summary>
              <label>
                Lý do hủy
                <textarea
                  maxLength={2000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <div className="native-toolbar">
                {(['open', 'close', 'cancel'] as const).map((action) => (
                  <button
                    className="button button-secondary"
                    type="button"
                    key={action}
                    disabled={
                      command.pending ||
                      (action === 'open'
                        ? item.data.status !== 'DRAFT'
                        : action === 'close'
                          ? item.data.status !== 'OPEN'
                          : item.data.status === 'CANCELLED')
                    }
                    onClick={() => {
                      void command.run(
                        () => {
                          if (action === 'cancel' && !reason.trim())
                            throw new Error('Nhập lý do hủy.');
                          return api.campaignCommand(
                            scope.clanId,
                            item.data.id,
                            action,
                            item.data.version,
                            reason,
                          );
                        },
                        () => {
                          guard.markClean();
                          setReason('');
                          scope.refresh();
                        },
                      );
                    }}
                  >
                    {
                      { open: 'Mở tiếp nhận', close: 'Đóng tiếp nhận', cancel: 'Hủy chiến dịch' }[
                        action
                      ]
                    }
                  </button>
                ))}
              </div>
            </details>
          </>
        )}
      </QueryResult>
      <Feedback command={command} />
      <ReconciledReset identity={scope.identity} path={operationPath} />
    </div>
  );
}
function DonationList(scope: Scope & { mine: boolean; onSelect: (id: number) => void }) {
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: [...keyOf(scope), scope.mine ? 'mine' : 'ledger', page],
    queryFn: ({ signal }) =>
      scope.mine ? api.mine(page, signal) : api.ledger(scope.clanId, page, signal),
    retry: false,
  });
  return (
    <div className="native-stack">
      <h3>{scope.mine ? 'Các khoản của tài khoản hiện tại' : 'Sổ đóng góp dòng họ'}</h3>
      <p className="bw-help">
        {scope.mine
          ? 'Danh sách cá nhân có thể bao gồm nhiều dòng họ; mã dòng họ được ghi rõ từng khoản.'
          : 'Sổ đối soát chỉ dành cho chủ dòng họ. Backend sẽ từ chối nếu chưa có quyền.'}
      </p>
      <QueryResult query={query}>
        {query.data?.content.length ? (
          <div className="native-table-wrap">
            <table className="native-table">
              <thead>
                <tr>
                  <th>Khoản</th>
                  <th>Dòng họ / chiến dịch</th>
                  <th>Khai báo</th>
                  <th>Đối soát</th>
                  <th>Trạng thái</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {query.data.content.map((item) => (
                  <tr key={item.id}>
                    <td>#{item.id}</td>
                    <td>
                      #{item.clanId} /{' '}
                      {item.campaignId == null ? 'Dữ liệu trước chiến dịch' : `#${item.campaignId}`}
                    </td>
                    <td>{moneyLabel(item.declaredAmount)}</td>
                    <td>{moneyLabel(item.confirmedAmount)}</td>
                    <td>{donationStatusLabel(item)}</td>
                    <td>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => scope.onSelect(item.id)}
                      >
                        Mở khoản #{item.id}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <NativeEmpty />
        )}
        {query.data && (
          <NativePager
            page={page}
            last={query.data.last}
            onChange={setPage}
            busy={query.isFetching}
          />
        )}
      </QueryResult>
    </div>
  );
}
function DonationDetail(scope: Scope & { donationId: number; refresh: () => void }) {
  const item = useQuery({
    queryKey: [...keyOf(scope), 'donation', scope.donationId],
    queryFn: ({ signal }) => api.detail(scope.donationId, signal),
    retry: false,
  });
  const [section, setSection] = useState<'actions' | 'history' | 'refunds' | 'issues' | 'proof'>(
    'actions',
  );
  const confirm = useConfirmNavigation();
  return (
    <QueryResult query={item}>
      {item.isSuccess && (
        <div className="native-stack">
          <h3>
            <ReceiptText size={23} aria-hidden="true" /> Khoản đóng góp #{item.data.id}
          </h3>
          <p>
            Dòng họ #{item.data.clanId} ·{' '}
            {item.data.campaignId == null
              ? 'Bản ghi trước chiến dịch'
              : `Chiến dịch #${item.data.campaignId}`}{' '}
            · Phiên bản {item.data.version}
          </p>
          <dl className="native-definition">
            <dt>Khai báo</dt>
            <dd>{moneyLabel(item.data.declaredAmount)}</dd>
            <dt>Đã đối soát</dt>
            <dd>{moneyLabel(item.data.confirmedAmount)}</dd>
            <dt>Đã hoàn</dt>
            <dd>{moneyLabel(item.data.refundedAmount)}</dd>
            <dt>Trạng thái</dt>
            <dd>{donationStatusLabel(item.data)}</dd>
          </dl>
          {item.data.origin === 'LEGACY_UNRECONCILED' && (
            <NativeNotice>
              Bản ghi cũ chưa có dữ liệu đối soát đầy đủ. Không thực hiện lệnh tài chính hoặc gắn
              chứng từ lên bản ghi này.
            </NativeNotice>
          )}
          {item.data.origin === 'MVP_RECORDED' && item.data.status === 'PENDING' && (
            <TransferInstructions id={item.data.id} identity={scope.identity} />
          )}
          <nav className="native-tabs" aria-label="Chi tiết đóng góp">
            {(['actions', 'history', 'refunds', 'issues', 'proof'] as const).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={section === key}
                onClick={() => confirm(() => setSection(key))}
              >
                {
                  {
                    actions: 'Thao tác & đối soát',
                    history: 'Lịch sử',
                    refunds: 'Đề nghị hoàn',
                    issues: 'Phản ánh',
                    proof: 'Chứng từ riêng tư',
                  }[key]
                }
              </button>
            ))}
          </nav>
          {section === 'actions' && item.data.origin === 'LEGACY_UNRECONCILED' ? (
            <NativeEmpty>Chỉ xem thông tin và lịch sử cho dữ liệu chưa đối soát.</NativeEmpty>
          ) : section === 'actions' ? (
            <FinancialForm
              key={`${item.data.id}:${item.data.version}`}
              {...scope}
              donation={item.data}
            />
          ) : section === 'proof' && item.data.origin === 'LEGACY_UNRECONCILED' ? (
            <NativeEmpty>Chứng từ không khả dụng cho dữ liệu cũ chưa đối soát.</NativeEmpty>
          ) : section === 'proof' ? (
            <ProofForm {...scope} donation={item.data} />
          ) : (
            <DonationEntries
              key={section}
              id={item.data.id}
              identity={scope.identity}
              kind={section}
            />
          )}
        </div>
      )}
    </QueryResult>
  );
}
function TransferInstructions({ id, identity }: { id: number; identity: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['backend-donations', identity, 'instructions', id],
    queryFn: ({ signal }) => api.instructions(id, signal),
    enabled: open,
    retry: false,
  });
  return (
    <div className="native-card">
      <button className="button button-secondary" type="button" onClick={() => setOpen(!open)}>
        Thông tin tài khoản nhận đã chốt
      </button>
      {open && (
        <QueryResult query={query}>
          {query.isSuccess && (
            <dl className="native-definition">
              <dt>Ngân hàng</dt>
              <dd>{query.data.bankSource}</dd>
              <dt>Số tài khoản</dt>
              <dd>{query.data.accountNumber}</dd>
              <dt>Chủ tài khoản</dt>
              <dd>{query.data.holderName}</dd>
              <dt>Cơ sở xác minh</dt>
              <dd>{query.data.verificationBasis}</dd>
            </dl>
          )}
        </QueryResult>
      )}
    </div>
  );
}
function FinancialForm(scope: Scope & { donation: Donation; refresh: () => void }) {
  const [action, setAction] = useState<FinancialAction>('request-refund');
  const [draft, setDraft] = useState<FinancialDraft>({ ...emptyFinancialDraft });
  const [attest, setAttest] = useState(false);
  const command = useNativeCommand();
  const confirm = useConfirmNavigation();
  const guard = useUnsavedChanges({
    dirty: JSON.stringify(draft) !== JSON.stringify(emptyFinancialDraft) || attest,
    pending: command.pending,
    description: 'Thao tác đối soát chưa hoàn tất.',
  });
  const path = `donation:${scope.donation.id}:${action}`;
  const field = (name: keyof FinancialDraft, label: string, type = 'text', required = true) =>
    type === 'datetime-local' ? (
      <DateTimeField
        key={name}
        label={label}
        value={String(draft[name])}
        onChange={(value) => setDraft({ ...draft, [name]: value })}
      />
    ) : (
      <label key={name}>
        {label}
        <input
          type={type}
          required={required}
          value={String(draft[name])}
          onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
        />
      </label>
    );
  const isRefund = ['review-refund', 'withdraw-refund', 'release-refund', 'record-refund'].includes(
    action,
  );
  const confirmReceipt =
    action === 'review' && (draft.decision || 'CONFIRM_RECEIPT') === 'CONFIRM_RECEIPT';
  const approveRefund = action === 'review-refund' && (draft.decision || 'APPROVE') === 'APPROVE';
  const changePurpose = action === 'disposition' && draft.decision === 'CHANGE_PURPOSE';
  const amount =
    ['request-refund', 'record-refund', 'amount-consent', 'adjust'].includes(action) ||
    confirmReceipt ||
    approveRefund ||
    changePurpose;
  const bank = confirmReceipt || action === 'record-refund' || action === 'amount-consent';
  return (
    <form
      className="native-form"
      onSubmit={(event) => {
        event.preventDefault();
        void command.run(
          () => {
            if (!attest) throw new Error('Cần kiểm tra nội dung và xác nhận trước khi gửi.');
            const body = buildFinancialBody(action, scope.donation.version, draft);
            const child =
              isRefund || action === 'review-issue' ? inputId(draft.childId) : undefined;
            // Child IDs live in the URL, not in the JSON body. Include them in the
            // retry fingerprint so another refund/issue cannot replay this command.
            return financialCommand(scope.identity, path, { body, childId: child ?? null }, (key) =>
              api.command(scope.donation.id, action, body, key, child),
            );
          },
          () => {
            guard.markClean();
            setDraft({ ...emptyFinancialDraft });
            setAttest(false);
            scope.refresh();
          },
        );
      }}
    >
      <label>
        Chọn thao tác
        <select
          value={action}
          onChange={(event) =>
            confirm(() => {
              setAction(event.target.value as FinancialAction);
              setDraft({ ...emptyFinancialDraft });
              setAttest(false);
              command.clear();
            })
          }
        >
          {Object.entries(financialLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <NativeNotice>
        Máy chủ kiểm tra quyền người gửi/chủ dòng họ và phiên bản. Các thao tác này không tự thực
        hiện chuyển khoản ngân hàng. Cần chứng từ và đồng thuận hợp lệ khi backend yêu cầu.
      </NativeNotice>
      {['review', 'review-refund', 'disposition'].includes(action) && (
        <label>
          Quyết định
          <select
            value={
              draft.decision ||
              (action === 'review'
                ? 'CONFIRM_RECEIPT'
                : action === 'review-refund'
                  ? 'APPROVE'
                  : 'REFUND')
            }
            onChange={(event) => setDraft({ ...draft, decision: event.target.value })}
          >
            {(action === 'review'
              ? [
                  ['CONFIRM_RECEIPT', 'Xác nhận đã nhận'],
                  ['REJECT_CLAIM', 'Từ chối khai báo'],
                ]
              : action === 'review-refund'
                ? [
                    ['APPROVE', 'Chấp thuận hoàn'],
                    ['REJECT', 'Từ chối hoàn'],
                  ]
                : [
                    ['REFUND', 'Đề nghị hoàn'],
                    ['CHANGE_PURPOSE', 'Chuyển mục đích'],
                  ]
            ).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="native-form-grid">
        {(isRefund || action === 'review-issue') &&
          field('childId', action === 'review-issue' ? 'Mã phản ánh' : 'Mã đề nghị hoàn')}
        {isRefund && field('childVersion', 'Phiên bản đề nghị hoàn')}
        {amount && field('amount', action === 'adjust' ? 'Số tiền đúng VND' : 'Số tiền VND')}
        {(confirmReceipt || action === 'record-refund' || action === 'adjust') &&
          field('proofId', 'Mã chứng từ đã xác nhận')}
        {bank && (
          <>
            {field('bankReference', 'Mã giao dịch ngân hàng')}
            {field('bankOccurredAt', 'Ngày giờ giao dịch — giờ Việt Nam', 'datetime-local')}
          </>
        )}
        {(confirmReceipt || action === 'adjust') &&
          field('consentId', 'Mã đồng thuận chênh lệch', 'text', action === 'adjust')}
        {changePurpose && (
          <>
            {field('targetCampaignId', 'Mã chiến dịch đích')}
            {field('sourceVersion', 'Phiên bản chiến dịch nguồn')}
            {field('targetVersion', 'Phiên bản chiến dịch đích')}
          </>
        )}
      </div>
      {action === 'review-issue' && (
        <label>
          Trạng thái phản ánh
          <select
            value={draft.issueState}
            onChange={(event) => setDraft({ ...draft, issueState: event.target.value })}
          >
            <option value="UNDER_REVIEW">Đang xử lý</option>
            <option value="RESOLVED">Đã xử lý</option>
          </select>
        </label>
      )}
      {action === 'release-refund' && (
        <label className="native-check">
          <input
            type="checkbox"
            checked={draft.noOutstanding}
            onChange={(event) => setDraft({ ...draft, noOutstanding: event.target.checked })}
          />
          Tôi đã xác minh không còn giao dịch hoàn đang chờ
        </label>
      )}
      <label>
        Lý do / nội dung
        <textarea
          required
          maxLength={2000}
          value={draft.reason}
          onChange={(event) => setDraft({ ...draft, reason: event.target.value })}
        />
      </label>
      <label className="native-check">
        <input
          type="checkbox"
          required
          checked={attest}
          onChange={(event) => setAttest(event.target.checked)}
        />
        Tôi đã kiểm tra mã khoản, số tiền, quyền và các chứng từ liên quan
      </label>
      <Feedback command={command} />
      <button disabled={command.pending} className="button button-primary">
        {command.pending ? 'Đang gửi an toàn…' : financialLabels[action]}
      </button>
      <ReconciledReset identity={scope.identity} path={path} />
    </form>
  );
}
function ReconciledReset({ identity, path }: { identity: string; path: string }) {
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <details className="bw-help">
      <summary>Đối chiếu yêu cầu chưa rõ kết quả</summary>
      <p>
        Nếu mất mạng, thử lại nguyên nội dung để giữ cùng mã chống gửi trùng. Chỉ bắt đầu yêu cầu
        khác sau khi kiểm tra danh sách/lịch sử trên máy chủ, tránh ghi nhận hai lần.
      </p>
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
        />
        Tôi đã đối chiếu lịch sử và chịu trách nhiệm bắt đầu một yêu cầu khác
      </label>
      <button
        type="button"
        disabled={!checked}
        className="button button-secondary"
        onClick={() => {
          try {
            clearReconciledCommand(identity, path);
            setDone(true);
            setChecked(false);
            setError(null);
          } catch (failure) {
            setError(failure);
          }
        }}
      >
        Bắt đầu yêu cầu khác sau đối chiếu
      </button>
      {done && (
        <p role="status">
          Mã cũ đã được giải phóng trên trình duyệt, không thay đổi dữ liệu máy chủ.
        </p>
      )}
      {error != null && <NativeError error={error} />}
    </details>
  );
}
function DonationEntries({
  id,
  identity,
  kind,
}: {
  id: number;
  identity: string;
  kind: 'history' | 'refunds' | 'issues';
}) {
  type Entries = Awaited<ReturnType<typeof api.refunds>> | Awaited<ReturnType<typeof api.history>>;
  const [page, setPage] = useState(0);
  const query = useQuery<Entries>({
    queryKey: ['backend-donations', identity, id, kind, page],
    queryFn: async ({ signal }) =>
      kind === 'refunds'
        ? api.refunds(id, page, signal)
        : kind === 'history'
          ? api.history(id, page, signal)
          : api.issues(id, page, signal),
    retry: false,
  });
  return (
    <QueryResult query={query}>
      {query.data?.content.length ? (
        query.data.content.map((item) => (
          <div className="native-card" key={item.id}>
            {'requestedAmount' in item ? (
              <>
                <strong>
                  Đề nghị #{item.id} · {item.status} · Phiên bản {item.version}
                </strong>
                <p>
                  Yêu cầu {moneyLabel(item.requestedAmount)} · Duyệt{' '}
                  {moneyLabel(item.approvedAmount)} · Còn chờ {moneyLabel(item.outstandingAmount)}
                </p>
              </>
            ) : (
              <>
                <strong>
                  #{item.id} · {item.kind} · Phiên bản sau {item.resultVersion}
                </strong>
                <p>{item.reason}</p>
                <p>
                  {item.issueState} {item.selfReviewed ? '· Người kiểm tra cũng là người gửi' : ''}{' '}
                  · {item.recordedAt}
                </p>
                {item.amount != null && <p>{moneyLabel(item.amount)}</p>}
              </>
            )}
          </div>
        ))
      ) : (
        <NativeEmpty />
      )}
      {query.data && (
        <NativePager
          page={page}
          last={query.data.last}
          busy={query.isFetching}
          onChange={setPage}
        />
      )}
    </QueryResult>
  );
}
function ProofForm(scope: Scope & { donation: Donation; refresh: () => void }) {
  const [kind, setKind] = useState<'receipt' | 'proof'>('receipt');
  const [purpose, setPurpose] = useState('REVIEW');
  const [refund, setRefund] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [proofId, setProofId] = useState('');
  const attemptRef = useRef<ProofAttempt | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [stage, setStage] = useState<ProofAttempt['stage'] | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const confirm = useConfirmNavigation();
  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    return () => {
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, []);
  const command = useNativeCommand();
  const guard = useUnsavedChanges({
    dirty: !!(file || refund || stage),
    pending: command.pending,
    description: 'Chứng từ chưa hoàn tất xác nhận với máy chủ.',
  });
  return (
    <div className="native-stack">
      <form
        className="native-form"
        onSubmit={(event) => {
          event.preventDefault();
          void command.run(
            async () => {
              if (!file) throw new Error('Chọn ảnh chứng từ trước khi gửi.');
              const signal = abortRef.current?.signal;
              if (!signal) throw new Error('Màn hình không còn hoạt động. Chưa gửi chứng từ.');
              if (!attemptRef.current) {
                attemptRef.current = createProofAttempt({
                  donationId: scope.donation.id,
                  kind,
                  expectedVersion: scope.donation.version,
                  file,
                  ...(kind === 'proof'
                    ? {
                        purpose,
                        ...(purpose === 'REFUND_TRANSFER'
                          ? { refundRequestId: inputId(refund) }
                          : {}),
                      }
                    : {}),
                });
              }
              const attempt = attemptRef.current;
              return continueProofUpload(attempt, signal, () => {
                if (!signal.aborted) setStage(attempt.stage);
              });
            },
            (result) => {
              guard.markClean();
              setFile(null);
              attemptRef.current = null;
              setStage(null);
              setFileInputKey((value) => value + 1);
              setProofId(String(result.id));
              setRefund('');
              scope.refresh();
            },
          );
        }}
      >
        <h3>
          <ShieldCheck size={20} aria-hidden="true" /> Chứng từ riêng tư
        </h3>
        <NativeNotice>
          Tệp chỉ được xác nhận sau khi tải lên kho riêng và finalize thành công. Kho chưa cấu hình
          sẽ trả lỗi, không gắn chứng từ giả.
        </NativeNotice>
        <label>
          Loại chứng từ
          <select
            value={kind}
            disabled={stage != null || command.pending}
            onChange={(event) => setKind(event.target.value as 'receipt' | 'proof')}
          >
            <option value="receipt">Biên nhận do người đóng góp gửi</option>
            <option value="proof">Chứng từ đối soát của chủ dòng họ</option>
          </select>
        </label>
        {kind === 'proof' && (
          <label>
            Mục đích
            <select
              disabled={stage != null || command.pending}
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
            >
              <option value="REVIEW">Đối soát nhận tiền</option>
              <option value="REFUND_TRANSFER">Hoàn tiền bên ngoài</option>
              <option value="ADJUSTMENT">Điều chỉnh số ghi nhận</option>
            </select>
          </label>
        )}
        {purpose === 'REFUND_TRANSFER' && kind === 'proof' && (
          <label>
            Mã đề nghị hoàn
            <input
              disabled={stage != null || command.pending}
              required
              value={refund}
              onChange={(event) => setRefund(event.target.value)}
            />
          </label>
        )}
        <label>
          Tệp ảnh
          <input
            type="file"
            key={fileInputKey}
            disabled={stage != null || command.pending}
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <button
          className="button button-primary"
          disabled={command.pending || !file || stage === 'reserve-unknown'}
        >
          {command.pending
            ? 'Đang gửi chứng từ…'
            : stage === 'reserved' || stage === 'uploaded'
              ? 'Tiếp tục phiếu hiện tại'
              : 'Tải lên và xác nhận'}
        </button>
        {stage != null && (
          <>
            <p role="status">
              {stage === 'reserve-unknown'
                ? 'Chưa xác định kết quả cấp phiếu. Không tự xin thêm phiếu.'
                : stage === 'uploaded'
                  ? 'Đã tải ảnh; đang chờ xác nhận. Thử lại sẽ tiếp tục cùng phiếu, không tải lại.'
                  : stage === 'reserved'
                    ? `Phiếu #${attemptRef.current?.ticket?.ticketId}: chờ tải ảnh. Thử lại sẽ dùng cùng phiếu.`
                    : 'Máy chủ chưa cấp phiếu hợp lệ.'}{' '}
              Chưa có xác nhận chứng từ đã lưu.
            </p>
            <button
              type="button"
              className="button button-secondary"
              disabled={command.pending}
              onClick={() =>
                confirm(() => {
                  attemptRef.current = null;
                  setStage(null);
                  setFile(null);
                  setFileInputKey((value) => value + 1);
                  command.clear();
                })
              }
            >
              Bỏ lượt này, chọn tệp mới
            </button>
            <p className="bw-help">
              Phiếu cũ tự hết hạn. Bỏ lượt trên trình duyệt không xóa hoặc xác nhận chứng từ trên
              máy chủ.
            </p>
          </>
        )}
      </form>
      <form
        className="native-form"
        onSubmit={(event) => {
          event.preventDefault();
          void command.run(async () => {
            const epoch = tokenSessionEpoch();
            const signal = abortRef.current?.signal;
            if (!signal) throw new Error('Màn hình không còn hoạt động.');
            const grant = await api.proofDownload(scope.donation.id, kind, inputId(proofId));
            if (signal.aborted || tokenSessionEpoch() !== epoch)
              throw new Error('Phiên tài khoản đã thay đổi.');
            const blob = await downloadSignedFile(grant, signal);
            if (signal.aborted || tokenSessionEpoch() !== epoch)
              throw new Error('Phiên tài khoản đã thay đổi. Không mở tệp cũ.');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `vietlineage-chung-tu-${inputId(proofId)}`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          });
        }}
      >
        <label>
          Mã chứng từ được phép tải
          <input required value={proofId} onChange={(event) => setProofId(event.target.value)} />
        </label>
        <button className="button button-secondary" disabled={command.pending}>
          Tải chứng từ qua máy chủ
        </button>
      </form>
      <Feedback command={command} />
    </div>
  );
}
function Notices(scope: Scope & { refresh: () => void; onSelect: (id: number) => void }) {
  const [page, setPage] = useState(0);
  const command = useNativeCommand();
  const query = useQuery({
    queryKey: [...keyOf(scope), 'notices', page],
    queryFn: ({ signal }) => api.notices(page, signal),
    retry: false,
  });
  const unread = useQuery({
    queryKey: [...keyOf(scope), 'unread'],
    queryFn: ({ signal }) => api.unread(signal),
    retry: false,
  });
  return (
    <div className="native-stack">
      <h3>Hộp tin đóng góp cá nhân {unread.isSuccess ? `· ${unread.data} chưa đọc` : ''}</h3>
      <p className="bw-help">Hộp tin toàn tài khoản, không giả lọc theo dòng họ hiện tại.</p>
      <QueryResult query={query}>
        {query.data?.content.length ? (
          query.data.content.map((item) => (
            <div className="native-card" key={item.id}>
              <strong>{item.title}</strong>
              <p>
                {item.status === 'READ' ? 'Đã đọc' : 'Chưa đọc'} · {item.createdAt}
              </p>
              <div className="native-toolbar">
                {item.kind === 'CAMPAIGN_OPENED' && item.clanId && item.campaignId ? (
                  <Link
                    className="button button-secondary"
                    to={`/donations?clanId=${item.clanId}&campaignId=${item.campaignId}`}
                  >
                    Xem đợt đóng góp
                  </Link>
                ) : item.donationId != null ? (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      if (item.donationId != null) scope.onSelect(item.donationId);
                    }}
                  >
                    Xem khoản #{item.donationId}
                  </button>
                ) : null}
                {item.status === 'SENT' && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={command.pending}
                    onClick={() => {
                      void command.run(() => api.markRead(item.id), scope.refresh);
                    }}
                  >
                    Đánh dấu đã đọc
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <NativeEmpty />
        )}
        {query.data && (
          <NativePager
            page={page}
            last={query.data.last}
            busy={query.isFetching}
            onChange={setPage}
          />
        )}
      </QueryResult>
      <Feedback command={command} />
    </div>
  );
}
