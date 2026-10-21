import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Brand } from '@/shared/ui';
import {
  ActionFeedback,
  BackendError,
  BackendPagination,
  BackendPending,
  useBackendAction,
} from '@/features/backend-clan/ui';
import { backendWebsiteRepository as repository } from './repository';
export function BackendPublicWebsite({ websiteSlug }: { websiteSlug: string }) {
  return <PublicContent key={websiteSlug} websiteSlug={websiteSlug} />;
}
function PublicContent({ websiteSlug }: { websiteSlug: string }) {
  const [grant, setGrant] = useState<{ accessToken: string; expiresAt: string } | null>(null),
    [grantSerial, setGrantSerial] = useState(0),
    [page, setPage] = useState(0),
    [postSlug, setPostSlug] = useState('');
  const action = useBackendAction();
  useEffect(() => {
    if (!grant) return;
    const expiry = Date.parse(grant.expiresAt) - Date.now();
    const timer = window.setTimeout(
      () => {
        setGrant(null);
        setGrantSerial((serial) => serial + 1);
        setPostSlug('');
      },
      Math.max(0, Math.min(expiry, 2_147_483_647)),
    );
    return () => window.clearTimeout(timer);
  }, [grant]);
  const currentToken = () => {
    if (grant && Date.parse(grant.expiresAt) <= Date.now())
      throw new Error('Quyền truy cập website đã hết hạn. Nhập lại mã hợp lệ.');
    return grant?.accessToken;
  };
  const site = useQuery({
    queryKey: ['backend-public-website', websiteSlug, grantSerial],
    queryFn: ({ signal }) => repository.publicSite(websiteSlug, currentToken(), signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const posts = useQuery({
    queryKey: ['backend-public-posts', websiteSlug, grantSerial, page],
    queryFn: ({ signal }) => repository.publicPosts(websiteSlug, page, currentToken(), signal),
    enabled: site.isSuccess,
    retry: false,
    gcTime: 0,
  });
  const post = useQuery({
    queryKey: ['backend-public-post', websiteSlug, grantSerial, postSlug],
    queryFn: ({ signal }) => repository.publicPost(websiteSlug, postSlug, currentToken(), signal),
    enabled: site.isSuccess && Boolean(postSlug),
    retry: false,
    gcTime: 0,
  });
  return (
    <main className="bw-main bc-panel">
      <Brand />
      <section className="bc-card">
        <p className="bw-eyebrow">CÂU CHUYỆN DÒNG HỌ</p>
        <h1>Website /{websiteSlug}</h1>
        <div className="bc-notice">
          Chỉ hiển thị nội dung BE cấp quyền cho khách. Chia sẻ công khai hiện có thể chưa được BE
          mở; lỗi không được thay bằng dữ liệu mẫu.
        </div>
        {site.isPending && <BackendPending />}
        {site.isError && <BackendError error={site.error} />}
        {site.isSuccess && site.data && (
          <>
            <h2>{site.data.title}</h2>
            <p className="bc-prose">{site.data.description}</p>
          </>
        )}
        <form
          className="bc-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const code = String(new FormData(form).get('code') ?? '');
            action.mutate(async () => {
              const result = await repository.exchange(websiteSlug, code);
              setGrant(result);
              setGrantSerial((serial) => serial + 1);
              setPostSlug('');
              setPage(0);
              form.reset();
            });
          }}
        >
          <label>
            Mã truy cập được dòng họ cấp
            <input
              type="password"
              name="code"
              autoComplete="off"
              minLength={43}
              maxLength={43}
              pattern="[A-Za-z0-9_-]{43}"
              required
            />
          </label>
          <button className="button button-primary" type="submit" disabled={action.isPending}>
            Mở bằng mã truy cập
          </button>
        </form>
        <p className="bc-help">
          Mã và quyền truy cập chỉ giữ trong RAM, không đặt trong đường dẫn / localStorage. Tải lại
          trang cần nhập lại mã. Không có xác thực website được giả lập trên FE.
        </p>
        <ActionFeedback action={action} />
        <button
          type="button"
          className="button button-secondary"
          onClick={() => void site.refetch()}
        >
          Thử tải lại website
        </button>
      </section>
      {posts.isError && <BackendError error={posts.error} />}
      {site.isSuccess && posts.isSuccess && posts.data && (
        <section className="bc-card">
          <h2>Bài viết của dòng họ</h2>
          <div className="bc-list">
            {posts.data.content.map((item) => (
              <article key={item.slug}>
                <h3>{item.title}</h3>
                <p>{item.excerpt}</p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => setPostSlug(item.slug)}
                >
                  Đọc bài: {item.title}
                </button>
              </article>
            ))}
          </div>
          {!posts.data.content.length && <p>Chưa có bài viết được công bố.</p>}
          <BackendPagination
            page={page}
            last={posts.data.last}
            busy={posts.isFetching}
            onPage={setPage}
          />
        </section>
      )}
      {postSlug && post.isPending && <BackendPending />}
      {postSlug && post.isError && <BackendError error={post.error} />}
      {site.isSuccess && postSlug && post.isSuccess && post.data && (
        <article className="bc-card">
          <h2>{post.data.title}</h2>
          <p className="bc-prose">{post.data.content}</p>
        </article>
      )}
    </main>
  );
}
