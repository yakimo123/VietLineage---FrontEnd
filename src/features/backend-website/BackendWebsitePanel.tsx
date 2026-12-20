import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { ApiError } from '@/shared/api/client';
import {
  ActionFeedback,
  BackendError,
  BackendPagination,
  BackendPending,
  useBackendAction,
  useUnsavedDraft,
} from '@/features/backend-clan/ui';
import { backendWebsiteRepository as repository } from './repository';
import { audienceLabels, postStatusLabels } from './model';
import type { BackendPost, BackendWebsite } from './model';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

export function BackendWebsitePanel({ clanId, identity }: { clanId: number; identity: string }) {
  const detail = useQuery({
    queryKey: ['backend-website', identity, clanId, 'management'],
    queryFn: ({ signal }) => repository.detail(clanId, signal),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [reader, setReader] = useState(false);
  const [tab, setTab] = useState<'settings' | 'posts' | 'access'>('settings');
  const confirmNavigation = useConfirmNavigation();
  return (
    <div className="bc-panel">
      <div className="bc-notice">
        Không gian kể chuyện của dòng họ. Chủ dòng họ quản lý nội dung; thành viên đọc những bài đã
        xuất bản trong phạm vi được cấp quyền.
        <details>
          <summary>Phạm vi chia sẻ hiện có</summary>
          <p>
            Website nội bộ đã kết nối máy chủ. Chia sẻ công khai và mã truy cập còn chờ chính sách
            backend được phê duyệt; chưa thể mở nội dung cho khách.
          </p>
        </details>
      </div>
      <div className="bc-actions">
        <button
          className="button button-secondary"
          type="button"
          onClick={() => confirmNavigation(() => setReader((current) => !current))}
        >
          {reader ? 'Đóng nội dung cho thành viên' : 'Đọc website theo quyền thành viên'}
        </button>
      </div>
      {reader && (
        <BackendMemberWebsite key={`${identity}:${clanId}`} clanId={clanId} identity={identity} />
      )}
      {!reader && detail.isPending && <BackendPending />}
      {!reader && detail.isError && (
        <>
          <BackendError error={detail.error} />
          {detail.error instanceof ApiError && detail.error.status === 404 && (
            <WebsiteCreate clanId={clanId} onCreated={() => void detail.refetch()} />
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void detail.refetch()}
          >
            Tải lại website
          </button>
        </>
      )}
      {!reader && detail.isSuccess && detail.data && (
        <>
          <div className="bc-actions" role="group" aria-label="Quản lý website dòng họ">
            {(
              [
                ['settings', 'Thiết lập'],
                ['posts', 'Bài viết'],
                ['access', 'Mã truy cập'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`button ${tab === key ? 'button-primary' : 'button-secondary'}`}
                aria-pressed={tab === key}
                onClick={() => confirmNavigation(() => setTab(key))}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'settings' && (
            <WebsiteEdit
              key={`${identity}:${clanId}:${detail.data.version}`}
              site={detail.data}
              refresh={() => void detail.refetch()}
            />
          )}
          {tab === 'posts' && (
            <Posts
              key={`${identity}:${clanId}`}
              clanId={clanId}
              identity={identity}
              site={detail.data}
            />
          )}
          {tab === 'access' && <AccessCodes clanId={clanId} identity={identity} />}
        </>
      )}
    </div>
  );
}
function WebsiteCreate({ clanId, onCreated }: { clanId: number; onCreated: () => void }) {
  const action = useBackendAction(),
    [dirty, setDirty] = useState(false);
  useUnsavedDraft(dirty);
  return (
    <section className="bc-card">
      <h3>Đề nghị tạo website dòng họ</h3>
      <p className="bc-help">
        404 có thể do chưa có website hoặc chưa được cấp quyền. Máy chủ vẫn kiểm tra chủ dòng họ khi
        tạo. Website mới luôn là bản nháp nội bộ.
      </p>
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          action.mutate(async () => {
            await repository.create(clanId, {
              slug: value(form, 'slug'),
              title: value(form, 'title'),
              description: value(form, 'description'),
            });
            setDirty(false);
            onCreated();
          });
        }}
      >
        <label>
          Đường dẫn website
          <input
            name="slug"
            minLength={3}
            maxLength={63}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="dong-ho-nguyen"
            required
          />
        </label>
        <label>
          Tiêu đề website
          <input name="title" maxLength={255} required />
        </label>
        <label>
          Giới thiệu website
          <textarea name="description" maxLength={5000} required />
        </label>
        <button type="submit" className="button button-primary" disabled={action.isPending}>
          Tạo bản nháp website
        </button>
      </form>
      <ActionFeedback action={action} />
    </section>
  );
}
function WebsiteEdit({ site, refresh }: { site: BackendWebsite; refresh: () => void }) {
  const action = useBackendAction(),
    [dirty, setDirty] = useState(false),
    [acknowledged, setAcknowledged] = useState(false);
  useUnsavedDraft(dirty);
  return (
    <section className="bc-card">
      <h3>Thiết lập website</h3>
      <p className="bc-meta">
        /{site.slug} · Phiên bản {site.version} · {site.isPublished ? 'Đã xuất bản' : 'Bản nháp'} ·{' '}
        {audienceLabels[site.visibility]}
      </p>
      <p className="bc-help">
        Chỉnh tiêu đề, phần giới thiệu và người được xem. Tùy chỉnh banner, logo và màu riêng sẽ
        được bổ sung khi máy chủ hỗ trợ lưu các thông tin này.
      </p>
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          action.mutate(async () => {
            await repository.update(site.clanId, site.version, {
              title: value(form, 'title'),
              description: value(form, 'description'),
              visibility: value(form, 'visibility'),
            });
            setDirty(false);
            refresh();
          });
        }}
      >
        <label>
          Tiêu đề website
          <input
            name="title"
            defaultValue={site.title}
            required
            maxLength={255}
            disabled={site.isPublished || action.isPending}
          />
        </label>
        <label>
          Giới thiệu website
          <textarea
            name="description"
            defaultValue={site.description}
            required
            maxLength={5000}
            disabled={site.isPublished || action.isPending}
          />
        </label>
        <label>
          Phạm vi người xem
          <select
            name="visibility"
            defaultValue={site.visibility}
            disabled={site.isPublished || action.isPending}
          >
            {Object.entries(audienceLabels).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className="bc-help">
          Đổi phạm vi có thể ẩn bài đã xuất bản và thu hồi quyền chia sẻ. Chế độ công khai hoặc bảo
          vệ chỉ mở khi được dòng họ kích hoạt.
        </p>
        <button
          type="submit"
          className="button button-primary"
          disabled={site.isPublished || action.isPending || !dirty}
        >
          Lưu bản nháp website
        </button>
      </form>
      {site.isPublished ? (
        <>
          <p className="bc-help">
            Cần ngừng xuất bản trước khi sửa. Không có lệnh tự ngừng xuất bản rồi lưu ngầm.
          </p>
          <button
            type="button"
            className="button button-secondary"
            disabled={action.isPending}
            onClick={() =>
              action.mutate(async () => {
                await repository.unpublish(site.clanId, site.version);
                refresh();
              })
            }
          >
            Ngừng xuất bản website
          </button>
        </>
      ) : (
        <div className="bc-form">
          <label className="bc-check">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />
            Tôi đã rà soát nội dung và đồng ý xuất bản tới phạm vi:{' '}
            {audienceLabels[site.visibility]}. Nội dung bản nháp chưa lưu sẽ không được công bố.
          </label>
          <button
            type="button"
            className="button button-secondary"
            disabled={action.isPending || !acknowledged || dirty}
            onClick={() =>
              action.mutate(async () => {
                await repository.publish(site.clanId, site.version, acknowledged);
                refresh();
              })
            }
          >
            Xuất bản website theo phạm vi đã chọn
          </button>
        </div>
      )}
      <ActionFeedback action={action} success="Trạng thái website đã được máy chủ cập nhật." />
      <button
        type="button"
        className="button button-secondary"
        onClick={() => {
          if (
            !dirty ||
            window.confirm('Tải bản máy chủ sẽ bỏ nội dung website chưa lưu. Tiếp tục?')
          )
            refresh();
        }}
      >
        Tải phiên bản website mới
      </button>
    </section>
  );
}
function Posts({
  clanId,
  identity,
  site,
}: {
  clanId: number;
  identity: string;
  site: BackendWebsite;
}) {
  const [page, setPage] = useState(0),
    [status, setStatus] = useState(''),
    [selected, setSelected] = useState<number | null>(null),
    [creating, setCreating] = useState(false);
  const confirmNavigation = useConfirmNavigation();
  const list = useQuery({
    queryKey: ['backend-website', identity, clanId, 'posts', page, status],
    queryFn: ({ signal }) => repository.posts(clanId, page, status, signal),
    retry: false,
  });
  const post = useQuery({
    queryKey: ['backend-website', identity, clanId, 'post', selected],
    queryFn: async ({ signal }) => {
      const data = await repository.post(clanId, selected!, signal);
      if (data.websiteId !== site.id || data.id !== selected)
        throw new Error('Bài viết không thuộc website đang xem.');
      return data;
    },
    enabled: selected !== null,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const refreshed = () => {
    void list.refetch();
    void post.refetch();
  };
  const choose = (next: number | null, create = false) => {
    confirmNavigation(() => {
      setSelected(next);
      setCreating(create);
    });
  };
  return (
    <section className="bc-card">
      <div className="bc-actions">
        <h3>Bài viết & thông báo</h3>
        <button className="button button-primary" type="button" onClick={() => choose(null, true)}>
          Soạn bài viết
        </button>
      </div>
      <div className="bc-form">
        <label>
          Lọc trạng thái bài viết
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Tất cả trạng thái còn hiệu lực</option>
            {(['DRAFT', 'PUBLISHED', 'HIDDEN'] as const).map((state) => (
              <option key={state} value={state}>
                {postStatusLabels[state]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {list.isPending && <BackendPending />}
      {list.isError && <BackendError error={list.error} />}
      {list.isSuccess && list.data && (
        <>
          <div className="bc-list">
            {list.data.content.map((item) => (
              <article key={item.id}>
                <h4>{item.title}</h4>
                <p>
                  {postStatusLabels[item.status]} · Phiên bản {item.version} · /{item.slug}
                </p>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => choose(item.id)}
                >
                  Mở bài viết #{item.id}
                </button>
              </article>
            ))}
          </div>
          {!list.data.content.length && (
            <p className="bc-help">Chưa có bài viết trong trang / bộ lọc này.</p>
          )}
          <BackendPagination
            page={page}
            last={list.data.last}
            busy={list.isFetching}
            onPage={setPage}
          />
        </>
      )}
      {creating && (
        <PostEditor
          key="new-post"
          clanId={clanId}
          site={site}
          onSaved={(saved) => {
            setCreating(false);
            setSelected(saved.id);
            void list.refetch();
          }}
        />
      )}
      {selected !== null && post.isPending && <BackendPending />}
      {selected !== null && post.isError && <BackendError error={post.error} />}
      {selected !== null && post.isSuccess && post.data && (
        <PostEditor
          key={`${identity}:${post.data.id}:${post.data.version}`}
          clanId={clanId}
          site={site}
          post={post.data}
          onSaved={refreshed}
          onReload={() => void post.refetch()}
          onDeleted={() => {
            setSelected(null);
            void list.refetch();
          }}
        />
      )}
      <button type="button" className="button button-secondary" onClick={() => void list.refetch()}>
        Tải lại danh sách bài viết
      </button>
    </section>
  );
}
function PostEditor({
  clanId,
  site,
  post,
  onSaved,
  onReload,
  onDeleted,
}: {
  clanId: number;
  site: BackendWebsite;
  post?: BackendPost;
  onSaved: (post: BackendPost) => void;
  onReload?: () => void;
  onDeleted?: () => void;
}) {
  const action = useBackendAction(),
    [dirty, setDirty] = useState(false),
    [acknowledged, setAcknowledged] = useState(false);
  useUnsavedDraft(dirty);
  const published = post?.status === 'PUBLISHED';
  return (
    <article className="bc-card">
      <h3>{post ? `Biên tập bài #${post.id}` : 'Bài viết mới'}</h3>
      {post && (
        <p className="bc-meta">
          {postStatusLabels[post.status]} · Phiên bản {post.version} · /{post.slug}
        </p>
      )}
      <form
        className="bc-form"
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          action.mutate(async () => {
            const data = {
              title: value(form, 'title'),
              content: value(form, 'content'),
              excerpt: value(form, 'excerpt'),
            };
            const saved = post
              ? await repository.updatePost(clanId, post.id, post.version, data)
              : await repository.createPost(clanId, { ...data, slug: value(form, 'slug') });
            setDirty(false);
            onSaved(saved);
          });
        }}
      >
        {!post && (
          <label>
            Đường dẫn bài viết
            <input
              name="slug"
              required
              minLength={3}
              maxLength={100}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
            />
          </label>
        )}
        <label>
          Tiêu đề bài viết
          <input
            name="title"
            defaultValue={post?.title ?? ''}
            required
            maxLength={255}
            disabled={published || action.isPending}
          />
        </label>
        <label>
          Tóm tắt (tùy chọn)
          <textarea
            name="excerpt"
            defaultValue={post?.excerpt ?? ''}
            maxLength={255}
            disabled={published || action.isPending}
          />
        </label>
        <label>
          Nội dung bài viết
          <textarea
            name="content"
            defaultValue={post?.content ?? ''}
            required
            maxLength={50000}
            rows={12}
            disabled={published || action.isPending}
          />
        </label>
        <p className="bc-help">
          Nội dung được hiển thị an toàn như văn bản; không chạy HTML / script từ người đăng.
        </p>
        <button
          type="submit"
          className="button button-primary"
          disabled={published || action.isPending || !dirty}
        >
          Lưu bản nháp bài viết
        </button>
      </form>
      {post && (
        <>
          {published ? (
            <button
              type="button"
              className="button button-secondary"
              disabled={action.isPending}
              onClick={() =>
                action.mutate(async () =>
                  onSaved(await repository.hidePost(clanId, post.id, post.version)),
                )
              }
            >
              Ẩn bài viết để chỉnh sửa
            </button>
          ) : (
            <div className="bc-form">
              <label className="bc-check">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />
                Tôi đồng ý công bố bài đã lưu tới phạm vi {audienceLabels[site.visibility]}.
              </label>
              <div className="bc-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={!acknowledged || dirty || action.isPending}
                  onClick={() =>
                    action.mutate(async () =>
                      onSaved(
                        await repository.publishPost(clanId, post.id, post.version, acknowledged),
                      ),
                    )
                  }
                >
                  Xuất bản bài viết
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={action.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Xóa bài nháp / đã ẩn “${post.title}”? Thao tác này không thể hoàn tác.`,
                      )
                    )
                      action.mutate(async () => {
                        await repository.deletePost(clanId, post.id, post.version);
                        onDeleted?.();
                      });
                  }}
                >
                  Xóa bài viết
                </button>
              </div>
            </div>
          )}
          {onReload && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                if (
                  !dirty ||
                  window.confirm('Tải bản máy chủ sẽ bỏ nội dung bài viết chưa lưu. Tiếp tục?')
                )
                  onReload();
              }}
            >
              Tải phiên bản bài viết mới
            </button>
          )}
        </>
      )}
      <ActionFeedback action={action} success="Máy chủ đã ghi nhận thao tác bài viết." />
    </article>
  );
}
function AccessCodes({ clanId, identity }: { clanId: number; identity: string }) {
  const [page, setPage] = useState(0),
    [secret, setSecret] = useState(''),
    [expiry, setExpiry] = useState(''),
    action = useBackendAction();
  const codes = useQuery({
    queryKey: ['backend-website', identity, clanId, 'codes', page],
    queryFn: ({ signal }) => repository.codes(clanId, page, signal),
    retry: false,
  });
  return (
    <section className="bc-card">
      <h3>Mã truy cập website</h3>
      <p className="bc-help">
        Chỉ cấp mã khi trang dòng họ đã xuất bản ở chế độ bảo vệ bằng mã truy cập.
      </p>
      <form
        className="bc-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          setSecret('');
          action.mutate(async () => {
            const expiry = value(form, 'expiry');
            const result = await repository.issueCode(
              clanId,
              Number(value(form, 'uses')),
              expiry ? new Date(expiry).toISOString() : undefined,
            );
            setSecret(result.code);
            void codes.refetch();
          });
        }}
      >
        <div className="bc-grid">
          <label>
            Số lượt tối đa
            <input type="number" name="uses" min={1} max={1000} defaultValue={1} required />
          </label>
          <DateTimeField
            label="Hết hạn (giờ thiết bị, tối đa 30 ngày)"
            value={expiry}
            onChange={setExpiry}
          />
          <input type="hidden" name="expiry" value={expiry} />
        </div>
        <button className="button button-secondary" type="submit" disabled={action.isPending}>
          Yêu cầu cấp mã truy cập
        </button>
      </form>
      {secret && (
        <div className="bc-notice">
          <p>
            Mã mới chỉ hiển thị trong phiên này, không lưu vào URL hoặc trình duyệt:{' '}
            <code>{secret}</code>
          </p>
          <button type="button" className="button button-secondary" onClick={() => setSecret('')}>
            Ẩn mã đã sao chép
          </button>
        </div>
      )}
      <ActionFeedback action={action} />
      {codes.isPending && <BackendPending />}
      {codes.isError && <BackendError error={codes.error} />}
      {codes.isSuccess && codes.data && (
        <>
          <div className="bc-list">
            {codes.data.content.map((code) => (
              <article key={code.id}>
                <h4>
                  Mã #{code.id} · {code.isActive ? 'Đang hoạt động' : 'Đã thu hồi'}
                </h4>
                <p>
                  Đã dùng {code.usedCount ?? 0}/{code.maxUses ?? 'không rõ'} · Hết hạn{' '}
                  {code.expiresAt ?? 'không rõ'} · Phiên bản {code.version}
                </p>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={!code.isActive || action.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Thu hồi mã này? Người đang giữ mã sẽ không thể đổi mã lấy quyền mới.',
                      )
                    )
                      action.mutate(async () => {
                        await repository.revokeCode(clanId, code.id, code.version);
                        void codes.refetch();
                      });
                  }}
                >
                  Thu hồi mã
                </button>
              </article>
            ))}
          </div>
          {!codes.data.content.length && <p className="bc-help">Chưa có mã truy cập.</p>}
          <BackendPagination
            page={page}
            last={codes.data.last}
            busy={codes.isFetching}
            onPage={setPage}
          />
        </>
      )}
      <button
        type="button"
        className="button button-secondary"
        onClick={() => void codes.refetch()}
      >
        Tải lại mã truy cập
      </button>
    </section>
  );
}
function BackendMemberWebsite({ clanId, identity }: { clanId: number; identity: string }) {
  const [page, setPage] = useState(0),
    [slug, setSlug] = useState('');
  const site = useQuery({
    queryKey: ['backend-website', identity, clanId, 'read'],
    queryFn: ({ signal }) => repository.content(clanId, signal),
    retry: false,
  });
  const posts = useQuery({
    queryKey: ['backend-website', identity, clanId, 'read-posts', page],
    queryFn: ({ signal }) => repository.contentPosts(clanId, page, signal),
    enabled: site.isSuccess,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ['backend-website', identity, clanId, 'read-post', slug],
    queryFn: ({ signal }) => repository.contentPost(clanId, slug, signal),
    enabled: Boolean(slug),
    retry: false,
  });
  return (
    <section className="bc-card">
      <h3>Nội dung theo quyền thành viên</h3>
      {site.isPending && <BackendPending />}
      {site.isError && <BackendError error={site.error} />}
      {site.isSuccess && site.data && (
        <>
          <h3>{site.data.title}</h3>
          <p className="bc-prose">{site.data.description}</p>
        </>
      )}
      {posts.isError && <BackendError error={posts.error} />}
      {site.isSuccess && posts.isSuccess && posts.data && (
        <>
          <div className="bc-list">
            {posts.data.content.map((post) => (
              <article key={post.slug}>
                <h4>{post.title}</h4>
                <p>{post.excerpt}</p>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setSlug(post.slug)}
                >
                  Đọc bài: {post.title}
                </button>
              </article>
            ))}
          </div>
          {!posts.data.content.length && (
            <p className="bc-help">Không có bài viết được máy chủ cho phép đọc.</p>
          )}
          <BackendPagination
            page={page}
            last={posts.data.last}
            busy={posts.isFetching}
            onPage={setPage}
          />
        </>
      )}
      {slug && detail.isPending && <BackendPending />}
      {slug && detail.isError && <BackendError error={detail.error} />}
      {site.isSuccess && slug && detail.isSuccess && detail.data && (
        <article>
          <h3>{detail.data.title}</h3>
          <p className="bc-prose">{detail.data.content}</p>
        </article>
      )}
    </section>
  );
}
