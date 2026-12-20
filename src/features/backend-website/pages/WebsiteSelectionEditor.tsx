import { useMemberTotal } from '@/features/backend-genealogy/queries';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import { serverId } from '@/features/backend-clan/model';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository } from '../repository';

function LivingNotice({ treeId, name }: { treeId: number; name: string }) {
  const alive = useMemberTotal(treeId, { lifeStatus: 'ALIVE' });
  const young = useMemberTotal(treeId, {
    lifeStatus: 'ALIVE',
    birthYearFrom: new Date().getFullYear() - 17,
  });
  return (
    <p role="status">
      <strong>{name}</strong> ·{' '}
      {alive.isPending || young.isPending ? (
        'Đang kiểm tra hồ sơ…'
      ) : alive.data == null || young.data == null ? (
        'Chưa đếm được hồ sơ. Hãy kiểm tra quyền riêng tư trên cây trước khi chia sẻ.'
      ) : (
        <>
          Cây có {alive.data} hồ sơ đang sống, trong đó {young.data} người dưới 18 tuổi tính theo
          năm sinh. Số liệu toàn cây, gồm cả hồ sơ riêng tư. Người thiếu năm sinh không được tính
          vào nhóm tuổi.
        </>
      )}
    </p>
  );
}

const album = z.object({ id: serverId, clanId: serverId, name: z.string() });
type Kind = 'treeIds' | 'eventIds' | 'albumIds';
type Choice = {
  treeIds: number[];
  eventIds: number[];
  albumIds: number[];
  guestEventIds: number[];
  guestAlbumIds: number[];
  guestTreeIds: number[];
};
const empty: Choice = {
  treeIds: [],
  eventIds: [],
  albumIds: [],
  guestEventIds: [],
  guestAlbumIds: [],
  guestTreeIds: [],
};
/** Guests read the shared items in the order they are sent, so they get the owner's order too. */
const inOrder = (ids: number[], shared: number[]) => ids.filter((id) => shared.includes(id));

