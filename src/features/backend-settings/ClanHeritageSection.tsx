import { useQuery } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import { clanHeritageRepository, type ClanHeritage } from '@/features/backend-clan/heritage';
import { describeDate } from '@/features/backend-members/date-draft';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
const textFields = {
  ancestralHomeland: 'Bản quán',
  originHistory: 'Nguồn gốc dòng họ',
  founderNote: 'Ghi chú về thủy tổ',
  sourceNote: 'Nguồn tư liệu',
} as const;
function HeritageSummary({ profile }: { profile: ClanHeritage }) {
  const places = (rows: ClanHeritage['ancestralTemples']) =>
    rows.map((place) => [place.name, place.address].filter(Boolean).join(' · ')).join('\n');
  const fields = [
    [textFields.ancestralHomeland, profile.ancestralHomeland],
    [textFields.originHistory, profile.originHistory],
    ['Thủy tổ', profile.founderName],
    [textFields.founderNote, profile.founderNote],
    ['Ngày giỗ tổ', describeDate(profile.ancestralAnniversary)],
    ['Nhà thờ tổ', places(profile.ancestralTemples)],
    ['Mộ tổ', places(profile.ancestralTombs)],
    [textFields.sourceNote, profile.sourceNote],
  ];
  if (!profile.configured) return <p className="muted">Dòng họ chưa bổ sung hồ sơ di sản.</p>;
  return (
    <dl className="heritage-summary">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || 'Chưa ghi nhận'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ClanHeritageSection({ owner }: { owner: boolean }) {
  const { clanId, userId } = useActiveClan();
  const queryKey = ['api', userId, 'clan-heritage-profile', clanId, owner] as const;
  const profile = useQuery({
    queryKey,
    queryFn: ({ signal }) => clanHeritageRepository.get(clanId, signal),
    retry: false,
  });
  return (
    <section className="card privacy-section" aria-labelledby="clan-heritage-heading">
      <div className="api-settings-section-head">
        <div className="privacy-section-heading">
          <span className="privacy-section-icon">
            <Landmark size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 id="clan-heritage-heading">Thông tin di sản dòng họ</h2>
          </div>
        </div>
      </div>
      {profile.isPending && <WorkspaceSkeleton rows={2} label="Đang tải hồ sơ di sản…" />}
      {profile.isError && (
        <WorkspaceProblem
          compact
          scope="hồ sơ di sản dòng họ"
          error={profile.error}
          retry={() => void profile.refetch()}
        />
      )}
      {profile.isSuccess && <HeritageSummary profile={profile.data} />}
    </section>
  );
}
