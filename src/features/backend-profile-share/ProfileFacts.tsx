import { formatGenealogyDate } from '@/features/backend-workspace/model';
import type { PublicProfile } from './repository';

const genders = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác', UNKNOWN: 'Chưa rõ' };

/** The short facts that were shared; nothing at all when none was. */
export function ProfileFacts({ fields: f }: { fields: PublicProfile['fields'] }) {
  const facts = [
    ['Giới tính', f.gender && genders[f.gender]],
    ['Ngày sinh', f.birthDate && formatGenealogyDate(f.birthDate)],
    ['Ngày mất', f.deathDate && formatGenealogyDate(f.deathDate)],
    ['Quê quán', f.hometown],
  ].filter(([, value]) => value);
  if (!facts.length) return null;
  return (
    <dl className="shared-profile-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
