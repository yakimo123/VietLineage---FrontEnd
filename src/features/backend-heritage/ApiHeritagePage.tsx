import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FolderPlus, Images, Search, Sparkles } from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { NativePager } from '@/features/backend-common';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { AlbumBranchField, AlbumBranchLabel } from './AlbumBranchField';
import { AlbumDialog } from './HeritageDialogs';
import { wallDate, webAddress, type MediaAlbum } from './model';
import { useAlbum, useAlbums, useRefreshHeritage } from './queries';
import './heritage.css';

export function pageParam(value: string | null) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && page <= 10000 ? page : 0;
}

/** Thư viện di sản: the clan's albums. Every member reads them; the owner creates albums. */
export function ApiHeritagePage() {
  const { userId, clanId } = useActiveClan();
  return <Library key={`${userId}:${clanId}`} />;
}

function Library() {
  const { clan, clanId, isOwner } = useActiveClan();
  const owner = isOwner === true;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = pageParam(params.get('page'));
  const keyword = (params.get('q') ?? '').slice(0, 100);
  const [draft, setDraft] = useState(keyword);
  const [creating, setCreating] = useState(false);
  const searchId = useId();
  const rawBranch = params.get('branchId');
  const branchId =
    rawBranch && Number.isSafeInteger(Number(rawBranch)) && Number(rawBranch) > 0
      ? Number(rawBranch)
      : undefined;
  const unassigned = !branchId && params.get('unassigned') === 'true';
  const albums = useAlbums(clanId, page, keyword, branchId, unassigned);
  const filter = branchId ? String(branchId) : unassigned ? '' : 'all';
  const refresh = useRefreshHeritage(clanId);
  // Typing settles for a moment before the server is asked again.
  useEffect(() => {
    const value = draft.trim();
    if (value === keyword) return;
    const timer = window.setTimeout(
      () =>
        setParams(
          (previous) => {
            const next = new URLSearchParams(previous);
            if (value) next.set('q', value);
            else next.delete('q');
            next.delete('page');
            return next;
          },
          { replace: true },
        ),
      350,
    );
    return () => window.clearTimeout(timer);
  }, [draft, keyword, setParams]);
  const setPage = (value: number) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set('page', String(value));
      else next.delete('page');
      return next;
    });
  const list = albums.data?.content ?? [];
  return (
    <div className="api-heritage-page">
      <PageHeading
        eyebrow="THƯ VIỆN DI SẢN"
        title="Thư viện di sản"
        description={`Ảnh và tư liệu của ${clan.name}, xếp theo album để cả dòng họ cùng xem và góp thêm.`}
        actions={
          owner ? (
            <>
              <Link className="button button-secondary" to="/restoration">
                <Sparkles size={17} aria-hidden="true" />
                Phục hồi ảnh AI
              </Link>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setCreating(true)}
              >
                <FolderPlus size={17} aria-hidden="true" />
                Tạo album
              </button>
            </>
          ) : undefined
        }
      />
      <div className="api-heritage-toolbar">
        <label className="api-heritage-search" htmlFor={searchId}>
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Tìm album theo tên</span>
          <input
            id={searchId}
            className="input"
            type="search"
            value={draft}
            maxLength={100}
            placeholder="Tìm album theo tên…"
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        {albums.data && (
          <p className="api-heritage-count" aria-live="polite">
            {albums.data.totalElements} album
          </p>
        )}
      </div>
      <details className="api-heritage-branch-filter" open={filter !== 'all' || undefined}>
        <summary>Phân loại theo chi{filter !== 'all' ? ' · Đang lọc' : ''}</summary>
        <AlbumBranchField
          filtering
          value={filter}
          initialTreeId={Number(params.get('branchTreeId')) || undefined}
          onChange={(value, treeId) =>
            setParams((previous) => {
              const next = new URLSearchParams(previous);
              next.delete('page');
              next.delete('branchId');
              next.delete('unassigned');
              next.delete('branchTreeId');
              if (value === '') next.set('unassigned', 'true');
              else if (value !== 'all') next.set('branchId', value);
              if (treeId) next.set('branchTreeId', String(treeId));
              return next;
            })
          }
        />
        <p>Chỉ gồm album của chi được chọn, không tự gồm chi con.</p>
      </details>
      {albums.isPending ? (
        <WorkspaceSkeleton variant="cards" rows={6} label="Đang tải album…" />
      ) : albums.isError ? (
        <WorkspaceProblem
          error={albums.error}
          scope="thư viện di sản"
          retry={() => void albums.refetch()}
        />
      ) : list.length === 0 ? (
        keyword ? (
          <EmptyState
            title="Không có album nào khớp"
            description={`Không tìm thấy album có tên chứa “${keyword}”.`}
            action={
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setDraft('')}
              >
                Xóa tìm kiếm
              </button>
            }
          />
        ) : (
          <EmptyState
            title={filter !== 'all' ? 'Chưa có album trong nhóm này' : 'Thư viện chưa có album nào'}
            icon={<FolderPlus size={32} aria-hidden="true" />}
            description={
              owner
                ? 'Tạo album đầu tiên, ví dụ “Giỗ tổ năm 2026”, rồi mời mọi người cùng góp ảnh.'
                : 'Khi chủ dòng họ tạo album, bạn có thể xem và góp thêm ảnh vào đây.'
            }
            action={
              owner ? (
                // V6-10: the heading already holds the one strong "Tạo album" of this screen.
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setCreating(true)}
                >
                  <FolderPlus size={17} aria-hidden="true" />
                  Tạo album
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <ul
            className="api-heritage-albums"
            aria-label="Album của dòng họ"
            aria-busy={albums.isPlaceholderData}
          >
            {list.map((album) => (
              <li key={album.id}>
                <AlbumCard clanId={clanId} album={album} />
              </li>
            ))}
          </ul>
          {albums.data.totalPages > 1 && (
            <NativePager
              page={page}
              last={albums.data.last}
              busy={albums.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      {creating && (
        <AlbumDialog
          clanId={clanId}
          onClose={() => setCreating(false)}
          onSaved={(album) => {
            setCreating(false);
            void refresh();
            navigate(`/heritage/albums/${album.id}`);
          }}
        />
      )}
    </div>
  );
}

function AlbumCard({ clanId, album }: { clanId: number; album: MediaAlbum }) {
  const [broken, setBroken] = useState(false);
  const explicit = webAddress(album.coverViewUrl ?? album.coverUrl);
  const fallbackQuery = useAlbum(clanId, album.id, 0, !explicit && album.assetCount > 0);
  const firstImage =
    !fallbackQuery.isError &&
    fallbackQuery.data?.assets.content.find((asset) => asset.mediaType === 'IMAGE');
  const cover = broken
    ? null
    : (explicit ??
      webAddress((firstImage || undefined)?.viewUrl ?? (firstImage || undefined)?.fileUrl));
  return (
    <Link className="api-heritage-album" to={`/heritage/albums/${album.id}`}>
      <span className="api-heritage-album-cover">
        {cover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
          />
        ) : (
          <Images size={34} aria-hidden="true" />
        )}
      </span>
      <span className="api-heritage-album-text">
        <strong>{album.name}</strong>
        <AlbumBranchLabel album={album} />
        {album.description && (
          <span className="api-heritage-album-description">{album.description}</span>
        )}
        <small>
          {album.assetCount} tư liệu
          {album.createdAt ? ` · Tạo ngày ${wallDate(album.createdAt)}` : ''}
        </small>
      </span>
    </Link>
  );
}
