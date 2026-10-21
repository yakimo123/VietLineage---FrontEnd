import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ImagePlus } from 'lucide-react';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import {
  backendEventsRepository as repository,
  privateStorageRequest,
  validateImage,
} from './repository';
import type { ReminderRule, ServerEvent } from './model';
import { EventError, EventLoading, EventPagination, Field } from './ui';

export function EventExtras(props: {
  clanId: number;
  identity: string;
  event: ServerEvent;
  refresh: () => Promise<void>;
}) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  return (
    <div className="bke-extras">
      <details
        onToggle={(toggle) => {
          if (toggle.currentTarget.open) setRulesOpen(true);
        }}
      >
        <summary>
          <Bell size={17} aria-hidden="true" />
          Nhắc lịch trong ứng dụng
        </summary>
        {rulesOpen && <ReminderPanel {...props} />}
      </details>
      <details
        onToggle={(toggle) => {
          if (toggle.currentTarget.open) setMediaOpen(true);
        }}
      >
        <summary>
          <ImagePlus size={17} aria-hidden="true" />
          Tư liệu riêng tư của sự kiện
        </summary>
        {mediaOpen && <MediaPanel {...props} />}
      </details>
    </div>
  );
}
function ReminderPanel({
  clanId,
  identity,
  event,
  refresh,
}: {
  clanId: number;
  identity: string;
  event: ServerEvent;
  refresh: () => Promise<void>;
}) {
  const guard = useConfirmNavigation();
  const [edit, setEdit] = useState<ReminderRule>();
  const [editorKey, setEditorKey] = useState(0);
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ['backend-events', identity, clanId, 'rules', event.id],
    queryFn: ({ signal }) => repository.rules(clanId, event.id, signal),
    retry: false,
  });
  return (
    <div className="bke-extra-body">
      <p className="bke-note">
        Chỉ IN_APP được BE hỗ trợ. Bật quy tắc không chứng minh worker đã chạy hoặc email/SMS đã
        gửi.
      </p>
      {query.isPending ? (
        <EventLoading />
      ) : query.isError ? (
        <EventError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.data.length === 0 && <p>Chưa có quy tắc nhắc lịch.</p>}
          {query.data.map((rule) => (
            <div className="bke-rule-row" key={rule.id}>
              <div>
                <strong>{rule.name}</strong>
                <p>
                  Trước {rule.triggerBeforeMinutes} phút · {rule.enabled ? 'Đang bật' : 'Đã tắt'} ·
                  v{rule.version}
                </p>
              </div>
              <button
                type="button"
                className="button button-secondary"
                disabled={event.status === 'CANCELLED'}
                onClick={() =>
                  guard(() => {
                    setEdit(rule);
                    setEditorKey((key) => key + 1);
                  })
                }
              >
                Sửa quy tắc
              </button>
            </div>
          ))}
        </>
      )}
      {event.status !== 'CANCELLED' && (
        <RuleEditor
          key={editorKey}
          initial={edit}
          event={event}
          clanId={clanId}
          onSaved={async () => {
            setEdit(undefined);
            setEditorKey((key) => key + 1);
            await cache.invalidateQueries({
              queryKey: ['backend-events', identity, clanId, 'rules', event.id],
            });
            await refresh();
          }}
        />
      )}
    </div>
  );
}
function RuleEditor({
  clanId,
  event,
  initial,
  onSaved,
}: {
  clanId: number;
  event: ServerEvent;
  initial?: ReminderRule;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? 'Nhắc lịch dòng họ');
  const [minutes, setMinutes] = useState(initial?.triggerBeforeMinutes ?? 1440);
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [version] = useState(event.version);
  const save = useMutation({
    mutationFn: () =>
      repository.saveRule(
        clanId,
        event.id,
        {
          name,
          triggerBeforeMinutes: minutes,
          channel: 'IN_APP',
          enabled,
          expectedEventVersion: version,
          ...(initial ? { expectedVersion: initial.version } : {}),
        },
        initial?.id,
      ),
    onSuccess: async () => {
      markClean();
      await onSaved();
    },
  });
  const { markClean } = useUnsavedChanges({
    dirty:
      name !== (initial?.name ?? 'Nhắc lịch dòng họ') ||
      minutes !== (initial?.triggerBeforeMinutes ?? 1440) ||
      enabled !== (initial?.enabled ?? true),
    pending: save.isPending,
    description: 'Quy tắc nhắc lịch chưa lưu.',
  });
  return (
    <form
      className="bke-editor"
      onSubmit={(submit) => {
        submit.preventDefault();
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending}>
        <h4>{initial ? 'Chỉnh sửa quy tắc' : 'Thêm quy tắc'}</h4>
        <div className="bke-form-grid">
          <Field label="Tên quy tắc">
            <input
              required
              maxLength={255}
              value={name}
              onChange={(input) => setName(input.target.value)}
            />
          </Field>
          <Field label="Nhắc trước (0–43.200 phút)">
            <input
              required
              type="number"
              min={0}
              max={43200}
              value={minutes}
              onChange={(input) => setMinutes(Number(input.target.value))}
            />
          </Field>
        </div>
        <label className="bke-check">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(input) => setEnabled(input.target.checked)}
          />
          Bật nhắc trong ứng dụng
        </label>
        <button type="submit" className="button button-primary">
          {save.isPending ? 'Đang lưu…' : 'Lưu quy tắc'}
        </button>
        {save.isError && <EventError error={save.error} />}
      </fieldset>
    </form>
  );
}
function MediaPanel({
  clanId,
  identity,
  event,
  refresh,
}: {
  clanId: number;
  identity: string;
  event: ServerEvent;
  refresh: () => Promise<void>;
}) {
  const [page, setPage] = useState(0);
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [removeId, setRemoveId] = useState<number>();
  const [reattachId, setReattachId] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => abort.current?.abort(), []);
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ['backend-events', identity, clanId, 'media', event.id, page],
    queryFn: ({ signal }) => repository.media(clanId, event.id, page, signal),
    retry: false,
  });
  async function changed() {
    await cache.invalidateQueries({
      queryKey: ['backend-events', identity, clanId, 'media', event.id],
    });
    await refresh();
  }
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Chọn ảnh trước.');
      const startingEpoch = tokenSessionEpoch();
      const controller = new AbortController();
      abort.current = controller;
      const ticket = await repository.uploadTicket(clanId, event.id, event.version, file);
      controller.signal.throwIfAborted();
      await privateStorageRequest(ticket.file, 'PUT', file, controller.signal);
      controller.signal.throwIfAborted();
      if (startingEpoch !== tokenSessionEpoch())
        throw new Error('Phiên tài khoản thay đổi; không tự hoàn tất tệp.');
      return repository.finalize(clanId, event.id, ticket.uploadId, ticket.eventVersion);
    },
    onSuccess: async () => {
      markClean();
      setFile(undefined);
      if (fileInput.current) fileInput.current.value = '';
      setMessage('BE đã niêm phong và gắn tư liệu riêng tư vào sự kiện.');
      await changed();
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => repository.detach(clanId, event.id, id, event.version),
    onSuccess: async (_, id) => {
      setReattachId(id);
      setRemoveId(undefined);
      setMessage('Đã gỡ liên kết. Tệp/asset vẫn được BE giữ; không phải xóa vĩnh viễn.');
      await changed();
    },
  });
  const attach = useMutation({
    mutationFn: (id: number) => repository.attach(clanId, event.id, id, event.version),
    onSuccess: async () => {
      setReattachId(undefined);
      setMessage('Đã gắn lại tư liệu riêng tư.');
      await changed();
    },
  });
  const download = useMutation({
    mutationFn: async (id: number) => {
      const epoch = tokenSessionEpoch();
      const controller = new AbortController();
      abort.current = controller;
      const ticket = await repository.download(clanId, event.id, id);
      controller.signal.throwIfAborted();
      const response = await privateStorageRequest(ticket, 'GET', undefined, controller.signal);
      const blob = await response.blob();
      if (epoch !== tokenSessionEpoch() || controller.signal.aborted)
        throw new Error('Phiên đã thay đổi; không tải tệp của phiên cũ.');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tu-lieu-su-kien-${id}`;
      link.rel = 'noopener noreferrer';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const busy = upload.isPending || remove.isPending || attach.isPending || download.isPending;
  const { markClean } = useUnsavedChanges({
    dirty: !!file,
    pending: busy,
    description: 'Tư liệu sự kiện đang chọn hoặc đang truyền chưa hoàn tất.',
  });
  return (
    <div className="bke-extra-body">
      <p className="bke-note">
        Ảnh riêng tư dùng ticket → tải trực tiếp storage → BE xác nhận. Chưa có storage cấu hình sẽ
        báo 503, không thay bằng ảnh public hoặc dữ liệu mẫu.
      </p>
      {event.status !== 'CANCELLED' && (
        <form
          className="bke-editor"
          onSubmit={(submit) => {
            submit.preventDefault();
            setProblem('');
            upload.mutate();
          }}
        >
          <fieldset disabled={busy}>
            <Field label="Chọn ảnh JPEG / PNG / WebP / GIF, tối đa 20 MB">
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(input) => {
                  const candidate = input.target.files?.[0];
                  setFile(undefined);
                  setProblem('');
                  upload.reset();
                  if (candidate) {
                    try {
                      validateImage(candidate);
                      setFile(candidate);
                    } catch {
                      input.target.value = '';
                      setProblem('Chỉ nhận JPEG, PNG, WebP hoặc GIF, từ 1 byte đến 20 MB.');
                    }
                  }
                }}
              />
            </Field>
            <button type="submit" className="button button-primary" disabled={!file}>
              {upload.isPending ? 'Đang truyền và xác nhận…' : 'Tải lên và gắn tư liệu'}
            </button>
          </fieldset>
        </form>
      )}
      {problem && (
        <p className="bke-error" role="alert">
          {problem}
        </p>
      )}
      {message && (
        <p className="bke-success" role="status">
          {message}
        </p>
      )}
      {query.isPending ? (
        <EventLoading />
      ) : query.isError ? (
        <EventError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.data.content.length === 0 && <p>Chưa có tư liệu được BE xác nhận.</p>}
          {query.data.content.map((item) => (
            <div className="bke-rule-row" key={item.id}>
              <div>
                <strong>Ảnh sự kiện #{item.id}</strong>
                <p>
                  {item.mimeType} · {Math.ceil(item.fileSize / 1024)} KB
                </p>
              </div>
              <div className="bke-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => download.mutate(item.id)}
                >
                  Tải tệp riêng tư
                </button>
                <button
                  type="button"
                  className="button bke-danger"
                  disabled={busy || event.status === 'CANCELLED'}
                  onClick={() => setRemoveId(item.id)}
                >
                  Gỡ tư liệu
                </button>
              </div>
            </div>
          ))}
          <EventPagination
            page={page}
            last={query.data.last}
            pending={query.isFetching}
            change={setPage}
          />
        </>
      )}
      {removeId && (
        <div className="bke-confirm">
          <strong>Gỡ tư liệu #{removeId} khỏi sự kiện?</strong>
          <p>Chỉ gỡ liên kết; không tuyên bố xóa tệp khỏi kho lưu trữ.</p>
          <button
            className="button bke-danger"
            type="button"
            disabled={busy}
            onClick={() => remove.mutate(removeId)}
          >
            Xác nhận gỡ tư liệu
          </button>
          <button
            className="button button-secondary"
            type="button"
            disabled={busy}
            onClick={() => setRemoveId(undefined)}
          >
            Giữ lại
          </button>
        </div>
      )}
      {reattachId && (
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => attach.mutate(reattachId!)}
        >
          Gắn lại tư liệu vừa gỡ #{reattachId}
        </button>
      )}
      {[upload.error, remove.error, attach.error, download.error]
        .filter(Boolean)
        .map((error, index) => (
          <EventError error={error} key={index} />
        ))}
    </div>
  );
}
