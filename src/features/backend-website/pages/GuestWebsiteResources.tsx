import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Images } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { eventDateParts, eventWeekday, vietnamWallClock } from '@/features/backend-events/model';
import {
  daysLeftLabel,
  eventTypeLabels,
  timeRangeLabel,
} from '@/features/backend-events/pages/event-facts';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';

const pad = (value: number) => String(value).padStart(2, '0');
const isMissingResource = (error: unknown) =>
  error instanceof ApiError && [404, 503].includes(error.status);

export function GuestWebsiteResources({
  slug,
  token,
  reading,
  kind,
  albumId,
  onAlbum,
  optional = false,
}: {
  slug: string;
  token?: string;
  reading: number;
  kind: 'events' | 'albums';
  albumId: number | null;
  onAlbum: (id: number | null) => void;
  optional?: boolean;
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
    if (events.isError) {
      if (isMissingResource(events.error)) {
        if (optional) return null;
        return (
          <section className="api-clan-site-block" aria-label="Sự kiện dòng họ">
            <h2 className="api-clan-site-brush">Sự kiện dòng họ</h2>
            <p className="api-clan-site-note">Chưa có sự kiện nào được chia sẻ.</p>
          </section>
        );
      }
      return (
        <WorkspaceProblem
          error={events.error}
          scope="sự kiện"
          retry={() => void events.refetch()}
        />
      );
    }
    const now = vietnamWallClock(new Date());
    return (
      <section className="api-clan-site-block" aria-label="Sự kiện dòng họ">
        <h2 className="api-clan-site-brush">Sự kiện dòng họ</h2>
        {events.data.length ? (
          <ol className="api-clan-timeline">
            {events.data.map((event) => {
              const date = eventDateParts(event.startTime);
              const left = daysLeftLabel(event, now);
              const typeLabel =
                eventTypeLabels[event.type as keyof typeof eventTypeLabels] ?? 'Sự kiện dòng họ';
              return (
                <li key={event.id}>
                  <article className="api-clan-event">
                    <small>{typeLabel}</small>
                    <h3>{event.name}</h3>
                    {event.description && <p>{event.description}</p>}
                  </article>
                  <p className="api-clan-date">
                    {date ? (
                      <>
                        <small>{eventWeekday(event.startTime)}</small>
                        <time dateTime={event.startTime ?? undefined}>
                          {pad(date.day)}/{pad(date.month)}/{date.year}
                        </time>
                        <span>{timeRangeLabel(event)}</span>
                      </>
                    ) : (
                      <span>Chưa ấn định ngày</span>
                    )}
                    {left && <em>{left}</em>}
                  </p>
                  <span className="api-clan-event-dot" aria-hidden="true" />
                </li>
              );
            })}
          </ol>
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
      <section
        className="api-clan-site-block api-clan-guest-album-detail"
        aria-label="Album dòng họ"
      >
        <div className="api-clan-guest-detail-top">
          <button
            className="button button-secondary api-clan-guest-back"
            type="button"
            onClick={() => onAlbum(null)}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Tất cả album
          </button>
        </div>
        <h2 className="api-clan-site-brush">{first.name}</h2>
        {first.description && <p className="api-clan-site-note">{first.description}</p>}
        {images.length ? (
          <div className="api-clan-site-posts api-clan-guest-gallery">
            {images.map((image) => (
              <figure className="api-clan-site-post api-clan-guest-photo-card" key={image.id}>
                <img src={image.url!} alt={image.caption || first.name} loading="lazy" />
                {image.caption && <figcaption>{image.caption}</figcaption>}
              </figure>
            ))}
          </div>
        ) : (
          <p className="api-clan-site-note">Album chưa có ảnh có thể chia sẻ.</p>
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
  if (albums.isError) {
    if (isMissingResource(albums.error)) {
      if (optional) return null;
      return (
        <section className="api-clan-site-block" aria-label="Album dòng họ">
          <h2 className="api-clan-site-brush">Album dòng họ</h2>
          <p className="api-clan-site-note">Chưa có album nào được chia sẻ.</p>
        </section>
      );
    }
    return (
      <WorkspaceProblem error={albums.error} scope="album" retry={() => void albums.refetch()} />
    );
  }
  return (
    <section className="api-clan-site-block" aria-label="Album dòng họ">
      <h2 className="api-clan-site-brush">Album dòng họ</h2>
      {albums.data.length ? (
        <div className="api-clan-album-list">
          {albums.data.map((album) => (
            <button
              className="api-clan-portal-card api-clan-album-card"
              type="button"
              key={album.id}
              onClick={() => onAlbum(album.id)}
            >
              <span className="api-clan-portal-icon" aria-hidden="true">
                <Images size={20} />
              </span>
              <div className="api-clan-album-card-body">
                <small>Album ảnh</small>
                <h3>{album.name}</h3>
                {album.description && <p>{album.description}</p>}
              </div>
              <span className="api-clan-album-action">
                Xem album
                <ArrowRight size={15} aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="api-clan-site-note">Chưa có album nào được chia sẻ.</p>
      )}
    </section>
  );
}
