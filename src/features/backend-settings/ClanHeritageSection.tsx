import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import {
  clanHeritageRepository,
  heritageTextLimits,
  type ClanHeritage,
  type ClanHeritagePatch,
} from '@/features/backend-clan/heritage';
import { dateToDraft, describeDate, draftToDate } from '@/features/backend-members/date-draft';
import { GenealogyDateField } from '@/features/backend-members/GenealogyDateField';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import {
  problemKind,
  WorkspaceProblem,
  WorkspaceSkeleton,
} from '@/features/backend-workspace/WorkspaceStates';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { HeritageFounderPicker, HeritageLocationPicker } from './HeritagePickers';

const textFields = {
  ancestralHomeland: 'Bản quán',
  originHistory: 'Nguồn gốc dòng họ',
  founderNote: 'Ghi chú về thủy tổ',
  sourceNote: 'Nguồn tư liệu',
} as const;
const textKeys = Object.keys(textFields) as (keyof typeof textFields)[];

function toDraft(profile: ClanHeritage) {
  return {
    ancestralHomeland: profile.ancestralHomeland ?? '',
    originHistory: profile.originHistory ?? '',
    founderNote: profile.founderNote ?? '',
    sourceNote: profile.sourceNote ?? '',
    founder: profile.founderMemberId
      ? {
          id: profile.founderMemberId,
          name: profile.founderName ?? `Thành viên #${profile.founderMemberId}`,
        }
      : null,
    anniversary: dateToDraft(profile.ancestralAnniversary, 'LUNAR'),
    places: { temples: profile.ancestralTemples, tombs: profile.ancestralTombs },
  };
}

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
  const client = useQueryClient();
  const [baseline, setBaseline] = useState<ClanHeritage | null>(null);
  const [saved, setSaved] = useState(false);
  const queryKey = ['api', userId, 'clan-heritage-profile', clanId, owner] as const;
  const profile = useQuery({
    queryKey,
    queryFn: ({ signal }) => clanHeritageRepository.get(clanId, signal),
    retry: false,
  });
  const inaccessible = ['session', 'denied', 'missing'].includes(problemKind(profile.error));
  const save = async (patch: ClanHeritagePatch) => {
    const updated = await clanHeritageRepository.update(clanId, patch);
    await client.cancelQueries({ queryKey, exact: true });
    client.setQueryData(queryKey, updated);
  };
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
        {owner && profile.isSuccess && !baseline && (
          <button
            type="button"
            className="button button-secondary"
            disabled={profile.isFetching}
            onClick={() => {
              setSaved(false);
              setBaseline(profile.data);
            }}
          >
            Chỉnh sửa thông tin di sản
          </button>
        )}
      </div>
      {saved && (
        <p className="api-settings-saved" role="status">
          Đã lưu thông tin di sản dòng họ.
        </p>
      )}
      {profile.isPending && <WorkspaceSkeleton rows={2} label="Đang tải hồ sơ di sản…" />}
      {profile.isError && (
        <WorkspaceProblem
          compact
          scope="hồ sơ di sản dòng họ"
          error={profile.error}
          retry={() => void profile.refetch()}
        />
      )}
      {owner && baseline && !inaccessible && (
        <HeritageEditor
          baseline={baseline}
          save={save}
          close={() => setBaseline(null)}
          onSaved={() => {
            setBaseline(null);
            setSaved(true);
          }}
          reload={() => void profile.refetch()}
        />
      )}
      {!baseline && profile.isSuccess && <HeritageSummary profile={profile.data} />}
    </section>
  );
}

