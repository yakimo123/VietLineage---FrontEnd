import { useState } from 'react';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  ConsanguinityPanel,
  HistoricalRecordFields,
  RelationshipWarnings,
} from './RelationshipReview';
import { historyFields } from './relationship-review';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { relationshipLabels } from '@/features/backend-workspace/model';
import { changedFields, idValue, labels, relationshipInputSchema } from './model';
import type { NativeRelationship, RelationshipInput } from './model';
import { genealogyRepository as repository } from './repository';
import { DateEditor, validateGenealogyDate } from './DateEditor';
import { Notice, Options, ResultError } from './ui';
const canonical = [
  'PARENT_CHILD',
  'SPOUSE',
  'PARTNER',
  'GUARDIAN',
  'FOSTER_CARE',
  'SIBLING_ASSERTION',
  'ANCESTOR_ASSERTION',
  'OTHER',
];
export function relationshipDraft(existing?: NativeRelationship): RelationshipInput {
  return existing
    ? {
        fromMemberId: existing.fromMemberId,
        toMemberId: existing.toMemberId,
        relationshipType: existing.relationshipType,
        parentageKind: existing.parentageKind ?? null,
        parentRole: existing.parentRole ?? null,
        visibility: existing.visibility,
        status: existing.status,
        partnershipState: existing.partnershipState ?? null,
        validFrom: existing.validFrom ?? null,
        validUntil: existing.validUntil ?? null,
        episode: existing.episode ?? null,
        historicalRecordReason: existing.historicalRecordReason,
        sourceNote: existing.sourceNote ?? '',
        description: existing.description ?? null,
        assertedGenerations: existing.assertedGenerations ?? null,
      }
    : {
        fromMemberId: 0,
        toMemberId: 0,
        relationshipType: 'PARENT_CHILD',
        parentageKind: 'BIOLOGICAL',
        parentRole: 'UNSPECIFIED',
        visibility: 'MEMBERS_ONLY',
        status: 'ACCEPTED',
        partnershipState: null,
        validFrom: null,
        validUntil: null,
        episode: null,
        sourceNote: '',
        description: null,
        assertedGenerations: null,
      };
}
export function RelationshipEditor({
  treeId,
  existing,
  onSaved,
  onCancel,
}: {
  treeId: number;
  existing?: NativeRelationship;
  onSaved: (review?: NativeRelationship) => void;
  onCancel: () => void;
}) {
  const { isOwner, refresh } = useApiClan();
  const [history, setHistory] = useState({
    enabled: !!existing?.historicalRecordReason,
    reason: existing?.historicalRecordReason ?? '',
    confirmed: false,
  });
  const [initial] = useState(() => relationshipDraft(existing));
  const [draft, setDraft] = useState(initial);
  const [mode, setMode] = useState<'proposal' | 'direct'>('proposal');
  const [from, setFrom] = useState(existing ? String(existing.fromMemberId) : '');
  const [to, setTo] = useState(existing ? String(existing.toMemberId) : '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const partnership = draft.relationshipType === 'SPOUSE' || draft.relationshipType === 'PARTNER';
  const episode =
    partnership ||
    (draft.relationshipType === 'PARENT_CHILD' && draft.parentageKind !== 'BIOLOGICAL');
  const change = <K extends keyof RelationshipInput>(key: K, value: RelationshipInput[K]) => {
    setHistory((old) => ({ ...old, confirmed: false }));
    setDraft((old) => ({ ...old, [key]: value }));
  };
  const mutation = useMutation({
    mutationFn: async () => {
      const valid = relationshipInputSchema.parse({
        ...draft,
        fromMemberId: idValue(from),
        toMemberId: idValue(to),
      });
      validateGenealogyDate(valid.validFrom);
      validateGenealogyDate(valid.validUntil);
      if (mode === 'direct') {
        if (!isOwner) throw new Error('Chỉ chủ dòng họ được lưu trực tiếp.');
        const changes = existing ? changedFields(initial, valid) : { ...valid };
        delete changes.historicalRecordReason;
        Object.assign(changes, historyFields(history, valid, existing ? initial : undefined));
        return existing
          ? repository.patchRelationship(treeId, existing, changes)
          : repository.saveRelationship(treeId, changes as RelationshipInput);
      }
      if (!title.trim()) throw new Error('Cần tiêu đề đề xuất.');
      const payload = existing ? changedFields(initial, valid) : { ...valid };
      delete payload.status;
      delete payload.historicalRecordReason;
      if (!Object.keys(payload).length) throw new Error('Chưa có thay đổi.');
      if (existing) payload.expectedVersion = existing.version;
      return repository.propose(treeId, {
        action: existing ? 'PATCH_RELATIONSHIP' : 'CREATE_RELATIONSHIP',
        ...(existing ? { targetId: existing.id } : {}),
        title: title.trim(),
        description: description.trim(),
        payload,
      });
    },
    onSuccess: (result) => {
      guard.markClean();
      refresh();
      onSaved('warnings' in result ? result : undefined);
    },
  });
  const guard = useUnsavedChanges({
    dirty:
      history.enabled !== !!existing?.historicalRecordReason ||
      history.reason !== (existing?.historicalRecordReason ?? '') ||
      JSON.stringify(initial) !== JSON.stringify(draft) ||
      from !== (existing ? String(existing.fromMemberId) : '') ||
      to !== (existing ? String(existing.toMemberId) : '') ||
      !!title ||
      !!description,
    pending: mutation.isPending,
    description: 'Quan hệ gia phả chưa được gửi.',
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    mutation.mutate();
  };
  return (
    <form className="bg-card bg-editor" onSubmit={submit} aria-label="Biên tập quan hệ gia phả">
      <div className="bg-section-title">
        <h3>
          {existing
            ? `Quan hệ #${existing.id} · phiên bản ${existing.version}`
            : 'Thêm quan hệ có nguồn'}
        </h3>
        <button
          type="button"
          className="button button-secondary"
          disabled={mutation.isPending}
          onClick={() => guard.confirmDiscard(onCancel)}
        >
          Hủy
        </button>
      </div>
      <Notice>
        Mỗi hôn phối là một cạnh độc lập. Quan hệ cha/mẹ → con ghi đúng từng cha/mẹ và loại
        parentage; không suy mẹ của con từ người vợ hiện tại. Mã hồ sơ lấy từ danh sách trong cây
        đang mở.
      </Notice>
      {existing && <RelationshipWarnings relationship={existing} />}
      {partnership && (
        <ConsanguinityPanel treeId={treeId} fromId={Number(from)} toId={Number(to)} />
      )}
      <fieldset disabled={mutation.isPending}>
        <div className="bg-fields">
          <label>
            Mã người đầu / cha mẹ
            <input
              required
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setHistory((old) => ({ ...old, confirmed: false }));
              }}
            />
          </label>
          <label>
            Mã người sau / con
            <input
              required
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setHistory((old) => ({ ...old, confirmed: false }));
              }}
            />
          </label>
          <label>
            Loại quan hệ
            <select
              value={draft.relationshipType}
              onChange={(e) => {
                setHistory((old) => ({ ...old, confirmed: false }));
                const type = e.target.value as RelationshipInput['relationshipType'];
                setDraft((old) => ({
                  ...old,
                  relationshipType: type,
                  parentageKind: type === 'PARENT_CHILD' ? 'BIOLOGICAL' : null,
                  parentRole: type === 'PARENT_CHILD' ? 'UNSPECIFIED' : null,
                  partnershipState: ['SPOUSE', 'PARTNER'].includes(type) ? 'UNKNOWN' : null,
                  episode: null,
                  assertedGenerations: null,
                }));
              }}
            >
              {canonical.map((key) => (
                <option value={key} key={key}>
                  {relationshipLabels[key as keyof typeof relationshipLabels]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Phạm vi quan hệ
            <select
              value={draft.visibility}
              onChange={(e) =>
                change('visibility', e.target.value as RelationshipInput['visibility'])
              }
            >
              <Options values={labels.visibility} />
            </select>
          </label>
          {draft.relationshipType === 'PARENT_CHILD' && (
            <>
              <label>
                Loại cha mẹ
                <select
                  value={draft.parentageKind ?? 'BIOLOGICAL'}
                  onChange={(e) =>
                    change('parentageKind', e.target.value as RelationshipInput['parentageKind'])
                  }
                >
                  <option value="BIOLOGICAL">Sinh học</option>
                  <option value="ADOPTIVE">Nuôi dưỡng</option>
                  <option value="LEGAL">Pháp lý</option>
                </select>
              </label>
              <label>
                Vai trò cha mẹ
                <select
                  value={draft.parentRole ?? 'UNSPECIFIED'}
                  onChange={(e) =>
                    change('parentRole', e.target.value as RelationshipInput['parentRole'])
                  }
                >
                  <option value="FATHER">Cha</option>
                  <option value="MOTHER">Mẹ</option>
                  <option value="UNSPECIFIED">Chưa xác định vai</option>
                </select>
              </label>
            </>
          )}
          {partnership && (
            <label>
              Trạng thái hôn phối
              <select
                value={draft.partnershipState ?? 'UNKNOWN'}
                onChange={(e) =>
                  change(
                    'partnershipState',
                    e.target.value as RelationshipInput['partnershipState'],
                  )
                }
              >
                <Options values={labels.partnership} />
              </select>
            </label>
          )}
          {episode && (
            <label>
              Mã giai đoạn (episode, tùy chọn)
              <input
                maxLength={100}
                value={draft.episode ?? ''}
                onChange={(e) => change('episode', e.target.value || null)}
              />
            </label>
          )}
          {draft.relationshipType === 'ANCESTOR_ASSERTION' && (
            <label>
              Số thế hệ theo nguồn
              <input
                required
                type="number"
                min={1}
                max={50}
                value={draft.assertedGenerations ?? ''}
                onChange={(e) =>
                  change('assertedGenerations', e.target.value ? Number(e.target.value) : null)
                }
              />
            </label>
          )}
        </div>
        <DateEditor
          label="Bắt đầu quan hệ"
          value={draft.validFrom}
          onChange={(v) => change('validFrom', v)}
        />
        <DateEditor
          label="Kết thúc quan hệ"
          value={draft.validUntil}
          onChange={(v) => change('validUntil', v)}
        />
        <label>
          Nguồn xác nhận quan hệ
          <textarea
            required
            maxLength={2000}
            value={draft.sourceNote}
            onChange={(e) => change('sourceNote', e.target.value)}
          />
        </label>
        <label>
          Mô tả quan hệ
          <input
            maxLength={255}
            value={draft.description ?? ''}
            onChange={(e) => change('description', e.target.value || null)}
          />
        </label>
        <label>
          Cách gửi
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="proposal">Đề xuất để chủ dòng họ duyệt</option>
            <option value="direct" disabled={!isOwner}>
              Lưu trực tiếp — chỉ chủ dòng họ
            </option>
          </select>
        </label>
        {mode === 'direct' ? (
          <label>
            Tình trạng xác nhận
            <select
              value={draft.status}
              onChange={(e) => change('status', e.target.value as RelationshipInput['status'])}
            >
              <Options values={labels.status} />
            </select>
          </label>
        ) : (
          <>
            <label>
              Tiêu đề đề xuất
              <input
                required
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Lý do đề xuất
              <textarea
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </>
        )}
        {partnership && isOwner && mode === 'direct' && (
          <HistoricalRecordFields value={history} onChange={setHistory} />
        )}
        <ResultError error={mutation.error} />
        <button type="submit" className="button button-primary">
          {mutation.isPending
            ? 'Đang gửi…'
            : mode === 'direct'
              ? 'Lưu quan hệ lên máy chủ'
              : 'Gửi đề xuất quan hệ'}
        </button>
      </fieldset>
    </form>
  );
}
