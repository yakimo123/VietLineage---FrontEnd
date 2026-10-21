import { useState } from 'react';
import { Avatar } from '@/shared/ui';

/** A stored portrait when the server has one; initials otherwise or when the image fails. */
export function PersonPortrait({
  name,
  url,
  size = 'md',
}: {
  name: string;
  url?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const safe = url && /^https?:\/\//i.test(url) && failed !== url ? url : null;
  return safe ? (
    <img
      className={`member-collection-portrait member-collection-portrait--${size} api-member-portrait`}
      src={safe}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(safe)}
    />
  ) : (
    <Avatar name={name} size={size} />
  );
}