export function WebsiteSelectionEditor({ version }: { version: number }) {
  const { clanId, userId, trees } = useActiveClan();
  const client = useQueryClient();
  const selectionKey = ['api', userId, 'website-selection', clanId] as const;
  const currentSelectionKey = [...selectionKey, version];
  const selected = useQuery({
    queryKey: currentSelectionKey,
    queryFn: ({ signal }) => backendWebsiteRepository.selection(clanId, signal),
    retry: false,
  });
  const events = useQuery({
    queryKey: ['api', userId, 'website-selection-events', clanId],
    queryFn: ({ signal }) =>
      backendEventsRepository.list(clanId, 0, { status: 'PUBLISHED', size: 100 }, signal),
    retry: false,
  });
  const albums = useQuery({
    queryKey: ['api', userId, 'website-selection-albums', clanId],
    queryFn: ({ signal }) =>
      apiDataRequest(`/clans/${clanId}/media-albums?page=0&size=100`, pageSchema(album), {
        signal,
      }),
    retry: false,
  });
  const [draft, setDraft] = useState<Choice>(empty);
  const [consent, setConsent] = useState('');
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!selected.data || changed) return;
    setDraft({
      treeIds: selected.data.treeIds,
      eventIds: selected.data.eventIds,
      albumIds: selected.data.albumIds,
      guestEventIds: selected.data.guestEventIds,
      guestAlbumIds: selected.data.guestAlbumIds,
      guestTreeIds: selected.data.guestTreeIds,
    });
  }, [selected.data, changed]);
  const newlyShared = draft.guestTreeIds.filter((id) => !selected.data?.guestTreeIds.includes(id));
  const consentKey = JSON.stringify([clanId, selected.data?.version, newlyShared]);
  const consentNeeded = newlyShared.length > 0 && consent !== consentKey;
  const save = useMutation({
    mutationFn: () =>
      backendWebsiteRepository.saveSelection(
        clanId,
        selected.data!.version,
        draft.treeIds,
        draft.eventIds,
        draft.albumIds,
        inOrder(draft.eventIds, draft.guestEventIds),
        inOrder(draft.albumIds, draft.guestAlbumIds),
        inOrder(draft.treeIds, draft.guestTreeIds),
      ),
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey: selectionKey });
      client.setQueryData(currentSelectionKey, saved);
      // Refreshing the website can advance the version used in the selection key.
      client.setQueryData([...selectionKey, saved.version], saved);
      setChanged(false);
      void client.invalidateQueries({ queryKey: ['api', userId, 'website', clanId] });
      void client.invalidateQueries({ queryKey: selectionKey });
      void client.invalidateQueries({ queryKey: ['api', userId, 'site-selection', clanId] });
    },
  });
  const toggle = (kind: Kind, id: number) => {
    setConsent('');
    setChanged(true);
    setDraft((old) => ({
      ...old,
      [kind]: old[kind].includes(id)
        ? old[kind].filter((value) => value !== id)
        : [...old[kind], id],
      ...(kind === 'eventIds' && old.eventIds.includes(id)
        ? { guestEventIds: old.guestEventIds.filter((value) => value !== id) }
        : {}),
      ...(kind === 'albumIds' && old.albumIds.includes(id)
        ? { guestAlbumIds: old.guestAlbumIds.filter((value) => value !== id) }
        : {}),
      ...(kind === 'treeIds' && old.treeIds.includes(id)
        ? { guestTreeIds: old.guestTreeIds.filter((value) => value !== id) }
        : {}),
    }));
  };
  const toggleGuest = (kind: 'guestTreeIds' | 'guestEventIds' | 'guestAlbumIds', id: number) => {
    setConsent('');
    setChanged(true);
    setDraft((old) => ({
      ...old,
      [kind]: old[kind].includes(id)
        ? old[kind].filter((value) => value !== id)
        : [...old[kind], id],
    }));
  };
  const move = (kind: Kind, index: number, step: number) => {
    setConsent('');
    setChanged(true);
    setDraft((old) => {
      const ids = [...old[kind]];
      [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
      return { ...old, [kind]: ids };
    });
  };
  const choices: {
    title: string;
    kind: Kind;
    items: { id: number; name: string }[];
    loaded: boolean;
  }[] = [
    { title: 'Cây gia phả', kind: 'treeIds', items: trees, loaded: true },
    {
      title: 'Sự kiện đã xuất bản',
      kind: 'eventIds',
      items: events.data?.content ?? [],
      loaded: events.isSuccess,
    },
    {
      title: 'Album ảnh',
      kind: 'albumIds',
      items: albums.data?.content ?? [],
      loaded: albums.isSuccess,
    },
  ];
  return (
    <div className="api-selection">
      <p className="muted">
        Chọn nội dung cho thành viên. Với cây gia phả, sự kiện và album, bạn có thể cho khách xem
        riêng từng mục.
      </p>
      <p className="muted">
        Ảnh album lưu ngoài kho VietLineage sẽ không hiện với khách; hãy tải ảnh vào thư viện trước
        khi chia sẻ.
      </p>
      {selected.isError && (
        <WorkspaceProblem
          error={selected.error}
          scope="nội dung trang"
          compact
          retry={() => void selected.refetch()}
        />
      )}
      {events.isError && (
        <WorkspaceProblem
          error={events.error}
          scope="sự kiện"
          compact
          retry={() => void events.refetch()}
        />
      )}
      {albums.isError && (
        <WorkspaceProblem
          error={albums.error}
          scope="album"
          compact
          retry={() => void albums.refetch()}
        />
      )}
      {choices.map(({ title, kind, items, loaded }) => {
        const missingIds = loaded
          ? draft[kind].filter((id) => !items.some((candidate) => candidate.id === id))
          : [];
        return (
          <fieldset key={kind} className="api-selection-group">
            <legend>{title}</legend>
            {missingIds.map((id) => (
              <label className="checkbox-row" key={`missing-${id}`}>
                <input
                  type="checkbox"
                  checked
                  disabled={!selected.data || save.isPending}
                  onChange={() => toggle(kind, id)}
                />
                <span>{`Mục #${id} (không còn khả dụng — bỏ chọn để lưu)`}</span>
              </label>
            ))}
            {items.length
              ? items.map((item) => (
                  <div className="api-selection-item" key={item.id}>
                    <label className="checkbox-row api-selection-item-name">
                      <input
                        type="checkbox"
                        checked={draft[kind].includes(item.id)}
                        disabled={!selected.data || save.isPending}
                        onChange={() => toggle(kind, item.id)}
                      />
                      <span>{item.name}</span>
                    </label>
                    {draft[kind].includes(item.id) && (
                      <label className="checkbox-row api-selection-item-guest">
                        <input
                          type="checkbox"
                          checked={draft[
                            kind === 'treeIds'
                              ? 'guestTreeIds'
                              : kind === 'eventIds'
                                ? 'guestEventIds'
                                : 'guestAlbumIds'
                          ].includes(item.id)}
                          disabled={save.isPending}
                          onChange={() =>
                            toggleGuest(
                              kind === 'treeIds'
                                ? 'guestTreeIds'
                                : kind === 'eventIds'
                                  ? 'guestEventIds'
                                  : 'guestAlbumIds',
                              item.id,
                            )
                          }
                        />
                        <span>Cho khách xem trên trang công khai</span>
                      </label>
                    )}
                  </div>
                ))
              : !missingIds.length && <p className="muted">Chưa có nội dung để chọn.</p>}
            {kind === 'treeIds' && newlyShared.length > 0 && (
              <div className="api-decision-summary">
                <strong>Kiểm tra trước khi cho khách xem</strong>
                {newlyShared.map((id) => (
                  <LivingNotice
                    key={id}
                    treeId={id}
                    name={trees.find((t) => t.id === id)?.name ?? 'Cây đã chọn'}
                  />
                ))}
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={!consentNeeded}
                    disabled={save.isPending}
                    onChange={(e) => setConsent(e.target.checked ? consentKey : '')}
                  />
                  Tôi đã có sự đồng ý của người đang sống hoặc người đại diện trước khi chia sẻ hồ
                  sơ với khách.
                </label>
              </div>
            )}
            {kind === 'treeIds' && draft.guestTreeIds.length > 0 && (
              <p className="muted">
                Khách được truy cập trang sẽ xem được cả hồ sơ người đang sống, tên, quan hệ, ngày
                tháng, quê quán và tiểu sử trong cây đã chọn. Hồ sơ đặt Riêng tư vẫn được ẩn.
              </p>
            )}
            {draft[kind].length > 1 && (
              <div className="api-selection-order">
                <strong id={`selection-order-${kind}`}>Thứ tự hiện trên trang</strong>
                <ol aria-labelledby={`selection-order-${kind}`}>
                  {draft[kind].map((id, index) => {
                    const item = items.find((candidate) => candidate.id === id);
                    return (
                      <li key={id}>
                        <span>{item?.name ?? `Mục #${id}`}</span>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={index === 0 || save.isPending}
                          onClick={() => move(kind, index, -1)}
                          aria-label={`Đưa ${item?.name ?? id} lên`}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={index === draft[kind].length - 1 || save.isPending}
                          onClick={() => move(kind, index, 1)}
                          aria-label={`Đưa ${item?.name ?? id} xuống`}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </fieldset>
        );
      })}
      {save.isError && (
        <WorkspaceProblem
          error={save.error}
          title="Chưa lưu được nội dung hiển thị"
          scope="nội dung trang"
          compact
          retry={consentNeeded ? undefined : () => save.mutate()}
        />
      )}
      <div className="inline-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={consentNeeded || !changed || !selected.data || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? 'Đang lưu…' : 'Lưu nội dung hiển thị'}
        </button>
        {save.isSuccess && !changed && <span role="status">Đã lưu nội dung hiển thị.</span>}
      </div>
    </div>
  );
}
