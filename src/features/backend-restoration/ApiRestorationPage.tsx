import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import {
  ArrowLeft,
  Columns2,
  CreditCard,
  Download,
  ImagePlus,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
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
  failureLabel,
  fileProblem,
  label,
  modeChoices,
  modeLabels,
  movingStatuses,
  newRequestKey,
  pixelProblem,
  quotaLabels,
  statusFilters,
  statusLabels,
  statusNote,
  uploadStatusLabels,
  type RestorationMode,
  type RestorationRequest,
  type RestorationStatus,
  type RestorationUpload,
  type RestorationUsage,
} from './model';
import { restorationRepository as repository } from './repository';
import {
  useRefreshRestoration,
  useRestorationImage,
  useRestorationRequestDetail,
  useRestorationRequests,
  useRestorationUsage,
} from './queries';
import './restoration.css';
import { RestorationAlbumAction } from './RestorationAlbumAction';

/** Clan members restore their own photos using the clan's shared credits. */
export function ApiRestorationPage() {
  const { userId, clanId } = useActiveClan();
  return <Restoration key={`${userId}:${clanId}`} />;
}

function Restoration() {
  const { clan, clanId, isOwner } = useActiveClan();
  const usage = useRestorationUsage(clanId, true);
  const denied = usage.error instanceof ApiError && usage.error.status === 403;
  return (
    <div className="api-restoration-page">
      <PageHeading
        eyebrow="DI SẢN DÒNG HỌ"
        title="Phục hồi ảnh AI"
        description={`Làm rõ và phục hồi ảnh cũ của ${clan.name}. Ảnh gốc luôn được giữ nguyên trong kho riêng; bản phục hồi là tệp riêng do AI xử lý.`}
        actions={
          <>
            <Link className="button button-secondary" to="/heritage">
              <ArrowLeft size={16} aria-hidden="true" />
              Thư viện di sản
            </Link>
            {!denied && isOwner && (
              <Link className="button button-secondary" to="/subscription">
                <CreditCard size={16} aria-hidden="true" />
                Gói dịch vụ
              </Link>
            )}
          </>
        }
      />
      {denied ? (
        <section className="card api-restoration-locked">
          <LockKeyhole size={22} aria-hidden="true" />
          <div>
            <h2>Chưa có quyền dùng phục hồi ảnh AI</h2>
            <p>
              Bạn cần là thành viên đang hoạt động trong dòng họ, có tài khoản đang hoạt động và đã
              xác minh email. Nếu đã đủ điều kiện, hãy nhờ chủ dòng họ kiểm tra quyền thành viên.
            </p>
            <div className="inline-actions">
              <Link className="button button-secondary" to="/heritage">
                Mở Thư viện di sản
              </Link>
              <Link className="button button-secondary" to="/dashboard">
                Về bảng điều khiển
              </Link>
            </div>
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

type Stage = 'idle' | 'uploading' | 'sending' | 'checking-upload';
type Failure = { error: unknown; stage: 'upload' | 'request' };

function Workspace({ clanId, usage }: { clanId: number; usage: UseQueryResult<RestorationUsage> }) {
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'' | RestorationStatus>('');
  const requests = useRestorationRequests(clanId, page, true, statusFilter);
  const refresh = useRefreshRestoration(clanId);
  const [file, setFile] = useState<File | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<RestorationMode>('RESTORE');
  const [rights, setRights] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [stage, setStage] = useState<Stage>('idle');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [lastUpload, setLastUpload] = useState<RestorationUpload | null>(null);
  const [consentError, setConsentError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<RestorationRequest | null>(null);
  const autoPicked = useRef(false);
  const [cancelling, setCancelling] = useState<RestorationRequest | null>(null);
  const [retrying, setRetrying] = useState<RestorationRequest | null>(null);
  const retryKeys = useRef(new Map<number, string>());
  const [dragging, setDragging] = useState(false);
  const selection = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const prepared = useRef<{ file: File; upload: RestorationUpload } | null>(null);
  const attempt = useRef<{ uploadId: number; mode: RestorationMode; key: string } | null>(null);
  const stop = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ids = { file: useId(), rights: useId(), sharing: useId(), modes: useId() };

  const selectedDetail = useRestorationRequestDetail(
    clanId,
    selected?.requestId ?? null,
    selected !== null,
  );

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
  useEffect(() => {
    if (autoPicked.current || selected || file || page !== 0 || statusFilter) return;
    const latestDone = list.find((item) => item.status === 'DONE');
    if (!latestDone) return;
    autoPicked.current = true;
    setSelected(latestDone);
  }, [list, selected, file, page, statusFilter]);
  const listMatch = selected
    ? list.find((request) => request.requestId === selected.requestId)
    : undefined;
  const current = selected ? (selectedDetail.data ?? listMatch ?? selected) : null;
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
    setLastUpload(null);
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
      setDimensions(size);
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
    setDimensions(null);
    setRights(false);
    setSharing(false);
    setLastUpload(null);
    setConsentError('');
    setFailure(null);
    prepared.current = null;
    attempt.current = null;
  }
  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    void accept(event.dataTransfer.files[0]);
  }

  async function checkPendingUpload() {
    if (!file || !lastUpload || busy) return;
    setStage('checking-upload');
    setFailure(null);
    setNotice('');
    try {
      let checked = await repository.uploadStatus(clanId, lastUpload.uploadId);
      setLastUpload(checked);
      if (checked.status === 'PENDING') {
        checked = await repository.finalize(clanId, checked);
        setLastUpload(checked);
      }
      if (checked.status === 'VERIFIED') {
        prepared.current = { file, upload: checked };
        setNotice('Hệ thống đã xác nhận tệp ảnh vừa tải lên. Bạn có thể bấm gửi phục hồi.');
      } else {
        setNotice(`Trạng thái tải lên hiện tại: ${label(uploadStatusLabels, checked.status)}.`);
      }
    } catch (error) {
      setFailure({ error, stage: 'upload' });
    } finally {
      setStage('idle');
    }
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
        upload = await repository.prepare(clanId, file, controller.signal, (ticket) =>
          setLastUpload(ticket),
        );
        prepared.current = { file, upload };
        setLastUpload(upload);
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
      setStatusFilter('');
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
  const retry = useMutation({
    mutationFn: (request: RestorationRequest) => {
      const key = retryKeys.current.get(request.requestId) ?? newRequestKey();
      retryKeys.current.set(request.requestId, key);
      return repository.retry(clanId, request.requestId, key);
    },
    onSuccess: (created, previous) => {
      retryKeys.current.delete(previous.requestId);
      setRetrying(null);
      setSelected(created);
      setStatusFilter('');
      setPage(0);
      setNotice(`Đã gửi chạy lại thành yêu cầu #${created.requestId}; hệ thống giữ 1 lượt.`);
    },
    onSettled: () => void refresh(),
  });

  const stepState = current
    ? current.status === 'DONE'
      ? 4
      : movingStatuses.has(current.status)
        ? 3
        : 2
    : stage !== 'idle'
      ? 3
      : file && rights && sharing
        ? 2
        : file
          ? 1
          : 0;

  return (
    <div className="api-restoration-shell">
      <ol className="api-restoration-steps" aria-label="Quy trình phục hồi ảnh">
        <li data-state={stepState >= 1 ? 'done' : 'active'}>1. Chọn ảnh gốc</li>
        <li data-state={stepState >= 2 ? 'done' : stepState === 1 ? 'active' : 'pending'}>
          2. Cách phục hồi
        </li>
        <li data-state={stepState >= 4 ? 'done' : stepState === 3 ? 'active' : 'pending'}>
          3. Xác nhận &amp; gửi
        </li>
        <li data-state={stepState >= 4 ? 'active' : 'pending'}>4. Đối chiếu &amp; tải về</li>
      </ol>

      <div className="api-restoration-layout">
        <div className="api-restoration-controls">
          <UsageCard usage={usage} />
          <section className="card api-restoration-section" aria-labelledby={`${ids.file}-title`}>
            <h2 id={`${ids.file}-title`}>1. Chọn ảnh cần phục hồi</h2>
            {file ? (
              <div className="api-restoration-chosen">
                {preview ? (
                  <img className="api-restoration-thumb" src={preview} alt="" />
                ) : (
                  <ImagePlus size={18} aria-hidden="true" />
                )}
                <span>
                  <strong>{file.name}</strong>
                  <small>
                    {(file.size / 1024 / 1024).toLocaleString('vi-VN', {
                      maximumFractionDigits: 2,
                    })}{' '}
                    MB
                    {dimensions ? ` · ${dimensions.width} × ${dimensions.height} px` : ''}
                  </small>
                </span>
                <div className="api-restoration-chosen-actions">
                  <button
                    type="button"
                    className="text-link api-restoration-text-button"
                    onClick={() => input.current?.click()}
                    disabled={busy}
                  >
                    Đổi ảnh
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Bỏ ảnh đã chọn"
                    onClick={clearFile}
                    disabled={busy}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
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
                <span>Một ảnh JPG hoặc PNG tĩnh, tối đa 10 MB và 20 megapixel.</span>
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
            {lastUpload && lastUpload.status !== 'VERIFIED' && (
              <div className="api-restoration-upload-status">
                <span>
                  Tệp tải lên #{lastUpload.uploadId}:{' '}
                  <strong>{label(uploadStatusLabels, lastUpload.status)}</strong>
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => void checkPendingUpload()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  {stage === 'checking-upload' ? 'Đang kiểm tra…' : 'Kiểm tra lại tệp'}
                </button>
              </div>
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
            refreshing={selectedDetail.isFetching}
            onRefresh={() => void selectedDetail.refetch()}
            onCancel={() => {
              if (!current) return;
              cancel.reset();
              setCancelling(current);
            }}
          />
          <section
            className="card api-restoration-section"
            aria-labelledby="restoration-list-title"
          >
            <div className="api-restoration-list-head">
              <div>
                <h2 id="restoration-list-title">Yêu cầu đã gửi</h2>
                {requests.data && (
                  <p className="api-restoration-list-count">
                    {requests.data.totalElements} yêu cầu
                    {statusFilter ? ` · ${label(statusLabels, statusFilter)}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="button button-secondary"
                disabled={requests.isFetching}
                onClick={() => void refresh()}
              >
                <RefreshCw size={15} aria-hidden="true" />
                Làm mới
              </button>
            </div>
            <div className="api-restoration-filters" role="group" aria-label="Lọc theo trạng thái">
              {statusFilters.map((filter) => (
                <button
                  key={filter.value || 'ALL'}
                  type="button"
                  className="api-restoration-filter"
                  aria-pressed={statusFilter === filter.value}
                  onClick={() => {
                    setStatusFilter(filter.value);
                    setPage(0);
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>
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
              <div className="api-restoration-list-empty">
                <p className="muted">
                  {statusFilter
                    ? `Không có yêu cầu nào ở trạng thái “${label(statusLabels, statusFilter)}”.`
                    : 'Chưa có yêu cầu nào. Ảnh bạn gửi sẽ hiện ở đây cùng trạng thái xử lý.'}
                </p>
                {statusFilter && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setStatusFilter('');
                      setPage(0);
                    }}
                  >
                    Xem tất cả yêu cầu
                  </button>
                )}
              </div>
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
                      onRetry={() => {
                        retry.reset();
                        setRetrying(request);
                      }}
                      retrying={retry.isPending && retry.variables?.requestId === request.requestId}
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
            Ảnh chưa được gửi tới dịch vụ AI. Hủy thì hệ thống hoàn 1 lượt; ảnh gốc vẫn nằm trong
            kho riêng của dòng họ.
          </p>
        </ConfirmDialog>
        <ConfirmDialog
          open={retrying !== null}
          title="Tạo lại yêu cầu phục hồi này?"
          confirmLabel="Tạo lại (trừ 1 lượt)"
          cancelLabel="Để sau"
          pending={retry.isPending}
          error={retry.error ? asRefusal(retry.error) : undefined}
          onConfirm={() => retrying && retry.mutate(retrying)}
          onClose={() => {
            setRetrying(null);
            retry.reset();
          }}
        >
          <p>
            Hệ thống sẽ dùng lại ảnh gốc để tạo yêu cầu phục hồi mới và trừ 1 lượt phục hồi (được
            hoàn lại nếu xử lý thất bại).
          </p>
        </ConfirmDialog>
      </div>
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
  const { isOwner } = useActiveClan();
  const counts = usage.data;
  if (!counts) return null;
  const used = Math.min(counts.limit, counts.consumed + counts.reserved);
  const percent = counts.limit > 0 ? Math.round((used / counts.limit) * 100) : 0;
  return (
    <section className="card api-restoration-usage" aria-labelledby="restoration-usage-title">
      <div>
        <h2 id="restoration-usage-title">Lượt phục hồi</h2>
        <p>Lượt dùng chung cho cả dòng họ. Bạn chỉ xem và quản lý yêu cầu của mình.</p>
        {counts.periodId == null ? (
          <p>
            {counts.limit > 0
              ? 'Lượt phục hồi mua riêng của dòng họ.'
              : 'Dòng họ chưa có lượt phục hồi ảnh.'}
          </p>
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
      {counts.limit > 0 && (
        <div
          className="api-restoration-usage-bar"
          role="progressbar"
          aria-label="Mức sử dụng lượt phục hồi"
          aria-valuemin={0}
          aria-valuemax={counts.limit}
          aria-valuenow={used}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
      {counts.limit > 0 && (
        <p className="api-restoration-fine-print">
          Đã dùng {counts.consumed} lượt · Đang giữ {counts.reserved} lượt cho yêu cầu chưa xong
        </p>
      )}
      {counts.remaining < 1 &&
        (isOwner ? (
          <Link className="text-link" to="/subscription">
            Xem gói dịch vụ
          </Link>
        ) : (
          <p>Hãy nhờ chủ dòng họ mua thêm lượt phục hồi.</p>
        ))}
    </section>
  );
}

function Comparison({
  clanId,
  request,
  preview,
  fileName,
  refreshing,
  onRefresh,
  onCancel,
}: {
  clanId: number;
  request: RestorationRequest | null;
  preview: string | null;
  fileName: string;
  refreshing: boolean;
  onRefresh: () => void;
  onCancel: () => void;
}) {
  const [viewMode, setViewMode] = useState<'side' | 'slider'>('side');
  const [split, setSplit] = useState(50);
  const requestId = request?.requestId ?? null;
  const original = useRestorationImage(clanId, requestId, 'original', request !== null);
  const result = useRestorationImage(clanId, requestId, 'result', request?.status === 'DONE');
  const extension =
    result.data?.type === 'image/jpeg'
      ? 'jpg'
      : result.data?.type === 'image/webp'
        ? 'webp'
        : 'png';
  const origExt = original.data?.type === 'image/jpeg' ? 'jpg' : 'png';
  const canSlide = request?.status === 'DONE' && Boolean(original.url) && Boolean(result.url);
  const effectiveView = canSlide ? viewMode : 'side';
  const reason = request ? failureLabel(request.errorCode) : undefined;

  return (
    <section className="card api-restoration-compare" aria-labelledby="restoration-compare-title">
      <div className="api-restoration-compare-head">
        <div>
          <h2 id="restoration-compare-title">Đối chiếu ảnh</h2>
          {request && (
            <span className="muted">
              Yêu cầu #{request.requestId} · {label(modeLabels, request.mode)}
            </span>
          )}
        </div>
        <div className="inline-actions">
          {canSlide && (
            <div className="api-restoration-view-switch" role="group" aria-label="Kiểu đối chiếu">
              <button
                type="button"
                className="api-restoration-filter"
                aria-pressed={effectiveView === 'side'}
                onClick={() => setViewMode('side')}
              >
                <Columns2 size={14} aria-hidden="true" />
                Song song
              </button>
              <button
                type="button"
                className="api-restoration-filter"
                aria-pressed={effectiveView === 'slider'}
                onClick={() => setViewMode('slider')}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                Kéo so sánh
              </button>
            </div>
          )}
          {request && (
            <button
              type="button"
              className="button button-secondary api-restoration-refresh-one"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Cập nhật
            </button>
          )}
        </div>
      </div>

      {effectiveView === 'slider' && canSlide ? (
        <div className="api-restoration-slider-wrap">
          <div className="api-restoration-slider-stage">
            <img
              src={result.url!}
              alt={`Bản phục hồi do AI xử lý của yêu cầu #${request!.requestId}`}
            />
            <div
              className="api-restoration-slider-overlay"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
              aria-hidden="true"
            >
              <img src={original.url!} alt="" />
            </div>
            <span className="api-restoration-slider-tag is-left">Bản gốc</span>
            <span className="api-restoration-slider-tag is-right">Bản phục hồi</span>
            <span
              className="api-restoration-slider-line"
              style={{ left: `${split}%` }}
              aria-hidden="true"
            >
              <span>↔</span>
            </span>
          </div>
          <label className="api-restoration-slider-control">
            <span>Kéo thanh để đối chiếu bản gốc và bản phục hồi ({split}%)</span>
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label="Thanh kéo đối chiếu bản gốc và bản phục hồi"
              aria-valuetext={`${split}% bản gốc, ${100 - split}% bản phục hồi`}
              onChange={(event) => setSplit(Number(event.target.value))}
            />
          </label>
          <div className="inline-actions">
            <a
              className="button button-secondary"
              href={original.url!}
              download={`anh-goc-${request!.requestId}.${origExt}`}
            >
              <Download size={16} aria-hidden="true" />
              Tải ảnh gốc
            </a>
            <a
              className="button button-primary"
              href={result.url!}
              download={`phuc-hoi-${request!.requestId}.${extension}`}
            >
              <Download size={16} aria-hidden="true" />
              Tải bản phục hồi
            </a>
          </div>
        </div>
      ) : (
        <div className="api-restoration-panels">
          <figure className="api-restoration-panel">
            <figcaption>Bản gốc</figcaption>
            {request ? (
              original.url ? (
                <>
                  <img src={original.url} alt={`Ảnh gốc của yêu cầu #${request.requestId}`} />
                  <a
                    className="button button-secondary"
                    href={original.url}
                    download={`anh-goc-${request.requestId}.${origExt}`}
                  >
                    <Download size={16} aria-hidden="true" />
                    Tải ảnh gốc
                  </a>
                </>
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
      )}

      {request && (
        <div className="api-restoration-detail-box">
          <div className="api-restoration-detail-row">
            <span className="api-restoration-status" data-status={request.status}>
              {label(statusLabels, request.status)}
            </span>
            <span>{label(quotaLabels, request.quotaState)}</span>
            <span>Gửi lúc {formatMoment(request.queuedAt) || 'chưa rõ'}</span>
            {request.completedAt && <span>Xong lúc {formatMoment(request.completedAt)}</span>}
          </div>
          <p className="api-restoration-request-note">
            {statusNote(request)}
            {reason ? ` Lý do: ${reason}` : ''}
          </p>
          {request.status === 'PENDING' && (
            <div>
              <button type="button" className="button button-secondary" onClick={onCancel}>
                Hủy yêu cầu
              </button>
            </div>
          )}
          {request.status === 'DONE' && request.hasResult && (
            <RestorationAlbumAction key={request.requestId} clanId={clanId} request={request} />
          )}
        </div>
      )}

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
  onRetry,
  retrying,
}: {
  request: RestorationRequest;
  selected: boolean;
  onSelect: () => void;
  onCancel: () => void;
  onRetry: () => void;
  retrying: boolean;
}) {
  const reason = failureLabel(request.errorCode);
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
            {selected ? 'Đang xem' : request.status === 'FAILED' ? 'Xem ảnh gốc' : 'Xem ảnh'}
          </button>
          {request.status === 'PENDING' && (
            <button type="button" className="button button-secondary" onClick={onCancel}>
              Hủy yêu cầu
            </button>
          )}
          {(request.status === 'FAILED' || request.status === 'DONE') && (
            <button
              type="button"
              className="button button-primary"
              disabled={retrying}
              onClick={onRetry}
            >
              {retrying ? 'Đang tạo lại…' : 'Tạo lại'}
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
