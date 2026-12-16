import { useState } from 'react';
import { UserRound } from 'lucide-react';
import { formatGenealogyDate } from '@/features/backend-workspace/model';
import type { PublicProfile } from './repository';
import { biographyText } from './biography-text';
import './profile-share.css';

export function ProfileCard({ profile }: { profile: PublicProfile }) {
  const f = profile.fields;
  const [failedAvatar, setFailedAvatar] = useState<string>();
  let avatar: string | undefined;
  try {
    const url = new URL(f.avatarUrl || '');
    if (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      avatar = url.href;
  } catch {
    /* A missing or unsafe avatar uses the neutral silhouette. */
  }
  const hasDetails = f.gender || f.birthDate || f.deathDate || f.hometown;
  return (
    <article className="shared-profile-card">
      <header className="shared-profile-header">
        <div className="shared-profile-portrait">
          {avatar && avatar !== failedAvatar ? (
            <img
              src={avatar}
              alt="Ảnh đại diện được chia sẻ"
              referrerPolicy="no-referrer"
              onError={() => setFailedAvatar(avatar)}
            />
          ) : (
            <UserRound size={48} strokeWidth={1.25} aria-hidden="true" />
          )}
        </div>
        <div className="shared-profile-identity">
          <p className="eyebrow">{profile.kind === 'MEMBER' ? 'Hồ sơ gia phả' : 'Thẻ cá nhân'}</p>
          <h1>{f.fullName || 'Hồ sơ được chia sẻ'}</h1>
          <p className="shared-profile-caption">Được chia sẻ qua VietLineage</p>
        </div>
      </header>
      {(hasDetails || f.biography || !Object.keys(f).length) && (
        <div className="shared-profile-body">
          {hasDetails && (
            <dl className="shared-profile-facts">
              {f.gender && (
                <div>
                  <dt>Giới tính</dt>
                  <dd>
                    {{ MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác', UNKNOWN: 'Chưa rõ' }[f.gender]}
                  </dd>
                </div>
              )}
              {f.birthDate && (
                <div>
                  <dt>Ngày sinh</dt>
                  <dd>{formatGenealogyDate(f.birthDate)}</dd>
                </div>
              )}
              {f.deathDate && (
                <div>
                  <dt>Ngày mất</dt>
                  <dd>{formatGenealogyDate(f.deathDate)}</dd>
                </div>
              )}
              {f.hometown && (
                <div>
                  <dt>Quê quán</dt>
                  <dd>{f.hometown}</dd>
                </div>
              )}
            </dl>
          )}
          {f.biography && (
            <section className="shared-profile-biography">
              <h2>Tiểu sử</h2>
              <p>{biographyText(f.biography)}</p>
            </section>
          )}
          {!Object.keys(f).length && <p>Hồ sơ chưa có nội dung trong các mục được chia sẻ.</p>}
        </div>
      )}
    </article>
  );
}
