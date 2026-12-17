import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bell, BellOff, ImagePlus, Images, Pencil, Plus, Trash2, X } from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import { isServiceOutage, isUnavailableFeature } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  DevelopingNote,
  WorkspaceProblem,
  WorkspaceSkeleton,
} from '@/features/backend-workspace/WorkspaceStates';
import {
  backendEventsRepository as repository,
  privateStorageRequest,
  validateImage,
} from '../repository';
import type { ReminderRule, ServerEvent } from '../model';

const leadTimes = [
  { minutes: 60, label: '1 giờ trước' },
  { minutes: 180, label: '3 giờ trước' },
  { minutes: 720, label: '12 giờ trước' },
  { minutes: 1440, label: '1 ngày trước' },
  { minutes: 4320, label: '3 ngày trước' },
  { minutes: 10080, label: '1 tuần trước' },
  { minutes: 43200, label: '30 ngày trước' },
];
export function leadLabel(minutes: number) {
  const known = leadTimes.find((item) => item.minutes === minutes);
  if (known) return known.label;
  if (minutes === 0) return 'Đúng giờ bắt đầu';
  if (minutes % 1440 === 0) return `${minutes / 1440} ngày trước`;
  if (minutes % 60 === 0) return `${minutes / 60} giờ trước`;
  return `${minutes} phút trước`;
}

