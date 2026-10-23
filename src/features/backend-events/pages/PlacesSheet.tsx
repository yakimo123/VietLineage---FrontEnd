import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole, MapPin, Navigation, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendEventsRepository as repository } from '../repository';
import { locationLabels, type ServerLocation } from '../model';
import { locationLine } from './event-facts';
import { PlaceFields } from './PlaceFields';
import {
  emptyPlace,
  placeChanged,
  placeDraftOf,
  placeInput,
  placeProblem,
  type PlaceDraft,
} from './place-draft';
import { useLocations } from './queries';
import { SavedMark } from '@/shared/ui';

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; place: ServerLocation };

/**
 * The owner's list of clan places (nhà thờ họ, khu mộ…), beside the calendar. Editing a place
 * changes it for every event that uses it; a place still used by an event cannot be removed.
 */
export function PlacesSheet({ onClose }: { onClose: () => void }) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const locations = useLocations(clanId);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [draft, setDraft] = useState<PlaceDraft>(emptyPlace);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const refresh = () =>
    void client.invalidateQueries({ queryKey: ['api', userId, 'locations', clanId] });
  const save = useMutation({
    mutationFn: () =>
      repository.saveLocation(
        clanId,
        placeInput(draft),
        mode.kind === 'edit' ? mode.place.id : undefined,
      ),
    onSuccess: (saved) => {
      markClean();
      setNotice(
        mode.kind === 'edit'
          ? `Đã lưu “${saved.name}”. Các sự kiện dùng địa điểm này hiển thị thông tin mới.`
          : `Đã thêm “${saved.name}”. Bạn có thể chọn địa điểm này khi tạo sự kiện.`,
      );
      setMode({ kind: 'list' });
      refresh();
    },
    // A place removed elsewhere answers "not found": show the list as it is now.
    onError: refresh,
  });
  const remove = useMutation({
    mutationFn: (place: ServerLocation) => repository.removeLocation(clanId, place.id),
    onSuccess: (_, place) => {
      setRemoving(null);
      setNotice(`Đã xóa “${place.name}”.`);
      refresh();
    },
    onError: refresh,
  });
  const dirty =
    mode.kind === 'new'
      ? JSON.stringify(placeInput(draft)) !== JSON.stringify(placeInput(emptyPlace))
      : mode.kind === 'edit' && placeChanged(draft, mode.place);
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: save.isPending || remove.isPending,
    description: 'Địa điểm chưa được lưu.',
  });
  const busy = save.isPending || remove.isPending;

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog?.open) dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const exit = useDialogExit(onClose);
  const close = () => {
    if (!busy) confirmDiscard(exit.requestClose);
  };
  const open = (next: Mode) => {
    setNotice('');
    setTried(false);
    setRemoving(null);
    save.reset();
    remove.reset();
    setDraft(next.kind === 'edit' ? placeDraftOf(next.place) : emptyPlace);
    setMode(next);
  };
  const backToList = () =>
    confirmDiscard(() => {
      save.reset();
      setMode({ kind: 'list' });
    });
  const problem = placeProblem(draft);
  const places = locations.data?.list ?? [];

  return (
    <dialog
      ref={ref}
      className="api-places-sheet is-sheet"
      data-closing={exit.closing ? '' : undefined}
      inert={exit.closing || undefined}
      aria-labelledby={titleId}
      aria-busy={busy}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (isDialogBackdropClick(event)) close();
      }}
    >
      <div className="api-places-panel">
        <header className="api-places-head">
          <span className="api-places-icon" aria-hidden="true">
            <MapPin size={22} />
          </span>
          <div>
            <h2 id={titleId}>
              {mode.kind === 'new'
                ? 'Thêm địa điểm'
                : mode.kind === 'edit'
                  ? 'Sửa địa điểm'
                  : 'Địa điểm của dòng họ'}
            </h2>
            <p>
              {mode.kind === 'list'
                ? 'Nơi tổ chức giỗ chạp, họp họ. Sửa một địa điểm sẽ cập nhật mọi sự kiện đang dùng nó.'
                : 'Tìm trên bản đồ để điền địa chỉ và ghim vị trí, hoặc nhập tay.'}
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Đóng"
            disabled={busy}
            onClick={close}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="api-places-body">
          {notice && mode.kind === 'list' && (
            <p key={notice} className="api-places-notice" role="status">
              <SavedMark size={18} />
              <span>{notice}</span>
            </p>
          )}
          {mode.kind === 'list' ? (
            locations.isPending ? (
              <WorkspaceSkeleton rows={3} label="Đang tải địa điểm…" />
            ) : locations.isError ? (
              <WorkspaceProblem
                error={locations.error}
                scope="danh sách địa điểm"
                retry={() => void locations.refetch()}
              />
            ) : (
              <>
                <button
                  type="button"
                  className="button button-primary api-places-add"
                  onClick={() => open({ kind: 'new' })}
                >
                  <Plus size={17} aria-hidden="true" />
                  Thêm địa điểm
                </button>
                {places.length ? (
                  <ul className="api-places-list" aria-label="Địa điểm của dòng họ">
                    {places.map((place) => (
                      <PlaceRow
                        key={place.id}
                        place={place}
                        confirming={removing === place.id}
                        pending={remove.isPending && remove.variables?.id === place.id}
                        error={remove.variables?.id === place.id ? remove.error : null}
                        onEdit={() => open({ kind: 'edit', place })}
                        onAskRemove={() => {
                          setNotice('');
                          remove.reset();
                          setRemoving(place.id);
                        }}
                        onKeep={() => {
                          remove.reset();
                          setRemoving(null);
                        }}
                        onRemove={() => remove.mutate(place)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="api-places-empty">
                    Dòng họ chưa có địa điểm nào. Thêm nhà thờ họ, khu mộ hay nơi họp mặt để chọn
                    nhanh khi tạo sự kiện.
                  </p>
                )}
                {locations.data && !locations.data.complete && (
                  <p className="muted small">Đang hiển thị 100 địa điểm đầu tiên.</p>
                )}
              </>
            )
          ) : (
            <form
              className="api-places-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                setTried(true);
                if (!problem && (mode.kind === 'new' || dirty)) save.mutate();
              }}
            >
              <fieldset disabled={busy} className="api-form-fieldset">
                <PlaceFields place={draft} onChange={setDraft} extended />
              </fieldset>
              {tried && problem && (
                <p className="field-error" role="alert">
                  {problem}
                </p>
              )}
              {save.isError && (
                <WorkspaceProblem
                  error={save.error}
                  scope="địa điểm"
                  compact
                  title={
                    save.error instanceof ApiError && save.error.status === 404
                      ? 'Địa điểm không còn trong danh sách'
                      : 'Chưa lưu được địa điểm'
                  }
                  description={
                    save.error instanceof ApiError && save.error.status === 404
                      ? 'Có thể địa điểm vừa bị xóa ở nơi khác. Nội dung bạn nhập vẫn còn; hãy quay lại danh sách để kiểm tra.'
                      : undefined
                  }
                />
              )}
              <div className="api-places-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={backToList}
                >
                  Quay lại danh sách
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={busy || (mode.kind === 'edit' && !dirty)}
                >
                  {save.isPending
                    ? 'Đang lưu…'
                    : mode.kind === 'edit'
                      ? 'Lưu địa điểm'
                      : 'Thêm địa điểm'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}

function PlaceRow({
  place,
  confirming,
  pending,
  error,
  onEdit,
  onAskRemove,
  onKeep,
  onRemove,
}: {
  place: ServerLocation;
  confirming: boolean;
  pending: boolean;
  error: unknown;
  onEdit: () => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const line = locationLine(place);
  const inUse = error instanceof ApiError && error.errorCode === 'LOCATION_IN_USE';
  return (
    <li className={`api-places-item${confirming ? ' is-confirming' : ''}`}>
      <div className="api-places-item-main">
        <span className="api-place-pin" aria-hidden="true">
          <MapPin size={16} />
        </span>
        <div>
          <h3>{place.name}</h3>
          <p>
            {locationLabels[place.locationType]}
            {line ? ` · ${line}` : ' · Chưa có địa chỉ'}
          </p>
          <div className="api-places-tags">
            {place.latitude != null && place.longitude != null && (
              <span>
                <Navigation size={12} aria-hidden="true" /> Đã ghim bản đồ
              </span>
            )}
            {place.visibility === 'PRIVATE' && (
              <span>
                <LockKeyhole size={12} aria-hidden="true" /> Chỉ quản trị viên
              </span>
            )}
          </div>
        </div>
        {!confirming && (
          <div className="api-places-item-actions">
            <button
              type="button"
              className="button button-ghost"
              aria-label={`Sửa ${place.name}`}
              onClick={onEdit}
            >
              <Pencil size={15} aria-hidden="true" />
              Sửa
            </button>
            <button
              type="button"
              className="button button-ghost api-places-remove"
              aria-label={`Xóa ${place.name}`}
              onClick={onAskRemove}
            >
              <Trash2 size={15} aria-hidden="true" />
              Xóa
            </button>
          </div>
        )}
      </div>
      {confirming && (
        <div className="api-places-confirm">
          {inUse ? (
            <p role="alert">
              Địa điểm đang được dùng cho sự kiện (kể cả sự kiện đã qua hoặc đã hủy) nên chưa xóa
              được. Bạn vẫn có thể sửa tên hoặc địa chỉ.
            </p>
          ) : (
            <p>
              Xóa “{place.name}” khỏi danh sách? Địa điểm đang gắn với sự kiện sẽ không xóa được.
            </p>
          )}
          {Boolean(error) && !inUse && (
            <WorkspaceProblem error={error} scope="địa điểm" compact title="Chưa xóa được" />
          )}
          <div className="inline-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={pending}
              onClick={onKeep}
            >
              {inUse ? 'Đã hiểu' : 'Giữ lại'}
            </button>
            {!inUse && (
              <button
                type="button"
                className="button button-danger"
                disabled={pending}
                onClick={onRemove}
              >
                {pending ? 'Đang xóa…' : 'Xóa địa điểm'}
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
