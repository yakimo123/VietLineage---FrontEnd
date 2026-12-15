import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Download,
  FilePenLine,
  FileText,
  Gavel,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { AdminDialog } from '@/features/administration/components';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import {
  canExecuteSuccessionWindow,
  checkSuccessionEvidenceFile,
  evidenceTypeLabel,
  formatEvidenceSize,
  formatSuccessionAuditTime,
  formatSuccessionWindowStatus,
  isMutableSuccessionStatus,
  statementKindTexts,
  statusTexts,
  statusTones,
  SUCCESSION_EVIDENCE_MAX_ITEMS,
  successionTriggers,
  triggerTexts,
  type ConfirmDecision,
  type SuccessionRequest,
  type SuccessionTrigger,
} from './model';
import { successionRepository } from './repository';
import { successionKeys, type ClanBranchOption, type KnownClanAccount } from './queries';

type Props = {
  clanId: number;
  userId: string;
  me: number;
  isOwner: boolean;
  isCouncilMember: boolean;
  request: SuccessionRequest | undefined;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  branchOf: (branchId?: number | null) => ClanBranchOption | undefined;
  labelOf: (userId?: number | null) => KnownClanAccount;
  onClanOwnershipChanged: () => void;
};

type ActiveModal =
  | { kind: 'amend' }
  | { kind: 'confirm'; initialDecision: ConfirmDecision }
  | { kind: 'object' }
  | { kind: 'resolve' }
  | { kind: 'cancel' }
  | null;

