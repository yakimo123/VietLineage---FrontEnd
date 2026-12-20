import { useQuery } from '@tanstack/react-query';
import { backendWebsiteRepository } from '@/features/backend-website/repository';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  ImagePlus,
  Music,
  ShieldCheck,
  Trash2,
  Video,
} from 'lucide-react';
import { checkImage } from '@/shared/api/image-upload';
import { readImageFile } from '@/shared/lib/image-file';
import { useNativeCommand } from '@/features/backend-common';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, problemKind } from '@/features/backend-workspace/WorkspaceStates';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { useTreeFacts } from '@/features/backend-members/queries';
import { ApiError } from '@/shared/api/client';
import '@/features/backend-members/api-members.css';
import {
  albumInputSchema,
  ALBUM_NAME_MAX,
  canChangeAsset,
  captionSchema,
  fileSizeText,
  mediaTypeLabels,
  previewAddress,
  TEXT_MAX,
  wallDate,
  webAddress,
  type MediaAlbum,
  type MediaAsset,
} from './model';
import { heritageRepository as repository } from './repository';
import { useAlbumChoices, useReadableAsset, useRefreshHeritage } from './queries';
import { AlbumBranchField } from './AlbumBranchField';

/**
 * A refusal the person can act on (file in use, album not empty, name taken) reads as "not done"
 * with the server's reason, not as "the data just changed".
 */
export function asRefusal(error: unknown) {
  return error instanceof ApiError && error.status === 409 ? new Error(error.message) : error;
}

/** Why a change inside a dialog was not saved, worded for a change rather than a page load. */
function ActionProblem({ error }: { error: unknown }) {
  const shown = asRefusal(error);
  const kind = problemKind(shown);
  return (
    <WorkspaceProblem
      error={shown}
      compact
      scope="tư liệu này"
      title={
        kind === 'denied'
          ? 'Bạn chưa có quyền làm việc này'
          : kind === 'other'
            ? 'Chưa thực hiện được'
            : undefined
      }
      description={kind === 'denied' && shown instanceof Error ? shown.message : undefined}
    />
  );
}

/** Create an album, or rename one / change its description. The cover is kept as it is. */
export function AlbumDialog({
  clanId,
  album,
  onClose,
  onSaved,
}: {
  clanId: number;
  album?: MediaAlbum;
  onClose: () => void;
  onSaved: (album: MediaAlbum) => void;
}) {
  const [branch, setBranch] = useState('');
  const [name, setName] = useState(album?.name ?? '');
  const [description, setDescription] = useState(album?.description ?? '');
  const [problem, setProblem] = useState('');
  const command = useNativeCommand();
  const nameId = useId();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = albumInputSchema.safeParse({
      name,
      description,
      coverUrl: album?.coverUrl ?? null,
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Thông tin album chưa hợp lệ.');
      return;
    }
    setProblem('');
    void command.run(
      () =>
        album
          ? repository.updateAlbum(clanId, album.id, parsed.data)
          : repository.createAlbum(clanId, {
              ...parsed.data,
              branchId: branch ? Number(branch) : null,
            }),
      onSaved,
    );
  }
  return (
    <PanelDialog
      eyebrow="THƯ VIỆN DI SẢN"
      title={album ? 'Sửa album' : 'Tạo album'}
      busy={command.pending}
      onClose={onClose}
    >
      <form className="api-heritage-form" noValidate onSubmit={submit}>
        <label className="field" htmlFor={nameId}>
          Tên album
          <input
            id={nameId}
            className="input"
            value={name}
            maxLength={ALBUM_NAME_MAX}
            required
            autoFocus
            disabled={command.pending}
            placeholder="Ví dụ: Giỗ tổ năm 2026"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          Mô tả (không bắt buộc)
          <textarea
            className="textarea"
            rows={3}
            value={description}
            maxLength={TEXT_MAX}
            disabled={command.pending}
            placeholder="Album này lưu những gì, của dịp nào…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {!album && (
          <AlbumBranchField value={branch} onChange={setBranch} disabled={command.pending} />
        )}
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        {command.error ? <ActionProblem error={command.error} /> : null}
        <div className="inline-actions dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={command.pending}
            onClick={onClose}
          >
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={command.pending}>
            {command.pending ? 'Đang lưu…' : album ? 'Lưu thay đổi' : 'Tạo album'}
          </button>
        </div>
      </form>
    </PanelDialog>
  );
}

const MAX_BATCH = 10;
type Upload = {
  key: string;
  file: File;
  problem: string | null;
  state: 'waiting' | 'sending' | 'done' | 'failed';
  message?: string;
};