function HeritageEditor({
  baseline,
  save,
  close,
  onSaved,
  reload,
}: {
  baseline: ClanHeritage;
  save: (patch: ClanHeritagePatch) => Promise<void>;
  close: () => void;
  onSaved: () => void;
  reload: () => void;
}) {
  const [initial] = useState(() => toDraft(baseline));
  const [draft, setDraft] = useState(initial);
  const [dateError, setDateError] = useState('');
  const mutation = useMutation({ mutationFn: save, onSuccess: onSaved });
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const { confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: mutation.isPending,
    description: 'Thông tin di sản dòng họ chưa được lưu.',
  });
  const conflict = problemKind(mutation.error) === 'conflict';
  const denied = problemKind(mutation.error) === 'denied';
  const submit = () => {
    const patch: ClanHeritagePatch = { expectedVersion: baseline.version };
    for (const key of textKeys) {
      if (draft[key].trim() !== initial[key].trim()) patch[key] = draft[key].trim() || null;
    }
    if (draft.founder?.id !== initial.founder?.id)
      patch.founderMemberId = draft.founder?.id ?? null;
    if (draft.places.temples !== initial.places.temples)
      patch.templeLocationIds = draft.places.temples.map((item) => item.id);
    if (draft.places.tombs !== initial.places.tombs)
      patch.tombLocationIds = draft.places.tombs.map((item) => item.id);
    try {
      if (JSON.stringify(draft.anniversary) !== JSON.stringify(initial.anniversary))
        patch.ancestralAnniversary = draftToDate(draft.anniversary, 'Ngày giỗ tổ');
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      setDateError(error.message);
      return;
    }
    if (Object.keys(patch).length === 1) {
      close();
      return;
    }
    mutation.mutate(patch);
  };

  return (
    <form
      className="api-settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !mutation.isPending && !conflict && !denied) submit();
      }}
    >
      <fieldset disabled={mutation.isPending || denied}>
        {(['ancestralHomeland', 'originHistory'] as const).map((key) => (
          <label className="privacy-field" key={key}>
            <span>{textFields[key]}</span>
            {key === 'originHistory' ? (
              <textarea
                className="input"
                rows={4}
                maxLength={heritageTextLimits[key]}
                value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            ) : (
              <input
                className="input"
                maxLength={heritageTextLimits[key]}
                value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            )}
          </label>
        ))}
        <HeritageFounderPicker
          value={draft.founder}
          onChange={(founder) => setDraft({ ...draft, founder })}
        />
        <label className="privacy-field">
          <span>{textFields.founderNote}</span>
          <textarea
            className="input"
            rows={2}
            maxLength={heritageTextLimits.founderNote}
            value={draft.founderNote}
            onChange={(event) => setDraft({ ...draft, founderNote: event.target.value })}
          />
        </label>
        <GenealogyDateField
          label="Ngày giỗ tổ"
          kind={
            initial.anniversary.year || initial.anniversary.qualifier !== 'EXACT'
              ? 'date'
              : 'anniversary'
          }
          value={draft.anniversary}
          error={dateError}
          onChange={(anniversary) => {
            setDraft({ ...draft, anniversary });
            setDateError('');
          }}
        />
        <HeritageLocationPicker
          value={draft.places}
          onChange={(places) => setDraft({ ...draft, places })}
        />
        <label className="privacy-field">
          <span>{textFields.sourceNote}</span>
          <textarea
            className="input"
            rows={2}
            maxLength={heritageTextLimits.sourceNote}
            value={draft.sourceNote}
            onChange={(event) => setDraft({ ...draft, sourceNote: event.target.value })}
          />
        </label>
      </fieldset>
      {mutation.isError && (
        <WorkspaceProblem
          compact
          error={mutation.error}
          title={
            denied
              ? 'Bạn không còn quyền chỉnh sửa hồ sơ di sản'
              : conflict
                ? 'Hồ sơ di sản đã thay đổi'
                : 'Chưa lưu được hồ sơ di sản'
          }
          description={
            conflict
              ? 'Hãy tải bản mới nhất trước khi chỉnh sửa tiếp. Bạn có thể sao chép nội dung đang nhập trước khi tải lại.'
              : undefined
          }
        />
      )}
      <div className="inline-actions">
        <button
          type="button"
          className="button button-ghost"
          disabled={mutation.isPending}
          onClick={() => confirmDiscard(close)}
        >
          Hủy
        </button>
        {conflict || denied ? (
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              confirmDiscard(() => {
                close();
                reload();
              })
            }
          >
            Bỏ bản nháp và tải lại
          </button>
        ) : (
          <button
            type="submit"
            className="button button-primary"
            disabled={!dirty || mutation.isPending}
          >
            {mutation.isPending ? 'Đang lưu…' : 'Lưu thông tin di sản'}
          </button>
        )}
      </div>
    </form>
  );
}
