import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';

export function GuestWebsiteResources({
  slug,
  token,
  reading,
  kind,
  albumId,
  onAlbum,
}: {
  slug: string;
  token?: string;
  reading: number;
  kind: 'events' | 'albums';
  albumId: number | null;
  onAlbum: (id: number | null) => void;
}) {
  const events = useQuery({
    queryKey: ['guest-events', slug, reading],
    queryFn: ({ signal }) => repository.publicEvents(slug, token, signal),
    enabled: kind === 'events',
    retry: false,
  });
  const albums = useQuery({
    queryKey: ['guest-albums', slug, reading],
    queryFn: ({ signal }) => repository.publicAlbums(slug, token, signal),
    enabled: kind === 'albums',
    retry: false,
  });
  const detail = useInfiniteQuery({
    queryKey: ['guest-album', slug, albumId, reading],
    queryFn: ({ pageParam, signal }) =>
      repository.publicAlbum(slug, albumId!, pageParam, token, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.images.last ? undefined : pages.length),
    enabled: kind === 'albums' && albumId !== null,
    retry: false,
  });
  if (kind === 'events') {
    if (events.isPending) return <WorkspaceSkeleton rows={2} label="Đang tải sự kiện…" />;
    if (events.isError)
      return (
        <WorkspaceProblem
          error={events.error}
          scope="sự kiện"
          retry={() => void events.refetch()}
        />
      );
    return (
      <section className="api-clan-site-block" aria-label="Sự kiện dòng họ">
        <h2 className="api-clan-site-brush">Sự kiện dòng họ</h2>
        {events.data.length ? (
          <div className="api-clan-site-posts">
            {events.data.map((event) => (
              <article className="api-clan-site-post" key={event.id}>
                <small>{formatServerDateTime(event.startTime) ?? 'Chưa có thời gian'}</small>
                <h3>{event.name}</h3>
                {event.description && <p>{event.description}</p>}
              </article>
            ))}
          </div>
        ) : (
          <p className="api-clan-site-note">Chưa có sự kiện nào được chia sẻ.</p>
        )}
      </section>
    );
  }
  if (albumId !== null) {
    if (detail.isPending) return <WorkspaceSkeleton rows={2} label="Đang tải album…" />;
    if (detail.isError)
      return (
        <WorkspaceProblem error={detail.error} scope="album" retry={() => void detail.refetch()} />
      );
    const first = detail.data.pages[0];
    const images = detail.data.pages
      .flatMap((page) => page.images.content)
      .filter((image) => image.url);
    return (
      <section className="api-clan-site-block" aria-label="Album dòng họ">
        <button className="button button-secondary" type="button" onClick={() => onAlbum(null)}>
          ← Tất cả album
        </button>
        <h2 className="api-clan-site-brush">{first.name}</h2>
        {first.description && <p>{first.description}</p>}
        {images.length ? (
          <div className="api-clan-site-posts">
            {images.map((image) => (
              <figure className="api-clan-site-post" key={image.id}>
                <img src={image.url!} alt={image.caption || first.name} loading="lazy" />
                {image.caption && <figcaption>{image.caption}</figcaption>}
              </figure>
            ))}
          </div>
        ) : (
          <p>Album chưa có ảnh có thể chia sẻ.</p>
        )}
        {detail.hasNextPage && (
          <button
            className="button button-secondary"
            type="button"
            disabled={detail.isFetchingNextPage}
            onClick={() => void detail.fetchNextPage()}
          >
            {detail.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm ảnh'}
          </button>
        )}
      </section>
    );
  }
  if (albums.isPending) return <WorkspaceSkeleton rows={2} label="Đang tải album…" />;
  if (albums.isError)
    return (
      <WorkspaceProblem error={albums.error} scope="album" retry={() => void albums.refetch()} />
    );
  return (
    <section className="api-clan-site-block" aria-label="Album dòng họ">
      <h2 className="api-clan-site-brush">Album dòng họ</h2>
      {albums.data.length ? (
        <div className="api-clan-site-posts">
          {albums.data.map((album) => (
            <button
              className="api-clan-site-post"
              type="button"
              key={album.id}
              onClick={() => onAlbum(album.id)}
            >
              <h3>{album.name}</h3>
              {album.description && <p>{album.description}</p>}
            </button>
          ))}
        </div>
      ) : (
        <p className="api-clan-site-note">Chưa có album nào được chia sẻ.</p>
      )}
    </section>
  );
}
