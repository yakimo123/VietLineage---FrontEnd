import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { memberProfileQuery } from '@/features/backend-members/member-query';
import { parentKindTexts, partnershipTexts } from '@/features/backend-members/labels';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { ApiError } from '@/shared/api/client';
import { CrossTreeRelationship } from './CrossTreeRelationship';
import type { NativeMember, NativeRelationship } from './model';
import { genealogyRepository } from './repository';
import { RelationshipWarnings } from './RelationshipReview';

export function CrossTreeLinks({
  member,
  treeId,
  tree,
}: {
  member: NativeMember;
  treeId: number;
  /** The drawn tree, once read. The clan's list holds every tie, so its people are left out. */
  tree: { isPending: boolean; facts?: { byId: ReadonlyMap<number, unknown> } };
}) {
  const { clanId, userId, trees, isOwner } = useActiveClan();
  const client = useQueryClient();
  const key = ['api', userId, 'clan-relationships', clanId] as const;
  const links = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => genealogyRepository.listClanRelationships(clanId, signal),
    staleTime: 30_000,
    retry: false,
  });
  const relatedId = (item: NativeRelationship) =>
    item.fromMemberId === member.id ? item.toMemberId : item.fromMemberId;
  const related = (tree.isPending ? [] : (links.data ?? [])).filter(
    (item) =>
      item.status === 'ACCEPTED' &&
      (item.fromMemberId === member.id || item.toMemberId === member.id) &&
      !tree.facts?.byId.has(relatedId(item)),
  );
  const ids = [...new Set(related.map(relatedId))];
  const profiles = useQueries({
    queries: ids.map((id) => ({
      ...memberProfileQuery(userId, id),
      staleTime: 30_000,
      retry: false,
    })),
  });
  const profileById = new Map(ids.map((id, index) => [id, profiles[index]]));
  const [remove, setRemove] = useState<NativeRelationship | null>(null);
  const update = useMutation({
    mutationFn: ({
      item,
      changes,
    }: {
      item: NativeRelationship;
      changes: Parameters<typeof genealogyRepository.patchClanRelationship>[2];
    }) => genealogyRepository.patchClanRelationship(clanId, item, changes),
    onSuccess: (updated) => {
      client.setQueryData<NativeRelationship[]>(key, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      setRemove(null);
      void client.invalidateQueries({ queryKey: ['api', userId] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409)
        void client.invalidateQueries({ queryKey: key });
    },
  });
  const visible = related.filter((item) => {
    const id = relatedId(item);
    const profile = profileById.get(id);
    return profile?.data && profile.data.id === id
      ? profile.data.familyTreeId !== treeId
      : item.familyTreeId !== treeId || profile?.isError;
  });
  const canAdd = isOwner === true && !member.archived && trees.some((item) => item.id !== treeId);
  const loading =
    links.isPending || tree.isPending || profiles.some((profile) => profile.isPending);
  if (!loading && !links.isError && !visible.length && !canAdd) return null;

  return (
    <section
      id="cross-tree-links"
      className="card member-section"
      aria-labelledby="cross-tree-links-title"
    >
      <h2 id="cross-tree-links-title">Liên kết với cây khác</h2>
      {canAdd && (
        <CrossTreeRelationship
          userId={userId}
          clanId={clanId}
          treeId={treeId}
          treeName={trees.find((item) => item.id === treeId)?.name ?? 'Cây gia phả'}
          trees={trees}
          person={member}
        />
      )}
      {loading ? (
        <WorkspaceSkeleton rows={2} label="Đang tải liên kết…" />
      ) : links.isError ? (
        <WorkspaceProblem
          error={links.error}
          scope="liên kết giữa các cây"
          retry={() => void links.refetch()}
        />
      ) : visible.length ? (
        <ul>
          {visible.map((item) => {
            const id = relatedId(item);
            const profile = profileById.get(id);
            const other = !profile?.isError && profile?.data?.id === id ? profile.data : undefined;
            const otherTree = trees.find((entry) => entry.id === other?.familyTreeId);
            const partnership =
              item.relationshipType === 'SPOUSE' || item.relationshipType === 'PARTNER';
            const role =
              member.id === item.fromMemberId
                ? 'Con'
                : item.parentRole === 'FATHER'
                  ? 'Cha'
                  : item.parentRole === 'MOTHER'
                    ? 'Mẹ'
                    : 'Cha/mẹ';
            return (
              <li key={item.id}>
                {other && otherTree ? (
                  <>
                    <Link to={`/members/${id}`}>{other.fullName}</Link> · {otherTree.name}
                  </>
                ) : (
                  <span>Người ở cây bạn không có quyền xem</span>
                )}
                <p>
                  {partnership
                    ? `${item.relationshipType === 'PARTNER' ? 'Bạn đời' : 'Vợ/chồng'} · ${partnershipTexts[item.partnershipState ?? 'UNKNOWN']}`
                    : item.relationshipType === 'PARENT_CHILD'
                      ? `${role}${item.parentageKind ? ` ${parentKindTexts[item.parentageKind]}` : ''}`
                      : 'Quan hệ gia đình'}
                </p>
                <RelationshipWarnings relationship={item} />
                {isOwner === true && !member.archived && (
                  <div className="inline-actions">
                    {partnership && (
                      <label>
                        Tình trạng hôn nhân
                        <select
                          className="select"
                          value={item.partnershipState ?? 'UNKNOWN'}
                          disabled={update.isPending || links.isFetching}
                          onChange={(event) =>
                            update.mutate({
                              item,
                              changes: {
                                partnershipState: event.target
                                  .value as NativeRelationship['partnershipState'],
                              },
                            })
                          }
                        >
                          {Object.entries(partnershipTexts).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={update.isPending || links.isFetching}
                      onClick={() => {
                        update.reset();
                        setRemove(item);
                      }}
                    >
                      Gỡ liên kết
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">Chưa ghi nhận liên kết với cây khác.</p>
      )}
      {update.isError && !remove && (
        <WorkspaceProblem error={update.error} scope="cập nhật liên kết" />
      )}
      {remove && (
        <ConfirmDialog
          open
          title="Gỡ liên kết giữa hai cây?"
          confirmLabel="Gỡ liên kết"
          danger
          pending={update.isPending}
          error={update.error}
          confirmDisabled={
            links.isFetching ||
            !visible.some((item) => item.id === remove.id && item.version === remove.version)
          }
          onConfirm={() => update.mutate({ item: remove, changes: { status: 'REJECTED' } })}
          onClose={() => {
            update.reset();
            setRemove(null);
          }}
        >
          <p>Quan hệ này sẽ được gỡ khỏi hồ sơ của cả hai người.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