/** Pictures go straight to the storage the server signs for, then into this album. */
export function UploadDialog({
  clanId,
  albumId,
  albumName,
  onClose,
  onUploaded,
}: {
  clanId: number;
  albumId: number;
  albumName: string;
  onClose: () => void;
  /** Called after each batch, with how many pictures were added. */
  onUploaded: (added: number) => void;
}) {
  const { userId } = useActiveClan();
  const sharing = useQuery({
    queryKey: ['api', userId, 'site-selection', clanId],
    queryFn: ({ signal }) => backendWebsiteRepository.contentSelection(clanId, signal),
    retry: false,
    staleTime: 0,
  });
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [caption, setCaption] = useState('');
  const [problem, setProblem] = useState('');
  const [running, setRunning] = useState(false);
  const [checking, setChecking] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const inputId = useId();
  useEffect(() => () => abort.current?.abort(), []);
  const ready = uploads.filter((item) => !item.problem && item.state === 'waiting');
  const finished =
    uploads.length > 0 && uploads.every((item) => item.state !== 'waiting' || item.problem);
  async function choose(list: File[]) {
    if (!list.length) return;
    setChecking(true);
    setProblem(
      list.length > MAX_BATCH
        ? `Mỗi lần chọn tối đa ${MAX_BATCH} ảnh; đã giữ ${MAX_BATCH} ảnh đầu.`
        : '',
    );
    try {
      const next: Upload[] = [];
      for (const file of list.slice(0, MAX_BATCH)) {
        let problem = file.size ? checkImage(file, 'MEDIA_ASSET') : null;
        if (!problem) {
          try {
            await readImageFile(file);
          } catch (error) {
            problem = error instanceof Error ? error.message : 'Chưa đọc được ảnh.';
          }
        }
        next.push({
          key: `${next.length}-${file.name}-${file.size}`,
          file,
          problem,
          state: 'waiting',
        });
      }
      setUploads(next);
    } finally {
      setChecking(false);
    }
  }
  async function send() {
    const text = captionSchema.safeParse(caption);
    if (!text.success) {
      setProblem(text.error.issues[0]?.message ?? 'Chú thích chưa hợp lệ.');
      return;
    }
    setProblem('');
    setRunning(true);
    const controller = new AbortController();
    abort.current = controller;
    let added = 0;
    for (const item of ready) {
      if (controller.signal.aborted) break;
      setUploads((current) =>
        current.map((entry) => (entry.key === item.key ? { ...entry, state: 'sending' } : entry)),
      );
      try {
        await repository.addImage(clanId, albumId, item.file, text.data, controller.signal);
        added += 1;
        setUploads((current) =>
          current.map((entry) => (entry.key === item.key ? { ...entry, state: 'done' } : entry)),
        );
      } catch (error) {
        if (controller.signal.aborted) break;
        const message = error instanceof Error ? error.message : 'Chưa gửi được ảnh này.';
        setUploads((current) =>
          current.map((entry) =>
            entry.key === item.key ? { ...entry, state: 'failed', message } : entry,
          ),
        );
      }
    }
    if (controller.signal.aborted) return;
    setRunning(false);
    if (added) onUploaded(added);
  }
  const allDone = finished && uploads.every((item) => item.state === 'done');
  return (
    <PanelDialog
      eyebrow={`ALBUM · ${albumName}`}
      title="Tải ảnh lên"
      busy={running}
      onClose={onClose}
    >
      <div className="api-heritage-form">
        <label className="api-heritage-drop" htmlFor={inputId}>
          <ImagePlus size={26} aria-hidden="true" />
          <strong>Chọn ảnh từ máy</strong>
          <span>JPG, PNG hoặc WebP, mỗi ảnh tối đa 20 MB, tối đa {MAX_BATCH} ảnh một lần.</span>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={running || checking}
            onChange={(event) => {
              void choose(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = '';
            }}
          />
        </label>
        {uploads.length > 0 && (
          <ul className="api-heritage-upload-list" aria-label="Ảnh đã chọn">
            {uploads.map((item) => (
              <li key={item.key} data-state={item.problem ? 'failed' : item.state}>
                <span className="api-heritage-upload-name">{item.file.name}</span>
                <span className="api-heritage-upload-state">
                  {item.problem ??
                    (item.state === 'waiting'
                      ? fileSizeText(item.file.size)
                      : item.state === 'sending'
                        ? 'Đang gửi…'
                        : item.state === 'done'
                          ? 'Đã thêm vào album'
                          : item.message)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <label className="field">
          Chú thích chung (không bắt buộc)
          <textarea
            className="textarea"
            rows={2}
            value={caption}
            maxLength={TEXT_MAX}
            disabled={running || allDone}
            placeholder="Ví dụ: Dâng hương ban thờ tổ, rằm tháng Giêng"
            onChange={(event) => setCaption(event.target.value)}
          />
        </label>
        <p className="api-heritage-privacy">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>
            {sharing.data?.guestAlbumIds.includes(albumId)
              ? 'Album này được chọn cho khách xem. Ảnh tải lên có thể hiện ngay trên trang dòng họ mà không qua duyệt.'
              : 'Nếu album được chia sẻ với khách, ảnh có thể hiện ngay trên trang dòng họ. Chỉ tải lên ảnh bạn được phép chia sẻ.'}
          </span>
        </p>
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="inline-actions dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={running}
            onClick={onClose}
          >
            {finished ? 'Đóng' : 'Hủy'}
          </button>
          {!allDone && (
            <button
              type="button"
              className="button button-primary"
              disabled={running || checking || !ready.length}
              onClick={() => void send()}
            >
              {running
                ? 'Đang tải lên…'
                : checking
                  ? 'Đang kiểm tra ảnh…'
                  : ready.length > 1
                    ? `Tải ${ready.length} ảnh lên`
                    : 'Tải ảnh lên'}
            </button>
          )}
        </div>
      </div>
    </PanelDialog>
  );
}

function TypeIcon({ asset, size = 28 }: { asset: MediaAsset; size?: number }) {
  if (asset.mediaType === 'VIDEO') return <Video size={size} aria-hidden="true" />;
  if (asset.mediaType === 'AUDIO') return <Music size={size} aria-hidden="true" />;
  return <FileText size={size} aria-hidden="true" />;
}

/** One file in a grid: its picture, or its kind when there is nothing to draw. */
export function MediaTile({
  asset,
  onOpen,
  children,
}: {
  asset: MediaAsset;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const [broken, setBroken] = useState(false);
  const preview = broken ? null : previewAddress(asset);
  const label = asset.caption?.trim() || `${mediaTypeLabels[asset.mediaType]} không có chú thích`;
  const picture = preview ? (
    <img
      src={preview}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  ) : (
    <span className="api-heritage-tile-kind">
      <TypeIcon asset={asset} />
      {mediaTypeLabels[asset.mediaType]}
    </span>
  );
  return (
    <article className="api-heritage-tile">
      {onOpen ? (
        <button
          type="button"
          className="api-heritage-tile-picture"
          aria-label={`Xem ${label}`}
          onClick={onOpen}
        >
          {picture}
        </button>
      ) : (
        <span className="api-heritage-tile-picture">{picture}</span>
      )}
      <div className="api-heritage-tile-text">
        <p className={asset.caption ? '' : 'muted'}>
          {asset.caption?.trim() || 'Chưa có chú thích'}
        </p>
        <small>{[asset.uploaderName, wallDate(asset.createdAt)].filter(Boolean).join(' · ')}</small>
        {children}
      </div>
    </article>
  );
}

function MediaStage({ asset }: { asset: MediaAsset }) {
  const [broken, setBroken] = useState(false);
  const file = webAddress(asset.viewUrl ?? asset.fileUrl);
  const preview = previewAddress(asset);
  if (asset.mediaType === 'IMAGE' && file && !broken)
    return (
      <img
        className="api-heritage-stage-image"
        src={file}
        alt={asset.caption?.trim() || 'Ảnh trong thư viện di sản'}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  if (asset.mediaType === 'VIDEO' && file)
    return (
      <video
        className="api-heritage-stage-image"
        src={file}
        poster={preview ?? undefined}
        controls
        preload="metadata"
      />
    );
  if (asset.mediaType === 'AUDIO' && file) return <audio src={file} controls preload="metadata" />;
  return (
    <div className="api-heritage-stage-file">
      <TypeIcon asset={asset} size={40} />
      <p>
        {broken
          ? 'Chưa hiện được ảnh này.'
          : `${mediaTypeLabels[asset.mediaType]} không xem trước được trên trang.`}
      </p>
      {file && (
        <a
          className="button button-secondary"
          href={file}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={15} aria-hidden="true" />
          Mở tệp
        </a>
      )}
    </div>
  );
}

type Done = 'changed' | 'moved' | 'deleted';
type Command = ReturnType<typeof useNativeCommand>;

/**
 * One file at full size with what this account may do to it. The uploader edits their own file;
 * the clan owner also sets album covers and links files to people of the tree.
 */
export function AssetViewer({
  clanId,
  album,
  assets,
  index,
  owner,
  userId,
  onIndex,
  onClose,
  onDone,
}: {
  clanId: number;
  album: MediaAlbum;
  assets: MediaAsset[];
  index: number;
  owner: boolean;
  userId: string;
  onIndex: (index: number) => void;
  onClose: () => void;
  onDone: (result: Done, message: string) => void;
}) {
  const selected = assets[index]!;
  const readable = useReadableAsset(clanId, selected.id);
  const command = useNativeCommand();
  const denied =
    command.error instanceof ApiError && [401, 403, 404].includes(command.error.status);
  const refresh = useRefreshHeritage(clanId, false);
  const deniedRead =
    readable.error instanceof ApiError && [401, 403, 404].includes(readable.error.status);
  useEffect(() => {
    if (deniedRead || denied) void refresh();
  }, [deniedRead, denied, refresh]);
  if (readable.isPending || readable.isError || !readable.data || denied)
    return (
      <PanelDialog title="Tư liệu trong album" onClose={onClose}>
        {readable.isPending ? (
          <p role="status">Đang tải tư liệu…</p>
        ) : (
          <WorkspaceProblem
            error={denied ? command.error : readable.error}
            scope="tư liệu này"
            retry={denied ? undefined : () => void readable.refetch()}
          />
        )}
      </PanelDialog>
    );
  const asset = readable.data;
  const show = (next: number) => {
    command.clear();
    onIndex(next);
  };
  return (
    <PanelDialog
      eyebrow={`ALBUM · ${album.name}`}
      title={asset.caption?.trim() || `${mediaTypeLabels[asset.mediaType]} trong album`}
      busy={command.pending}
      wide
      onClose={onClose}
    >
      <div className="api-heritage-viewer">
        <div className="api-heritage-stage">
          <MediaStage key={asset.id} asset={asset} />
          {assets.length > 1 && (
            <div className="api-heritage-stage-nav">
              <button
                type="button"
                className="api-heritage-icon-button"
                aria-label="Tư liệu trước"
                disabled={command.pending || index === 0}
                onClick={() => show(index - 1)}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <span>
                {index + 1}/{assets.length}
              </span>
              <button
                type="button"
                className="api-heritage-icon-button"
                aria-label="Tư liệu sau"
                disabled={command.pending || index === assets.length - 1}
                onClick={() => show(index + 1)}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <AssetActions
          key={asset.id}
          clanId={clanId}
          album={album}
          asset={asset}
          owner={owner}
          userId={userId}
          command={command}
          onDone={onDone}
        />
      </div>
    </PanelDialog>
  );
}

function AssetActions({
  clanId,
  album,
  asset,
  owner,
  userId,
  command,
  onDone,
}: {
  clanId: number;
  album: MediaAlbum;
  asset: MediaAsset;
  owner: boolean;
  userId: string;
  command: Command;
  onDone: (result: Done, message: string) => void;
}) {
  const mayChange = canChangeAsset(asset, userId, owner);
  const [caption, setCaption] = useState(asset.caption ?? '');
  const [target, setTarget] = useState('');
  const [person, setPerson] = useState<number | null>(null);
  const [attached, setAttached] = useState<{ id: number; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { tree } = useActiveClan();
  const facts = useTreeFacts(owner ? tree?.id : undefined);
  const choices = useAlbumChoices(clanId, mayChange);
  const others = (choices.data?.content ?? []).filter((item) => item.id !== album.id);
  const people = (facts.facts?.graph.nodes ?? []).filter((node) => !node.archived);
  const busy = command.pending;
  const isCover = Boolean(album.coverUrl) && album.coverUrl === asset.fileUrl;
  const captionChanged = caption.trim() !== (asset.caption ?? '').trim();
  return (
    <aside className="api-heritage-viewer-side">
      <dl className="api-heritage-facts">
        <div>
          <dt>Người tải lên</dt>
          <dd>{asset.uploaderName || 'Chưa rõ'}</dd>
        </div>
        <div>
          <dt>Ngày thêm</dt>
          <dd>{wallDate(asset.createdAt) || 'Chưa rõ'}</dd>
        </div>
        <div>
          <dt>Loại tệp</dt>
          <dd>
            {mediaTypeLabels[asset.mediaType]}
            {asset.fileSize ? ` · ${fileSizeText(asset.fileSize)}` : ''}
          </dd>
        </div>
      </dl>
      {command.error && !confirmDelete ? <ActionProblem error={command.error} /> : null}
      {mayChange ? (
        <form
          className="api-heritage-side-block"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = captionSchema.safeParse(caption);
            if (!parsed.success) return;
            void command.run(
              () => repository.updateAsset(clanId, asset.id, { caption: parsed.data }),
              () => onDone('changed', 'Đã lưu chú thích.'),
            );
          }}
        >
          <label className="field">
            Chú thích
            <textarea
              className="textarea"
              rows={2}
              value={caption}
              maxLength={TEXT_MAX}
              disabled={busy}
              onChange={(event) => setCaption(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="button button-secondary"
            disabled={busy || !captionChanged}
          >
            Lưu chú thích
          </button>
        </form>
      ) : (
        <p className="api-heritage-side-note">
          Chỉ người tải lên hoặc chủ dòng họ sửa, chuyển hay xóa được tư liệu này.
        </p>
      )}
      {mayChange && others.length > 0 && (
        <div className="api-heritage-side-block">
          <label className="field">
            Chuyển sang album
            <select
              className="select"
              value={target}
              disabled={busy}
              onChange={(event) => setTarget(event.target.value)}
            >
              <option value="">Chọn album…</option>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || !target}
            onClick={() => {
              const next = others.find((item) => String(item.id) === target);
              if (!next) return;
              void command.run(
                () => repository.updateAsset(clanId, asset.id, { albumId: next.id }),
                () => onDone('moved', `Đã chuyển sang album “${next.name}”.`),
              );
            }}
          >
            Chuyển
          </button>
        </div>
      )}
      {owner && asset.mediaType === 'IMAGE' && webAddress(asset.fileUrl) && (
        <div className="api-heritage-side-block">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || isCover}
            onClick={() =>
              void command.run(
                () =>
                  repository.updateAlbum(clanId, album.id, {
                    name: album.name,
                    description: album.description ?? null,
                    coverUrl: asset.fileUrl,
                  }),
                () => onDone('changed', 'Đã đặt làm ảnh bìa album.'),
              )
            }
          >
            {isCover ? 'Đang là ảnh bìa album' : 'Đặt làm ảnh bìa album'}
          </button>
        </div>
      )}
      {owner && (
        <div className="api-heritage-side-block">
          <MemberPicker
            label="Gắn vào hồ sơ thành viên"
            value={person}
            onChange={(value) => {
              setPerson(value);
              setAttached(null);
            }}
            people={people}
            generations={facts.facts?.generations.of}
            disabled={busy || !people.length}
            helper={
              facts.isPending
                ? 'Đang tải cây gia phả…'
                : tree
                  ? `Chọn người trong “${tree.name}”. Tư liệu sẽ hiện ở mục Thư viện ảnh của hồ sơ.`
                  : 'Dòng họ chưa có cây gia phả để chọn người.'
            }
          />
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || person === null}
            onClick={() => {
              if (person === null) return;
              const chosen = {
                id: person,
                name: facts.facts?.byId.get(person)?.fullName ?? 'thành viên',
              };
              void command.run(
                () => repository.attachToMember(clanId, asset.id, chosen.id),
                () => {
                  setPerson(null);
                  setAttached(chosen);
                },
              );
            }}
          >
            Gắn vào hồ sơ
          </button>
          {attached && (
            <p className="api-heritage-notice" role="status">
              Đã gắn vào hồ sơ {attached.name}.{' '}
              <Link className="text-link" to={`/members/${attached.id}?tab=photos`}>
                Xem hồ sơ
              </Link>
            </p>
          )}
        </div>
      )}
      {mayChange && (
        <button
          type="button"
          className="button button-ghost api-heritage-delete"
          disabled={busy}
          onClick={() => {
            command.clear();
            setConfirmDelete(true);
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
          Xóa tư liệu
        </button>
      )}
      <ConfirmDialog
        open={confirmDelete}
        title="Xóa tư liệu này?"
        confirmLabel="Xóa tư liệu"
        cancelLabel="Giữ lại"
        danger
        pending={busy}
        error={confirmDelete ? asRefusal(command.error) : undefined}
        onClose={() => {
          setConfirmDelete(false);
          command.clear();
        }}
        onConfirm={() =>
          void command.run(
            () => repository.deleteAsset(clanId, asset.id),
            () => {
              setConfirmDelete(false);
              onDone('deleted', 'Đã xóa tư liệu khỏi album.');
            },
          )
        }
      >
        <p>
          Tư liệu sẽ bị xóa khỏi thư viện của dòng họ. Nếu tư liệu đang gắn với hồ sơ thành viên
          hoặc sự kiện, hãy gỡ ra trước.
        </p>
      </ConfirmDialog>
    </aside>
  );
}
