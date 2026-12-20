import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react';
import { NativePager } from '@/features/backend-common';
import { useAlbums, useRefreshHeritage } from '@/features/backend-heritage/queries';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import type { RestorationRequest } from './model';
import { useRefreshRestoration } from './queries';
import { restorationRepository } from './repository';

export function RestorationAlbumAction({
  clanId,
  request,
}: {
  clanId: number;
  request: RestorationRequest;
}) {
  const [open, setOpen] = useState(false);
  const [savedAlbum, setSavedAlbum] = useState<number | null>(null);
  const albumId = request.savedAlbumId ?? savedAlbum;
  return (
    <div className="api-restoration-album-action">
      {albumId ? (
        <p role="status">
          Đã lưu bản phục hồi. <Link to={`/heritage/albums/${albumId}`}>Mở album</Link>
        </p>
      ) : (
        <button type="button" className="button button-primary" onClick={() => setOpen(true)}>
          <ImagePlus size={16} aria-hidden="true" /> Lưu vào album
        </button>
      )}
      {open && (
        <AlbumPicker
          clanId={clanId}
          requestId={request.requestId}
          onClose={() => setOpen(false)}
          onSaved={(id) => {
            setSavedAlbum(id);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function AlbumPicker({
  clanId,
  requestId,
  onClose,
  onSaved,
}: {
  clanId: number;
  requestId: number;
  onClose: () => void;
  onSaved: (albumId: number) => void;
}) {
  const [page, setPage] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<{ id: number; name: string } | null>(null);
  const albums = useAlbums(clanId, page, keyword);
  const refreshHeritage = useRefreshHeritage(clanId);
  const refreshRestoration = useRefreshRestoration(clanId);
  const save = useMutation({
    mutationFn: (albumId: number) => restorationRepository.saveToAlbum(clanId, requestId, albumId),
    onSuccess: (result) => {
      void refreshHeritage();
      void refreshRestoration();
      onSaved(result.savedAlbumId!);
    },
  });
  return (
    <PanelDialog title="Lưu bản phục hồi vào album" busy={save.isPending} onClose={onClose}>
      <form
        className="api-restoration-album-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (selected && !save.isPending && !albums.isPending && !albums.isError)
            save.mutate(selected.id);
        }}
      >
        <p>
          Nếu album được mở cho khách, bản phục hồi có thể xuất hiện ngay trên trang dòng họ mà
          không qua duyệt. Ảnh gốc vẫn riêng tư. Lưu vào album không dùng thêm lượt AI.
        </p>
        <label>
          Tìm album
          <input
            type="search"
            value={keyword}
            maxLength={100}
            disabled={save.isPending}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(0);
              setSelected(null);
            }}
          />
        </label>
        {albums.isPending ? (
          <p role="status">Đang tải album…</p>
        ) : albums.isError ? (
          <WorkspaceProblem
            error={albums.error}
            compact
            scope="album"
            retry={() => void albums.refetch()}
          />
        ) : !albums.data.content.length ? (
          <p>
            {keyword ? 'Không tìm thấy album phù hợp.' : 'Dòng họ chưa có album.'}{' '}
            <Link to="/heritage">Đến thư viện album</Link>
          </p>
        ) : (
          <>
            <fieldset disabled={save.isPending} className="api-restoration-album-choices">
              <legend>Chọn album đích</legend>
              {albums.data.content.map((album) => (
                <label key={album.id}>
                  <input
                    type="radio"
                    name="restoration-album"
                    value={album.id}
                    checked={selected?.id === album.id}
                    onChange={() => setSelected(album)}
                  />
                  <span>
                    {album.name} <small>({album.assetCount} tư liệu)</small>
                  </span>
                </label>
              ))}
            </fieldset>
            {albums.data.totalPages > 1 && (
              <NativePager
                page={page}
                last={albums.data.last}
                busy={save.isPending}
                onChange={(next) => {
                  setPage(next);
                  setSelected(null);
                }}
              />
            )}
          </>
        )}
        {save.isError && <WorkspaceProblem error={save.error} compact scope="lưu ảnh vào album" />}
        <div className="inline-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={!selected || save.isPending || albums.isPending || albums.isError}
          >
            {save.isPending ? 'Đang lưu…' : 'Lưu bản phục hồi'}
          </button>
        </div>
      </form>
    </PanelDialog>
  );
}
