import { Avatar } from '@/shared/ui';
import type { PublicProfile } from './repository';
import { biographyStory } from './biography-text';
import { ProfileFacts } from './ProfileFacts';
import { SharedPortrait } from './SharedPortrait';

/**
 * One person's page in a clan look. The page's banner already carries the name, so the sheet opens
 * with the portrait on its upper edge, then the facts, then the life story in its chapters.
 */
export function ProfileSheet({ profile }: { profile: PublicProfile }) {
  const f = profile.fields;
  const story = f.biography ? biographyStory(f.biography) : null;
  return (
    <article className="shared-sheet">
      <SharedPortrait url={f.avatarUrl}>
        <Avatar name={f.fullName ?? ''} />
      </SharedPortrait>
      <ProfileFacts fields={f} />
      {story && (
        <section className="shared-sheet-story">
          <h2>Tiểu sử</h2>
          {story.title && <p className="shared-sheet-lead">{story.title}</p>}
          {story.opening.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
          {story.chapters.map((chapter, index) => (
            <section key={index} className="shared-sheet-chapter">
              <h3>
                <small>{chapter.years}</small> {chapter.title}
              </h3>
              {chapter.paragraphs.map((text, line) => (
                <p key={line}>{text}</p>
              ))}
            </section>
          ))}
        </section>
      )}
      {!Object.keys(f).some((key) => key !== 'fullName' && key !== 'avatarUrl') && (
        <p className="shared-sheet-empty">Người chia sẻ chỉ chọn hiển thị tên và ảnh.</p>
      )}
    </article>
  );
}
