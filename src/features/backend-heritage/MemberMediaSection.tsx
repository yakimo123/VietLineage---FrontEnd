import { useState } from 'react';
import { Link } from 'react-router-dom';
import { NativeNotice, NativePager, useNativeCommand } from '@/features/backend-common';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { MediaTile, asRefusal } from './HeritageDialogs';
import type { MediaAsset } from './model';
import { heritageRepository as repository } from './repository';
import { useMemberMedia, useRefreshHeritage } from './queries';
import './heritage.css';

/** Files of the clan library linked to one person, shown on their profile. */
export function MemberMediaSection({
  memberId,
  memberName,
}: {
  memberId: number;
  memberName: string;
}) {
  const { clanId, isOwner } = useActiveClan();
  const owner = isOwner === true;
  const [page, setPage] = useState(0);
  const media = useMemberMedia(clanId, memberId, page);
  const refresh = useRefreshHeritage(clanId);
  const [detaching, setDetaching] = useState<MediaAsset | null>(null);
  const [notice, setNotice] = useState('');
  const command = useNativeCommand();
  const list = media.data?.content ?? [];
  return (
    <div className="api-heritage-member">
      <h3>Tư liệu trong Thư viện di sản</h3>
      {notice && <NativeNotice success>{notice}</NativeNotice>}
      {media.isPending ? (
        <WorkspaceSkeleton variant="cards" rows={3} label="Đang tải tư liệu…" />
      ) : media.isError ? (
        <WorkspaceProblem
          error={media.error}
          scope="tư liệu của hồ sơ này"
          compact
          retry={() => void media.refetch()}
        />
      ) : list.length === 0 ? (
        <p className="muted">
          Chưa có ảnh hay tư liệu nào gắn với hồ sơ {memberName}.{' '}
          {owner
            ? 'Mở một ảnh trong Thư viện di sản rồi chọn “Gắn vào hồ sơ”.'
            : 'Chủ dòng họ có thể gắn ảnh từ Thư viện di sản vào hồ sơ này.'}{' '}
          <Link className="text-link" to="/heritage">
            Mở Thư viện di sản
          </Link>
        </p>
      ) : (
        <>
          <ul className="api-heritage-grid" aria-label={`Tư liệu gắn với ${memberName}`}>
            {list.map((asset) => (
              <li key={asset.id}>
                <MediaTile asset={asset}>
                  <span className="api-heritage-tile-links">
                    {asset.albumId ? (
                      <Link className="text-link" to={`/heritage/albums/${asset.albumId}`}>
                        {asset.albumName ? `Album “${asset.albumName}”` : 'Xem album'}
                      </Link>
                    ) : null}
                    {owner && (
                      <button
                        type="button"
                        className="text-link api-heritage-text-button"
                        onClick={() => {
                          command.clear();
                          setDetaching(asset);
                        }}
                      >
                        Gỡ khỏi hồ sơ
                      </button>
                    )}
                  </span>
                </MediaTile>
              </li>
            ))}
          </ul>
          {media.data.totalPages > 1 && (
            <NativePager
              page={page}
              last={media.data.last}
              busy={media.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={detaching !== null}
        title="Gỡ tư liệu khỏi hồ sơ?"
        confirmLabel="Gỡ khỏi hồ sơ"
        cancelLabel="Giữ lại"
        pending={command.pending}
        error={asRefusal(command.error)}
        onClose={() => setDetaching(null)}
        onConfirm={() => {
          if (!detaching) return;
          const asset = detaching;
          void command.run(
            () => repository.detachFromMember(clanId, asset.id, memberId),
            () => {
              setDetaching(null);
              setNotice('Đã gỡ tư liệu khỏi hồ sơ. Tư liệu vẫn nằm trong album.');
              if (list.length === 1 && page > 0) setPage(page - 1);
              void refresh();
            },
          );
        }}
      >
        <p>Tư liệu chỉ được gỡ khỏi hồ sơ {memberName}; ảnh vẫn còn trong album của dòng họ.</p>
      </ConfirmDialog>
    </div>
  );
}
