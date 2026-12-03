import { useEffect } from 'react';
import { LockKeyhole } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ApiGuestLayout } from '@/features/backend-common/ApiGuestLayout';
import { ApiError } from '@/shared/api/client';
import { profileShareRepository } from './repository';
import { ProfileCard } from './ProfileCard';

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
  const unavailable = !valid || (profile.error instanceof ApiError && profile.error.status === 404);
  return (
    <ApiGuestLayout>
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
      ) : profile.isPending ? (
        <div className="shared-profile-loading" role="status">
          <div className="shared-profile-loading-portrait" aria-hidden="true" />
          <p>Đang mở hồ sơ được chia sẻ…</p>
        </div>
      ) : (
        <div className="shared-profile-page">
          <ProfileCard profile={profile.data} />
          <p className="shared-profile-note">
            <LockKeyhole size={16} aria-hidden="true" />
            <span>
              Chỉ hiển thị thông tin đã được chọn chia sẻ. Liên kết này không cấp quyền vào cây gia
              phả.
            </span>
          </p>
        </div>
      )}
    </ApiGuestLayout>
  );
}
