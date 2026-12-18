import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, FilePlus2, Newspaper, PenLine, Send, Trash2 } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { useListMotion } from '@/shared/lib/list-motion';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { backendWebsiteRepository as repository } from '../repository';
import {
  MAX_BLOCK_CAPTION_LENGTH,
  MAX_BLOCK_TEXT_LENGTH,
  MAX_POST_BLOCKS,
  MAX_POST_MEDIA_BLOCKS,
  audienceReaders,
  postStatusLabels,
  type BackendPost,
  type BackendWebsite,
} from '../model';
import { useManagedPosts } from '../queries';
import {
  ComposerBlocksEditor,
  CoverImageField,
  blocksEqualToInitial,
  initialDraftBlocks,
  serializeBlocks,
  type DraftBlock,
} from './WebsitePostMediaBlocks';
import { postSlug } from './website-text';

type Status = '' | 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
type Summary = {
  id: number;
  slug: string;
  title: string;
  status: keyof typeof postStatusLabels;
  version: number;
  publishedAt?: string | null;
};
const filters: { value: Status; label: string }[] = [
  { value: '', label: 'Tất cả' },
  { value: 'DRAFT', label: 'Bản nháp' },
  { value: 'PUBLISHED', label: 'Đã đăng' },
  { value: 'HIDDEN', label: 'Đã ẩn' },
];
const statusTone = {
  DRAFT: 'neutral',
  PUBLISHED: 'green',
  HIDDEN: 'gold',
  DELETED: 'neutral',
} as const;
const statusText = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã đăng',
  HIDDEN: 'Đang ẩn',
  DELETED: 'Đã xóa',
} as const;

