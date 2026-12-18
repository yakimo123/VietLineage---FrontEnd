import { Link } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
import { EmptyState } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import {
  useClanBranches,
  useCurrentCouncil,
  useSuccessionAccountDirectory,
  useSuccessionRequestDetail,
} from './queries';
import { SuccessionRequestDetailPanel } from './SuccessionRequestDetailPanel';

export function SuccessionCasePage({ requestId }: { requestId: number }) {
  const { clan, clanId, trees, userId, isOwner, canManageEvents, refresh } = useActiveClan();
  const detail = useSuccessionRequestDetail(clanId, requestId, true);
  const council = useCurrentCouncil(clanId);
  const request = detail.isFetchedAfterMount ? detail.data : undefined;
  const canReadDetails = Boolean(
    request && (request.triggerType != null || request.description != null),
  );
  const directory = useSuccessionAccountDirectory(
    clanId,
    canReadDetails && canManageEvents === true,
    council.members,
  );
  const branches = useClanBranches(request?.branchId ? trees : []);

  return (
    <div className="api-succession-page">
      <header className="api-succession-header">
        <div>
          <h1>Hồ sơ chuyển giao quyền</h1>
          <p>{clan.name}</p>
        </div>
        <Link className="button button-secondary" to="/notifications">
          Về Thông báo
        </Link>
      </header>
      {detail.error instanceof ApiError && detail.error.status === 404 ? (
        <EmptyState
          title="Không tìm thấy hồ sơ này"
          description="Hãy mở lại thông báo để kiểm tra hồ sơ chuyển giao."
        />
      ) : (
        <SuccessionRequestDetailPanel
          clanId={clanId}
          userId={userId}
          me={directory.me}
          isOwner={isOwner === true}
          isCouncilMember={canReadDetails && council.isCouncilMember}
          request={request}
          isPending={!detail.isFetchedAfterMount && !detail.error}
          error={detail.error}
          onRetry={() => void detail.refetch()}
          branchOf={(id) => (id ? branches.byId.get(id) : undefined)}
          labelOf={directory.labelOf}
          onClanOwnershipChanged={refresh}
        />
      )}
    </div>
  );
}
