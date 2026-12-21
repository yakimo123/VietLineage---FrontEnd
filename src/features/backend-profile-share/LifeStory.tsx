import { biographyStory } from './biography-text';
import './life-story.css';

/**
 * A biography the way its author laid it out: an optional title, then paragraphs, then dated
 * chapters. `chapterAs` is the heading level under the section that holds it.
 */
export function LifeStory({
  text,
  chapterAs: Heading,
}: {
  text: string;
  chapterAs: 'h3' | 'h4' | 'h5';
}) {
  const story = biographyStory(text);
  return (
    <div className="life-story">
      {story.title && <p className="life-story-lead">{story.title}</p>}
      {story.opening.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
      {story.chapters.map((chapter, index) => (
        <section key={index} className="life-story-chapter">
          <Heading>
            <small>{chapter.years}</small> {chapter.title}
          </Heading>
          {chapter.paragraphs.map((paragraph, line) => (
            <p key={line}>{paragraph}</p>
          ))}
        </section>
      ))}
    </div>
  );
}