/** Posts of the clan page: write, publish for members, hide, edit and remove. */
export function WebsitePosts({
  site,
  onChanged,
}: {
  site: BackendWebsite;
  onChanged: (text: string) => void;
}) {
  const { clanId, userId, tree } = useActiveClan();
  const scopeKey = `${userId}:${clanId}:${tree?.id ?? ''}:${site.id}`;
  const [confirmed, setConfirmed] = useState<{
    key: string;
    revision: number;
    scopeKey: string;
  }>();
  const [status, setStatus] = useState<Status>('');
  const filterGlide = useGlide<HTMLDivElement>(status);
  const lists = {
    '': useManagedPosts(clanId, ''),
    DRAFT: useManagedPosts(clanId, 'DRAFT'),
    PUBLISHED: useManagedPosts(clanId, 'PUBLISHED'),
    HIDDEN: useManagedPosts(clanId, 'HIDDEN'),
  };
  const list = lists[status];
  const rows: Summary[] = list.data?.pages.flatMap((page) => page.content) ?? [];
  const listRef = useListMotion<HTMLDivElement>({
    scopeKey,
    revision: rows.map((post) => post.id).join(','),
    layoutKey: status,
    enabled: list.isSuccess && !list.isError,
    pending: list.isFetching,
    confirmed: confirmed?.scopeKey === scopeKey ? confirmed : undefined,
  });
  const changed = (text: string, postId: number) => {
    // Only the returned, validated record identifies the saved row; list order is unchanged.
    setConfirmed((current) => ({
      key: String(postId),
      revision: (current?.revision ?? 0) + 1,
      scopeKey,
    }));
    onChanged(text);
  };
  const count = (value: Status) => lists[value].data?.pages[0]?.totalElements;
  const [composer, setComposer] = useState<{ post?: Summary } | null>(null);
  const [publishing, setPublishing] = useState<Summary | null>(null);
  const [hiding, setHiding] = useState<Summary | null>(null);
  const [removing, setRemoving] = useState<Summary | null>(null);
  const [reopening, setReopening] = useState<Summary | null>(null);
  const hide = useMutation({
    mutationFn: (post: Summary) => repository.hidePost(clanId, post.id, post.version),
    onSuccess: (post) => {
      setHiding(null);
      changed(`Đã ẩn bài “${post.title}”. Thành viên không còn thấy bài này.`, post.id);
    },
  });
  const remove = useMutation({
    mutationFn: (post: Summary) => repository.deletePost(clanId, post.id, post.version),
    onSuccess: () => {
      onChanged(`Đã xóa bài “${removing?.title ?? ''}”.`);
      setRemoving(null);
    },
  });
  const reopen = useMutation({
    mutationFn: (post: Summary) => repository.hidePost(clanId, post.id, post.version),
    onSuccess: (post) => {
      setReopening(null);
      changed(`Bài “${post.title}” đã tạm ẩn để chỉnh sửa.`, post.id);
      setComposer({ post });
    },
  });
  return (
    <>
      <div className="api-post-toolbar">
        <div
          ref={filterGlide.ref}
          className="api-segmented"
          role="radiogroup"
          aria-label="Lọc bài viết"
        >
          {filters.map((item) => (
            <button
              key={item.value || 'all'}
              type="button"
              role="radio"
              aria-checked={status === item.value}
              onClick={() => setStatus(item.value)}
            >
              {item.label}
              {count(item.value) !== undefined && <span>{count(item.value)}</span>}
            </button>
          ))}
          {filterGlide.pill}
        </div>
        <button type="button" className="button button-primary" onClick={() => setComposer({})}>
          <FilePlus2 size={16} aria-hidden="true" />
          Viết bài mới
        </button>
      </div>
      {hide.isError && <WorkspaceProblem error={hide.error} scope="bài viết" compact />}
      <div ref={listRef}>
        {list.isPending ? (
          <WorkspaceSkeleton rows={3} label="Đang tải bài viết…" />
        ) : list.isError ? (
          <WorkspaceProblem
            error={list.error}
            scope="bài viết"
            compact
            retry={() => void list.refetch()}
          />
        ) : rows.length ? (
          <ul className="api-post-list" data-post-results aria-busy={list.isFetching}>
            {rows.map((post) => (
              <li key={post.id} data-list-key={post.id}>
                <div>
                  <h3>
                    {post.title}
                    <Badge tone={statusTone[post.status]}>{statusText[post.status]}</Badge>
                  </h3>
                  <p>
                    {post.status === 'PUBLISHED' && post.publishedAt
                      ? `Đăng lúc ${formatServerDateTime(post.publishedAt, 'utc')}`
                      : post.status === 'HIDDEN'
                        ? `${site.visibility === 'PRIVATE' ? 'Thành viên' : 'Người xem trang'} không thấy bài này cho tới khi đăng lại.`
                        : 'Chỉ quản trị viên thấy bản nháp.'}
                  </p>
                </div>
                <div className="api-post-actions">
                  {post.status === 'PUBLISHED' ? (
                    <>
                      <Link
                        className="button button-ghost"
                        to={`/website?post=${encodeURIComponent(post.slug)}`}
                      >
                        <Eye size={15} aria-hidden="true" />
                        Xem
                      </Link>
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => setReopening(post)}
                      >
                        <PenLine size={15} aria-hidden="true" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={hide.isPending}
                        onClick={() => setHiding(post)}
                      >
                        <EyeOff size={15} aria-hidden="true" />
                        Ẩn bài
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => setComposer({ post })}
                      >
                        <PenLine size={15} aria-hidden="true" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => setRemoving(post)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                        Xóa
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => setPublishing(post)}
                      >
                        <Send size={15} aria-hidden="true" />
                        {post.status === 'HIDDEN' ? 'Đăng lại' : 'Đăng bài'}
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="api-post-empty">
            <Newspaper size={26} aria-hidden="true" />
            <strong>
              {status
                ? `Chưa có bài ở mục “${filters.find((item) => item.value === status)?.label}”`
                : 'Chưa có bài viết nào'}
            </strong>
            <p>
              Kể lại một buổi họp họ, thông báo lễ giỗ hay câu chuyện về ông bà để con cháu cùng
              đọc.
            </p>
            {!status && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setComposer({})}
              >
                <FilePlus2 size={16} aria-hidden="true" />
                Viết bài đầu tiên
              </button>
            )}
          </div>
        )}
      </div>
      {list.hasNextPage && (
        <button
          type="button"
          className="button button-ghost"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm bài cũ hơn'}
        </button>
      )}
      {composer && (
        <PostComposer
          site={site}
          post={composer.post}
          onClose={() => setComposer(null)}
          onSaved={(text, postId) => {
            setComposer(null);
            changed(text, postId);
          }}
        />
      )}
      {publishing && (
        <PublishPostDialog
          site={site}
          post={publishing}
          onClose={() => setPublishing(null)}
          onDone={(text, postId) => {
            setPublishing(null);
            changed(text, postId);
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(hiding)}
        title="Ẩn bài viết khỏi trang dòng họ?"
        confirmLabel={hide.isPending ? 'Đang ẩn…' : 'Ẩn bài'}
        pending={hide.isPending}
        error={hide.isError ? hide.error : undefined}
        onConfirm={() => hiding && hide.mutate(hiding)}
        onClose={() => {
          setHiding(null);
          hide.reset();
        }}
      >
        <p>
          Bài “{hiding?.title}” sẽ tạm ẩn khỏi trang dòng họ. Bạn có thể chỉnh sửa và đăng lại bất
          cứ lúc nào.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Xóa bài viết?"
        confirmLabel="Xóa bài"
        danger
        pending={remove.isPending}
        error={remove.isError ? remove.error : undefined}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => {
          setRemoving(null);
          remove.reset();
        }}
      >
        <p>
          Bài “{removing?.title}” sẽ bị xóa khỏi danh sách và không thể khôi phục. Bài đang là bản
          nháp hoặc đã ẩn nên người đọc trang dòng họ không thấy gì thay đổi.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(reopening)}
        title="Sửa bài đang hiển thị?"
        confirmLabel="Ẩn bài và sửa"
        pending={reopen.isPending}
        error={reopen.isError ? reopen.error : undefined}
        onConfirm={() => reopening && reopen.mutate(reopening)}
        onClose={() => {
          setReopening(null);
          reopen.reset();
        }}
      >
        <p>
          Bài đã đăng cần tạm ẩn trước khi sửa. Sau khi lưu, bài thành bản nháp; chọn “Đăng bài” để
          {site.visibility === 'PRIVATE' ? ' thành viên' : ' người xem trang'} đọc nội dung mới.
        </p>
      </ConfirmDialog>
    </>
  );
}

/** Who will read a post once it is published, for the page's current readers. */
function audienceLine(site: BackendWebsite) {
  const readers =
    site.visibility === 'PRIVATE'
      ? 'mọi thành viên đang hoạt động'
      : audienceReaders[site.visibility];
  return site.isPublished
    ? `Bài viết sẽ hiện ngay trên trang dòng họ cho ${readers}.`
    : `Trang dòng họ chưa xuất bản: bài sẽ hiện cho ${readers} khi trang được xuất bản.`;
}
const postAgreement = {
  PRIVATE: 'Tôi đã đọc lại bài và đồng ý để mọi thành viên trong dòng họ cùng xem.',
  PROTECTED: 'Tôi đã đọc lại bài và đồng ý để thành viên dòng họ và người có mã truy cập cùng xem.',
  PUBLIC: 'Tôi đã đọc lại bài và đồng ý để bất kỳ ai có địa chỉ trang cùng xem.',
};
const sharedWith = {
  PRIVATE: 'chia sẻ trong dòng họ',
  PROTECTED: 'chia sẻ với thành viên và người có mã truy cập',
  PUBLIC: 'chia sẻ công khai',
};

function PublishPostDialog({
  site,
  post,
  onClose,
  onDone,
}: {
  site: BackendWebsite;
  post: Summary;
  onClose: () => void;
  onDone: (text: string, postId: number) => void;
}) {
  const { clanId } = useActiveClan();
  const [acknowledged, setAcknowledged] = useState(false);
  const publish = useMutation({
    mutationFn: () => repository.publishPost(clanId, post.id, post.version, acknowledged),
    onSuccess: (saved) => onDone(`Đã đăng bài “${saved.title}”.`, saved.id),
  });
  return (
    <AdminDialog
      title={
        site.visibility === 'PRIVATE' ? 'Đăng bài cho thành viên' : 'Đăng bài lên trang dòng họ'
      }
      onClose={onClose}
      busy={publish.isPending}
    >
      <div className="api-decision-summary">
        <strong>{post.title}</strong>
        <span>{audienceLine(site)}</span>
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={acknowledged}
          disabled={publish.isPending}
          onChange={(event) => setAcknowledged(event.target.checked)}
        />
        <span>{postAgreement[site.visibility]}</span>
      </label>
      {publish.isError && <WorkspaceProblem error={publish.error} scope="bài viết" compact />}
      <div className="admin-footer-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={publish.isPending}
          onClick={onClose}
        >
          Để sau
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={!acknowledged || publish.isPending}
          onClick={() => publish.mutate()}
        >
          <Send size={16} aria-hidden="true" />
          {publish.isPending ? 'Đang đăng…' : 'Đăng bài'}
        </button>
      </div>
    </AdminDialog>
  );
}

function PostComposer({
  site,
  post,
  onClose,
  onSaved,
}: {
  site: BackendWebsite;
  post?: Summary;
  onClose: () => void;
  onSaved: (text: string, postId: number) => void;
}) {
  const { clanId, userId } = useActiveClan();
  const detail = useQuery({
    queryKey: ['api', userId, 'website-post', clanId, post?.id, post?.version],
    queryFn: ({ signal }) => repository.post(clanId, post!.id, signal),
    enabled: Boolean(post),
    retry: false,
  });
  if (post && (detail.isPending || detail.isError))
    return (
      <AdminDialog wide title="Sửa bài viết" onClose={onClose}>
        {detail.isPending ? (
          <WorkspaceSkeleton rows={3} label="Đang mở bài viết…" />
        ) : (
          <WorkspaceProblem
            error={detail.error}
            scope="bài viết"
            retry={() => void detail.refetch()}
          />
        )}
      </AdminDialog>
    );
  return <ComposerForm site={site} initial={detail.data} onClose={onClose} onSaved={onSaved} />;
}

function blockValidationProblem(blocks: DraftBlock[], coverAssetId: number | null): string {
  const firstBlock = blocks[0];
  if (coverAssetId == null && blocks.length === 1 && firstBlock?.type === 'TEXT') {
    const len = firstBlock.text.trim().length;
    if (!len) return 'Hãy viết nội dung bài.';
    if (len > 50000) return 'Nội dung tối đa 50.000 ký tự.';
    return '';
  }
  if (blocks.length === 0) return 'Hãy thêm ít nhất một khối nội dung.';
  if (blocks.length > MAX_POST_BLOCKS) {
    return `Mỗi bài viết tối đa ${MAX_POST_BLOCKS} khối nội dung.`;
  }
  const mediaCount = blocks.filter((block) => block.type !== 'TEXT').length;
  if (mediaCount > MAX_POST_MEDIA_BLOCKS) {
    return `Mỗi bài viết tối đa ${MAX_POST_MEDIA_BLOCKS} khối ảnh, video hoặc tệp.`;
  }
  let totalText = 0;
  for (const block of blocks) {
    if (block.type === 'TEXT') {
      const len = block.text.trim().length;
      if (!len) return 'Các đoạn chữ không được để trống (hãy viết nội dung hoặc xóa đoạn trống).';
      if (len > MAX_BLOCK_TEXT_LENGTH) {
        return `Mỗi đoạn chữ tối đa ${MAX_BLOCK_TEXT_LENGTH.toLocaleString('vi-VN')} ký tự khi bài có nhiều khối.`;
      }
      totalText += len;
    } else if (block.caption.trim().length > MAX_BLOCK_CAPTION_LENGTH) {
      return `Chú thích mỗi khối tối đa ${MAX_BLOCK_CAPTION_LENGTH} ký tự.`;
    }
  }
  if (totalText > 50000) return 'Tổng độ dài các đoạn chữ tối đa 50.000 ký tự.';
  return '';
}

function ComposerForm({
  site,
  initial,
  onClose,
  onSaved,
}: {
  site: BackendWebsite;
  initial?: BackendPost;
  onClose: () => void;
  onSaved: (text: string, postId: number) => void;
}) {
  const { clanId } = useActiveClan();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [coverAssetId, setCoverAssetId] = useState<number | null>(initial?.coverAssetId ?? null);
  const [blocks, setBlocks] = useState<DraftBlock[]>(() => initialDraftBlocks(initial));
  const [publishNow, setPublishNow] = useState(false);
  const [tried, setTried] = useState(false);

  const resolveOwnerMedia = useCallback(
    (assetId: number, disposition: 'inline' | 'attachment', signal?: AbortSignal) =>
      repository.ownerMediaDownload(clanId, assetId, disposition, signal),
    [clanId],
  );

  const changed =
    !initial ||
    title.trim() !== initial.title ||
    excerpt.trim() !== (initial.excerpt ?? '').trim() ||
    coverAssetId !== (initial.coverAssetId ?? null) ||
    !blocksEqualToInitial(blocks, initial);

  const problems = {
    title: !title.trim()
      ? 'Hãy đặt tiêu đề cho bài viết.'
      : title.trim().length > 255
        ? 'Tiêu đề tối đa 255 ký tự.'
        : '',
    excerpt: excerpt.trim().length > 255 ? 'Tóm tắt tối đa 255 ký tự.' : '',
    blocks: blockValidationProblem(blocks, coverAssetId),
  };
  const invalid = Boolean(problems.title || problems.excerpt || problems.blocks);
  const [saving, setSaving] = useState(false);
  const hasAnyContent =
    Boolean(title.trim()) ||
    Boolean(excerpt.trim()) ||
    coverAssetId != null ||
    blocks.some((block) => (block.type === 'TEXT' ? Boolean(block.text.trim()) : true));
  const dirty = changed && hasAnyContent;
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: saving,
    description: 'Bài viết đang soạn chưa được lưu.',
  });
  const save = useMutation({
    onMutate: () => setSaving(true),
    onSettled: () => setSaving(false),
    mutationFn: async () => {
      const usesStructured = Boolean(
        initial?.blocks?.length ||
        coverAssetId != null ||
        blocks.length > 1 ||
        blocks[0]?.type !== 'TEXT',
      );
      const plainText =
        blocks.length === 1 && blocks[0].type === 'TEXT' ? blocks[0].text.trim() : undefined;
      const includeCover = coverAssetId != null || initial?.coverAssetId != null;
      const input = {
        title: title.trim(),
        excerpt: excerpt.trim(),
        ...(includeCover ? { coverAssetId } : {}),
        ...(usesStructured ? { blocks: serializeBlocks(blocks) } : { content: plainText }),
      };
      let saved: BackendPost;
      if (!initial) {
        try {
          saved = await repository.createPost(clanId, { ...input, slug: postSlug(input.title) });
        } catch (error) {
          // Two posts may share a title; the second one gets a short distinct address.
          if (!(error instanceof ApiError && error.errorCode === 'POST_SLUG_CONFLICT')) throw error;
          saved = await repository.createPost(clanId, {
            ...input,
            slug: postSlug(input.title, Date.now().toString(36).slice(-5)),
          });
        }
      } else
        saved = changed
          ? await repository.updatePost(clanId, initial.id, initial.version, input)
          : initial;
      if (publishNow) saved = await repository.publishPost(clanId, saved.id, saved.version, true);
      return saved;
    },
    onSuccess: (saved) => {
      markClean();
      onSaved(
        publishNow
          ? `Đã lưu và đăng bài “${saved.title}”.`
          : initial
            ? `Đã lưu bài “${saved.title}” (bản nháp).`
            : `Đã lưu bản nháp “${saved.title}”. Chọn “Đăng bài” khi sẵn sàng.`,
        saved.id,
      );
    },
  });
  const close = () => confirmDiscard(onClose);
  const submit = () => {
    setTried(true);
    if (!invalid && (changed || publishNow)) save.mutate();
  };
  return (
    <AdminDialog
      wide
      title={initial ? 'Sửa bài viết' : 'Viết bài mới'}
      onClose={close}
      busy={save.isPending}
    >
      <form
        className="api-composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <fieldset
          disabled={save.isPending}
          className="api-composer"
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          <label className="field">
            <span className="api-field-head">
              Tiêu đề
              <span className={`api-char-count ${title.trim().length > 255 ? 'is-over' : ''}`}>
                {title.trim().length}/255
              </span>
            </span>
            <input
              className="input"
              value={title}
              maxLength={300}
              placeholder="Ví dụ: Lễ giỗ cụ tổ năm Bính Ngọ"
              aria-invalid={tried && Boolean(problems.title)}
              onChange={(event) => setTitle(event.target.value)}
            />
            {tried && problems.title && <span className="field-error">{problems.title}</span>}
          </label>
          <label className="field">
            <span className="api-field-head">
              Tóm tắt (không bắt buộc)
              <span className={`api-char-count ${excerpt.trim().length > 255 ? 'is-over' : ''}`}>
                {excerpt.trim().length}/255
              </span>
            </span>
            <input
              className="input"
              value={excerpt}
              maxLength={300}
              placeholder="Một câu giới thiệu hiện ở danh sách bài viết"
              aria-invalid={tried && Boolean(problems.excerpt)}
              onChange={(event) => setExcerpt(event.target.value)}
            />
            {tried && problems.excerpt && <span className="field-error">{problems.excerpt}</span>}
          </label>
          <CoverImageField
            clanId={clanId}
            coverAssetId={coverAssetId}
            onChange={setCoverAssetId}
            resolveOwnerMedia={resolveOwnerMedia}
            disabled={save.isPending}
          />
          <ComposerBlocksEditor
            clanId={clanId}
            blocks={blocks}
            coverAssetId={coverAssetId}
            onChange={setBlocks}
            resolveOwnerMedia={resolveOwnerMedia}
            disabled={save.isPending}
            tried={tried}
            blockProblem={problems.blocks}
          />
          <div className="api-composer-publish">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(event) => setPublishNow(event.target.checked)}
              />
              <span>
                <strong>
                  {site.visibility === 'PRIVATE'
                    ? 'Đăng ngay cho thành viên đọc'
                    : 'Đăng ngay lên trang dòng họ'}
                </strong>
              </span>
            </label>
            <p>
              {publishNow
                ? `${audienceLine(site)} Đánh dấu ô này nghĩa là bạn đã đọc lại bài và đồng ý ${sharedWith[site.visibility]}.`
                : 'Bài được lưu thành bản nháp, chỉ quản trị viên thấy. Bạn có thể đăng sau.'}
            </p>
          </div>
        </fieldset>
        {save.isError && <WorkspaceProblem error={save.error} scope="bài viết" compact />}
        <div className="admin-footer-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={close}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={save.isPending || (!changed && !publishNow)}
          >
            {publishNow ? (
              <Send size={16} aria-hidden="true" />
            ) : (
              <PenLine size={16} aria-hidden="true" />
            )}
            {save.isPending ? 'Đang lưu…' : publishNow ? 'Lưu và đăng' : 'Lưu bản nháp'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
