import { UserRound } from 'lucide-react';
import { formatGenealogyDate } from '@/features/backend-workspace/model';
import type { PublicProfile } from './repository';
import './profile-share.css';

export function ProfileCard({ profile }: { profile: PublicProfile }) {
  const f = profile.fields;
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
  return (
    <article className="shared-profile-card">
      <div className="shared-profile-portrait">
        {avatar ? (
          <img src={avatar} alt="Ảnh đại diện được chia sẻ" referrerPolicy="no-referrer" />
        ) : (
          <UserRound size={42} aria-hidden="true" />
        )}
      </div>
      <p className="eyebrow">{profile.kind === 'MEMBER' ? 'HỒ SƠ GIA PHẢ' : 'THẺ CÁ NHÂN'}</p>
      <h1>{f.fullName || 'Hồ sơ được chia sẻ'}</h1>
      <dl>
        {f.gender && (
          <div>
            <dt>Giới tính</dt>
            <dd>{{ MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác', UNKNOWN: 'Chưa rõ' }[f.gender]}</dd>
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
      {f.biography && (
        <section className="shared-profile-biography">
          <h2>Tiểu sử</h2>
          <p>{f.biography}</p>
        </section>
      )}
      {!Object.keys(f).length && <p>Hồ sơ chưa có nội dung trong các mục được chia sẻ.</p>}
    </article>
  );
}