export function SuccessionRequestDetailPanel({
  clanId,
  userId,
  me,
  isOwner,
  isCouncilMember,
  request,
  isPending,
  error,
  onRetry,
  branchOf,
  labelOf,
  onClanOwnershipChanged,
}: Props) {
  const client = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [feedback, setFeedback] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);

  const syncAfterMutation = async (
    updated: SuccessionRequest,
    text: string,
    refreshClan = false,
  ) => {
    client.setQueryData(successionKeys.request(userId, clanId, updated.id), updated);
    await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
    if (refreshClan) {
      onClanOwnershipChanged();
    }
    setActionError(null);
    setFeedback(text);
  };

  const handleMutationError = (err: unknown) => {
    setActionError(err);
    if (err instanceof ApiError && (err.status === 403 || err.status === 409)) {
      void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
    }
  };

  const acceptMutation = useMutation({
    mutationFn: (row: SuccessionRequest) =>
      successionRepository.acceptRequest(clanId, row.id, row.version),
    onSuccess: (updated) =>
      void syncAfterMutation(updated, 'Đã ghi nhận bạn tiếp nhận lượt hồ sơ hiện tại.'),
    onError: handleMutationError,
  });

  const executeMutation = useMutation({
    mutationFn: (row: SuccessionRequest) =>
      successionRepository.executeRequest(clanId, row.id, row.version),
    onSuccess: (updated) =>
      void syncAfterMutation(
        updated,
        updated.branchId
          ? 'Đã hoàn tất nhận chuyển giao chức danh đứng đầu chi.'
          : 'Đã hoàn tất nhận chuyển giao quyền chủ dòng họ.',
        true,
      ),
    onError: handleMutationError,
  });

  const uploadMutation = useMutation({
    mutationFn: ({ row, file }: { row: SuccessionRequest; file: File }) =>
      successionRepository.uploadEvidence(clanId, row.id, row.version, file),
    onSuccess: (updated) =>
      void syncAfterMutation(
        updated,
        'Đã tải và niêm phong tệp minh chứng. Hồ sơ chuyển sang lượt thẩm tra mới để xác nhận lại.',
      ),
    onError: handleMutationError,
  });

  const downloadMutation = useMutation({
    mutationFn: ({
      requestId,
      evidenceId,
      contentType,
    }: {
      requestId: number;
      evidenceId: number;
      contentType: string;
    }) => successionRepository.downloadEvidence(clanId, requestId, evidenceId, contentType),
    onError: handleMutationError,
  });

  if (isPending) {
    return (
      <section className="card api-succession-detail">
        <WorkspaceSkeleton rows={5} label="Đang tải chi tiết hồ sơ chuyển giao…" />
      </section>
    );
  }

  if (error || !request) {
    return (
      <section className="card api-succession-detail">
        {error ? (
          <WorkspaceProblem error={error} scope="chi tiết hồ sơ chuyển giao" retry={onRetry} />
        ) : (
          <p className="muted">
            Chọn một hồ sơ ở danh sách bên trái để xem chi tiết tiến độ và thao tác.
          </p>
        )}
      </section>
    );
  }

  const branch = branchOf(request.branchId);
  const scopeLabel = request.branchId
    ? `Chức danh đứng đầu chi: ${branch ? `${branch.name} (${branch.treeName})` : `Chi #${request.branchId}`}`
    : 'Chủ dòng họ (toàn hệ thống)';
  const mutable = isMutableSuccessionStatus(request.status);
  const hasFullDetails = request.triggerType != null || request.description != null;
  const isRequester = me === request.requesterUserId;
  const isCandidate = me === request.candidateUserId;
  const isHolder = me === request.holderUserId;
  const isSelfParty = isRequester || isCandidate || isHolder;
  const serverVerifiedCouncil = hasFullDetails && !isSelfParty && !isOwner;
  const canIndependentReview = !isSelfParty && (isCouncilMember || serverVerifiedCouncil);
  const canUploadEvidence =
    mutable &&
    request.authorityCurrent &&
    (isSelfParty || isOwner || isCouncilMember || hasFullDetails);
  const canAmend = mutable && request.authorityCurrent && (isRequester || isCandidate);
  const canAcceptCandidate =
    mutable && request.authorityCurrent && isCandidate && !request.candidateAccepted;
  const windowInfo = formatSuccessionWindowStatus(request.windowEndsAt);
  const canExecuteNow = canExecuteSuccessionWindow(request);
  const canObject =
    mutable &&
    request.authorityCurrent &&
    !(request.status === 'OBJECTION_WINDOW' && windowInfo.ready);
  const canResolve =
    request.status === 'DISPUTED' && request.authorityCurrent && canIndependentReview;
  const canCancel = mutable && (isSelfParty || isOwner);
  const readyEvidence = request.evidence.filter((item) => item.state === 'READY');
  const completedStamp = formatSuccessionAuditTime(request.completedAt);

  return (
    <section
      className="card api-succession-detail"
      aria-label={`Chi tiết hồ sơ chuyển giao #${request.id}`}
    >
      <header className="api-succession-detail-head">
        <div>
          <div className="api-succession-scope-tag">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{scopeLabel}</span>
            <span>·</span>
            <span>Hồ sơ #{request.id}</span>
            <span>·</span>
            <span>Lượt thẩm tra #{request.revision}</span>
          </div>
          <h2>Đề nghị chuyển giao cho {labelOf(request.candidateUserId).name}</h2>
          <p>
            {request.planId
              ? request.backupCandidate
                ? `Theo bản chỉ định #${request.planId} (kích hoạt người kế nhiệm dự phòng)`
                : `Theo bản chỉ định #${request.planId} (người kế nhiệm chính)`
              : 'Hồ sơ khôi phục khi chưa có bản chỉ định được tiếp nhận'}
          </p>
        </div>
        <Badge tone={statusTones[request.status]}>{statusTexts[request.status]}</Badge>
      </header>

      {feedback && (
        <div className="api-succession-banner is-success" role="status">
          <div className="api-succession-banner-body">
            <SavedMark size={18} />
            <span>{feedback}</span>
          </div>
        </div>
      )}

      {Boolean(actionError) && (
        <WorkspaceProblem error={actionError} scope="thao tác trên hồ sơ chuyển giao" compact />
      )}

      {request.status === 'COMPLETED' && (
        <div className="api-succession-banner is-success" role="status">
          <div className="api-succession-banner-body">
            <CheckCircle2 size={19} aria-hidden="true" />
            <div>
              <strong>Biên nhận hoàn tất chuyển giao.</strong> Quyền đã được chuyển cho{' '}
              <strong>{labelOf(request.candidateUserId).name}</strong>
              {request.completedAt ? ` vào ${completedStamp} (giờ Việt Nam)` : ''}.
              {request.branchId
                ? ' Chỉ chức danh đứng đầu chi thay đổi; chủ dòng họ và quyền tài khoản hệ thống giữ nguyên.'
                : ' Chủ dòng họ mới giữ vai trò quản trị dòng họ; chủ cũ chuyển về thành viên dòng họ.'}
            </div>
          </div>
        </div>
      )}

      {mutable && !request.authorityCurrent && (
        <div className="api-succession-banner is-danger" role="alert">
          <div className="api-succession-banner-body">
            <AlertTriangle size={19} aria-hidden="true" />
            <div>
              <strong>Quyền hoặc chỉ định gốc đã thay đổi.</strong> Người đang giữ quyền hoặc bản
              chỉ định mà hồ sơ này dẫn chiếu không còn như lúc mở hồ sơ, nên hồ sơ này không thể
              tiếp tục chuyển giao. Người tham gia hoặc chủ dòng họ có thể hủy hồ sơ này và mở hồ sơ
              mới nếu cần.
            </div>
          </div>
        </div>
      )}

      {request.status === 'DISPUTED' && mutable && (
        <div className="api-succession-banner" role="status">
          <div className="api-succession-banner-body">
            <ShieldAlert size={19} aria-hidden="true" />
            <div>
              <strong>Hồ sơ đang tạm dừng do có phản đối hoặc phiếu từ chối.</strong> Việc chuyển
              giao đã dừng ngay lập tức. Một thành viên hội đồng độc lập cần xem xét và ghi kết luận
              giải quyết tranh chấp để mở lượt thẩm tra mới (ứng viên tiếp nhận lại, 2 xác nhận mới
              và đủ 14 ngày chờ mới).
            </div>
          </div>
        </div>
      )}

      <ol className="api-succession-steps" aria-label="Các mốc xét duyệt chuyển giao">
        <li
          className={`api-succession-step ${readyEvidence.length > 0 || request.status === 'COMPLETED' ? 'is-done' : ''}`}
        >
          <span>Bước 1 · Minh chứng</span>
          <strong>
            {hasFullDetails || readyEvidence.length > 0
              ? `${readyEvidence.length} tệp đã niêm phong`
              : 'Riêng tư với hội đồng'}
          </strong>
          <small>Tệp JPEG, PNG hoặc PDF (tối đa 10 MiB)</small>
        </li>
        <li
          className={`api-succession-step ${request.candidateAccepted || request.status === 'COMPLETED' ? 'is-done' : ''}`}
        >
          <span>Bước 2 · Ứng viên</span>
          <strong>{request.candidateAccepted ? 'Đã tiếp nhận' : 'Chờ ứng viên tiếp nhận'}</strong>
          <small>Áp dụng cho lượt thẩm tra #{request.revision}</small>
        </li>
        <li
          className={`api-succession-step ${
            request.validConfirmations >= request.requiredConfirmations ||
            request.status === 'COMPLETED'
              ? 'is-done'
              : ''
          }`}
        >
          <span>Bước 3 · Hội đồng</span>
          <strong>
            {request.validConfirmations}/{request.requiredConfirmations} xác nhận độc lập
          </strong>
          <small>
            {request.backupCandidate
              ? 'Gồm xác minh minh chứng và lý do kích hoạt dự phòng'
              : 'Hai thành viên hội đồng nhiệm kỳ đương nhiệm'}
          </small>
        </li>
        <li className={`api-succession-step ${request.status === 'COMPLETED' ? 'is-done' : ''}`}>
          <span>Bước 4 · {request.objectionDays} ngày phản đối</span>
          <strong>
            {request.status === 'COMPLETED'
              ? 'Đã chuyển giao'
              : windowInfo.deadlineText
                ? `Hạn: ${windowInfo.deadlineText}`
                : 'Chưa mở thời hạn'}
          </strong>
          <small>
            {request.status === 'COMPLETED'
              ? `Hoàn tất ${completedStamp}`
              : windowInfo.remainingText}
          </small>
        </li>
      </ol>

      <dl className="api-succession-facts">
        <div>
          <dt>Người đang giữ quyền lúc mở</dt>
          <dd>{labelOf(request.holderUserId).name}</dd>
        </div>
        <div>
          <dt>Ứng viên tiếp nhận</dt>
          <dd>
            {labelOf(request.candidateUserId).name}
            {request.backupCandidate ? ' · Dự phòng' : ''}
          </dd>
        </div>
        <div>
          <dt>Người mở hồ sơ</dt>
          <dd>{labelOf(request.requesterUserId).name}</dd>
        </div>
        <div>
          <dt>Lý do khai báo</dt>
          <dd>
            {request.triggerType
              ? triggerTexts[request.triggerType]
              : 'Nội dung riêng tư (chỉ hiển thị cho bên liên quan & hội đồng)'}
          </dd>
        </div>
      </dl>

      {hasFullDetails ? (
        <div className="api-succession-box">
          <h3>Mô tả hoàn cảnh & căn cứ khai báo</h3>
          <p className="api-succession-description">{request.description}</p>
        </div>
      ) : (
        <div className="api-succession-box">
          <div className="api-succession-banner-body">
            <LockKeyhole size={18} aria-hidden="true" />
            <p className="api-succession-description">
              Mô tả chi tiết, tệp minh chứng và nhật ký ý kiến riêng tư chỉ hiển thị cho người mở hồ
              sơ, ứng viên, người đang giữ quyền và thành viên hội đồng đương nhiệm. Thành viên dòng
              họ vẫn theo dõi được tiến độ công khai và có quyền gửi phản đối trước khi hết hạn 14
              ngày.
            </p>
          </div>
        </div>
      )}

      {mutable && (
        <div className="api-succession-box">
          <h3>Thao tác theo vai trò của bạn</h3>
          <div className="api-succession-actions">
            {canAcceptCandidate && (
              <button
                type="button"
                className="button button-primary"
                disabled={acceptMutation.isPending}
                onClick={() => acceptMutation.mutate(request)}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                {acceptMutation.isPending ? 'Đang ghi nhận…' : 'Tiếp nhận hồ sơ này'}
              </button>
            )}

            {isCandidate && request.status === 'OBJECTION_WINDOW' && request.authorityCurrent && (
              <button
                type="button"
                className="button button-primary"
                disabled={!canExecuteNow || executeMutation.isPending}
                title={
                  canExecuteNow
                    ? 'Thực hiện nhận chuyển giao quyền'
                    : 'Chỉ mở sau khi hết đủ 14 × 24 giờ chờ phản đối'
                }
                onClick={() => executeMutation.mutate(request)}
              >
                <ShieldCheck size={16} aria-hidden="true" />
                {executeMutation.isPending
                  ? 'Đang chuyển giao…'
                  : canExecuteNow
                    ? 'Hoàn tất nhận chuyển giao'
                    : 'Chờ hết hạn 14 ngày phản đối'}
              </button>
            )}

            {canIndependentReview && request.authorityCurrent && (
              <>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={readyEvidence.length === 0}
                  title={
                    readyEvidence.length === 0
                      ? 'Cần ít nhất 1 tệp minh chứng đã hoàn tất trước khi xác nhận'
                      : undefined
                  }
                  onClick={() => setModal({ kind: 'confirm', initialDecision: 'CONFIRM' })}
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  Hội đồng xác nhận hợp lệ
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setModal({ kind: 'confirm', initialDecision: 'REJECT' })}
                >
                  <XCircle size={16} aria-hidden="true" />
                  Hội đồng từ chối
                </button>
              </>
            )}

            {canResolve && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setModal({ kind: 'resolve' })}
              >
                <Gavel size={16} aria-hidden="true" />
                Giải quyết tranh chấp
              </button>
            )}

            {canAmend && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setModal({ kind: 'amend' })}
              >
                <FilePenLine size={16} aria-hidden="true" />
                Sửa nội dung khai báo
              </button>
            )}

            {canObject && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setModal({ kind: 'object' })}
              >
                <AlertTriangle size={16} aria-hidden="true" />
                Gửi phản đối
              </button>
            )}

            {canCancel && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setModal({ kind: 'cancel' })}
              >
                Hủy hồ sơ
              </button>
            )}
          </div>
          {isSelfParty && isCouncilMember && (
            <small className="muted">
              Bạn thuộc hội đồng đương nhiệm nhưng đang là bên liên quan trực tiếp trong hồ sơ này
              nên không thể tự bỏ phiếu xác nhận hoặc giải quyết tranh chấp.
            </small>
          )}
          {canIndependentReview && readyEvidence.length === 0 && (
            <small className="muted">
              Hồ sơ chưa có tệp minh chứng nào hoàn tất nên nút xác nhận hợp lệ đang khóa; thành
              viên hội đồng vẫn có thể từ chối hồ sơ không có căn cứ.
            </small>
          )}
        </div>
      )}

      {(hasFullDetails || request.evidence.length > 0 || canUploadEvidence) && (
        <div className="api-succession-box">
          <div className="api-succession-card-top">
            <h3>
              Minh chứng riêng tư ({request.evidence.length}/{SUCCESSION_EVIDENCE_MAX_ITEMS})
            </h3>
            {canUploadEvidence && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  hidden
                  onChange={(event) => {
                    const chosen = event.target.files?.[0];
                    event.target.value = '';
                    if (!chosen) return;
                    const issue = checkSuccessionEvidenceFile(chosen);
                    if (issue) {
                      setActionError(new Error(issue));
                      return;
                    }
                    setActionError(null);
                    uploadMutation.mutate({ row: request, file: chosen });
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={
                    uploadMutation.isPending ||
                    request.evidence.length >= SUCCESSION_EVIDENCE_MAX_ITEMS
                  }
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} aria-hidden="true" />
                  {uploadMutation.isPending ? 'Đang tải minh chứng…' : 'Tải minh chứng lên'}
                </button>
              </>
            )}
          </div>
          <small className="muted">
            Nhận tệp JPEG, PNG hoặc PDF (1 byte – 10 MiB, tối đa 10 tệp). Tải thêm minh chứng mới sẽ
            tăng lượt thẩm tra của hồ sơ, yêu cầu ứng viên tiếp nhận lại và hội đồng xác nhận lại.
          </small>
          {request.evidence.length > 0 ? (
            <ul className="api-succession-evidence-list">
              {request.evidence.map((item) => {
                const ready = item.state === 'READY';
                return (
                  <li key={item.id} className="api-succession-evidence-row">
                    <div className="api-succession-evidence-info">
                      <strong>
                        <FileText
                          size={15}
                          aria-hidden="true"
                          style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                        />
                        {evidenceTypeLabel(item.contentType)} #{item.id}
                      </strong>
                      <small>
                        {formatEvidenceSize(item.sizeBytes)} · Người tải:{' '}
                        {labelOf(item.uploaderUserId).name} ·{' '}
                        {ready ? 'Đã niêm phong' : 'Chưa hoàn tất'}
                      </small>
                    </div>
                    {ready && (
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={downloadMutation.isPending}
                        onClick={() =>
                          downloadMutation.mutate({
                            requestId: request.id,
                            evidenceId: item.id,
                            contentType: item.contentType,
                          })
                        }
                      >
                        <Download size={15} aria-hidden="true" />
                        Tải tệp
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Chưa có tệp minh chứng nào được đính kèm vào hồ sơ này.
            </p>
          )}
        </div>
      )}

      {hasFullDetails && (
        <div className="api-succession-box">
          <h3>Nhật ký xét duyệt & ý kiến ({request.statements.length})</h3>
          {request.statements.length > 0 ? (
            <ul className="api-succession-statements">
              {request.statements.map((item) => {
                const isWarning =
                  item.kind === 'REJECT' || item.kind === 'OBJECTION' || item.kind === 'CANCEL';
                return (
                  <li
                    key={item.id}
                    className={`api-succession-statement-row ${isWarning ? 'is-warning' : ''}`}
                  >
                    <div className="api-succession-statement-head">
                      <strong>
                        {statementKindTexts[item.kind] ?? 'Ghi nhận xử lý'} ·{' '}
                        {labelOf(item.actorUserId).name}
                      </strong>
                      <span className="muted">
                        <Clock3
                          size={13}
                          aria-hidden="true"
                          style={{ verticalAlign: 'text-bottom', marginRight: 4 }}
                        />
                        Lượt #{item.revision} · {formatSuccessionAuditTime(item.recordedAt)}
                      </span>
                    </div>
                    {item.reason && <p>{item.reason}</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Chưa có ý kiến xét duyệt hoặc phản đối nào được ghi nhận.
            </p>
          )}
        </div>
      )}

      {modal?.kind === 'amend' && (
        <AmendRequestDialog
          clanId={clanId}
          request={request}
          onClose={() => setModal(null)}
          onSaved={(updated) => {
            setModal(null);
            void syncAfterMutation(
              updated,
              'Đã cập nhật nội dung khai báo. Hồ sơ chuyển sang lượt thẩm tra mới.',
            );
          }}
        />
      )}

      {modal?.kind === 'confirm' && canIndependentReview && request.authorityCurrent && (
        <CouncilConfirmDialog
          clanId={clanId}
          request={request}
          initialDecision={modal.initialDecision}
          onClose={() => setModal(null)}
          onStale={() =>
            void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) })
          }
          onSaved={(updated, decision) => {
            setModal(null);
            void syncAfterMutation(
              updated,
              decision === 'CONFIRM'
                ? 'Đã ghi nhận phiếu xác nhận của thành viên hội đồng.'
                : 'Đã ghi nhận phiếu từ chối của thành viên hội đồng.',
            );
          }}
        />
      )}

      {(modal?.kind === 'object' || modal?.kind === 'resolve' || modal?.kind === 'cancel') && (
        <ReasonActionDialog
          clanId={clanId}
          request={request}
          mode={modal.kind}
          onClose={() => setModal(null)}
          onSaved={(updated, mode) => {
            setModal(null);
            const message =
              mode === 'object'
                ? 'Đã ghi nhận phản đối. Hồ sơ chuyển sang trạng thái Đang tranh chấp và tạm dừng chuyển giao.'
                : mode === 'resolve'
                  ? 'Đã ghi nhận kết luận giải quyết tranh chấp. Hồ sơ mở lại lượt thẩm tra mới.'
                  : 'Đã hủy hồ sơ chuyển giao.';
            void syncAfterMutation(updated, message);
          }}
        />
      )}
    </section>
  );
}

function AmendRequestDialog({
  clanId,
  request,
  onClose,
  onSaved,
}: {
  clanId: number;
  request: SuccessionRequest;
  onClose: () => void;
  onSaved: (updated: SuccessionRequest) => void;
}) {
  const [triggerType, setTriggerType] = useState<SuccessionTrigger>(
    request.triggerType ?? 'UNREACHABLE',
  );
  const [description, setDescription] = useState(request.description ?? '');
  const save = useMutation({
    mutationFn: () =>
      successionRepository.amendRequest(clanId, request.id, {
        expectedVersion: request.version,
        triggerType,
        description,
      }),
    onSuccess: onSaved,
  });

  return (
    <AdminDialog title="Sửa nội dung khai báo hồ sơ" onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          Việc chỉnh sửa sẽ tăng lượt thẩm tra của hồ sơ, xóa xác nhận tiếp nhận cũ và yêu cầu hai
          thành viên hội đồng xác nhận lại từ đầu.
        </p>
        <label className="field">
          Lý do khai báo
          <select
            className="select"
            value={triggerType}
            disabled={save.isPending}
            onChange={(event) => setTriggerType(event.target.value as SuccessionTrigger)}
          >
            {successionTriggers.map((item) => (
              <option key={item} value={item}>
                {triggerTexts[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Mô tả hoàn cảnh và căn cứ (tối đa 4.000 ký tự)
          <textarea
            className="textarea"
            rows={5}
            maxLength={4000}
            required
            disabled={save.isPending}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {save.isError && <WorkspaceProblem error={save.error} scope="cập nhật hồ sơ" compact />}
        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!description.trim() || save.isPending}
          >
            {save.isPending ? 'Đang lưu…' : 'Lưu cập nhật'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={save.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

function CouncilConfirmDialog({
  clanId,
  request,
  initialDecision,
  onClose,
  onStale,
  onSaved,
}: {
  clanId: number;
  request: SuccessionRequest;
  initialDecision: ConfirmDecision;
  onClose: () => void;
  onStale: () => void;
  onSaved: (updated: SuccessionRequest, decision: ConfirmDecision) => void;
}) {
  const [decision, setDecision] = useState<ConfirmDecision>(initialDecision);
  const [evidenceVerified, setEvidenceVerified] = useState(false);
  const [backupVerified, setBackupVerified] = useState(false);
  const [reason, setReason] = useState('');

  const canSubmit =
    decision === 'CONFIRM'
      ? evidenceVerified && (!request.backupCandidate || backupVerified)
      : Boolean(reason.trim());

  const save = useMutation({
    mutationFn: () =>
      successionRepository.confirmRequest(clanId, request.id, {
        expectedVersion: request.version,
        decision,
        evidenceVerified: decision === 'CONFIRM' ? evidenceVerified : undefined,
        backupVerified:
          decision === 'CONFIRM' && request.backupCandidate ? backupVerified : undefined,
        reason: reason.trim() || undefined,
      }),
    onSuccess: (updated) => onSaved(updated, decision),
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 403 || error.status === 409)) onStale();
    },
  });

  return (
    <AdminDialog title="Xét duyệt hồ sơ của Hội đồng" onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) save.mutate();
        }}
      >
        <label className="field">
          Quyết định xét duyệt
          <select
            className="select"
            value={decision}
            disabled={save.isPending}
            onChange={(event) => setDecision(event.target.value as ConfirmDecision)}
          >
            <option value="CONFIRM">Xác nhận hồ sơ hợp lệ</option>
            <option value="REJECT">Từ chối hồ sơ</option>
          </select>
        </label>

        {decision === 'CONFIRM' ? (
          <>
            <label className="api-succession-check">
              <input
                type="checkbox"
                checked={evidenceVerified}
                disabled={save.isPending}
                onChange={(event) => setEvidenceVerified(event.target.checked)}
              />
              <span>
                Tôi đã trực tiếp kiểm tra các tệp minh chứng đính kèm và xác nhận hoàn cảnh khai báo
                trong hồ sơ là xác thực.
              </span>
            </label>
            {request.backupCandidate && (
              <label className="api-succession-check">
                <input
                  type="checkbox"
                  checked={backupVerified}
                  disabled={save.isPending}
                  onChange={(event) => setBackupVerified(event.target.checked)}
                />
                <span>
                  Tôi xác minh thêm lý do kích hoạt người kế nhiệm dự phòng (người kế nhiệm chính
                  không thể tiếp nhận theo thực tế đã kiểm chứng).
                </span>
              </label>
            )}
            <label className="field">
              Ghi chú thẩm tra (không bắt buộc, tối đa 2.000 ký tự)
              <textarea
                className="textarea"
                rows={3}
                maxLength={2000}
                disabled={save.isPending}
                value={reason}
                placeholder="Ghi nhận ngắn gọn căn cứ đã đối chiếu…"
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Một phiếu từ chối sẽ chuyển hồ sơ sang trạng thái Đang tranh chấp; hai phiếu từ chối
              độc lập sẽ kết thúc hồ sơ ở trạng thái Đã từ chối.
            </p>
            <label className="field">
              Lý do từ chối (bắt buộc, tối đa 2.000 ký tự)
              <textarea
                className="textarea"
                rows={4}
                maxLength={2000}
                required
                disabled={save.isPending}
                value={reason}
                placeholder="Nêu rõ điểm chưa đủ căn cứ hoặc sai lệch trong hồ sơ…"
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </>
        )}

        {save.isError && (
          <WorkspaceProblem error={save.error} scope="phiếu xét duyệt hội đồng" compact />
        )}
        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!canSubmit || save.isPending}
          >
            {save.isPending
              ? 'Đang gửi…'
              : decision === 'CONFIRM'
                ? 'Gửi xác nhận hợp lệ'
                : 'Gửi phiếu từ chối'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={save.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

function ReasonActionDialog({
  clanId,
  request,
  mode,
  onClose,
  onSaved,
}: {
  clanId: number;
  request: SuccessionRequest;
  mode: 'object' | 'resolve' | 'cancel';
  onClose: () => void;
  onSaved: (updated: SuccessionRequest, mode: 'object' | 'resolve' | 'cancel') => void;
}) {
  const [reason, setReason] = useState('');
  const titles = {
    object: 'Gửi phản đối chuyển giao',
    resolve: 'Giải quyết tranh chấp hồ sơ',
    cancel: 'Hủy hồ sơ chuyển giao',
  };
  const notes = {
    object:
      'Phản đối sẽ dừng ngay thời hạn chuyển giao và đưa hồ sơ vào trạng thái Đang tranh chấp để hội đồng độc lập xem xét.',
    resolve:
      'Sau khi ghi kết luận giải quyết tranh chấp, hồ sơ trở về trạng thái Đang thẩm tra với lượt mới: cần ứng viên tiếp nhận lại, 2 phiếu xác nhận mới và đủ 14 ngày chờ phản đối mới.',
    cancel:
      'Hồ sơ sau khi hủy sẽ kết thúc ngay và không thể khôi phục lại. Bạn vẫn có thể mở hồ sơ mới khi cần.',
  };
  const labels = {
    object: 'Lý do phản đối (bắt buộc)',
    resolve: 'Kết luận và lý do giải quyết tranh chấp (bắt buộc)',
    cancel: 'Lý do hủy hồ sơ (bắt buộc)',
  };
  const buttons = {
    object: 'Gửi phản đối',
    resolve: 'Xác nhận giải quyết & thẩm tra lại',
    cancel: 'Xác nhận hủy hồ sơ',
  };

  const save = useMutation({
    mutationFn: () =>
      mode === 'object'
        ? successionRepository.objectRequest(clanId, request.id, request.version, reason)
        : mode === 'resolve'
          ? successionRepository.resolveDispute(clanId, request.id, request.version, reason)
          : successionRepository.cancelRequest(clanId, request.id, request.version, reason),
    onSuccess: (updated) => onSaved(updated, mode),
  });

  return (
    <AdminDialog title={titles[mode]} onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) save.mutate();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          {notes[mode]}
        </p>
        <label className="field">
          {labels[mode]}
          <textarea
            className="textarea"
            rows={4}
            maxLength={2000}
            required
            disabled={save.isPending}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {save.isError && <WorkspaceProblem error={save.error} scope="thao tác hồ sơ" compact />}
        <div className="inline-actions">
          <button
            type="submit"
            className={mode === 'cancel' ? 'button button-danger' : 'button button-primary'}
            disabled={!reason.trim() || save.isPending}
          >
            {save.isPending ? 'Đang xử lý…' : buttons[mode]}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={save.isPending}
            onClick={onClose}
          >
            Quay lại
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
