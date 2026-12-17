import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Images } from 'lucide-react';
import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { serverId } from '@/features/backend-clan/model';
import { pageSchema } from '@/features/backend-workspace/model';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';

const album = z.object({
  id: serverId,
  clanId: serverId,
  name: z.string(),
  description: z.string().nullish(),
});

export function WebsiteAlbums({ selectedIds }: { selectedIds: number[] }) {
  const { clanId, userId } = useActiveClan();
  const albums = useQuery({
    queryKey: ['api', userId, 'website-albums', clanId],
    queryFn: ({ signal }) =>
      apiDataRequest(`/clans/${clanId}/media-albums?page=0&size=100`, pageSchema(album), {
        signal,
      }),
    retry: false,
  });
  const byId = new Map(
    albums.data?.content.filter((item) => item.clanId === clanId).map((item) => [item.id, item]),
  );
  const visible = selectedIds.map((id) => byId.get(id)).filter((item) => item !== undefined);
  return (
    <section className="api-clan-site-block" aria-label="Album dòng họ">
      <h2 className="api-clan-site-brush">Album dòng họ</h2>
      {albums.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải album…" />
      ) : albums.isError ? (
        <WorkspaceProblem
          error={albums.error}
          scope="album dòng họ"
          retry={() => void albums.refetch()}
          compact
        />
      ) : visible.length ? (
        <div className="api-clan-album-list">
          {visible.map((item) => (
            <Link
              className="api-clan-portal-card api-clan-album-card"
              key={item.id}
              to={`/heritage/albums/${item.id}`}
            >
              <span className="api-clan-portal-icon" aria-hidden="true">
                <Images size={20} />
              </span>
              <div className="api-clan-album-card-body">
                <small>Album ảnh</small>
                <h3>{item.name}</h3>
                {item.description && <p>{item.description}</p>}
              </div>
              <span className="api-clan-album-action">
                Xem album
                <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="api-clan-site-note">Chưa có album nào trên trang.</p>
      )}
    </section>
  );
}
