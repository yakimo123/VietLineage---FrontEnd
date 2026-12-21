import { Avatar } from '@/shared/ui';
import type { PublicProfile } from './repository';
import { LifeStory } from './LifeStory';
import { ProfileFacts } from './ProfileFacts';
import { SharedPortrait } from './SharedPortrait';

/**
 * One person's page in a clan look. The page's banner already carries the name, so the sheet opens
 * with the portrait on its upper edge, then the facts, then the life story in its chapters.
 */
export function ProfileSheet({ profile }: { profile: PublicProfile }) {
  const f = profile.fields;
  return (
    <article className="shared-sheet">
      <SharedPortrait url={f.avatarUrl}>
        <Avatar name={f.fullName ?? ''} />
      </SharedPortrait>
      <ProfileFacts fields={f} />
      {f.biography && (
        <section className="shared-sheet-story">
          <h2>Tiểu sử</h2>
          <LifeStory text={f.biography} chapterAs="h3" />
        </section>
      )}
      {!Object.keys(f).some((key) => key !== 'fullName' && key !== 'avatarUrl') && (
        <p className="shared-sheet-empty">Người chia sẻ chỉ chọn hiển thị tên và ảnh.</p>
      )}
    </article>
  );
}
