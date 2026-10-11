import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  FileText,
  GitCompareArrows,
  Search,
  XCircle,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Avatar, Badge, EmptyState } from '@/shared/ui';
import { useSession } from '@/features/auth/session';
import {
  useMemberProposals,
  useMembers,
  useReviewMemberProposal,
} from '@/features/members/repository';
import {
  AdministrationFeedback,
  AdministrationHeader,
  AdminDialog,
  AdminLoading,
  BackToAdministration,
  formatAdministrationDate,
  normalizeAdministrationSearch,
  StatusBadge,
} from './components';
import { useAdministration, useAdministrationMutation } from './repository';
import { proposalTypeLabels } from './types';
import type { ChangeProposal, ReviewStatus } from './types';
import { isOwnChangeProposal, selfReviewMessage } from './review-policy';
import { toReviewProposal } from './proposal-review';
import './administration.css';

export function ApprovalsPage() {
  const { session } = useSession();
  const query = useAdministration();
  const memberProposalsQuery = useMemberProposals();
  const membersQuery = useMembers();
  const mutation = useAdministrationMutation();
  const memberMutation = useReviewMemberProposal();
  const [params] = useSearchParams();
  const [status, setStatus] = useState<ReviewStatus>('pending');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [senderFilter, setSenderFilter] = useState('all');
  const [impactFilter, setImpactFilter] = useState('all');
  const [selected, setSelected] = useState<{
    proposal: ChangeProposal;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [evidence, setEvidence] = useState<ChangeProposal | null>(null);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const requestedId = params.get('request');
  useEffect(() => {
    if (!requestedId) return;
    const request =
      query.data?.proposals.find((proposal) => proposal.id === requestedId) ??
      memberProposalsQuery.data?.find((proposal) => proposal.id === requestedId);
    if (request) setStatus(request.status);
  }, [requestedId, query.data, memberProposalsQuery.data]);
  useEffect(() => {
    if (!requestedId) return;
    const timer = window.setTimeout(
      () => document.getElementById(`proposal-${requestedId}`)?.scrollIntoView({ block: 'center' }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [requestedId, status, query.data, memberProposalsQuery.data]);
  if (!query.data)
    return (
      <AdminLoading
        pending={query.isPending}
        message={query.error?.message}
        retry={() => void query.refetch()}
      />
    );
  const memberProposals = memberProposalsQuery.data ?? [];
  const proposals = [...memberProposals.map(toReviewProposal), ...query.data.proposals].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const senders = [...new Set(proposals.map((proposal) => proposal.sender))];
  const filtered = proposals.filter(
    (proposal) =>
      proposal.status === status &&
      (typeFilter === 'all' || proposal.type === typeFilter) &&
      (senderFilter === 'all' || proposal.sender === senderFilter) &&
      (impactFilter === 'all' || proposal.impact === impactFilter) &&
      normalizeAdministrationSearch(
        `${proposal.target} ${proposal.id} ${proposal.description}`,
      ).includes(normalizeAdministrationSearch(search)),
  );
  const pending = mutation.isPending || memberMutation.isPending;
  function openDecision(proposal: ChangeProposal, decision: 'approved' | 'rejected') {
    if (session && isOwnChangeProposal(proposal, session.user)) {
      setFeedback({ text: selfReviewMessage, error: true });
      return;
    }
    setSelected({ proposal, decision });
    setReason('');
    setConfirmed(false);
    mutation.reset();
    memberMutation.reset();
  }
  async function submitDecision(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !confirmed || (selected.decision === 'rejected' && reason.trim().length < 10))
      return;
    const { proposal, decision } = selected;
    if (session && isOwnChangeProposal(proposal, session.user)) {
      setSelected(null);
      setFeedback({ text: selfReviewMessage, error: true });
      return;
    }
    try {
      if (memberProposals.some((item) => item.id === proposal.id)) {
        await memberMutation.mutateAsync({ id: proposal.id, decision, note: reason.trim() });
        try {
          await mutation.mutateAsync({
            action: 'member-review-log',
            proposalId: proposal.id,
            target: proposal.target,
            decision,
            reason: reason.trim(),
            fields: proposal.fields,
          });
        } catch {
          setSelected(null);
          setFeedback({
            error: true,
            text: 'Đã xử lý đề xuất hồ sơ trên máy này, nhưng chưa lưu được bản ghi hoạt động bổ sung. Dữ liệu máy chủ không thay đổi.',
          });
          return;
        }
        setFeedback({
          text:
            decision === 'approved'
              ? 'Đã duyệt và áp dụng cập nhật vào hồ sơ phát triển trên trình duyệt này.'
              : 'Đã lưu quyết định từ chối và lý do trên trình duyệt này.',
        });
      } else {
        await mutation.mutateAsync({
          action: 'review',
          id: proposal.id,
          decision,
          reason,
          confirmed,
        });
        setFeedback({
          text: `Đã ${decision === 'approved' ? 'duyệt' : 'từ chối'} yêu cầu mẫu ${proposal.id}. Chỉ lưu quyết định cục bộ; yêu cầu minh họa không tự sửa cây gia phả.`,
        });
      }
      setSelected(null);
    } catch {
      /* The mutation error remains in the modal. */
    }
  }
  return (
    <div className="administration-page">
      <AdministrationHeader
        title="Phê duyệt thay đổi"
        description="Đối chiếu thông tin, quan hệ gia đình và nguồn minh chứng trước khi cập nhật vào gia phả."
        actions={<BackToAdministration />}
      />
      {feedback && <AdministrationFeedback error={feedback.error} message={feedback.text} />}
      {memberProposalsQuery.isError && (
        <AdministrationFeedback
          error
          message="Chưa tải được đề xuất hồ sơ. Danh sách bên dưới chỉ gồm yêu cầu minh họa."
        />
      )}
      <div className="admin-status-tabs" role="tablist" aria-label="Trạng thái phê duyệt">
        {(['pending', 'approved', 'rejected'] as const).map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={status === value}
            className={status === value ? 'active' : ''}
            onClick={() => setStatus(value)}
          >
            {value === 'pending' ? 'Chờ duyệt' : value === 'approved' ? 'Đã duyệt' : 'Từ chối'}
            <span>{proposals.filter((proposal) => proposal.status === value).length}</span>
          </button>
        ))}
      </div>
      <section className="card admin-filter-bar">
        <label className="admin-search">
          <Search size={18} />
          <input
            className="input"
            aria-label="Tìm yêu cầu phê duyệt"
            placeholder="Tìm theo tên, mã yêu cầu…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          className="select"
          aria-label="Loại yêu cầu"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
        >
          <option value="all">Loại: Tất cả</option>
          {Object.entries(proposalTypeLabels).map(([key, value]) => (
            <option value={key} key={key}>
              {value}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Người gửi yêu cầu"
          value={senderFilter}
          onChange={(event) => setSenderFilter(event.target.value)}
        >
          <option value="all">Người gửi: Tất cả</option>
          {senders.map((sender) => (
            <option key={sender}>{sender}</option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Mức ảnh hưởng"
          value={impactFilter}
          onChange={(event) => setImpactFilter(event.target.value)}
        >
          <option value="all">Mức ảnh hưởng: Tất cả</option>
          <option value="profile">Thông tin cá nhân</option>
          <option value="tree">Ảnh hưởng cây gia phả</option>
          <option value="sensitive">Dữ liệu nhạy cảm</option>
        </select>
        <button
          className="button button-ghost"
          onClick={() => {
            setSearch('');
            setTypeFilter('all');
            setSenderFilter('all');
            setImpactFilter('all');
          }}
        >
          Đặt lại
        </button>
      </section>
      <div className="admin-proposal-list">
        {filtered.map((proposal) => {
          const linked = memberProposals.some((item) => item.id === proposal.id);
          const ownProposal = !!session && isOwnChangeProposal(proposal, session.user);
          return (
            <article
              id={`proposal-${proposal.id}`}
              className={`card admin-proposal ${requestedId === proposal.id ? 'admin-proposal-focused' : ''}`}
              key={proposal.id}
            >
              <header>
                <Avatar name={proposal.target} />
                <div>
                  <h2>{proposal.target}</h2>
                  <div className="inline-actions">
                    <Badge tone="neutral">{proposalTypeLabels[proposal.type]}</Badge>
                    <Badge tone={proposal.impact === 'tree' ? 'gold' : 'neutral'}>
                      {proposal.impact === 'tree'
                        ? 'Ảnh hưởng cây gia phả'
                        : proposal.impact === 'sensitive'
                          ? 'Dữ liệu nhạy cảm'
                          : 'Thông tin cá nhân'}
                    </Badge>
                    <span className="admin-proposal-id">{proposal.id}</span>
                  </div>
                  <p>
                    Người gửi: {proposal.sender} • {formatAdministrationDate(proposal.createdAt)}
                  </p>
                </div>
                <StatusBadge status={proposal.status} />
              </header>
              <p className="admin-proposal-description">{proposal.description}</p>
              {proposal.impact === 'tree' && (
                <div className="admin-warning">
                  <GitCompareArrows size={18} />
                  <p>
                    Thay đổi này liên quan đến cấu trúc phả hệ. Cần kiểm tra người liên quan, đời
                    thứ và nguồn minh chứng; không chỉ đối chiếu họ tên.
                  </p>
                </div>
              )}
              <div className="admin-comparison">
                <section>
                  <h3>
                    <HistoryIcon />
                    Thông tin hiện tại
                  </h3>
                  {proposal.fields.map((field) => (
                    <p key={field.label}>
                      <span>{field.label}</span>
                      <strong>{field.before}</strong>
                    </p>
                  ))}
                </section>
                <section>
                  <h3>
                    <CheckCircle2 size={17} />
                    Thông tin đề xuất
                  </h3>
                  {proposal.fields.map((field) => (
                    <p
                      key={field.label}
                      className={field.before !== field.after ? 'admin-field-changed' : ''}
                    >
                      <span>{field.label}</span>
                      <strong>{field.after}</strong>
                    </p>
                  ))}
                </section>
              </div>
              <div className="admin-evidence-row">
                <FileText size={26} />
                <div>
                  <strong>{proposal.evidence || 'Chưa có tệp minh chứng'}</strong>
                  <small>
                    {linked ? 'Đề xuất từ màn cập nhật hồ sơ' : 'Yêu cầu minh họa • tên tệp mẫu'}
                  </small>
                </div>
                <button className="button button-secondary" onClick={() => setEvidence(proposal)}>
                  <Eye size={16} />
                  {proposal.evidence ? 'Thông tin minh chứng' : 'Xem thông tin'}
                </button>
              </div>
              <footer>
                <div>
                  {proposal.memberId && (
                    <Link className="text-link" to={`/members/${proposal.memberId}`}>
                      Xem hồ sơ liên quan →
                    </Link>
                  )}
                  {proposal.impact === 'tree' && (
                    <Link
                      className="text-link"
                      to={`/tree${proposal.memberId ? `?member=${proposal.memberId}` : ''}`}
                    >
                      Xem cây gia phả →
                    </Link>
                  )}
                </div>
                {proposal.status === 'pending' ? (
                  <div className="inline-actions">
                    {ownProposal && <p className="admin-review-note">{selfReviewMessage}</p>}
                    <button
                      className="button admin-button-reject"
                      disabled={ownProposal}
                      onClick={() => openDecision(proposal, 'rejected')}
                    >
                      <XCircle size={17} />
                      Từ chối
                    </button>
                    <button
                      className="button button-primary"
                      disabled={ownProposal}
                      onClick={() => openDecision(proposal, 'approved')}
                    >
                      <Check size={17} />
                      Phê duyệt
                    </button>
                  </div>
                ) : (
                  <p className="admin-review-note">
                    <strong>{proposal.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối'}</strong>
                    {proposal.reviewedAt && ` • ${formatAdministrationDate(proposal.reviewedAt)}`}
                    <br />
                    {proposal.reason || 'Không có ghi chú thêm.'}
                  </p>
                )}
              </footer>
            </article>
          );
        })}
        {!filtered.length && (
          <section className="card">
            <EmptyState
              title={
                status === 'pending' ? 'Không có yêu cầu đang chờ' : 'Chưa có quyết định phù hợp'
              }
              description="Đề xuất cập nhật hồ sơ từ màn thành viên cũng được hiển thị tại đây."
              action={
                <Link className="button button-secondary" to="/members">
                  Xem thành viên
                </Link>
              }
            />
          </section>
        )}
      </div>
      {selected && (
        <AdminDialog
          title={
            selected.decision === 'approved' ? 'Xác nhận phê duyệt thay đổi' : 'Từ chối yêu cầu'
          }
          onClose={() => {
            if (!pending) setSelected(null);
          }}
        >
          <p>
            <strong>{selected.proposal.target}</strong>
            <br />
            <span className="muted">
              {selected.proposal.id} • {proposalTypeLabels[selected.proposal.type]}
            </span>
          </p>
          <p className="muted">
            {memberProposals.some((item) => item.id === selected.proposal.id)
              ? 'Khi duyệt, bản cập nhật sẽ được áp dụng vào hồ sơ trên trình duyệt này. Không thay đổi dữ liệu máy chủ.'
              : 'Đây là yêu cầu minh họa: quyết định chỉ được ghi lại trên trình duyệt, không áp dụng vào cây gia phả.'}
          </p>
          <form className="admin-form" onSubmit={(event) => void submitDecision(event)}>
            {selected.decision === 'rejected' && (
              <div className="admin-reason-suggestions">
                {[
                  'Thiếu nguồn minh chứng',
                  'Thông tin chưa chính xác',
                  'Có hồ sơ trùng',
                  'Quan hệ chưa được xác nhận',
                ].map((suggestion) => (
                  <button
                    type="button"
                    key={suggestion}
                    onClick={() =>
                      setReason((current) =>
                        current ? `${current}; ${suggestion.toLowerCase()}` : suggestion,
                      )
                    }
                  >
                    + {suggestion}
                  </button>
                ))}
              </div>
            )}
            <label className="field">
              {selected.decision === 'rejected'
                ? 'Lý do từ chối (bắt buộc, ít nhất 10 ký tự)'
                : 'Ghi chú đối chiếu (tùy chọn)'}
              <textarea
                className="textarea"
                value={reason}
                minLength={selected.decision === 'rejected' ? 10 : undefined}
                maxLength={1000}
                required={selected.decision === 'rejected'}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <span>
                Tôi đã xem nội dung đề xuất và hiểu phạm vi lưu trữ cục bộ của bản FE này.
              </span>
            </label>
            {(mutation.error || memberMutation.error) && (
              <AdministrationFeedback
                error
                message={
                  (mutation.error || memberMutation.error)?.message ?? 'Chưa lưu được quyết định.'
                }
              />
            )}
            <div className="admin-footer-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={pending}
                onClick={() => setSelected(null)}
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                className={`button ${selected.decision === 'approved' ? 'button-primary' : 'admin-button-reject'}`}
                disabled={
                  pending ||
                  !confirmed ||
                  (selected.decision === 'rejected' && reason.trim().length < 10)
                }
              >
                {pending
                  ? 'Đang xử lý…'
                  : selected.decision === 'approved'
                    ? 'Xác nhận phê duyệt'
                    : 'Xác nhận từ chối'}
              </button>
            </div>
          </form>
        </AdminDialog>
      )}
      {evidence && (
        <AdminDialog title="Thông tin nguồn minh chứng" onClose={() => setEvidence(null)}>
          <div className="admin-evidence-detail">
            <FileText size={42} />
            <h3>{evidence.evidence || 'Chưa có tệp đính kèm'}</h3>
            <p>{evidence.evidenceDescription}</p>
            <Badge tone="neutral">Chưa được xác minh</Badge>
          </div>
          <p className="muted">
            Không hiển thị ảnh hoặc bản scan giả. Khi backend cung cấp tệp thật, giao diện sẽ tải
            qua endpoint được cấp quyền.
          </p>
          {evidence.memberId &&
            membersQuery.data?.some((member) => member.id === evidence.memberId) && (
              <Link
                className="button button-secondary full-width"
                to={`/members/${evidence.memberId}`}
              >
                Xem hồ sơ liên quan
              </Link>
            )}
          <button className="button button-primary full-width" onClick={() => setEvidence(null)}>
            Đóng
          </button>
        </AdminDialog>
      )}
    </div>
  );
}

function HistoryIcon() {
  return <GitCompareArrows size={17} aria-hidden="true" />;
}
