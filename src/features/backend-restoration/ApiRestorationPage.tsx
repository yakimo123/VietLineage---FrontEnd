import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { ArrowLeft, Download, ImagePlus, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { PageHeading } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { NativePager } from '@/features/backend-common';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import { formatMoment } from '@/features/backend-subscription/model';
import {
  acceptedTypes,
  failureLabels,
  fileProblem,
  label,
  modeChoices,
  modeLabels,
  newRequestKey,
  pixelProblem,
  quotaLabels,
  statusLabels,
  statusNote,
  type RestorationMode,
  type RestorationRequest,
  type RestorationUpload,
  type RestorationUsage,
} from './model';
import { restorationRepository as repository } from './repository';
import {
  useRefreshRestoration,
  useRestorationImage,
  useRestorationRequests,
  useRestorationUsage,
} from './queries';
import './restoration.css';

/** Phục hồi ảnh AI: the clan owner sends one old picture at a time; the server keeps both copies. */
export function ApiRestorationPage() {
  const { userId, clanId } = useActiveClan();
  return <Restoration key={`${userId}:${clanId}`} />;
}

function Restoration() {
  const { clan, clanId, isOwner } = useActiveClan();
  // Only the clan owner may use it, and the server also asks for an active, verified account. A
  // member already known not to own the clan is told so without asking the server for the clan's
  // usage (which it would refuse); while ownership is unknown the server still decides.
  const usage = useRestorationUsage(clanId, isOwner !== false);
  const denied =
    isOwner === false || (usage.error instanceof ApiError && usage.error.status === 403);
  return (
    <div className="api-restoration-page">
      <PageHeading
        eyebrow="THƯ VIỆN DI SẢN"
        title="Phục hồi ảnh AI"
        description={`Làm rõ ảnh cũ của ${clan.name}. Ảnh gốc luôn được giữ nguyên; bản phục hồi là bản riêng do AI xử lý.`}
        actions={
          <Link className="button button-secondary" to="/heritage">
            <ArrowLeft size={16} aria-hidden="true" />
            Thư viện di sản
          </Link>
        }
      />
      {denied ? (
        <section className="card api-restoration-locked">
          <LockKeyhole size={22} aria-hidden="true" />
          <div>
            <h2>Chỉ chủ dòng họ dùng được phục hồi ảnh AI</h2>
            <p>
              Lượt phục hồi thuộc gói của cả dòng họ và ảnh được giữ riêng tư, nên hệ thống chỉ cho
              chủ dòng họ (tài khoản đang hoạt động, đã xác minh email) gửi và xem yêu cầu. Bạn vẫn
              xem và góp ảnh ở Thư viện di sản.
            </p>
            <Link className="button button-secondary" to="/heritage">
              Mở Thư viện di sản
            </Link>
          </div>
        </section>
      ) : usage.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang mở phục hồi ảnh…" />
      ) : usage.error ? (
        <WorkspaceProblem
          error={usage.error}
          scope="phục hồi ảnh"
          retry={() => void usage.refetch()}
        />
      ) : (
        <Workspace clanId={clanId} usage={usage} />
      )}
    </div>
  );
}

type Stage = 'idle' | 'uploading' | 'sending';
type Failure = { error: unknown; stage: 'upload' | 'request' };

