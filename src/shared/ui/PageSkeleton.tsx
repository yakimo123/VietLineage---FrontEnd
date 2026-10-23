import { useRevealSuccessor } from '@/shared/lib/motion';

/**
 * Layout placeholders, never fabricated records or progress. Intentionally static; the content
 * that replaces it fades in.
 */
export function PageSkeleton({
  variant,
  label,
  heading = true,
}: {
  variant: 'dashboard' | 'tree' | 'public';
  label: string;
  heading?: boolean;
}) {
  const ref = useRevealSuccessor<HTMLElement>();
  return (
    <section
      ref={ref}
      className={`content-skeleton content-skeleton--${variant}`}
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {heading && (
          <div className="skeleton-heading">
            <i className="skeleton-line skeleton-line--title" />
            <i className="skeleton-line skeleton-line--description" />
          </div>
        )}
        {variant === 'dashboard' && (
          <div className="skeleton-stat-grid">
            {[0, 1, 2].map((index) => (
              <div className="card skeleton-stat" key={index}>
                <i className="skeleton-line" />
                <i className="skeleton-line skeleton-line--value" />
                <i className="skeleton-line" />
              </div>
            ))}
          </div>
        )}
        {variant === 'tree' && (
          <div className="card skeleton-toolbar">
            <i className="skeleton-line" />
          </div>
        )}
        <div className="skeleton-content-grid">
          <div className="card skeleton-main">
            <i className="skeleton-line" />
            <i className="skeleton-line" />
          </div>
          <div className="card skeleton-side">
            <i className="skeleton-line" />
            <i className="skeleton-line" />
            <i className="skeleton-line" />
          </div>
        </div>
      </div>
    </section>
  );
}
