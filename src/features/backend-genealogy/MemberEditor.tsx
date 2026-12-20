import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { genealogyRepository as repository } from './repository';
import {
  changedFields,
  labels,
  memberCreateSchema,
  nameTypeLabels,
  nameTypes,
  nameTypeLabel,
  isNameType,
} from './model';
import type { AliasDraft, MemberCreate, NativeMember } from './model';
import { DateEditor, validateGenealogyDate } from './DateEditor';
import { Notice, Options, ResultError } from './ui';

/** A stored profile as editable values; aliases keep a stored type the form no longer offers. */
export type MemberDraft = Omit<MemberCreate, 'names'> & { names: AliasDraft[] };
export function memberDraft(member: NativeMember | undefined, treeId: number): MemberDraft {
  const sourceDate = (date: NativeMember['birthDate'], legacy?: string | null) =>
    date ??
    (legacy
      ? {
          calendar: 'SOLAR' as const,
          precision: 'DAY' as const,
          qualifier: 'EXACT' as const,
          year: Number(legacy.slice(0, 4)),
          month: Number(legacy.slice(5, 7)),
          day: Number(legacy.slice(8, 10)),
          leapMonth: false,
        }
      : null);
  return {
    familyTreeId: treeId,
    fullName: member?.fullName ?? '',
    gender: member?.gender ?? 'UNKNOWN',
    lifeStatus: member?.lifeStatus ?? 'UNKNOWN',
    visibility: member?.visibility ?? 'MEMBERS_ONLY',
    unknownName: member?.unknownName ?? false,
    names:
      member?.names.map(({ value, nameType, visibility, sourceNote }) => ({
        value,
        nameType,
        visibility,
        sourceNote: sourceNote ?? null,
      })) ?? [],
    birthDate: sourceDate(member?.birthDate, member?.dateOfBirth),
    deathDate: sourceDate(member?.deathDate, member?.dateOfDeath),
    deathAnniversary: member?.deathAnniversary ?? null,
    biography: member?.biography ?? null,
    hometown: member?.hometown ?? null,
    avatarUrl: member?.avatarUrl ?? null,
    generationLevel: member?.generationLevel ?? null,
  };
}
export function MemberEditor({
  treeId,
  member,
  onSaved,
  onCancel,
  branchSave,
  branchSaveDisabled = false,
  branchRecheck,
}: {
  treeId: number;
  member?: NativeMember;
  onSaved: () => void;
  onCancel: () => void;
  branchSaveDisabled?: boolean;
  /** Set while the grant or the scope is unconfirmed; the draft stays open meanwhile. */
  branchRecheck?: () => void;
  branchSave?: (changes: Partial<MemberCreate>, version: number) => Promise<NativeMember>;
}) {
  const [original] = useState(member);
  const [initial] = useState(() => memberDraft(member, treeId));
  // BE hides alias sources from a branch head, and a save with `names` replaces every stored
  // alias: sending the stored ones back would erase those sources.
  const namesLocked = !!branchSave && initial.names.length > 0;
  const [draft, setDraft] = useState(initial);
  const [mode, setMode] = useState<'direct' | 'proposal'>(
    member && !branchSave ? 'proposal' : 'direct',
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState<Error>();
  const change = <K extends keyof MemberDraft>(key: K, value: MemberDraft[K]) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const mutation = useMutation({
    mutationFn: async () => {
      // A protected alias may use a legacy type that isn't valid for new names.
      const valid = memberCreateSchema.parse(namesLocked ? { ...draft, names: [] } : draft);
      [valid.birthDate, valid.deathDate, valid.deathAnniversary].forEach(validateGenealogyDate);
      if (!original) return repository.createMember(valid);
      const fields = changedFields(initial, valid);
      delete fields.familyTreeId;
      if (branchSave) delete fields.visibility;
      if (namesLocked) delete fields.names;
      if (!Object.keys(fields).length) throw new Error('Chưa có thay đổi.');
      if (branchSave) return branchSave(fields, original.version);
      const payload = { ...fields, expectedVersion: original.version };
      return mode === 'direct'
        ? repository.patchMember(treeId, original.id, payload)
        : repository.propose(treeId, {
            action: 'PATCH_MEMBER',
            targetId: original.id,
            title: title.trim(),
            description: description.trim(),
            payload,
          });
    },
    onSuccess: () => {
      guard.markClean();
      onSaved();
    },
  });
  const guard = useUnsavedChanges({
    dirty: JSON.stringify(initial) !== JSON.stringify(draft) || !!title || !!description,
    pending: mutation.isPending,
    description: 'Hồ sơ gia phả đang có bản nhập.',
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (branchSaveDisabled) return;
    setLocalError(undefined);
    if (mode === 'proposal' && !title.trim()) {
      setLocalError(new Error('Cần tiêu đề đề xuất.'));
      return;
    }
    mutation.mutate();
  };
  return (
    <form
      className={branchSave ? 'bg-card bg-editor api-branch-tree-editor-form' : 'bg-card bg-editor'}
      onSubmit={submit}
      aria-label={member ? 'Chỉnh sửa hồ sơ từ máy chủ' : 'Tạo hồ sơ gia phả'}
    >
      {!branchSave && (
        <>
          {' '}
          <div className="bg-section-title">
            <h3>{member ? `Chỉnh sửa: ${member.fullName}` : 'Thêm người vào cây'}</h3>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => guard.confirmDiscard(onCancel)}
              disabled={mutation.isPending}
            >
              Hủy
            </button>
          </div>
          <Notice>
            {member
              ? `Đang chỉnh phiên bản ${member.version}. Chỉ gửi trường đã thay đổi; ngày âm, năm chưa rõ và tên khác được giữ riêng.`
              : 'Tạo hồ sơ trực tiếp là quyền của chủ dòng họ trên BE. Đăng ký tài khoản và hồ sơ gia phả là hai đối tượng khác nhau.'}
          </Notice>
        </>
      )}
      <fieldset disabled={mutation.isPending}>
        <div className="bg-fields">
          <label>
            {branchSave ? 'Họ tên trên hồ sơ' : 'Họ tên'}
            <input
              required
              maxLength={255}
              value={draft.fullName}
              onChange={(e) => change('fullName', e.target.value)}
            />
          </label>
          <label>
            Giới tính
            <select
              value={draft.gender ?? 'UNKNOWN'}
              onChange={(e) => change('gender', e.target.value as MemberCreate['gender'])}
            >
              <Options values={labels.gender} />
            </select>
          </label>
          <label>
            Tình trạng cuộc đời
            <select
              value={draft.lifeStatus}
              onChange={(e) => change('lifeStatus', e.target.value as MemberCreate['lifeStatus'])}
            >
              <Options values={labels.life} />
            </select>
          </label>
          {!branchSave && (
            <label>
              Phạm vi hồ sơ
              <select
                value={draft.visibility}
                onChange={(e) => change('visibility', e.target.value as MemberCreate['visibility'])}
              >
                <Options values={labels.visibility} />
              </select>
            </label>
          )}
          <label>
            Quê quán
            <input
              maxLength={255}
              value={draft.hometown ?? ''}
              onChange={(e) => change('hometown', e.target.value || null)}
            />
          </label>
          <label>
            Số đời được ghi nhận
            <input
              type="number"
              min={1}
              max={1000}
              value={draft.generationLevel ?? ''}
              onChange={(e) =>
                change('generationLevel', e.target.value ? Number(e.target.value) : null)
              }
            />
          </label>
        </div>
        <label className="bg-check">
          <input
            type="checkbox"
            checked={draft.unknownName}
            onChange={(e) => change('unknownName', e.target.checked)}
          />
          Tên chưa xác định (giữ ghi chú nguồn)
        </label>
        <DateEditor
          label="Ngày sinh"
          value={draft.birthDate}
          onChange={(value) => change('birthDate', value)}
        />
        <DateEditor
          label="Ngày mất"
          value={draft.deathDate}
          onChange={(value) => change('deathDate', value)}
        />
        <DateEditor
          label="Ngày giỗ theo nguồn"
          value={draft.deathAnniversary}
          onChange={(value) => change('deathAnniversary', value)}
        />
        <fieldset disabled={namesLocked}>
          <legend>Tên khác / húy / hiệu</legend>
          {namesLocked && <p>Hồ sơ đã có tên khác. Chỉ chủ dòng họ được sửa phần này.</p>}
          {draft.names.map((alias, index) => (
            <div className="bg-alias" key={index}>
              <label>
                Tên khác {index + 1}
                <input
                  required
                  maxLength={255}
                  value={alias.value}
                  onChange={(e) =>
                    change(
                      'names',
                      draft.names.map((n, i) =>
                        i === index ? { ...n, value: e.target.value } : n,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Loại tên
                <select
                  value={alias.nameType}
                  onChange={(e) =>
                    change(
                      'names',
                      draft.names.map((n, i) =>
                        i === index ? { ...n, nameType: e.target.value as typeof n.nameType } : n,
                      ),
                    )
                  }
                >
                  {branchSave && !isNameType(alias.nameType) && (
                    <option value={alias.nameType} disabled>
                      {nameTypeLabel(alias.nameType)}
                    </option>
                  )}
                  {nameTypes.map((n) => (
                    <option key={n} value={n}>
                      {branchSave ? nameTypeLabels[n] : n}
                    </option>
                  ))}
                </select>
              </label>
              {!branchSave && (
                <label>
                  Phạm vi tên
                  <select
                    value={alias.visibility}
                    onChange={(e) =>
                      change(
                        'names',
                        draft.names.map((n, i) =>
                          i === index
                            ? { ...n, visibility: e.target.value as typeof n.visibility }
                            : n,
                        ),
                      )
                    }
                  >
                    <Options values={labels.visibility} />
                  </select>
                </label>
              )}
              <label>
                Ghi nguồn tên
                <input
                  maxLength={2000}
                  value={alias.sourceNote ?? ''}
                  onChange={(e) =>
                    change(
                      'names',
                      draft.names.map((n, i) =>
                        i === index ? { ...n, sourceNote: e.target.value || null } : n,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="button button-secondary"
                onClick={() =>
                  change(
                    'names',
                    draft.names.filter((_, i) => i !== index),
                  )
                }
              >
                Bỏ tên {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button button-secondary"
            disabled={draft.names.length >= 30}
            onClick={() =>
              change('names', [
                ...draft.names,
                { value: '', nameType: 'ALIAS', visibility: 'MEMBERS_ONLY', sourceNote: null },
              ])
            }
          >
            Thêm tên khác
          </button>
        </fieldset>
        <label>
          Tiểu sử / ghi nhận cuộc đời
          <textarea
            rows={4}
            maxLength={5000}
            value={draft.biography ?? ''}
            onChange={(e) => change('biography', e.target.value || null)}
          />
        </label>
        {member && !branchSave && (
          <>
            <label>
              Cách gửi
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="proposal">Gửi đề xuất để chủ dòng họ duyệt</option>
                <option value="direct">Lưu trực tiếp — chỉ chủ dòng họ</option>
              </select>
            </label>
            {mode === 'proposal' && (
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
                  Lý do / nguồn đối chiếu
                  <textarea
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        {!branchSave && <ResultError error={localError ?? mutation.error} />}
        <div className={branchSave ? 'branch-profile-actions' : undefined}>
          {branchSave && <ResultError error={localError ?? mutation.error} />}
          {branchRecheck && (
            <p className="branch-profile-recheck" role="status">
              Chưa xác nhận được quyền sửa hồ sơ này.
              <button type="button" className="button button-secondary" onClick={branchRecheck}>
                Kiểm tra lại
              </button>
            </p>
          )}
          {branchSave && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => guard.confirmDiscard(onCancel)}
            >
              Hủy
            </button>
          )}
          <button className="button button-primary" type="submit" disabled={branchSaveDisabled}>
            {mutation.isPending
              ? 'Đang gửi…'
              : mode === 'proposal'
                ? 'Gửi đề xuất'
                : branchSave
                  ? 'Lưu trên cây'
                  : 'Lưu hồ sơ lên máy chủ'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
