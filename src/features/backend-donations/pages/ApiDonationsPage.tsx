import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { donationApi } from '../repository';
import {
  ArrowRight,
  BookOpen,
  CircleDashed,
  Clock3,
  HandHeart,
  HeartHandshake,
  Landmark,
  LockKeyhole,
  Pencil,
  Plus,
  ShieldCheck,
  Sprout,
  Users,
  X,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading, SavedMark } from '@/shared/ui';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { vietnamWallClock } from '@/features/backend-events/model';
import { useEventDetail } from '@/features/backend-events/pages/queries';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { moneyLabel, type Campaign, type Donation, type FundAccount } from '../model';
import { useCampaigns, useClanLedger, useFunds, useMyDonations, useSummaries } from './queries';
import {
  campaignArt,
  campaignPeriod,
  campaignPhase,
  donationLabel,
  donationStatusText,
  donationTone,
  donorText,
  groupDigits,
  openingGaps,
  percent,
  phaseLabels,
  phaseTone,
  type CampaignPhase,
} from './donation-text';
import { CampaignDialog, CampaignStateDialog, DonateDialog, FundDialog } from './DonationDialogs';
import { DonationDetailDialog } from './DonationDetail';
import { PaymentDialog } from './PaymentDialog';
import { RefundDialog } from './RefundDialog';
import { BankHubPanel } from './BankHubPanel';
import '@/features/donations/donations.css';
import './api-donations.css';

type Dialog =
  | { kind: 'refund'; donationId: number; refundRequestId?: number }
  | { kind: 'payment'; donationId: number }
  | { kind: 'donate'; campaign: Campaign }
  | { kind: 'campaign'; campaign: Campaign | null }
  | { kind: 'fund'; fund: FundAccount | null }
  | { kind: 'state'; campaign: Campaign; action: 'open' | 'close' | 'cancel'; gaps: string[] }
  | { kind: 'detail'; donation: Donation; issueId?: number };
type StatusFilter = 'all' | NonNullable<Donation['status']>;

const artIcons = { heritage: Landmark, education: BookOpen, gathering: Users };
const eyebrows: Record<CampaignPhase, string> = {
  draft: 'BẢN NHÁP · CHỈ QUẢN TRỊ VIÊN THẤY',
  upcoming: 'SẮP MỞ TIẾP NHẬN',
  open: 'ĐANG CÙNG CHUNG TAY',
  ended: 'ĐÃ HẾT THỜI GIAN NHẬN',
  closed: 'ĐÃ KHÉP LẠI',
  cancelled: 'ĐÃ HỦY',
};
const donationKeys = new Set([
  'donation-campaigns',
  'donation-summary',
  'donation-funds',
  'donations',
]);