/** Owner-only reminders: each rule sends an in-app notice to every clan member before the event. */
export function ReminderCard({
  clanId,
  event,
  onChanged,
}: {
  clanId: number;
  event: ServerEvent;
  onChanged: () => void;
}) {
  const { userId } = useApiClan();
  const rules = useQuery({
    queryKey: ['api', userId, 'event-rules', clanId, event.id],
    queryFn: ({ signal }) => repository.rules(clanId, event.id, signal),
    retry: false,
  });
  const [editing, setEditing] = useState<ReminderRule | 'new' | null>(null);
  const closed = event.status === 'CANCELLED';
  return (
    <section className="card event-detail-section api-reminders">
      <div className="event-section-title">
        <h2>
          <Bell size={22} aria-hidden="true" />
          Nhắc lịch cho thành viên
        </h2>
        {!closed && editing === null && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setEditing('new')}
          >
            <Plus size={16} aria-hidden="true" />
            Thêm lời nhắc
          </button>
        )}
      </div>
      <p className="muted">
        {event.branchId
          ? 'Người thuộc đúng chi, có liên kết hồ sơ đã xác nhận và bật nhận thông báo'
          : 'Thành viên bật nhận thông báo'}{' '}
        nhận thông báo trong mục Thông báo trước giờ diễn ra
        {event.status === 'DRAFT' ? ' — lời nhắc chỉ bắt đầu chạy khi sự kiện được công bố' : ''}.
      </p>
      {rules.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải lời nhắc…" />
      ) : rules.isError ? (
        <WorkspaceProblem
          error={rules.error}
          scope="lời nhắc"
          compact
          retry={() => void rules.refetch()}
        />
      ) : (
        <ul className="api-rule-list">
          {rules.data.length === 0 && <li className="api-rule-empty">Chưa có lời nhắc nào.</li>}
          {rules.data.map((rule) => (
            <li key={rule.id} className={rule.enabled ? undefined : 'is-off'}>
              <span className="api-rule-icon" aria-hidden="true">
                {rule.enabled ? <Bell size={17} /> : <BellOff size={17} />}
              </span>
              <span>
                <strong>{leadLabel(rule.triggerBeforeMinutes)}</strong>
                <small>
                  {rule.name} · {rule.enabled ? 'Đang bật' : 'Đã tắt'}
                </small>
              </span>
              {!closed && editing === null && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Sửa lời nhắc ${leadLabel(rule.triggerBeforeMinutes)}`}
                  onClick={() => setEditing(rule)}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing !== null && (
        <RuleForm
          key={editing === 'new' ? 'new' : editing.id}
          clanId={clanId}
          event={event}
          rule={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void rules.refetch();
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function RuleForm({
  clanId,
  event,
  rule,
  onClose,
  onSaved,
}: {
  clanId: number;
  event: ServerEvent;
  rule?: ReminderRule;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [minutes, setMinutes] = useState(rule?.triggerBeforeMinutes ?? 1440);
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [name, setName] = useState(rule?.name ?? `Nhắc ${event.name}`.slice(0, 255));
  const save = useMutation({
    mutationFn: () =>
      repository.saveRule(
        clanId,
        event.id,
        {
          name: name.trim() || leadLabel(minutes),
          triggerBeforeMinutes: minutes,
          channel: 'IN_APP',
          enabled,
          expectedEventVersion: event.version,
          ...(rule ? { expectedVersion: rule.version } : {}),
        },
        rule?.id,
      ),
    onSuccess: () => {
      guard.markClean();
      onSaved();
    },
  });
  const guard = useUnsavedChanges({
    dirty:
      minutes !== (rule?.triggerBeforeMinutes ?? 1440) ||
      enabled !== (rule?.enabled ?? true) ||
      name !== (rule?.name ?? `Nhắc ${event.name}`.slice(0, 255)),
    pending: save.isPending,
    description: 'Lời nhắc chưa được lưu.',
  });
  const options = leadTimes.some((item) => item.minutes === minutes)
    ? leadTimes
    : [...leadTimes, { minutes, label: leadLabel(minutes) }];
  return (
    <form
      className="api-rule-form"
      onSubmit={(submit) => {
        submit.preventDefault();
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending}>
        <legend>{rule ? 'Sửa lời nhắc' : 'Lời nhắc mới'}</legend>
        <div className="api-rule-fields">
          <label className="field">
            Nhắc trước
            <select
              className="select"
              value={minutes}
              onChange={(change) => setMinutes(Number(change.target.value))}
            >
              {options.map((item) => (
                <option key={item.minutes} value={item.minutes}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Nội dung lời nhắc
            <input
              className="input"
              maxLength={255}
              value={name}
              onChange={(change) => setName(change.target.value)}
            />
          </label>
        </div>
        <label className="api-inline-check">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(change) => setEnabled(change.target.checked)}
          />
          Bật lời nhắc này
        </label>
        {save.isError && <WorkspaceProblem error={save.error} scope="lời nhắc" compact />}
        <div className="inline-actions">
          <button
            type="button"
            className="button button-ghost"
            onClick={() => guard.confirmDiscard(onClose)}
          >
            Hủy
          </button>
          <button type="submit" className="button button-primary">
            {save.isPending ? 'Đang lưu…' : 'Lưu lời nhắc'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

/** A private image: the server signs a short-lived address, the picture is kept only in memory. */
function PrivateImage({
  clanId,
  eventId,
  assetId,
  onOpen,
}: {
  clanId: number;
  eventId: number;
  assetId: number;
  onOpen: (url: string) => void;
}) {
  const { userId } = useApiClan();
  const [localImage, setLocalImage] = useState<{ blob: Blob; url: string } | null>(null);
  const image = useQuery({
    queryKey: ['api', userId, 'event-media-file', clanId, eventId, assetId],
    queryFn: async ({ signal }) => {
      const epoch = tokenSessionEpoch();
      const ticket = await repository.download(clanId, eventId, assetId);
      const response = await privateStorageRequest(ticket, 'GET', undefined, signal);
      const blob = await response.blob();
      if (epoch !== tokenSessionEpoch()) throw new Error('Phiên đăng nhập đã thay đổi.');
      return blob;
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
  });
  useEffect(() => {
    if (!image.data) return;
    // The cache owns the Blob; each mounted thumbnail owns its short-lived browser URL.
    // Revoking this view must not leave a revoked URL in an otherwise fresh query cache.
    const url = URL.createObjectURL(image.data);
    setLocalImage({ blob: image.data, url });
    return () => URL.revokeObjectURL(url);
  }, [image.data]);
  const source = localImage?.blob === image.data ? localImage?.url : null;
  if (image.isPending || (image.isSuccess && !source))
    return <span className="api-media-placeholder is-loading" aria-label="Đang tải ảnh" />;
  if (image.isError)
    return (
      <span className="api-media-placeholder" role="img" aria-label="Chưa tải được ảnh">
        <Images size={22} aria-hidden="true" />
      </span>
    );
  return (
    <button type="button" className="api-media-thumb" onClick={() => source && onOpen(source)}>
      <img src={source ?? undefined} alt="Ảnh sự kiện" />
    </button>
  );
}

export function EventGallery({
  clanId,
  event,
  owner,
  onChanged,
}: {
  clanId: number;
  event: ServerEvent;
  owner: boolean;
  onChanged: () => void;
}) {
  const { userId } = useApiClan();
  const media = useQuery({
    queryKey: ['api', userId, 'event-media', clanId, event.id],
    queryFn: ({ signal }) => repository.media(clanId, event.id, 0, signal),
    retry: false,
  });
  const scope = `${userId}:${clanId}:${event.id}`;
  const [viewing, setViewing] = useState<{ scope: string; assetId: number; url: string } | null>(
    null,
  );
  const [removing, setRemoving] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const galleryHeading = useRef<HTMLHeadingElement>(null);
  const allowedViewing =
    viewing?.scope === scope &&
    media.isSuccess &&
    media.data.content.some((asset) => asset.id === viewing.assetId)
      ? viewing
      : null;
  useLayoutEffect(() => {
    const dialog = viewer.current;
    if (allowedViewing) {
      if (!dialog?.open) dialog?.showModal();
      return;
    }
    const wasOpen = Boolean(dialog?.open);
    if (wasOpen) dialog?.close();
    if (!viewing) return;
    // A refused read or removed asset must not leave a private image visible, or resurrect
    // it automatically if a later read succeeds. Its opener may have left the document too.
    setViewing(null);
    if (
      wasOpen &&
      (document.activeElement === document.body ||
        document.activeElement === dialog ||
        (document.activeElement && dialog?.contains(document.activeElement)))
    )
      galleryHeading.current?.focus({ preventScroll: true });
  }, [allowedViewing, viewing]);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      validateImage(file);
      const epoch = tokenSessionEpoch();
      const ticket = await repository.uploadTicket(clanId, event.id, event.version, file);
      await privateStorageRequest(ticket.file, 'PUT', file);
      if (epoch !== tokenSessionEpoch())
        throw new Error('Phiên đăng nhập đã thay đổi; ảnh chưa được gắn.');
      return repository.finalize(clanId, event.id, ticket.uploadId, ticket.eventVersion);
    },
    onSuccess: () => {
      void media.refetch();
      onChanged();
    },
  });
  const detach = useMutation({
    mutationFn: (assetId: number) => repository.detach(clanId, event.id, assetId, event.version),
    onSuccess: () => {
      setRemoving(null);
      void media.refetch();
      onChanged();
    },
  });
  // Not set up here, or down for now: the same 503 either way, so neither is called unfinished.
  const unavailable = [upload.error, media.error].some(
    (error) => isUnavailableFeature(error) || isServiceOutage(error),
  );
  return (
    <section className="card event-detail-section event-materials-section">
      <div className="event-section-title">
        <h2 ref={galleryHeading} tabIndex={-1}>
          <Images size={22} aria-hidden="true" />
          Hình ảnh sự kiện
        </h2>
        {owner && event.status !== 'CANCELLED' && (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={upload.isPending}
              onClick={() => input.current?.click()}
            >
              <ImagePlus size={16} aria-hidden="true" />
              {upload.isPending ? 'Đang tải ảnh…' : 'Thêm ảnh'}
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(change) => {
                const file = change.target.files?.[0];
                change.target.value = '';
                setProblem('');
                if (!file) return;
                try {
                  validateImage(file);
                } catch {
                  setProblem('Chọn ảnh JPG, PNG, WebP hoặc GIF nhỏ hơn 20 MB.');
                  return;
                }
                upload.mutate(file);
              }}
            />
          </>
        )}
      </div>
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
      {unavailable ? (
        <DevelopingNote>
          Kho ảnh riêng của dòng họ tạm thời chưa sẵn sàng, chưa nhận ảnh mới.
        </DevelopingNote>
      ) : upload.isError ? (
        <WorkspaceProblem error={upload.error} scope="ảnh" compact />
      ) : null}
      {media.isPending ? (
        <WorkspaceSkeleton rows={1} variant="cards" label="Đang tải hình ảnh…" />
      ) : media.isError ? (
        unavailable ? null : (
          <WorkspaceProblem
            error={media.error}
            scope="hình ảnh"
            compact
            retry={() => void media.refetch()}
          />
        )
      ) : media.data.content.length ? (
        <div className="api-media-grid">
          {media.data.content.map((item) => (
            <figure key={item.id}>
              <PrivateImage
                clanId={clanId}
                eventId={event.id}
                assetId={item.id}
                onOpen={(url) => setViewing({ scope, assetId: item.id, url })}
              />
              {owner && event.status !== 'CANCELLED' && (
                <button
                  type="button"
                  className="icon-button api-media-remove"
                  aria-label="Gỡ ảnh khỏi sự kiện"
                  onClick={() => setRemoving(item.id)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </figure>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Chưa có hình ảnh"
          description={
            owner
              ? 'Thêm ảnh để lưu lại khoảnh khắc của sự kiện.'
              : 'Ảnh của sự kiện sẽ xuất hiện ở đây khi ban tổ chức tải lên.'
          }
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Gỡ ảnh khỏi sự kiện?"
        confirmLabel="Gỡ ảnh"
        danger
        pending={detach.isPending}
        error={detach.error}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing !== null && detach.mutate(removing)}
      >
        <p>Ảnh sẽ không còn hiển thị trong sự kiện này.</p>
      </ConfirmDialog>
      <dialog
        ref={viewer}
        className="event-photo-dialog api-photo-viewer"
        aria-label="Xem ảnh sự kiện"
        onKeyDown={cycleDialogFocus}
        onClose={() => setViewing(null)}
        onClick={(click) => {
          if (isDialogBackdropClick(click)) setViewing(null);
        }}
      >
        <button
          type="button"
          className="icon-button"
          aria-label="Đóng ảnh"
          onClick={() => setViewing(null)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        {allowedViewing && <img src={allowedViewing.url} alt="Ảnh sự kiện" />}
      </dialog>
    </section>
  );
}

/** What a member sees in place of the reminder settings. */
export function MemberReminderNote() {
  return (
    <section className="card event-detail-section api-reminders">
      <h2>
        <Bell size={22} aria-hidden="true" />
        Nhắc lịch
      </h2>
      <p className="muted">
        Ban tổ chức có thể đặt lời nhắc trước giờ diễn ra. Lời nhắc xuất hiện trong mục{' '}
        <Link to="/notifications">Thông báo</Link>; bạn có thể bật hoặc tắt theo từng loại sự kiện ở
        đó.
      </p>
    </section>
  );
}
