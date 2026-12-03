import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';

type GuestAlbumImage = { id: number; caption?: string | null; url?: string | null };

/** One album picture at full size, with the pictures either side of it in the loaded pages. */
function GuestAlbumViewer({
  albumName,
  images,
  index,
  onIndex,
  onClose,
}: {
  albumName: string;
  images: GuestAlbumImage[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const photo = images[index]!;
  return (
    <PanelDialog
      eyebrow={`ALBUM · ${albumName}`}
      title={photo.caption?.trim() || `Ảnh ${index + 1} trong album`}
      wide
      onClose={onClose}
    >
      <div className="api-guest-album-viewer">
        <img
          className="api-guest-album-image"
          src={photo.url!}
          alt={photo.caption?.trim() || albumName}
        />
        {images.length > 1 && (
          <div className="api-guest-album-nav">
            <button
              type="button"
              className="button button-secondary"
              aria-label="Ảnh trước"
              disabled={index === 0}
              onClick={() => onIndex(index - 1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Ảnh trước
            </button>
            <span>
              {index + 1} / {images.length}
            </span>
            <button
              type="button"
              className="button button-secondary"
              aria-label="Ảnh sau"
              disabled={index === images.length - 1}
              onClick={() => onIndex(index + 1)}
            >
              Ảnh sau
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {photo.caption?.trim() && <p className="api-guest-album-caption">{photo.caption}</p>}
      </div>
    </PanelDialog>
  );
}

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
  const [viewing, setViewing] = useState<number | null>(null);
  // A different album (or the album list) never keeps a picture from the previous one open.
  useEffect(() => {
    setViewing(null);
  }, [albumId]);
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
      <>
        <section className="api-clan-site-block" aria-label="Album dòng họ">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => {
              setViewing(null);
              onAlbum(null);
            }}
          >
            ← Tất cả album
          </button>
          <h2 className="api-clan-site-brush">{first.name}</h2>
          {first.description && <p>{first.description}</p>}
          {images.length ? (
            <div className="api-clan-site-posts api-clan-site-album-grid">
              {images.map((image, index) => (
                <button
                  className="api-clan-site-photo"
                  type="button"
                  key={image.id}
                  aria-label={`Xem ảnh ${index + 1}${image.caption ? `: ${image.caption}` : ''}`}
                  onClick={() => setViewing(index)}
                >
                  <img src={image.url!} alt={image.caption || first.name} loading="lazy" />
                  {image.caption && (
                    <span className="api-clan-site-photo-caption">{image.caption}</span>
                  )}
                </button>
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
        {viewing !== null && images[viewing] && (
          <GuestAlbumViewer
            albumName={first.name}
            images={images}
            index={viewing}
            onIndex={setViewing}
            onClose={() => setViewing(null)}
          />
        )}
      </>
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
