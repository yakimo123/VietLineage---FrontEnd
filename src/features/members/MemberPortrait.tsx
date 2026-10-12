import { useState } from 'react';
import { Avatar } from '@/shared/ui';
import type { Member } from './types';

/** A saved portrait follows its member across collection views; initials are the fallback. */
export function MemberPortrait({
  member,
  size = 'md',
}: {
  member: Member;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return member.portraitDataUrl && failedSource !== member.portraitDataUrl ? (
    <img
      className={`member-collection-portrait member-collection-portrait--${size}`}
      src={member.portraitDataUrl}
      alt=""
      loading="lazy"
      onError={() => setFailedSource(member.portraitDataUrl ?? null)}
    />
  ) : (
    <Avatar name={member.fullName} size={size} />
  );
}
