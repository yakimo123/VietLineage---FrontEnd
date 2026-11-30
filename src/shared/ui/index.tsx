import { useEffect, useState, type ReactNode } from 'react';
import { SearchX, LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

export { MoreActions } from './MoreActions';
export { PageSkeleton } from './PageSkeleton';
export { SavedMark } from './SavedMark';
export { MoneyInput } from './MoneyInput';
export { FormProblems, FormSaveBar } from './FormSaveBar';

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="VietLineage — Trang chủ">
      <img src="/assets/stitch-logo.png" alt="" width="44" height="44" />
      <span>
        <strong>VietLineage</strong>
        <small>Gìn giữ cội nguồn</small>
      </span>
    </Link>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {actions && <div className="inline-actions">{actions}</div>}
    </header>
  );
}

export function Badge({
  children,
  tone = 'green',
}: {
  children: ReactNode;
  tone?: 'green' | 'gold' | 'neutral';
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [src]);
  // Letters only, so “Nguyễn Văn A — chi trưởng”, “(ghi chú)” or an email never yield “—”, “(” or “@”.
  const initials = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter((part) => /^\p{L}/u.test(part))
    .slice(-2)
    .map((part) => part[0]!.toLocaleUpperCase('vi'))
    .join('');
  const imageUrl = !broken && src && /^https?:\/\/|^\//i.test(src.trim()) ? src.trim() : null;
  return (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      {imageUrl ? (
        <img src={imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        initials
      )}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  headingLevel = 'h2',
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  headingLevel?: 'h1' | 'h2';
}) {
  const Heading = headingLevel;
  return (
    <div className="empty-state">
      {icon ?? <SearchX size={32} aria-hidden="true" />}
      <Heading>{title}</Heading>
      {description && <p className="muted">{description}</p>}
      {action}
    </div>
  );
}

export function PageLoading({ embedded = false }: { embedded?: boolean }) {
  return (
    <div className={`page-loading${embedded ? ' page-loading--workspace' : ''}`} role="status">
      {embedded && (
        <div className="page-loading-placeholder" aria-hidden="true">
          <div className="page-loading-title" />
          <div className="page-loading-description" />
          <div className="page-loading-cards">
            <div />
            <div />
            <div />
          </div>
          <div className="page-loading-panel" />
        </div>
      )}
      <div className="page-loading-message">
        <LoaderCircle className="spin" size={28} aria-hidden="true" />
        <p>Đang mở trang…</p>
      </div>
    </div>
  );
}