function Chip({ tone, children }: { tone: string; children: string }) {
  return (
    <span className={`donation-status donation-status-${tone}`}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

/** Pick the campaign the page opens on: one that is taking pledges, else the newest. */
function preferred(list: Campaign[], now: string) {
  return list.find((campaign) => campaignPhase(campaign, now) === 'open') ?? list[0];
}

export function ApiDonationsPage() {
  const { clanId, clan, isOwner, userId } = useActiveClan();
  const owner = isOwner === true;
  const [searchParams, setSearchParams] = useSearchParams();
  const linkId = (key: string) => {
    const raw = searchParams.get(key);
    const id = Number(raw);
    return raw && Number.isSafeInteger(id) && id > 0 ? id : null;
  };
  const targetCampaign = linkId('campaignId');
  const targetDonation = linkId('donationId');
  const targetRefund = linkId('refundRequestId');
  const targetIssue = linkId('issueId');
  const linkedCampaign = useQuery({
    queryKey: ['api', userId, 'donation-notice-campaign', clanId, targetCampaign],
    queryFn: ({ signal }) => donationApi.campaign(clanId, targetCampaign!, signal),
    enabled: targetCampaign !== null,
    retry: false,
  });
  const linkedDonation = useQuery({
    queryKey: ['api', userId, 'donation-notice-detail', clanId, targetDonation],
    queryFn: async ({ signal }) => {
      const value = await donationApi.detail(targetDonation!, signal);
      if (value.clanId !== clanId) throw new Error('Khoản đóng góp thuộc dòng họ khác.');
      return value;
    },
    enabled: targetDonation !== null,
    retry: false,
  });
  const activeTab: 'campaigns' | 'banking' =
    owner && searchParams.get('tab') === 'banking' ? 'banking' : 'campaigns';
  const openTab = (next: 'campaigns' | 'banking') => {
    const params = new URLSearchParams(searchParams);
    if (next === 'banking') params.set('tab', 'banking');
    else params.delete('tab');
    setSearchParams(params, { replace: true });
  };
  const queryClient = useQueryClient();
  const campaigns = useCampaigns(clanId);
  const listed = campaigns.data?.items ?? [];
  const list =
    linkedCampaign.data && !listed.some((item) => item.id === linkedCampaign.data?.id)
      ? [linkedCampaign.data, ...listed]
      : listed;
  const summaries = useSummaries(clanId, list);
  const funds = useFunds(clanId, owner);
  const ledger = useClanLedger(clanId, owner);
  const mine = useMyDonations();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [localDialog, setDialog] = useState<Dialog | null>(null);
  const dialog: Dialog | null =
    localDialog ??
    (linkedDonation.data && isOwner !== undefined
      ? targetRefund
        ? { kind: 'refund', donationId: linkedDonation.data.id, refundRequestId: targetRefund }
        : { kind: 'detail', donation: linkedDonation.data, issueId: targetIssue ?? undefined }
      : null);
  const closeDialog = () => {
    setDialog(null);
    if (targetDonation) {
      const next = new URLSearchParams(searchParams);
      ['donationId', 'refundRequestId', 'issueId'].forEach((key) => next.delete(key));
      setSearchParams(next, { replace: true });
    }
  };
  const [notice, setNotice] = useState('');
  const [pledgeClosed, setPledgeClosed] = useState(false);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const now = vietnamWallClock(new Date());
  const selected =
    targetCampaign && selectedId === null
      ? linkedCampaign.data
      : (list.find((campaign) => campaign.id === selectedId) ?? preferred(list, now));
  const fundList = funds.data?.items ?? [];

  const myHere = (mine.data?.items ?? []).filter((item) => item.clanId === clanId);
  const ledgerItems = owner ? (ledger.data?.pages.flatMap((page) => page.content) ?? []) : myHere;
  const ledgerTotal = owner ? (ledger.data?.pages[0]?.totalElements ?? 0) : myHere.length;
  const ledgerQuery = owner ? ledger : mine;
  const nameOf = (id: number | null) =>
    id == null
      ? 'Quỹ chung của dòng họ'
      : (list.find((item) => item.id === id)?.name ?? 'Đợt đóng góp');
  const filtered = ledgerItems.filter(
    (item) =>
      (status === 'all' || item.status === status) &&
      (campaignFilter === 'all' || String(item.campaignId) === campaignFilter),
  );
  const recorded = list.reduce(
    (sum, campaign) => sum + (summaries.get(campaign.id)?.purposeRecordedAmount ?? 0),
    0,
  );
  const summariesReady = list.every((campaign) => summaries.get(campaign.id) !== undefined);
  const waiting = ledgerItems.filter((item) => item.status === 'PENDING').length;
  const myActive = myHere.filter((item) => item.status !== 'FAILED');
  const myConfirmed = myHere.reduce(
    (sum, item) => sum + Math.max(0, (item.confirmedAmount ?? 0) - (item.refundedAmount ?? 0)),
    0,
  );

  const finish = (text: string, select?: number) => {
    closeDialog();
    setNotice(text);
    if (select) setSelectedId(select);
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'api' &&
        query.queryKey[1] === userId &&
        donationKeys.has(String(query.queryKey[2])),
    });
  };
  const gapsFor = (campaign: Campaign) => openingGaps(campaign, owner ? fundList : undefined, now);
  const donate = (campaign: Campaign) => {
    setNotice('');
    setDialog({ kind: 'donate', campaign });
  };
  const fundsCard = (
    <section className="card api-fund-card" aria-labelledby="fund-title">
      <div className="api-fund-head">
        <h2 id="fund-title">
          <Landmark size={19} aria-hidden="true" />
          Tài khoản nhận đóng góp
        </h2>
        <p>Tài khoản của dòng họ dùng để gắn vào các đợt đóng góp.</p>
      </div>
      {funds.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tải tài khoản nhận…" />
      ) : funds.isError ? (
        <WorkspaceProblem error={funds.error} scope="tài khoản nhận" compact />
      ) : fundList.length ? (
        <ul className="api-fund-list">
          {fundList.map((fund) => (
            <li key={fund.id} className={fund.enabled ? '' : 'is-paused'}>
              <div>
                <strong>{fund.bankSource}</strong>
                <span>{groupDigits(fund.accountNumber)}</span>
                <small>{fund.holderName}</small>
              </div>
              <div className="api-fund-side">
                <Chip tone={fund.enabled ? 'confirmed' : 'cancelled'}>
                  {fund.enabled ? 'Đang dùng' : 'Tạm ngưng'}
                </Chip>
                <button
                  type="button"
                  className="donation-text-button"
                  onClick={() => {
                    setNotice('');
                    setDialog({ kind: 'fund', fund });
                  }}
                >
                  <Pencil size={13} aria-hidden="true" />
                  Sửa
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="api-fund-empty">
          Chưa có tài khoản nào. Liên kết SePay bên cạnh hoặc thêm tài khoản thủ công của dòng họ.
        </p>
      )}
      <div className="api-fund-footer">
        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setNotice('');
            setDialog({ kind: 'fund', fund: null });
          }}
        >
          <Plus size={16} aria-hidden="true" />
          Thêm tài khoản nhận
        </button>
        <p className="api-fund-note">
          Tiền đóng góp chuyển trực tiếp vào tài khoản dòng họ; tài khoản liên kết SePay tự hiện tại
          đây và được đối chiếu tự động.
        </p>
      </div>
    </section>
  );

  return (
    <div className="donations-page api-donations-page">
      <PageHeading
        eyebrow="CHUNG TAY GÌN GIỮ"
        title="Đóng góp dòng họ"
        description={`Góp một tấm lòng, nối dài những giá trị chung của ${clan.name}.`}
        actions={
          owner ? (
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setNotice('');
                setDialog({ kind: 'campaign', campaign: null });
              }}
            >
              <Plus size={18} aria-hidden="true" />
              Tạo đợt đóng góp
            </button>
          ) : (
            selected &&
            campaignPhase(selected, now) === 'open' && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => donate(selected)}
              >
                <HandHeart size={18} aria-hidden="true" />
                Đăng ký đóng góp
              </button>
            )
          )
        }
      />
      {notice && (
        <div key={notice} className="donation-notice" role="status">
          <SavedMark size={20} />
          <p>{notice}</p>
          <button
            type="button"
            className="button button-ghost donation-icon-button"
            aria-label="Ẩn thông báo"
            onClick={() => setNotice('')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      {owner && (
        <div className="api-donation-tabs" role="tablist" aria-label="Phân mục đóng góp">
          <button
            type="button"
            role="tab"
            id="donations-tab-campaigns"
            aria-selected={activeTab === 'campaigns'}
            aria-controls="donations-panel-campaigns"
            className={activeTab === 'campaigns' ? 'is-active' : undefined}
            onClick={() => openTab('campaigns')}
          >
            <HeartHandshake size={16} aria-hidden="true" />
            <span>Đợt đóng góp &amp; Sổ ghi nhận</span>
            {campaigns.isSuccess && list.length > 0 && <em>{list.length}</em>}
          </button>
          <button
            type="button"
            role="tab"
            id="donations-tab-banking"
            aria-selected={activeTab === 'banking'}
            aria-controls="donations-panel-banking"
            className={activeTab === 'banking' ? 'is-active' : undefined}
            onClick={() => openTab('banking')}
          >
            <Landmark size={16} aria-hidden="true" />
            <span>Ngân hàng &amp; Đối soát</span>
            {funds.isSuccess && fundList.length === 0 && (
              <em className="is-alert">Chưa thiết lập</em>
            )}
          </button>
        </div>
      )}
      {activeTab === 'banking' && owner ? (
        <div id="donations-panel-banking" role="tabpanel" aria-labelledby="donations-tab-banking">
          <BankHubPanel
            key={`${userId}:${clanId}`}
            donations={ledgerItems}
            fundsPanel={fundsCard}
            onUpdated={() => {
              setPledgeClosed(false);
              void queryClient.invalidateQueries({
                predicate: (query) =>
                  query.queryKey[0] === 'api' &&
                  query.queryKey[1] === userId &&
                  donationKeys.has(String(query.queryKey[2])),
              });
            }}
          />
        </div>
      ) : (
        <div
          id="donations-panel-campaigns"
          role={owner ? 'tabpanel' : undefined}
          aria-labelledby={owner ? 'donations-tab-campaigns' : undefined}
          className="api-donation-overview"
        >
          <section className="donation-metrics" aria-label="Tổng quan đóng góp">
            <article className="card">
              <span className="donation-metric-icon">
                <HeartHandshake size={20} aria-hidden="true" />
              </span>
              <span>Đã ghi nhận cho các đợt</span>
              <strong>{campaigns.isSuccess && summariesReady ? moneyLabel(recorded) : '…'}</strong>
              <small>Chưa gồm tiền mặt thu tại sự kiện</small>
            </article>
            <article className="card">
              <span className="donation-metric-icon donation-metric-gold">
                <Clock3 size={20} aria-hidden="true" />
              </span>
              <span>{owner ? 'Khoản chờ đối chiếu' : 'Đăng ký của bạn chờ xác nhận'}</span>
              <strong>
                {ledgerQuery.isSuccess
                  ? `${waiting}${'hasNextPage' in ledgerQuery && ledgerQuery.hasNextPage ? '+' : ''}`
                  : '…'}
                <small> khoản</small>
              </strong>
              <small>
                {owner
                  ? 'Giao dịch chưa khớp cần được kiểm tra'
                  : 'Được đối chiếu sau khi ngân hàng xác nhận'}
              </small>
            </article>
            <article className="card">
              <span className="donation-metric-icon">
                <Sprout size={20} aria-hidden="true" />
              </span>
              <span>Sự chung tay của bạn</span>
              <strong>
                {mine.isSuccess ? myActive.length : '…'}
                <small> lần đăng ký</small>
              </strong>
              <small>
                {mine.isSuccess ? `${moneyLabel(myConfirmed)} đã được xác nhận` : 'Đang tải…'}
              </small>
            </article>
          </section>
          {owner && funds.isSuccess && fundList.length === 0 && (
            <div className="api-donation-setup-strip" role="status">
              <span className="api-donation-setup-icon" aria-hidden="true">
                <Landmark size={18} />
              </span>
              <p>
                <strong>Chưa có tài khoản nhận đóng góp.</strong> Liên kết SePay để đối chiếu tự
                động hoặc thêm tài khoản của dòng họ trước khi mở đợt tiếp nhận.
              </p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => openTab('banking')}
              >
                Thiết lập ngân hàng
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="donation-content-layout">
            <div className="donation-primary-column">
              <section
                className="donation-campaign-section"
                aria-labelledby="donation-campaigns-title"
              >
                <div className="donation-section-heading">
                  <div>
                    <span className="eyebrow">MỘT MỤC ĐÍCH CHUNG</span>
                    <h2 id="donation-campaigns-title">Những điều cùng vun đắp</h2>
                  </div>
                  {campaigns.isSuccess && <span>{list.length} đợt đóng góp</span>}
                </div>
                {campaigns.isPending ? (
                  <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải các đợt đóng góp…" />
                ) : campaigns.isError ? (
                  <WorkspaceProblem
                    error={campaigns.error}
                    scope="các đợt đóng góp"
                    retry={() => void campaigns.refetch()}
                  />
                ) : list.length ? (
                  <div
                    className={`donation-campaigns${list.length === 1 ? ' is-single' : list.length === 2 ? ' is-pair' : ''}`}
                  >
                    {list.map((campaign) => {
                      const Icon = artIcons[campaignArt(campaign)];
                      const phase = campaignPhase(campaign, now);
                      const summary = summaries.get(campaign.id);
                      const amount = summary?.purposeRecordedAmount ?? 0;
                      const progress = percent(amount, campaign.targetAmount);
                      return (
                        <button
                          key={campaign.id}
                          type="button"
                          className={`donation-campaign card${selected?.id === campaign.id ? ' donation-campaign-selected' : ''}`}
                          aria-pressed={selected?.id === campaign.id}
                          onClick={() => setSelectedId(campaign.id)}
                        >
                          <span
                            className={`donation-campaign-art donation-art-${campaignArt(campaign)}`}
                          >
                            <Icon size={34} strokeWidth={1.4} aria-hidden="true" />
                            <span>VIETLINEAGE</span>
                            <span className={`api-campaign-phase is-${phase}`}>
                              {phaseLabels[phase]}
                            </span>
                          </span>
                          <span className="donation-campaign-body">
                            <strong>{campaign.name ?? 'Đợt đóng góp'}</strong>
                            <span>{campaign.purpose || 'Chưa ghi mục đích.'}</span>
                            <span
                              className="donation-progress"
                              role="img"
                              aria-label={
                                campaign.targetAmount
                                  ? `Đã đạt ${progress}% mục tiêu`
                                  : 'Đợt này không đặt mục tiêu'
                              }
                            >
                              <i style={{ width: `${campaign.targetAmount ? progress : 0}%` }} />
                            </span>
                            <span className="donation-campaign-amount">
                              <b>{summary ? moneyLabel(amount) : '…'}</b>
                              <small>
                                {campaign.targetAmount
                                  ? `/ ${moneyLabel(campaign.targetAmount)}`
                                  : 'không đặt mục tiêu'}
                              </small>
                            </span>
                            <span className="donation-campaign-meta">
                              <span>{campaignPeriod(campaign)}</span>
                              {campaign.targetAmount ? <b>{progress}%</b> : null}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="card">
                    <EmptyState
                      title="Chưa có đợt đóng góp nào"
                      description={
                        owner
                          ? 'Bấm “Tạo đợt đóng góp” ở góc trên để mở đợt đầu tiên, ghi rõ mục đích và tài khoản nhận của dòng họ.'
                          : 'Khi quản trị viên dòng họ mở một đợt đóng góp, đợt đó sẽ hiện ở đây.'
                      }
                    />
                  </div>
                )}
              </section>

              <section className="donation-ledger card" aria-labelledby="donation-ledger-title">
                <div className="donation-section-heading">
                  <div>
                    <h2 id="donation-ledger-title">
                      {owner ? 'Sổ ghi nhận dòng họ' : 'Đóng góp của bạn'}
                    </h2>
                    <p>
                      {owner
                        ? 'Mọi khoản đăng ký trong dòng họ, mới nhất ở trên. Lịch sử thay đổi được giữ nguyên.'
                        : 'Theo dõi các khoản bạn đã đăng ký và trạng thái đối chiếu.'}
                    </p>
                  </div>
                  {ledgerQuery.isSuccess && <Badge tone="neutral">{`${ledgerTotal} khoản`}</Badge>}
                </div>
                {ledgerItems.length > 0 && (
                  <div className="donation-ledger-toolbar">
                    <select
                      className="select"
                      aria-label="Lọc theo đợt đóng góp"
                      value={campaignFilter}
                      onChange={(event) => setCampaignFilter(event.target.value)}
                    >
                      <option value="all">Tất cả các đợt</option>
                      {list.map((campaign) => (
                        <option key={campaign.id} value={campaign.id}>
                          {campaign.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      aria-label="Lọc theo trạng thái"
                      value={status}
                      onChange={(event) => setStatus(event.target.value as StatusFilter)}
                    >
                      <option value="all">Tất cả trạng thái</option>
                      {(Object.keys(donationStatusText) as (keyof typeof donationStatusText)[]).map(
                        (value) => (
                          <option key={value} value={value}>
                            {donationStatusText[value]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                )}
                {ledgerQuery.isPending ? (
                  <div className="api-donation-pad">
                    <WorkspaceSkeleton rows={3} label="Đang tải sổ đóng góp…" />
                  </div>
                ) : ledgerQuery.isError ? (
                  <div className="api-donation-pad">
                    <WorkspaceProblem
                      error={ledgerQuery.error}
                      scope="sổ đóng góp"
                      retry={() => void ledgerQuery.refetch()}
                    />
                  </div>
                ) : filtered.length ? (
                  <div className="donation-table-scroll">
                    <table className="donation-table">
                      <thead>
                        <tr>
                          {/* A manager reads who gave first; the campaign sits under the name so
                          the ledger keeps its width at 1280×720. */}
                          <th>{owner ? 'Người đóng góp' : 'Đợt đóng góp'}</th>
                          <th>Ngày đăng ký</th>
                          <th>Số tiền</th>
                          <th>Trạng thái</th>
                          <th>
                            <span className="sr-only">Chi tiết</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((item) => (
                          <tr key={item.id}>
                            <td>
                              {owner ? (
                                <>
                                  <strong>
                                    {donorText(
                                      item,
                                      myHere.some((own) => own.id === item.id),
                                    )}
                                  </strong>
                                  <span>{nameOf(item.campaignId)}</span>
                                </>
                              ) : (
                                <strong>{nameOf(item.campaignId)}</strong>
                              )}
                            </td>
                            <td>
                              <span>
                                {formatServerDateTime(item.createdAt, 'utc') ?? 'Chưa rõ'}
                              </span>
                            </td>
                            <td>
                              <strong className="donation-table-money">
                                {moneyLabel(item.declaredAmount)}
                              </strong>
                              {(item.confirmedAmount ?? 0) > 0 && (
                                <small>Đã xác nhận {moneyLabel(item.confirmedAmount)}</small>
                              )}
                              {(item.refundedAmount ?? 0) > 0 && (
                                <small>Đã hoàn {moneyLabel(item.refundedAmount)}</small>
                              )}
                              {item.refundDue && <small>Đang chờ hoàn tiền</small>}
                            </td>
                            <td>
                              <Chip tone={item.status ? donationTone[item.status] : 'draft'}>
                                {donationLabel(item)}
                              </Chip>
                              {item.origin === 'MVP_RECORDED' &&
                                (item.confirmedAmount ?? 0) > 0 && (
                                  <button
                                    type="button"
                                    className="donation-text-button"
                                    onClick={() =>
                                      setDialog({ kind: 'refund', donationId: item.id })
                                    }
                                  >
                                    {owner ? 'Quản lý hoàn tiền' : 'Yêu cầu hoàn tiền'}
                                  </button>
                                )}
                              {item.status === 'PENDING' &&
                                myHere.some((own) => own.id === item.id) && (
                                  <button
                                    type="button"
                                    className="donation-text-button"
                                    onClick={() =>
                                      setDialog({ kind: 'payment', donationId: item.id })
                                    }
                                  >
                                    Xem mã chuyển khoản
                                  </button>
                                )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="button button-secondary donation-detail-open"
                                aria-label={`Chi tiết khoản ${moneyLabel(item.declaredAmount)} ngày ${formatServerDateTime(item.createdAt, 'utc') ?? 'chưa rõ'}`}
                                onClick={() => {
                                  setNotice('');
                                  setDialog({ kind: 'detail', donation: item });
                                }}
                              >
                                {owner && item.status === 'PENDING' ? 'Đối chiếu' : 'Chi tiết'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : ledgerItems.length ? (
                  <EmptyState
                    title="Không có khoản phù hợp"
                    description="Thử đổi bộ lọc đợt đóng góp hoặc trạng thái."
                    action={
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          setStatus('all');
                          setCampaignFilter('all');
                        }}
                      >
                        Xóa bộ lọc
                      </button>
                    }
                  />
                ) : (
                  <EmptyState
                    title={owner ? 'Chưa có khoản đóng góp nào' : 'Bạn chưa đăng ký đóng góp nào'}
                    description={
                      owner
                        ? 'Khi thành viên đăng ký đóng góp, các khoản sẽ hiện ở đây để bạn đối chiếu.'
                        : 'Chọn một đợt đang tiếp nhận ở trên để cùng chung tay.'
                    }
                  />
                )}
                {owner && ledger.hasNextPage && (
                  <div className="api-donation-more">
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={ledger.isFetchingNextPage}
                      onClick={() => void ledger.fetchNextPage()}
                    >
                      {ledger.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm khoản cũ hơn'}
                    </button>
                  </div>
                )}
                <p className="donation-ledger-footnote">
                  <LockKeyhole size={14} aria-hidden="true" />
                  {owner
                    ? 'Chỉ quản trị viên dòng họ xem được toàn bộ sổ. Xem giao dịch ngân hàng để xử lý các khoản cần đối chiếu.'
                    : 'Chỉ bạn và quản trị viên dòng họ xem được các khoản đóng góp của bạn.'}
                </p>
              </section>
            </div>

            <aside className="donation-sidebar">
              {selected && (
                <SelectedCampaign
                  campaign={selected}
                  phase={campaignPhase(selected, now)}
                  owner={owner}
                  funds={owner ? fundList : undefined}
                  recorded={summaries.get(selected.id)?.purposeRecordedAmount}
                  gaps={owner && selected.status === 'DRAFT' ? gapsFor(selected) : []}
                  onDonate={() => donate(selected)}
                  onEdit={() => {
                    setNotice('');
                    setDialog({ kind: 'campaign', campaign: selected });
                  }}
                  onState={(action, gaps) => {
                    setNotice('');
                    setDialog({ kind: 'state', campaign: selected, action, gaps });
                  }}
                />
              )}
              <details className="card api-donation-guide">
                <summary>
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>Hướng dẫn ghi nhận &amp; minh bạch</span>
                </summary>
                <div className="api-donation-guide-body">
                  <ol>
                    <li>
                      <strong>1. Đăng ký đóng góp:</strong> Chọn đợt đang tiếp nhận và nhập số tiền
                      dự định.
                    </li>
                    <li>
                      <strong>2. Chuyển khoản trực tiếp:</strong> Quét QR đúng số tiền và giữ nguyên
                      nội dung chuyển khoản vào tài khoản dòng họ.
                    </li>
                    <li>
                      <strong>3. Ghi nhận &amp; đối chiếu:</strong> Hệ thống tự động đối chiếu qua
                      SePay hoặc quản trị viên xác nhận theo sao kê.
                    </li>
                  </ol>
                  <p className="api-donation-guide-note">
                    VietLineage chỉ hỗ trợ ghi nhận và đối chiếu sổ sách, không giữ hay trung chuyển
                    tiền.
                  </p>
                </div>
              </details>
            </aside>
          </div>
        </div>
      )}

      {targetCampaign && linkedCampaign.isPending && (
        <WorkspaceSkeleton rows={2} label="Đang mở đợt đóng góp…" />
      )}
      {targetDonation && linkedDonation.isPending && (
        <WorkspaceSkeleton rows={2} label="Đang mở khoản đóng góp…" />
      )}
      {targetCampaign && linkedCampaign.isError && (
        <WorkspaceProblem error={linkedCampaign.error} scope="đợt đóng góp từ thông báo" />
      )}
      {targetDonation && linkedDonation.isError && (
        <WorkspaceProblem error={linkedDonation.error} scope="khoản đóng góp từ thông báo" />
      )}
      {dialog?.kind === 'refund' ? (
        <RefundDialog
          key={`${userId}:${clanId}:${dialog.donationId}`}
          id={dialog.donationId}
          targetRequestId={dialog.refundRequestId}
          owner={owner}
          donor={myHere.some((d) => d.id === dialog.donationId)}
          onClose={closeDialog}
          onChanged={() =>
            void queryClient.invalidateQueries({
              predicate: (q) =>
                q.queryKey[0] === 'api' &&
                q.queryKey[1] === userId &&
                donationKeys.has(String(q.queryKey[2])),
            })
          }
        />
      ) : dialog?.kind === 'payment' ? (
        <PaymentDialog
          key={`${userId}:${clanId}:${dialog.donationId}`}
          id={dialog.donationId}
          onClose={closeDialog}
        />
      ) : dialog?.kind === 'donate' ? (
        <DonateDialog
          campaign={dialog.campaign}
          knownUnavailable={pledgeClosed}
          onClose={closeDialog}
          onDone={(text, donationId) => {
            finish(text);
            setDialog({ kind: 'payment', donationId });
          }}
          onUnavailable={() => setPledgeClosed(true)}
        />
      ) : dialog?.kind === 'campaign' ? (
        <CampaignDialog
          campaign={dialog.campaign}
          funds={fundList}
          onClose={closeDialog}
          onSaved={(saved, text) => finish(text, saved.id)}
        />
      ) : dialog?.kind === 'fund' ? (
        <FundDialog fund={dialog.fund} onClose={closeDialog} onSaved={(text) => finish(text)} />
      ) : dialog?.kind === 'detail' ? (
        <DonationDetailDialog
          key={`${userId}:${clanId}:${dialog.donation.id}`}
          donation={dialog.donation}
          targetIssueId={dialog.issueId}
          campaign={list.find((item) => item.id === dialog.donation.campaignId)}
          owner={owner}
          mine={!owner || myHere.some((own) => own.id === dialog.donation.id)}
          onClose={closeDialog}
          onChanged={(text) => finish(text)}
          onPayment={() => setDialog({ kind: 'payment', donationId: dialog.donation.id })}
        />
      ) : dialog?.kind === 'state' ? (
        <CampaignStateDialog
          campaign={dialog.campaign}
          action={dialog.action}
          gaps={dialog.gaps}
          onClose={closeDialog}
          onDone={(text) => finish(text)}
        />
      ) : null}
    </div>
  );
}

function SelectedCampaign({
  campaign,
  phase,
  owner,
  funds,
  recorded,
  gaps,
  onDonate,
  onEdit,
  onState,
}: {
  campaign: Campaign;
  phase: CampaignPhase;
  owner: boolean;
  funds: FundAccount[] | undefined;
  recorded: number | undefined;
  gaps: string[];
  onDonate: () => void;
  onEdit: () => void;
  onState: (action: 'open' | 'close' | 'cancel', gaps: string[]) => void;
}) {
  const { clanId } = useActiveClan();
  const event = useEventDetail(clanId, campaign.eventId ?? null);
  const fund = funds?.find((item) => item.snapshotId === campaign.fundAccountVersionId);
  const eventGap =
    owner && campaign.status === 'DRAFT' && event.data && event.data.status !== 'PUBLISHED'
      ? ['Sự kiện gắn kèm cần được công bố']
      : [];
  const allGaps = [...gaps, ...eventGap];
  return (
    <section className="donation-selected-panel card" aria-labelledby="donation-selected-title">
      <span className="donation-sidebar-icon">
        <HandHeart size={27} aria-hidden="true" />
      </span>
      <span className="eyebrow">{eyebrows[phase]}</span>
      <h2 id="donation-selected-title">{campaign.name ?? 'Đợt đóng góp'}</h2>
      {campaign.purpose && <p>{campaign.purpose}</p>}
      <Chip tone={phaseTone[phase]}>{phaseLabels[phase]}</Chip>
      <dl>
        <div>
          <dt>Đã ghi nhận</dt>
          <dd>
            {recorded === undefined ? '…' : moneyLabel(recorded)}
            {campaign.targetAmount ? ` / ${moneyLabel(campaign.targetAmount)}` : ''}
          </dd>
        </div>
        <div>
          <dt>Thời gian nhận</dt>
          <dd>{campaignPeriod(campaign)}</dd>
        </div>
        {campaign.eventId && (
          <div>
            <dt>Gắn với sự kiện</dt>
            <dd>
              <Link to={`/events/${campaign.eventId}`}>
                {event.data?.name ?? (event.isPending ? 'Đang tải…' : 'Sự kiện của dòng họ')}
              </Link>
              {owner && event.data && (
                <>
                  {' '}
                  · <Link to={`/events/${campaign.eventId}?tab=cash`}>Thu tiền mặt</Link>
                </>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Liên hệ hỗ trợ</dt>
          <dd>{campaign.supportContact || 'Chưa có'}</dd>
        </div>
        {campaign.cancellationRules && (
          <div>
            <dt>Nếu đợt bị hủy</dt>
            <dd>{campaign.cancellationRules}</dd>
          </div>
        )}
        {owner && (
          <div>
            <dt>Tài khoản nhận</dt>
            <dd>
              {fund
                ? `${fund.bankSource} · ${groupDigits(fund.accountNumber)} · ${fund.holderName}`
                : campaign.fundAccountVersionId
                  ? 'Đã đổi thông tin sau khi gắn — cần chọn lại'
                  : 'Chưa chọn'}
            </dd>
          </div>
        )}
        {phase === 'cancelled' && campaign.cancelReason && (
          <div>
            <dt>Lý do hủy</dt>
            <dd>{campaign.cancelReason}</dd>
          </div>
        )}
      </dl>
      {owner && campaign.status === 'DRAFT' && allGaps.length > 0 && (
        <div className="api-donation-gaps">
          <strong>Cần bổ sung trước khi mở tiếp nhận</strong>
          <ul>
            {allGaps.map((gap) => (
              <li key={gap}>
                <CircleDashed size={14} aria-hidden="true" />
                {gap}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="api-donation-actions">
        {phase === 'open' && (
          <button type="button" className="button button-primary" onClick={onDonate}>
            <HandHeart size={17} aria-hidden="true" />
            Chung tay với đợt này
          </button>
        )}
        {owner && campaign.status === 'DRAFT' && (
          <>
            <button
              type="button"
              className="button button-primary"
              onClick={() => (allGaps.length ? onEdit() : onState('open', allGaps))}
            >
              {allGaps.length ? 'Bổ sung thông tin' : 'Mở tiếp nhận'}
            </button>
            {!allGaps.length && (
              <button type="button" className="button button-secondary" onClick={onEdit}>
                <Pencil size={15} aria-hidden="true" />
                Sửa bản nháp
              </button>
            )}
          </>
        )}
        {owner && (campaign.status === 'OPEN' || campaign.status === 'CLOSED') && (
          <button type="button" className="button button-secondary" onClick={onEdit}>
            <Pencil size={15} aria-hidden="true" />
            Đổi người liên hệ
          </button>
        )}
        {owner && campaign.status === 'OPEN' && (
          <div className="api-donation-stop">
            <button
              type="button"
              className="donation-text-button"
              onClick={() => onState('close', [])}
            >
              Khép lại đợt
            </button>
            <button
              type="button"
              className="donation-text-button api-text-danger"
              onClick={() => onState('cancel', [])}
            >
              Hủy đợt
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
