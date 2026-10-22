import { UserRound } from 'lucide-react';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import type { AccountName } from './queries';

const iconSize = { sm: 15, md: 19, lg: 28 } as const;

/**
 * An account's picture: initials of the known name, or a plain figure while no name is known
 * (initials of “Thành viên chưa liên kết hồ sơ” would read as a person called “H. S.”).
 */
export function AccountPortrait({
  person,
  size = 'md',
}: {
  person: AccountName;
  size?: 'sm' | 'md' | 'lg';
}) {
  if (!person.unknown) return <PersonPortrait name={person.name} size={size} />;
  return (
    <span className={`avatar avatar-${size} avatar-unknown`} aria-hidden="true">
      <UserRound size={iconSize[size]} />
    </span>
  );
}
