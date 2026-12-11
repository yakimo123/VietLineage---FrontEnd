import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { NativeNotice, NativePager, useNativeCommand } from '@/features/backend-common';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import { AlbumDialog, AssetViewer, MediaTile, UploadDialog, asRefusal } from './HeritageDialogs';
import { pageParam } from './ApiHeritagePage';
import { AlbumBranchDialog, AlbumBranchLabel } from './AlbumBranchField';
import { wallDate } from './model';
import { heritageRepository as repository } from './repository';
import { useAlbum, useRefreshHeritage } from './queries';
import './heritage.css';

/** One album: its files, uploads for every member, editing for the owner and the uploader. */
export function ApiHeritageAlbumPage() {
  const { userId, clanId } = useActiveClan();
  const { albumId } = useParams();
  const id = Number(albumId);
  if (!Number.isSafeInteger(id) || id < 1)
    return (
      <div className="api-heritage-page">
        <BackLink />
        <EmptyState
          title="Không tìm thấy album"
          description="Địa chỉ album không đúng. Hãy mở album từ Thư viện di sản."
        />
      </div>
    );
  return <AlbumView key={`${userId}:${clanId}:${id}`} albumId={id} />;
}

function BackLink() {
  return (
    <Link className="api-heritage-back" to="/heritage">
      <ArrowLeft size={16} aria-hidden="true" />
      Thư viện di sản
    </Link>
  );
}

function AlbumView({ albumId }: { albumId: number }) {
  const { clanId, isOwner, userId } = useActiveClan();
  const owner = isOwner === true;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = pageParam(params.get('page'));
  const album = useAlbum(clanId, albumId, page);
  const refresh = useRefreshHeritage(clanId);
  const [dialog, setDialog] = useState<'upload' | 'edit' | 'delete' | 'branch' | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const remove = useNativeCommand();
  const setPage = (value: number) => {
    setViewing(null);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set('page', String(value));
      else next.delete('page');
      return next;
    });
  };
  const data = album.data;
  const assets = data?.assets.content ?? [];
  if (album.isPending)
    return <WorkspaceSkeleton variant="cards" rows={6} label="Đang tải album…" />;
  if (album.isError || !data)
    return (
      <div className="api-heritage-page">
        <BackLink />
        {problemKind(album.error) === 'missing' ? (
          <EmptyState
            title="Không tìm thấy album"
            description="Album này không còn trong thư viện của dòng họ, có thể đã bị xóa."
          />
        ) : (
          <WorkspaceProblem error={album.error} scope="album" retry={() => void album.refetch()} />
        )}
      </div>
    );
  const uploadButton = (
    <button type="button" className="button button-primary" onClick={() => setDialog('upload')}>
      <ImagePlus size={17} aria-hidden="true" />
      Tải ảnh lên
    </button>
  );
  return (
    <div className="api-heritage-page">
      <BackLink />
      <PageHeading
        eyebrow="ALBUM"
        title={data.name}
        description={
          data.description?.trim() ||
          'Ảnh và tư liệu của album này; mọi thành viên dòng họ đều tải thêm được.'
        }
        actions={
          <>
            {uploadButton}
            {owner && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setDialog('edit')}
              >
                <Pencil size={16} aria-hidden="true" />
                Sửa album
              </button>
            )}
            {owner && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  remove.clear();
                  setDialog('delete');
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                Xóa album
              </button>
            )}
          </>
        }
      />
      <div className="api-heritage-album-meta">
        <AlbumBranchLabel album={data} />
        {owner && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setDialog('branch')}
          >
            Đổi chi
          </button>
        )}
      </div>
      <p className="api-heritage-album-meta">
        {data.assetCount} tư liệu được xem
        {data.createdAt ? ` · Tạo ngày ${wallDate(data.createdAt)}` : ''}
      </p>
      {notice && <NativeNotice success>{notice}</NativeNotice>}
      {assets.length === 0 ? (
        <EmptyState
          title="Chưa có tư liệu hiển thị"
          description="Tư liệu hiển thị theo quyền xem hiện tại. Bạn có thể góp thêm ảnh vào album."
          action={uploadButton}
        />
      ) : (
        <ul className="api-heritage-grid" aria-label={`Tư liệu trong album ${data.name}`}>
          {assets.map((asset, index) => (
            <li key={asset.id}>
              <MediaTile asset={asset} onOpen={() => setViewing(index)} />
            </li>
          ))}
        </ul>
      )}
      {data.assets.totalPages > 1 && (
        <NativePager
          page={page}
          last={data.assets.last}
          busy={album.isPlaceholderData}
          onChange={setPage}
        />
      )}
      {dialog === 'branch' && (
        <AlbumBranchDialog
          album={data}
          clanId={clanId}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setNotice('Đã lưu chi của album.');
            void refresh();
          }}
        />
      )}
      {dialog === 'upload' && (
        <UploadDialog
          clanId={clanId}
          albumId={data.id}
          albumName={data.name}
          onClose={() => setDialog(null)}
          onUploaded={(added) => {
            setNotice(`Đã thêm ${added} ảnh vào album.`);
            if (page) setPage(0);
            void refresh();
          }}
        />
      )}
      {dialog === 'edit' && (
        <AlbumDialog
          clanId={clanId}
          album={data}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setNotice('Đã lưu album.');
            void refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Xóa album này?"
        confirmLabel={
          data.assetCount ? `Xóa album và ${data.assetCount} tư liệu được xem` : 'Xóa album'
        }
        cancelLabel="Giữ lại"
        danger
        pending={remove.pending}
        error={asRefusal(remove.error)}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          void remove.run(
            () => repository.deleteAlbum(clanId, data.id, data.assetCount > 0),
            () => {
              setDialog(null);
              void refresh();
              navigate('/heritage', { replace: true });
            },
          )
        }
      >
        {data.assetCount > 0 ? (
          <p>
            Album “{data.name}” đang có {data.assetCount} tư liệu được xem. Xóa album sẽ xóa luôn
            các tư liệu này khỏi thư viện. Tư liệu đang gắn với hồ sơ thành viên hoặc sự kiện cần
            được gỡ ra trước.
          </p>
        ) : (
          <p>
            Album “{data.name}” chưa có tư liệu bạn được xem. Nếu còn tư liệu bị hạn chế, yêu cầu
            xóa có thể bị từ chối.
          </p>
        )}
      </ConfirmDialog>
      {viewing !== null && assets[viewing] && (
        <AssetViewer
          clanId={clanId}
          album={data}
          assets={assets}
          index={viewing}
          owner={owner}
          userId={userId}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onDone={(result, message) => {
            setNotice(message);
            if (result !== 'changed') {
              setViewing(null);
              // The only file of a later page left it: show the page before.
              if (assets.length === 1 && page > 0) setPage(page - 1);
            }
            void refresh();
          }}
        />
      )}
    </div>
  );
}