function Workspace({ clanId, usage }: { clanId: number; usage: UseQueryResult<RestorationUsage> }) {
  const [page, setPage] = useState(0);
  const requests = useRestorationRequests(clanId, page, true);
  const refresh = useRefreshRestoration(clanId);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<RestorationMode>('RESTORE');
  const [rights, setRights] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [stage, setStage] = useState<Stage>('idle');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [consentError, setConsentError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<RestorationRequest | null>(null);
  const [cancelling, setCancelling] = useState<RestorationRequest | null>(null);
  const [dragging, setDragging] = useState(false);
  const selection = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const prepared = useRef<{ file: File; upload: RestorationUpload } | null>(null);
  const attempt = useRef<{ uploadId: number; mode: RestorationMode; key: string } | null>(null);
  const stop = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ids = { file: useId(), rights: useId(), sharing: useId(), modes: useId() };

  useEffect(
    () => () => {
      selection.current += 1;
      stop.current?.abort();
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  // A request that changed state may have returned or used a slot: read the counts again.
  const statuses = requests.data?.content.map((r) => `${r.requestId}:${r.status}`).join(',');
  const seen = useRef<string | undefined>(undefined);
  const refetchUsage = usage.refetch;
  useEffect(() => {
    if (statuses === undefined) return;
    if (seen.current !== undefined && seen.current !== statuses) void refetchUsage();
    seen.current = statuses;
  }, [statuses, refetchUsage]);

  const list = requests.data?.content ?? [];
  const current = selected
    ? (list.find((request) => request.requestId === selected.requestId) ?? selected)
    : null;
  const counts = usage.data;
  const outOfSlots = counts !== undefined && counts.remaining < 1;
  const busy = stage !== 'idle';
  // The chosen picture lives only on this page: another menu asks first, and waits while it is sent.
  useUnsavedChanges({
    dirty: file !== null,
    pending: busy,
    description: 'Ảnh đã chọn chưa được gửi phục hồi.',
  });

  function showPreview(url: string | null) {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = url;
    setPreview(url);
  }
  async function accept(next?: File) {
    if (!next || busy) return;
    const version = ++selection.current;
    setNotice('');
    setFailure(null);
    const problem = fileProblem(next);
    if (problem) {
      setFileError(problem);
      return;
    }
    setFileError('');
    setChecking(true);
    const url = URL.createObjectURL(next);
    try {
      const size = await imageSize(url);
      if (version !== selection.current) return URL.revokeObjectURL(url);
      const pixels = pixelProblem(size.width, size.height);
      if (pixels) {
        URL.revokeObjectURL(url);
        setFileError(pixels);
        return;
      }
      showPreview(url);
      setFile(next);
      setSelected(null);
      setRights(false);
      setSharing(false);
      prepared.current = null;
      attempt.current = null;
    } catch (error) {
      URL.revokeObjectURL(url);
      if (version === selection.current)
        setFileError(error instanceof Error ? error.message : 'Không đọc được ảnh.');
    } finally {
      if (version === selection.current) setChecking(false);
    }
  }
  function clearFile() {
    selection.current += 1;
    showPreview(null);
    setFile(null);
    setRights(false);
    setSharing(false);
    prepared.current = null;
    attempt.current = null;
  }
  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    void accept(event.dataTransfer.files[0]);
  }

  async function submit() {
    if (!file || busy || checking) return;
    setNotice('');
    if (!rights || !sharing) {
      setConsentError(
        'Hãy xác nhận quyền dùng ảnh và đồng ý gửi ảnh cho dịch vụ AI trước khi gửi.',
      );
      return;
    }
    setConsentError('');
    setFailure(null);
    let upload = prepared.current?.file === file ? prepared.current.upload : null;
    if (!upload) {
      setStage('uploading');
      const controller = new AbortController();
      stop.current = controller;
      try {
        upload = await repository.prepare(clanId, file, controller.signal);
        prepared.current = { file, upload };
      } catch (error) {
        if (!controller.signal.aborted) {
          setFailure({ error, stage: 'upload' });
          setStage('idle');
        }
        return;
      } finally {
        if (stop.current === controller) stop.current = null;
      }
    }
    // The same picture and choice keep their key, so a repeat after a lost answer is not charged twice.
    const reuse = attempt.current?.uploadId === upload.uploadId && attempt.current.mode === mode;
    const key = reuse && attempt.current ? attempt.current.key : newRequestKey();
    attempt.current = { uploadId: upload.uploadId, mode, key };
    setStage('sending');
    try {
      const created = await repository.create(clanId, upload, mode, key);
      clearFile();
      setSelected(created);
      setPage(0);
      setNotice(
        `Đã gửi yêu cầu #${created.requestId}. Hệ thống giữ 1 lượt cho tới khi có kết quả; nếu không thành công, lượt được hoàn.`,
      );
    } catch (error) {
      if (error instanceof ApiError && error.errorCode === 'RESTORATION_SOURCE_VERSION')
        prepared.current = null;
      setFailure({ error, stage: 'request' });
    } finally {
      setStage('idle');
      void refresh();
    }
  }

  const cancel = useMutation({
    mutationFn: (request: RestorationRequest) => repository.cancel(clanId, request),
    onSuccess: (request) => {
      setCancelling(null);
      if (selected?.requestId === request.requestId) setSelected(request);
      setNotice(`Đã hủy yêu cầu #${request.requestId} và hoàn 1 lượt.`);
    },
    onSettled: () => void refresh(),
  });

  return (
    <div className="api-restoration-layout">
      <div className="api-restoration-controls">
        <UsageCard usage={usage} />
        <section className="card api-restoration-section" aria-labelledby={`${ids.file}-title`}>
          <h2 id={`${ids.file}-title`}>1. Chọn ảnh cần phục hồi</h2>
          {file ? (
            <div className="api-restoration-chosen">
              <ImagePlus size={18} aria-hidden="true" />
              <span>
                <strong>{file.name}</strong>
                <small>
                  {(file.size / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}{' '}
                  MB
                </small>
              </span>
              <button
                type="button"
                className="text-link api-restoration-text-button"
                onClick={() => input.current?.click()}
                disabled={busy}
              >
                Chọn ảnh khác
              </button>
            </div>
          ) : (
            <label
              className="api-restoration-drop"
              data-dragging={dragging || undefined}
              htmlFor={ids.file}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
            >
              <ImagePlus size={24} aria-hidden="true" />
              <strong>{checking ? 'Đang đọc ảnh…' : 'Kéo ảnh vào đây hoặc bấm để chọn'}</strong>
              <span>Một ảnh JPG hoặc PNG, tối đa 10 MB và 20 megapixel.</span>
            </label>
          )}
          <input
            ref={input}
            id={ids.file}
            className="api-restoration-file-input"
            type="file"
            accept={acceptedTypes.join(',')}
            disabled={busy}
            aria-describedby={fileError ? `${ids.file}-error` : undefined}
            onChange={(event) => {
              void accept(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          {fileError && (
            <p className="field-error" role="alert" id={`${ids.file}-error`}>
              {fileError}
            </p>
          )}
        </section>

        <fieldset className="card api-restoration-section" disabled={busy}>
          <legend id={ids.modes}>2. Cách phục hồi</legend>
          <div className="api-restoration-modes">
            {modeChoices.map((choice) => (
              <label key={choice.value} className="api-restoration-mode">
                <input
                  type="radio"
                  name={ids.modes}
                  value={choice.value}
                  checked={mode === choice.value}
                  onChange={() => setMode(choice.value)}
                />
                <span>
                  <strong>{choice.label}</strong>
                  <small>{choice.note}</small>
                </span>
              </label>
            ))}
          </div>
          <p className="api-restoration-fine-print">Mỗi cách đều dùng 1 lượt khi có kết quả.</p>
        </fieldset>

        <section className="card api-restoration-section" aria-labelledby={`${ids.rights}-title`}>
          <h2 id={`${ids.rights}-title`}>3. Xác nhận và gửi</h2>
          <label className="api-restoration-consent">
            <input
              type="checkbox"
              checked={rights}
              disabled={busy}
              onChange={(event) => {
                setRights(event.currentTarget.checked);
                setConsentError('');
              }}
            />
            <span>Tôi có quyền dùng ảnh này cho dòng họ.</span>
          </label>
          <label className="api-restoration-consent">
            <input
              type="checkbox"
              checked={sharing}
              disabled={busy}
              onChange={(event) => {
                setSharing(event.currentTarget.checked);
                setConsentError('');
              }}
            />
            <span>
              Tôi đồng ý để hệ thống gửi ảnh tới dịch vụ AI xử lý. Kết quả có thể khác chi tiết so
              với ảnh gốc.
            </span>
          </label>
          <button
            type="button"
            className="button button-primary full-width"
            onClick={() => void submit()}
            disabled={!file || checking || busy || outOfSlots}
            aria-describedby={`${ids.rights}-note`}
          >
            <Sparkles size={17} aria-hidden="true" />
            {stage === 'uploading'
              ? 'Đang tải ảnh lên và kiểm tra…'
              : stage === 'sending'
                ? 'Đang gửi yêu cầu…'
                : 'Gửi phục hồi (1 lượt)'}
          </button>
          <p className="api-restoration-fine-print" id={`${ids.rights}-note`}>
            {outOfSlots
              ? counts.limit > 0
                ? 'Dòng họ đã dùng hết lượt phục hồi của kỳ gói này.'
                : 'Gói hiện tại của dòng họ chưa có lượt phục hồi ảnh.'
              : 'Ảnh được lưu trong kho riêng của dòng họ, không công khai và không tự gắn vào hồ sơ nào.'}
          </p>
          {consentError && (
            <p className="field-error" role="alert">
              {consentError}
            </p>
          )}
          {failure && <SubmitProblem failure={failure} />}
          {notice && (
            <p className="api-restoration-notice" role="status">
              {notice}
            </p>
          )}
        </section>
      </div>

      <div className="api-restoration-review">
        <Comparison
          clanId={clanId}
          request={current}
          preview={preview}
          fileName={file?.name ?? ''}
        />
        <section className="card api-restoration-section" aria-labelledby="restoration-list-title">
          <h2 id="restoration-list-title">Yêu cầu đã gửi</h2>
          {requests.isPending ? (
            <WorkspaceSkeleton rows={2} label="Đang tải yêu cầu…" />
          ) : requests.error ? (
            <WorkspaceProblem
              error={requests.error}
              compact
              scope="yêu cầu phục hồi"
              retry={() => void requests.refetch()}
            />
          ) : list.length === 0 ? (
            <p className="muted">
              Chưa có yêu cầu nào. Ảnh bạn gửi sẽ hiện ở đây cùng trạng thái xử lý.
            </p>
          ) : (
            <>
              <ol className="api-restoration-requests">
                {list.map((request) => (
                  <RequestRow
                    key={request.requestId}
                    request={request}
                    selected={current?.requestId === request.requestId}
                    onSelect={() =>
                      setSelected(current?.requestId === request.requestId ? null : request)
                    }
                    onCancel={() => {
                      cancel.reset();
                      setCancelling(request);
                    }}
                  />
                ))}
              </ol>
              {(page > 0 || requests.data?.last === false) && (
                <NativePager
                  page={page}
                  last={requests.data?.last ?? true}
                  busy={requests.isFetching}
                  onChange={setPage}
                />
              )}
            </>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={cancelling !== null}
        title="Hủy yêu cầu phục hồi này?"
        confirmLabel="Hủy yêu cầu"
        cancelLabel="Giữ yêu cầu"
        danger
        pending={cancel.isPending}
        error={cancel.error ? asRefusal(cancel.error) : undefined}
        onConfirm={() => cancelling && cancel.mutate(cancelling)}
        onClose={() => {
          setCancelling(null);
          cancel.reset();
        }}
      >
        <p>
          Ảnh chưa được gửi tới dịch vụ AI. Hủy thì hệ thống hoàn 1 lượt; ảnh gốc vẫn nằm trong kho
          riêng của dòng họ.
        </p>
      </ConfirmDialog>
    </div>
  );
}

/** 409 answers are refusals of this change, not a sign the page is out of date. */
function asRefusal(error: unknown) {
  return error instanceof ApiError && error.status === 409 ? new Error(error.message) : error;
}

function SubmitProblem({ failure }: { failure: Failure }) {
  const shown = asRefusal(failure.error);
  const kind = problemKind(shown);
  const title =
    kind === 'developing'
      ? 'Hệ thống chưa bật phục hồi ảnh'
      : failure.stage === 'upload'
        ? 'Chưa tải ảnh lên được'
        : 'Chưa gửi được yêu cầu';
  const description =
    kind === 'developing'
      ? `${shown instanceof Error ? shown.message : ''} Ảnh chưa được gửi tới dịch vụ AI và chưa trừ lượt.`
      : kind === 'denied' && shown instanceof Error
        ? shown.message
        : undefined;
  return <WorkspaceProblem error={shown} compact title={title} description={description} />;
}

function UsageCard({ usage }: { usage: UseQueryResult<RestorationUsage> }) {
  const counts = usage.data;
  if (!counts) return null;
  return (
    <section className="card api-restoration-usage" aria-labelledby="restoration-usage-title">
      <div>
        <h2 id="restoration-usage-title">Lượt phục hồi</h2>
        {counts.periodId == null ? (
          <p>Dòng họ chưa có kỳ gói trả phí nên chưa có lượt phục hồi ảnh.</p>
        ) : (
          <p>
            Kỳ gói {periodDay(counts.startsAt)} – {periodDay(counts.endsAt)}
          </p>
        )}
      </div>
      <p className="api-restoration-usage-count">
        <strong>{counts.remaining}</strong>
        <span>/{counts.limit} lượt còn lại</span>
      </p>
      {counts.periodId != null && (
        <p className="api-restoration-fine-print">
          Đã dùng {counts.consumed} lượt · Đang giữ {counts.reserved} lượt cho yêu cầu chưa xong
        </p>
      )}
      {counts.remaining < 1 && (
        <Link className="text-link" to="/subscription">
          Xem gói dịch vụ
        </Link>
      )}
    </section>
  );
}

function Comparison({
  clanId,
  request,
  preview,
  fileName,
}: {
  clanId: number;
  request: RestorationRequest | null;
  preview: string | null;
  fileName: string;
}) {
  const requestId = request?.requestId ?? null;
  const original = useRestorationImage(clanId, requestId, 'original', request !== null);
  const result = useRestorationImage(clanId, requestId, 'result', request?.status === 'DONE');
  const extension = result.data?.type === 'image/jpeg' ? 'jpg' : 'png';
  return (
    <section className="card api-restoration-compare" aria-labelledby="restoration-compare-title">
      <div className="api-restoration-compare-head">
        <h2 id="restoration-compare-title">Đối chiếu ảnh</h2>
        {request && <span className="muted">Yêu cầu #{request.requestId}</span>}
      </div>
      <div className="api-restoration-panels">
        <figure className="api-restoration-panel">
          <figcaption>Bản gốc</figcaption>
          {request ? (
            original.url ? (
              <img src={original.url} alt={`Ảnh gốc của yêu cầu #${request.requestId}`} />
            ) : original.error ? (
              <WorkspaceProblem
                error={original.error}
                compact
                scope="ảnh gốc"
                retry={() => void original.refetch()}
              />
            ) : (
              <p className="api-restoration-empty">Đang tải ảnh gốc…</p>
            )
          ) : preview ? (
            <img src={preview} alt={`Ảnh đã chọn: ${fileName}`} />
          ) : (
            <p className="api-restoration-empty">Chưa chọn ảnh.</p>
          )}
        </figure>
        <figure className="api-restoration-panel">
          <figcaption>Bản phục hồi</figcaption>
          {request?.status === 'DONE' ? (
            result.url ? (
              <>
                <img
                  src={result.url}
                  alt={`Bản phục hồi do AI xử lý của yêu cầu #${request.requestId}`}
                />
                <a
                  className="button button-secondary"
                  href={result.url}
                  download={`phuc-hoi-${request.requestId}.${extension}`}
                >
                  <Download size={16} aria-hidden="true" />
                  Tải bản phục hồi
                </a>
              </>
            ) : result.error ? (
              <WorkspaceProblem
                error={result.error}
                compact
                scope="bản phục hồi"
                retry={() => void result.refetch()}
              />
            ) : (
              <p className="api-restoration-empty">Đang tải bản phục hồi…</p>
            )
          ) : (
            <p className="api-restoration-empty">
              {request
                ? statusNote(request)
                : 'Chưa có bản phục hồi. Gửi yêu cầu để hệ thống xử lý; kết quả hiện ở đây.'}
            </p>
          )}
        </figure>
      </div>
      <p className="api-restoration-fine-print">
        <ShieldCheck size={15} aria-hidden="true" />
        Bản phục hồi do AI xử lý, có thể khác chi tiết so với ảnh gốc và không phải bản phục dựng
        lịch sử đã được xác minh.
      </p>
    </section>
  );
}

function RequestRow({
  request,
  selected,
  onSelect,
  onCancel,
}: {
  request: RestorationRequest;
  selected: boolean;
  onSelect: () => void;
  onCancel: () => void;
}) {
  const reason = request.errorCode ? failureLabels[request.errorCode] : undefined;
  return (
    <li className="api-restoration-request" data-selected={selected || undefined}>
      <div className="api-restoration-request-head">
        <strong>Yêu cầu #{request.requestId}</strong>
        <span className="api-restoration-status" data-status={request.status}>
          {label(statusLabels, request.status)}
        </span>
      </div>
      <p className="api-restoration-request-meta">
        {label(modeLabels, request.mode)} · Gửi lúc {formatMoment(request.queuedAt) || 'chưa rõ'}
        {request.completedAt ? ` · Xong lúc ${formatMoment(request.completedAt)}` : ''}
      </p>
      <p className="api-restoration-request-note">
        {statusNote(request)}
        {reason ? ` Lý do: ${reason}` : ''}
      </p>
      <div className="api-restoration-request-foot">
        <span>{label(quotaLabels, request.quotaState)}</span>
        <span className="inline-actions">
          <button
            type="button"
            className="button button-secondary"
            aria-pressed={selected}
            onClick={onSelect}
          >
            {selected ? 'Đang xem' : 'Xem ảnh'}
          </button>
          {request.status === 'PENDING' && (
            <button type="button" className="button button-secondary" onClick={onCancel}>
              Hủy yêu cầu
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/** Decodes the picture once so its size can be checked before anything is uploaded. */
function imageSize(url: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('Tệp không phải ảnh hợp lệ hoặc đã bị hỏng.'));
    image.src = url;
  });
}

/** A period boundary as a Vietnam calendar day; the hour adds nothing here. */
function periodDay(value?: string | null) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'chưa rõ';
  return date.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
