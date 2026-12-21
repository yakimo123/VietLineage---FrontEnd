import { UserRound } from 'lucide-react';
import type { PublicProfile } from './repository';
import { biographyText } from './biography-text';
import { ProfileFacts } from './ProfileFacts';
import { SharedPortrait } from './SharedPortrait';
import './profile-share.css';

export function ProfileCard({ profile }: { profile: PublicProfile }) {
  const f = profile.fields;
  const hasDetails = f.gender || f.birthDate || f.deathDate || f.hometown;
  return (
    <article className="shared-profile-card">
      <header className="shared-profile-header">
        <SharedPortrait url={f.avatarUrl}>
          <UserRound size={48} strokeWidth={1.25} aria-hidden="true" />
        </SharedPortrait>
        <div className="shared-profile-identity">
          <p className="eyebrow">{profile.kind === 'MEMBER' ? 'Hồ sơ gia phả' : 'Thẻ cá nhân'}</p>
          <h1>{f.fullName || 'Hồ sơ được chia sẻ'}</h1>
          <p className="shared-profile-caption">Được chia sẻ qua VietLineage</p>
        </div>
      </header>
      {(hasDetails || f.biography || !Object.keys(f).length) && (
        <div className="shared-profile-body">
          <ProfileFacts fields={f} />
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
