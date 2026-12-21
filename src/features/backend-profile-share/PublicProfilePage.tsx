import { useEffect, type CSSProperties } from 'react';
import { LockKeyhole } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ApiGuestLayout } from '@/features/backend-common/ApiGuestLayout';
import { ApiError } from '@/shared/api/client';
import { sharedProfileTheme, themePresentation } from '@/features/backend-website/model';
import { backendWebsiteRepository } from '@/features/backend-website/repository';
import '@/features/backend-website/pages/api-website.css';
import { profileShareRepository } from './repository';
import { ProfileCard } from './ProfileCard';
import { ProfileSheet } from './ProfileSheet';

export function PublicProfilePage() {
  const { token = '' } = useParams();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  useEffect(() => {
    const tags = ['robots', 'referrer'].map((name) => {
      const tag = document.createElement('meta');
      tag.name = name;
      tag.content = name === 'robots' ? 'noindex, nofollow, noarchive' : 'no-referrer';
      document.head.append(tag);
      return tag;
    });
    return () => tags.forEach((tag) => tag.remove());
  }, []);
  const profile = useQuery({
    queryKey: ['public-profile', token],
    queryFn: ({ signal }) => profileShareRepository.publicProfile(token, signal),
    enabled: valid,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
  });
  const [params] = useSearchParams();
  const clan = params.get('ho');
  // The clan may have changed its look since the code was printed.
  const site = useQuery({
    queryKey: ['shared-profile-site', clan],
    queryFn: ({ signal }) => backendWebsiteRepository.publicSite(clan!, undefined, signal),
    enabled: valid && Boolean(clan),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const printed = sharedProfileTheme(params.get('mau'));
  const presentation = site.data
    ? themePresentation(site.data.theme, site.data.themeConfiguration)
    : printed && themePresentation(printed);
  const unavailable = !valid || (profile.error instanceof ApiError && profile.error.status === 404);
  const content = (
    <>
      {unavailable ? (
        <section className="card api-guest-state">
          <h1>Liên kết không còn khả dụng</h1>
          <p>
            Liên kết có thể đã hết hạn hoặc được thu hồi. Hãy xin người chia sẻ một liên kết mới.
          </p>
        </section>
      ) : profile.isError ? (
        <section className="card api-guest-state" role="alert">
          <h1>Chưa mở được hồ sơ</h1>
          <p>Hãy kiểm tra kết nối rồi thử lại.</p>
          <button className="button button-primary" onClick={() => void profile.refetch()}>
            Thử lại
          </button>
        </section>
      ) : profile.isPending || site.isLoading ? (
        <div className="shared-profile-loading" role="status">
          <div className="shared-profile-loading-portrait" aria-hidden="true" />
          <p>Đang mở hồ sơ được chia sẻ…</p>
        </div>
      ) : (
        <div className="shared-profile-page">
          {presentation ? (
            <ProfileSheet profile={profile.data} />
          ) : (
            <ProfileCard profile={profile.data} />
          )}
          <p className="shared-profile-note">
            <LockKeyhole size={16} aria-hidden="true" />
            <span>
              Chỉ hiển thị thông tin đã được chọn chia sẻ. Liên kết này không cấp quyền vào cây gia
              phả.
            </span>
          </p>
        </div>
      )}
    </>
  );
  // Not in the link's look first and the clan's a moment later: wait for the one that stays.
  if (!presentation || site.isLoading) return <ApiGuestLayout>{content}</ApiGuestLayout>;
  const opened = unavailable || profile.isError ? undefined : profile.data;
  return (
    <ApiGuestLayout immersive dark={presentation.look === 'co-trang'}>
      <div
        className={`${presentation.className} is-guest-site is-shared-profile`}
        data-theme={presentation.code}
        style={presentation.style as CSSProperties | undefined}
      >
        <header className="api-clan-site-head">
          <div className="api-clan-site-banner">
            <span className="api-clan-site-corners" aria-hidden="true" />
            <p className="api-clan-site-caption">{opened ? 'HỒ SƠ GIA PHẢ' : 'TRANG DÒNG HỌ'}</p>
            {opened ? (
              <h1 className="api-clan-site-plaque">
                {opened.fields.fullName || 'Hồ sơ được chia sẻ'}
              </h1>
            ) : (
              <p className="api-clan-site-plaque">Hồ sơ gia phả</p>
            )}
          </div>
        </header>
        {/* The tree section carries every look's card colours (--tree-*). */}
        <div className="api-clan-tree-section shared-sheet-scope shared-profile-stage">
          {content}
        </div>
      </div>
    </ApiGuestLayout>
  );
}
