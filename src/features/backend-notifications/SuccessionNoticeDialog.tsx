import { InactivitySuccessionPanel } from '@/features/backend-succession/InactivitySuccessionPanel';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { successionRepository } from '@/features/backend-succession/repository';
import { statusTexts, type SuccessionPlan } from '@/features/backend-succession/model';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import type { PersonalNotice } from './repository';
import { inactivityRepository } from '@/features/backend-succession/inactivity-repository';

export function nomineeChoice(plan: SuccessionPlan, userId: string) {
  if (plan.revoked) return null;
  if (String(plan.primaryUserId) === userId) return 'PRIMARY' as const;
  if (String(plan.backupUserId) === userId) return 'BACKUP' as const;
  return null;
}

export function SuccessionNoticeDialog({
  notice,
  onClose,
}: {
  notice: PersonalNotice;
  onClose: () => void;
}) {
  const { userId } = useApiClan();
  const [confirmRefusal, setConfirmRefusal] = useState(false);
  const client = useQueryClient();
  const key = ['api', userId, 'personal-succession-detail', notice.id];
  const detail = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      if (notice.referenceType === 'PLAN') {
        const plan = await successionRepository.designation(
          notice.clanId,
          notice.branchId ?? null,
          signal,
        );
        if (plan.id !== notice.referenceId)
          throw new Error('Chỉ định này đã được thay thế. Vui lòng tải lại hộp thư.');
        return { plan, request: null };
      }
      if (notice.referenceType === 'REQUEST') {
        return {
          plan: null,
          request: await successionRepository.requestDetail(
            notice.clanId,
            notice.referenceId,
            signal,
          ),
        };
      }
      return { plan: null, request: null };
    },
    retry: false,
    staleTime: 0,
  });
  const plan = detail.data?.plan;
  const canReadInactivity = Boolean(
    plan &&
    !plan.branchId &&
    [String(plan.holderUserId), String(plan.primaryUserId)].includes(userId),
  );
  const automatic = useQuery({
    queryKey: ['api', userId, 'inactivity-succession', notice.clanId],
    queryFn: () => inactivityRepository.get(notice.clanId),
    enabled: canReadInactivity,
    retry: false,
    gcTime: 0,
  });
  const automaticPlan =
    canReadInactivity &&
    automatic.data?.status !== 'NONE' &&
    automatic.data?.candidateId === plan?.primaryUserId &&
    automatic.data?.ownerId === plan?.holderUserId;
  const request = detail.data?.request;
  const choice = plan ? nomineeChoice(plan, userId) : null;
  const respond = useMutation({
    mutationFn: async (accept: boolean) => {
      if (!plan || !choice) throw new Error('Bạn không còn là người được chỉ định.');
      const epoch = tokenSessionEpoch();
      await successionRepository.respondDesignation(notice.clanId, {
        expectedVersion: plan.version,
        branchId: notice.branchId,
        choice,
        accept,
      });
      return { epoch, accept };
    },
    onSuccess: ({ epoch }) => {
      if (tokenSessionEpoch() !== epoch) return;
      setConfirmRefusal(false);
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['api', userId, 'personal-inbox'] });
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const accepted = choice === 'PRIMARY' ? plan?.primaryAccepted : plan?.backupAccepted;
  const refusalLabel = accepted ? 'Rút lại đồng ý' : 'Từ chối chỉ định';
  return (
    <>
      <PanelDialog
        title={notice.referenceType === 'PLAN' ? 'Chỉ định người kế nhiệm' : 'Tiến độ chuyển giao'}
        subtitle={notice.clanName}
        onClose={onClose}
        busy={respond.isPending}
      >
        {detail.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải thông tin…" />
        ) : detail.isError ? (
          <WorkspaceProblem
            error={detail.error}
            scope="thông tin kế nhiệm"
            retry={() => void detail.refetch()}
          />
        ) : (
          <>
            {canReadInactivity && automatic.isPending && (
              <p role="status">Đang tải đề nghị kế nhiệm…</p>
            )}
            {canReadInactivity && automatic.isError && (
              <WorkspaceProblem
                error={automatic.error}
                retry={() => void automatic.refetch()}
                compact
              />
            )}
            {plan && automaticPlan && (
              <InactivitySuccessionPanel
                clanId={notice.clanId}
                owner={String(plan.holderUserId) === userId}
                readOnly={String(plan.holderUserId) === userId}
              />
            )}
            {automaticPlan && String(plan?.holderUserId) === userId && (
              <Link className="button button-secondary" to={`/succession?clanId=${notice.clanId}`}>
                Quản lý đề nghị kế nhiệm
              </Link>
            )}
            {plan && !automaticPlan && (!canReadInactivity || automatic.isSuccess) && (
              <>
                <p>
                  {plan.revoked
                    ? 'Chỉ định đã bị thu hồi.'
                    : choice
                      ? `Bạn được chỉ định là người kế nhiệm ${choice === 'PRIMARY' ? 'chính' : 'dự phòng'}.`
                      : 'Thông tin phản hồi của người được chỉ định.'}
                </p>
                {choice ? (
                  <>
                    <p>
                      {accepted
                        ? 'Bạn đã đồng ý với chỉ định hiện tại.'
                        : 'Bạn chưa đồng ý với chỉ định hiện tại.'}
                    </p>
                    <p>
                      Đồng ý chỉ định không chuyển giao quyền ngay. Việc chuyển giao còn phải qua
                      quy trình xác minh.
                    </p>
                    <div className="inline-actions">
                      {accepted && !detail.isFetching && (
                        <Link
                          className="button button-primary"
                          to={`/succession?clanId=${notice.clanId}&openPlanId=${plan.id}${
                            plan.branchId ? `&branchId=${plan.branchId}` : ''
                          }`}
                        >
                          Mở hồ sơ chuyển giao
                        </Link>
                      )}
                      <button
                        className="button button-primary"
                        disabled={respond.isPending || detail.isFetching || accepted}
                        onClick={() => respond.mutate(true)}
                      >
                        Đồng ý chỉ định
                      </button>
                      <button
                        className="button button-secondary"
                        disabled={respond.isPending || detail.isFetching}
                        onClick={() => {
                          respond.reset();
                          setConfirmRefusal(true);
                        }}
                      >
                        {refusalLabel}
                      </button>
                    </div>
                  </>
                ) : (
                  !plan.revoked && (
                    <p>
                      Người kế nhiệm chính: {plan.primaryAccepted ? 'Đã đồng ý' : 'Chưa đồng ý'}.{' '}
                      {plan.backupUserId &&
                        `Người dự phòng: ${plan.backupAccepted ? 'Đã đồng ý' : 'Chưa đồng ý'}.`}
                    </p>
                  )
                )}
              </>
            )}
            {request && (
              <>
                <p>
                  <strong>{statusTexts[request.status]}</strong>
                </p>
                {request.windowEndsAt && (
                  <p>Thời hạn phản đối: {formatVietnamDateTime(request.windowEndsAt, 'utc')}</p>
                )}
                {request.completedAt && (
                  <p>Hoàn tất: {formatVietnamDateTime(request.completedAt, 'utc')}</p>
                )}
                {!request.authorityCurrent && (
                  <p>Quyền quản lý đã thay đổi; trạng thái hồ sơ có thể không còn hiệu lực.</p>
                )}
                {(request.triggerType != null || request.description != null) && (
                  <Link
                    className="button button-primary"
                    to={`/succession?clanId=${notice.clanId}&requestId=${request.id}`}
                  >
                    Mở hồ sơ
                  </Link>
                )}
              </>
            )}
            {!plan && !request && <p>Chức danh đứng đầu chi đã được cập nhật.</p>}
          </>
        )}
        {respond.isError && (
          <WorkspaceProblem error={respond.error} scope="phản hồi chỉ định" compact />
        )}
        {respond.isSuccess && (
          <p role="status">
            {respond.data.accept
              ? 'Đã ghi nhận đồng ý chỉ định.'
              : 'Đã ghi nhận không đồng ý chỉ định.'}
          </p>
        )}
      </PanelDialog>
      {confirmRefusal && (
        <ConfirmDialog
          open
          title={`${refusalLabel}?`}
          confirmLabel={refusalLabel}
          cancelLabel="Thôi"
          pending={respond.isPending}
          confirmDisabled={!choice || detail.isFetching || detail.isError}
          error={respond.error}
          onClose={() => setConfirmRefusal(false)}
          onConfirm={() => respond.mutate(false)}
        >
          <p>Chủ dòng họ sẽ thấy bạn từ chối và có thể chọn người khác.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
