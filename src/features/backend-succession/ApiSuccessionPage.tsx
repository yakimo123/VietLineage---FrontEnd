import { InactivitySuccessionPanel } from './InactivitySuccessionPanel';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import {
  successionTriggers,
  triggerTexts,
  type SuccessionPlan,
  type SuccessionRequest,
  type SuccessionTrigger,
} from './model';
import { successionRepository } from './repository';
import {
  successionKeys,
  useSuccessionAccountDirectory,
  useSuccessionDesignation,
  type ClanBranchOption,
  type KnownClanAccount,
} from './queries';
import { SuccessionAccountField } from './SuccessionAccountField';
import { SuccessionCasePage } from './SuccessionCasePage';
import './api-succession.css';

function parsePositiveParam(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function ApiSuccessionPage() {
  const { clanId, isOwner } = useActiveClan();
  const [params] = useSearchParams();
  const planId = parsePositiveParam(params.get('openPlanId'));
  const branchId = parsePositiveParam(params.get('branchId'));
  const requestId = parsePositiveParam(params.get('requestId'));
  if (planId && !requestId)
    return (
      <OpenNotifiedPlan
        key={`${clanId}:${planId}:${branchId}`}
        planId={planId}
        branchId={branchId}
      />
    );
  if (requestId) return <SuccessionCasePage key={`${clanId}:${requestId}`} requestId={requestId} />;
  if (isOwner !== true) {
    return (
      <>
        {' '}
        <EmptyState
          title="Trang dành cho chủ dòng họ"
          description="Bạn cần là chủ dòng họ đang chọn để truy cập trang này."
        />
        <Link className="button button-secondary" to="/dashboard">
          Về bảng điều khiển
        </Link>
      </>
    );
  }
  return <InactivityOnlyPage />;
}

function InactivityOnlyPage() {
  const { clan, clanId, userId, canManageEvents } = useActiveClan();
  const directory = useSuccessionAccountDirectory(clanId, canManageEvents === true, []);
  return (
    <div className="api-succession-page" key={`${userId}:${clanId}`}>
      <header className="api-succession-header">
        <div>
          <div className="api-succession-eyebrow">
            <span>KẾ NHIỆM DÒNG HỌ</span>
            <i aria-hidden="true">•</i>
            <span>{clan.name}</span>
          </div>
          <h1>Kế nhiệm khi chủ dòng họ không hoạt động</h1>
          <p>
            Chọn người nhận và số ngày không hoạt động trước khi chuyển quyền. Khi họ đồng ý, hệ
            thống theo dõi hoạt động, cảnh báo qua ứng dụng và email trước 7 ngày.
          </p>
        </div>
      </header>
      <InactivitySuccessionPanel clanId={clanId} owner options={directory.options} />
      <p className="muted">
        Muốn bàn giao ngay khi vẫn đang quản lý?{' '}
        <Link to="/settings/privacy#transfer-ownership">
          Bàn giao trực tiếp trong Cài đặt dòng họ
        </Link>
        .
      </p>
    </div>
  );
}

function OpenNotifiedPlan({ planId, branchId }: { planId: number; branchId: number | null }) {
  const { clan, clanId, userId, isOwner } = useActiveClan();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const planQuery = useSuccessionDesignation(clanId, branchId, true);
  const directory = useSuccessionAccountDirectory(clanId, false, []);
  const plan = planQuery.data;
  const accepted =
    plan &&
    !plan.revoked &&
    plan.id === planId &&
    (plan.branchId ?? null) === branchId &&
    (plan.primaryUserId === directory.me
      ? plan.primaryAccepted
      : plan.backupUserId === directory.me && plan.backupAccepted);
  return (
    <div className="api-succession-page">
      <header className="api-succession-header">
        <div>
          <h1>Mở hồ sơ chuyển giao</h1>
          <p>{clan.name}</p>
        </div>
        <Link className="button button-secondary" to="/notifications">
          Về Thông báo
        </Link>
      </header>
      {!planQuery.isFetchedAfterMount && !planQuery.isError ? (
        <WorkspaceSkeleton rows={2} label="Đang kiểm tra chỉ định…" />
      ) : planQuery.isError ? (
        <WorkspaceProblem
          error={planQuery.error}
          scope="chỉ định kế nhiệm"
          retry={() => void planQuery.refetch()}
        />
      ) : accepted ? (
        <OpenSuccessionRequestDialog
          clanId={clanId}
          userId={userId}
          me={directory.me}
          isOwner={isOwner === true}
          branches={[]}
          initialBranchId={branchId}
          initialPlan={plan}
          notifiedCandidateId={directory.me}
          options={directory.options}
          labelOf={directory.labelOf}
          onClose={() => void navigate('/notifications', { replace: true })}
          onCreated={(created) =>
            setParams({ clanId: String(clanId), requestId: String(created.id) }, { replace: true })
          }
        />
      ) : (
        <EmptyState
          title="Chỉ định không còn khả dụng"
          description="Hãy kiểm tra lại thông báo và phản hồi chỉ định hiện tại."
        />
      )}
    </div>
  );
}

function OpenSuccessionRequestDialog({
  clanId,
  userId,
  me,
  isOwner,
  branches,
  initialBranchId,
  initialPlan,
  notifiedCandidateId,
  options,
  labelOf,
  onClose,
  onCreated,
}: {
  clanId: number;
  userId: string;
  me: number;
  isOwner: boolean;
  branches: readonly ClanBranchOption[];
  initialBranchId: number | null;
  initialPlan?: SuccessionPlan | null;
  notifiedCandidateId?: number;
  options: readonly KnownClanAccount[];
  labelOf: (userId?: number | null) => KnownClanAccount;
  onClose: () => void;
  onCreated: (request: SuccessionRequest) => void;
}) {
  const client = useQueryClient();
  const [branchId, setBranchId] = useState<number | null>(initialBranchId);
  const scopePlanQuery = useSuccessionDesignation(clanId, branchId);
  const activePlan =
    branchId === initialBranchId && initialPlan !== undefined
      ? initialPlan
      : (scopePlanQuery.data ?? null);
  const livePlan = activePlan && !activePlan.revoked ? activePlan : null;
  const hasAcceptedNominee = Boolean(
    livePlan && (livePlan.primaryAccepted || (livePlan.backupUserId && livePlan.backupAccepted)),
  );

  const [usePlanMode, setUsePlanMode] = useState<boolean>(true);
  const [manualPlanId, setManualPlanId] = useState<string>('');
  const [candidateUserId, setCandidateUserId] = useState<number | null>(
    notifiedCandidateId ?? null,
  );
  const [triggerType, setTriggerType] = useState<SuccessionTrigger>('UNREACHABLE');
  const [description, setDescription] = useState('');

  const effectiveUsePlan = hasAcceptedNominee || (usePlanMode && Boolean(livePlan));
  const selectedPlanNomineeId =
    livePlan && effectiveUsePlan
      ? candidateUserId === livePlan.primaryUserId ||
        (livePlan.backupUserId && candidateUserId === livePlan.backupUserId)
        ? candidateUserId
        : livePlan.primaryAccepted
          ? livePlan.primaryUserId
          : livePlan.backupUserId && livePlan.backupAccepted
            ? livePlan.backupUserId
            : livePlan.primaryUserId
      : null;

  const finalCandidateId = effectiveUsePlan && livePlan ? selectedPlanNomineeId : candidateUserId;
  const parsedManualPlanId = manualPlanId.trim() ? Number(manualPlanId.trim()) : null;
  const finalPlanId =
    effectiveUsePlan && livePlan
      ? livePlan.id
      : parsedManualPlanId && Number.isSafeInteger(parsedManualPlanId) && parsedManualPlanId > 0
        ? parsedManualPlanId
        : null;

  const selectedBranch = branchId ? branches.find((b) => b.id === branchId) : undefined;
  const holderToExclude =
    branchId === null
      ? livePlan?.holderUserId
        ? [livePlan.holderUserId]
        : isOwner
          ? [me]
          : []
      : selectedBranch?.headUserId
        ? [selectedBranch.headUserId]
        : [];

  const candidateOptions = useMemo(() => {
    const extra: KnownClanAccount[] = [];
    if (livePlan?.primaryUserId && !options.some((o) => o.userId === livePlan.primaryUserId)) {
      extra.push(labelOf(livePlan.primaryUserId));
    }
    if (livePlan?.backupUserId && !options.some((o) => o.userId === livePlan.backupUserId)) {
      extra.push(labelOf(livePlan.backupUserId));
    }
    return extra.length ? [...options, ...extra] : options;
  }, [livePlan, options, labelOf]);

  const createMutation = useMutation({
    mutationFn: () =>
      successionRepository.createRequest(clanId, {
        branchId,
        candidateUserId: finalCandidateId!,
        planId: finalPlanId,
        triggerType,
        description,
      }),
    onSuccess: async (created) => {
      client.setQueryData(successionKeys.request(userId, clanId, created.id), created);
      await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      onCreated(created);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      }
    },
  });

  return (
    <AdminDialog title="Yêu cầu khôi phục quyền quản lý" onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (finalCandidateId && description.trim()) createMutation.mutate();
        }}
      >
        <label className="field">
          Phạm vi chuyển giao
          <select
            className="select"
            value={branchId === null ? 'clan' : String(branchId)}
            disabled={createMutation.isPending || notifiedCandidateId !== undefined}
            onChange={(event) => {
              const next = event.target.value === 'clan' ? null : Number(event.target.value);
              setBranchId(next);
              setCandidateUserId(null);
            }}
          >
            <option value="clan">Chủ dòng họ (toàn hệ thống)</option>
            {notifiedCandidateId !== undefined && branchId !== null && (
              <option value={branchId}>Chức danh đứng đầu chi được chỉ định</option>
            )}
            {branches
              .filter((b) => Boolean(b.headUserId))
              .map((branch) => (
                <option key={branch.id} value={branch.id}>
                  Chức danh đứng đầu chi: {branch.name} ({branch.treeName})
                </option>
              ))}
          </select>
        </label>

        {livePlan && hasAcceptedNominee ? (
          <div className="api-succession-box">
            <h3>Dẫn chiếu bản chỉ định đang hiệu lực (#{livePlan.id})</h3>
            <p className="muted" style={{ margin: 0 }}>
              Phạm vi này đang có bản chỉ định đã được người kế nhiệm chấp nhận nên hồ sơ bắt buộc
              dẫn chiếu theo bản chỉ định này (không thể bỏ qua bằng hồ sơ khôi phục tự do).
            </p>
            <label className="field">
              Chọn người kế nhiệm theo chỉ định
              <select
                className="select"
                value={selectedPlanNomineeId ?? ''}
                disabled={createMutation.isPending || notifiedCandidateId !== undefined}
                onChange={(event) => setCandidateUserId(Number(event.target.value))}
              >
                {livePlan.primaryAccepted && (
                  <option value={livePlan.primaryUserId}>
                    Người kế nhiệm chính: {labelOf(livePlan.primaryUserId).name} (Đã chấp nhận)
                  </option>
                )}
                {livePlan.backupUserId && livePlan.backupAccepted && (
                  <option value={livePlan.backupUserId}>
                    Người kế nhiệm dự phòng: {labelOf(livePlan.backupUserId).name} (Đã chấp nhận —
                    cần hội đồng xác minh thêm lý do kích hoạt dự phòng)
                  </option>
                )}
              </select>
            </label>
          </div>
        ) : (
          <>
            {livePlan && !hasAcceptedNominee && (
              <div className="api-succession-banner" role="status">
                <div className="api-succession-banner-body">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>
                    Đã có bản chỉ định #{livePlan.id} nhưng người được chỉ định chưa bấm chấp nhận,
                    nên bạn có thể mở hồ sơ khôi phục nêu rõ ứng viên và lý do bên dưới.
                  </span>
                </div>
              </div>
            )}
            <SuccessionAccountField
              clanId={clanId}
              label="Ứng viên tiếp nhận quyền (thành viên đang hoạt động, đã xác minh email)"
              value={candidateUserId}
              onChange={(next) => {
                setUsePlanMode(false);
                setCandidateUserId(next);
              }}
              options={candidateOptions}
              excludeUserIds={holderToExclude}
              canSearchByEmail={isOwner}
              disabled={createMutation.isPending}
            />
            {!livePlan && (
              <label className="field">
                Mã bản chỉ định dẫn chiếu (chỉ điền nếu dòng họ đã có bản chỉ định hợp lệ mà bạn
                được thông báo)
                <input
                  type="text"
                  inputMode="numeric"
                  className="input"
                  value={manualPlanId}
                  disabled={createMutation.isPending}
                  placeholder="Để trống nếu mở hồ sơ khôi phục chưa có chỉ định"
                  onChange={(event) => setManualPlanId(event.target.value.replace(/[^\d]/g, ''))}
                />
              </label>
            )}
          </>
        )}

        <label className="field">
          Lý do khai báo
          <select
            className="select"
            value={triggerType}
            disabled={createMutation.isPending}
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
          Mô tả chi tiết hoàn cảnh và căn cứ (bắt buộc, tối đa 4.000 ký tự)
          <textarea
            className="textarea"
            rows={4}
            maxLength={4000}
            required
            disabled={createMutation.isPending}
            value={description}
            placeholder="Trình bày rõ hoàn cảnh không thể tiếp tục đảm nhiệm của người giữ quyền và căn cứ đề xuất ứng viên…"
            onChange={(event) => setDescription(event.target.value)}
          />
          <small className="muted">
            Sau khi mở hồ sơ, bạn sẽ đính kèm tệp minh chứng riêng tư (JPEG, PNG hoặc PDF) ngay
            trong màn chi tiết hồ sơ.
          </small>
        </label>

        {createMutation.isError && (
          <WorkspaceProblem error={createMutation.error} scope="mở hồ sơ chuyển giao" compact />
        )}

        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!finalCandidateId || !description.trim() || createMutation.isPending}
          >
            {createMutation.isPending ? 'Đang tạo hồ sơ…' : 'Mở hồ sơ chuyển giao'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={createMutation.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
