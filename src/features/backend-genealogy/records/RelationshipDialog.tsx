import { useState } from 'react';
import {
  ConsanguinityPanel,
  HistoricalRecordFields,
  RelationshipWarnings,
} from '../RelationshipReview';
import { historyFields, relationshipSavedSummary } from '../relationship-review';
import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import type { BackendNode } from '@/features/backend-workspace/model';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { GenealogyDateField } from '@/features/backend-members/GenealogyDateField';
import {
  dateToDraft,
  draftToDate,
  solarBound,
  type DateDraft,
} from '@/features/backend-members/date-draft';
import { isAllowedParentGender, parentGenderError } from '@/features/backend-members/member-guards';
import {
  parentKindTexts,
  partnershipTexts,
  visibilityTexts,
} from '@/features/backend-members/labels';
import { changedFields, type NativeRelationship, type RelationshipInput } from '../model';
import { genealogyRepository as repository } from '../repository';
import { RecordDialog } from './RecordsDialogs';

type Visibility = 'MEMBERS_ONLY' | 'RESTRICTED';
type PartnershipState = NonNullable<NativeRelationship['partnershipState']>;
type ParentRole = 'FATHER' | 'MOTHER' | 'UNSPECIFIED';
type ParentKind = 'BIOLOGICAL' | 'ADOPTIVE' | 'LEGAL';

const states: PartnershipState[] = [
  'ACTIVE',
  'DIVORCED',
  'SEPARATED',
  'WIDOWED',
  'ANNULLED',
  'ENDED',
  'UNKNOWN',
];
const roleTexts: Record<ParentRole, string> = {
  FATHER: 'Cha',
  MOTHER: 'Mẹ',
  UNSPECIFIED: 'Chưa rõ cha hay mẹ',
};
const kindTexts: Record<ParentKind, string> = {
  BIOLOGICAL: `Con ${parentKindTexts.BIOLOGICAL}`,
  ADOPTIVE: `Con ${parentKindTexts.ADOPTIVE}`,
  LEGAL: `Con ${parentKindTexts.LEGAL}`,
};

/** What the form shows; a link is always edited from one person's page. */
type Draft = {
  otherId: number | null;
  partnerType: 'SPOUSE' | 'PARTNER';
  state: PartnershipState;
  role: ParentRole;
  kind: ParentKind;
  from: DateDraft;
  until: DateDraft;
  sourceNote: string;
  description: string;
  visibility: Visibility;
};

export function inputOf(link: NativeRelationship): RelationshipInput {
  return {
    fromMemberId: link.fromMemberId,
    toMemberId: link.toMemberId,
    relationshipType: link.relationshipType,
    parentageKind: link.parentageKind ?? null,
    parentRole: link.parentRole ?? null,
    visibility: link.visibility,
    status: link.status,
    partnershipState: link.partnershipState ?? null,
    validFrom: link.validFrom ?? null,
    validUntil: link.validUntil ?? null,
    episode: link.episode ?? null,
    ...(link.historicalRecordReason !== undefined
      ? { historicalRecordReason: link.historicalRecordReason }
      : {}),
    sourceNote: link.sourceNote ?? '',
    description: link.description ?? null,
    assertedGenerations: link.assertedGenerations ?? null,
  };
}

function requirePersonEndpoint(link: NativeRelationship, personId: number) {
  if (link.fromMemberId !== personId && link.toMemberId !== personId)
    throw new Error(
      'Quan hệ này đã thay đổi và không còn thuộc hồ sơ đang xem. Hãy đóng hộp thoại và tải lại cây gia phả.',
    );
}

/**
 * The link after the form's changes. The person on the page stays one end; the other end may be
 * replaced. A partnership keeps its stored order while the partner is the same person.
 */
export function nextInput(
  link: NativeRelationship,
  personId: number,
  draft: Draft,
  people?: BackendNode[],
) {
  requirePersonEndpoint(link, personId);
  const base = inputOf(link);
  const partnership = link.relationshipType === 'SPOUSE' || link.relationshipType === 'PARTNER';
  const personIsChild = link.toMemberId === personId;
  const otherId = draft.otherId;
  if (!otherId || otherId === personId) throw new Error('Hãy chọn người còn lại trong quan hệ.');
  if (!partnership && people) {
    const parentId = personIsChild ? otherId : personId;
    const parentNode = people.find((node) => node.id === parentId);
    const genderProblem = parentGenderError(parentNode, draft.role);
    if (genderProblem) throw new Error(genderProblem);
    // N6-3: a parent, adoptive or legal ones included, is born before the child.
    const childNode = people.find((node) => node.id === (personIsChild ? personId : otherId));
    if (
      parentNode?.birthYear != null &&
      childNode?.birthYear != null &&
      parentNode.birthYear >= childNode.birthYear
    )
      throw new Error(
        `${parentNode.fullName} (sinh năm ${parentNode.birthYear}) phải sinh trước ${childNode.fullName} (sinh năm ${childNode.birthYear}), kể cả khi là cha mẹ nuôi.`,
      );
  }
  const sourceNote = draft.sourceNote.trim();
  if (!sourceNote) throw new Error('Hãy ghi nguồn hoặc căn cứ cho quan hệ này.');
  const next: RelationshipInput = {
    ...base,
    sourceNote,
    description: draft.description.trim() || null,
    visibility: draft.visibility,
  };
  if (partnership) {
    const samePartner =
      otherId === (link.fromMemberId === personId ? link.toMemberId : link.fromMemberId);
    next.fromMemberId = samePartner ? link.fromMemberId : personId;
    next.toMemberId = samePartner ? link.toMemberId : otherId;
    next.relationshipType = draft.partnerType;
    next.partnershipState = draft.state;
  } else {
    next.fromMemberId = personIsChild ? otherId : personId;
    next.toMemberId = personIsChild ? personId : otherId;
    next.parentRole = draft.role;
    next.parentageKind = draft.kind;
    // A biological link has no episode; an adoption or legal link keeps (or is given) one.
    next.episode = draft.kind === 'BIOLOGICAL' ? null : (link.episode ?? null);
  }
  const dated = partnership || draft.kind !== 'BIOLOGICAL';
  if (dated) {
    // An untouched date keeps the stored value exactly (its shape may differ from a typed one).
    const initial = draftOf(link, personId);
    const same = (a: DateDraft, b: DateDraft) => JSON.stringify(a) === JSON.stringify(b);
    next.validFrom = same(draft.from, initial.from)
      ? base.validFrom
      : draftToDate(draft.from, partnership ? 'Ngày bắt đầu' : 'Ngày nhận');
    next.validUntil = same(draft.until, initial.until)
      ? base.validUntil
      : draftToDate(draft.until, 'Ngày kết thúc');
    const start = solarBound(next.validFrom, false);
    const end = solarBound(next.validUntil, true);
    if (start != null && end != null && end < start)
      throw new Error('Ngày kết thúc phải sau ngày bắt đầu.');
  } else if (link.parentageKind !== 'BIOLOGICAL') {
    // Turning an adoption into a birth link drops the adoption period.
    next.validFrom = null;
    next.validUntil = null;
  }
  return next;
}

function draftOf(link: NativeRelationship, personId: number): Draft {
  const partnership = link.relationshipType === 'SPOUSE' || link.relationshipType === 'PARTNER';
  return {
    otherId: partnership
      ? link.fromMemberId === personId
        ? link.toMemberId
        : link.fromMemberId
      : link.toMemberId === personId
        ? link.fromMemberId
        : link.toMemberId,
    partnerType: link.relationshipType === 'PARTNER' ? 'PARTNER' : 'SPOUSE',
    state: link.partnershipState ?? 'UNKNOWN',
    role: link.parentRole ?? 'UNSPECIFIED',
    kind: link.parentageKind ?? 'BIOLOGICAL',
    from: dateToDraft(link.validFrom),
    until: dateToDraft(link.validUntil),
    sourceNote: link.sourceNote ?? '',
    description: link.description ?? '',
    visibility: link.visibility,
  };
}

/**
 * Sửa một quan hệ gia đình từ trang hồ sơ mở rộng. Chủ dòng họ lưu thẳng (chỉ gửi trường đã đổi,
 * đúng phiên bản đang xem) hoặc gỡ quan hệ khỏi cây; thành viên gửi đề xuất để chủ dòng họ duyệt.
 */
export function RelationshipDialog({
  treeId,
  linkId,
  person,
  people,
  owner,
  onClose,
  onDone,
}: {
  treeId: number;
  linkId: number;
  person: BackendNode;
  people: BackendNode[];
  owner: boolean;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const { userId } = useApiClan();
  const link = useQuery({
    queryKey: ['api', userId, 'relationship-edit', treeId, linkId, person.id],
    queryFn: async ({ signal }) => {
      const latest = await repository.relationship(treeId, linkId, signal);
      requirePersonEndpoint(latest, person.id);
      return latest;
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const name = (id: number | null) =>
    people.find((node) => node.id === id)?.fullName ?? 'Người trong cây';
  return (
    <>
      {link.isPending ? (
        <RecordDialog
          closing={exit.closing}
          eyebrow="QUAN HỆ GIA ĐÌNH"
          title="Sửa quan hệ"
          onClose={exit.requestClose}
          onSubmit={(event) => event.preventDefault()}
          footer={
            <button type="button" className="button button-secondary" onClick={exit.requestClose}>
              Đóng
            </button>
          }
        >
          <WorkspaceSkeleton rows={3} label="Đang tải quan hệ…" />
        </RecordDialog>
      ) : link.isError ? (
        <RecordDialog
          closing={exit.closing}
          eyebrow="QUAN HỆ GIA ĐÌNH"
          title="Sửa quan hệ"
          onClose={exit.requestClose}
          onSubmit={(event) => event.preventDefault()}
          footer={
            <button type="button" className="button button-secondary" onClick={exit.requestClose}>
              Đóng
            </button>
          }
        >
          <WorkspaceProblem
            error={link.error}
            scope="quan hệ này"
            compact
            retry={() => void link.refetch()}
          />
        </RecordDialog>
      ) : (
        <EditForm
          key={`${link.data.id}:${link.data.version}`}
          treeId={treeId}
          link={link.data}
          person={person}
          people={people}
          owner={owner}
          name={name}
          closing={exit.closing}
          requestClose={exit.requestClose}
          onDone={onDone}
        />
      )}
    </>
  );
}

function EditForm({
  treeId,
  link,
  person,
  people,
  owner,
  name,
  closing,
  requestClose,
  onDone,
}: {
  treeId: number;
  link: NativeRelationship;
  person: BackendNode;
  people: BackendNode[];
  owner: boolean;
  name: (id: number | null) => string;
  closing: boolean;
  requestClose: () => void;
  onDone: (text: string) => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(link, person.id));
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState({
    enabled: !!link.historicalRecordReason,
    reason: link.historicalRecordReason ?? '',
    confirmed: false,
  });
  const [problem, setProblem] = useState('');
  const [removing, setRemoving] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setProblem('');
    setHistory((old) => ({ ...old, confirmed: false }));
    setDraft((old) => ({ ...old, [key]: value }));
  };
  const partnership = link.relationshipType === 'SPOUSE' || link.relationshipType === 'PARTNER';
  const personIsChild = link.toMemberId === person.id;
  const parentNode = !partnership
    ? personIsChild
      ? people.find((node) => node.id === draft.otherId)
      : person
    : undefined;
  const parentGenderProblem = !partnership ? parentGenderError(parentNode, draft.role) : '';
  const pickerPeople =
    !partnership && personIsChild && draft.role !== 'UNSPECIFIED'
      ? people.filter(
          (node) => isAllowedParentGender(node.gender, draft.role) || node.id === draft.otherId,
        )
      : people;
  const pair = `${person.fullName} và ${name(draft.otherId)}`;
  const persistedPair = `${person.fullName} và ${name(link.fromMemberId === person.id ? link.toMemberId : link.fromMemberId)}`;
  const kindWord = partnership ? 'hôn phối' : 'cha mẹ – con';
  const save = useMutation({
    mutationFn: async () => {
      const next = nextInput(link, person.id, draft, people);
      const changes = changedFields(inputOf(link), next) as Partial<RelationshipInput>;
      Object.assign(changes, historyFields(history, next, inputOf(link), owner));
      if (!Object.keys(changes).length) throw new Error('Chưa có thay đổi nào để lưu.');
      if (owner) {
        const saved = await repository.patchRelationship(treeId, link, changes);
        return `Đã lưu quan hệ ${kindWord} giữa ${pair}. ${relationshipSavedSummary(saved)}`;
      }
      delete changes.status;
      await repository.propose(treeId, {
        action: 'PATCH_RELATIONSHIP',
        targetId: link.id,
        title: `Sửa quan hệ ${kindWord} giữa ${pair}`.slice(0, 255),
        description: reason.trim(),
        payload: { ...changes, expectedVersion: link.version },
      });
      return `Đã gửi đề xuất sửa quan hệ ${kindWord}. Chủ dòng họ sẽ xem và duyệt.`;
    },
    onSuccess: onDone,
  });
  const remove = useMutation({
    mutationFn: () => {
      requirePersonEndpoint(link, person.id);
      return repository.patchRelationship(treeId, link, { status: 'REJECTED' });
    },
    onSuccess: () =>
      onDone(
        `Đã gỡ quan hệ ${kindWord} giữa ${persistedPair} khỏi cây. Bản ghi vẫn được giữ trong mục “Quan hệ đã gỡ”.`,
      ),
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  // A plain message (local check or a rule the server refused) is shown as it is.
  const shown =
    error instanceof ApiError && error.status === 409 && error.errorCode !== 'VERSION_CONFLICT'
      ? new Error(error.message)
      : error;
  if (removing)
    return (
      <RecordDialog
        closing={closing}
        eyebrow="QUAN HỆ GIA ĐÌNH"
        title={`Gỡ quan hệ ${kindWord} khỏi cây?`}
        subtitle={persistedPair}
        busy={busy}
        onClose={requestClose}
        onSubmit={(event) => {
          event.preventDefault();
          remove.mutate();
        }}
        footer={
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                remove.reset();
                setRemoving(false);
              }}
            >
              Quay lại
            </button>
            <button type="submit" className="button button-danger" disabled={busy}>
              {remove.isPending ? 'Đang gỡ…' : 'Gỡ khỏi cây'}
            </button>
          </>
        }
      >
        <p className="fr-form-note">
          <Info size={17} aria-hidden="true" />
          Dùng khi quan hệ này ghi sai. Quan hệ sẽ không còn hiện trên cây và trong hồ sơ; bản ghi,
          nguồn và lịch sử vẫn được giữ, có thể đưa lại vào cây sau.
        </p>
        {shown != null && <ChangeProblem error={shown} title="Chưa gỡ được quan hệ" />}
      </RecordDialog>
    );
  return (
    <RecordDialog
      closing={closing}
      eyebrow="QUAN HỆ GIA ĐÌNH"
      title={owner ? `Sửa quan hệ ${kindWord}` : `Đề xuất sửa quan hệ ${kindWord}`}
      subtitle={pair}
      busy={busy}
      onClose={requestClose}
      onSubmit={(event) => {
        event.preventDefault();
        setProblem('');
        try {
          nextInput(link, person.id, draft, people);
        } catch (failure) {
          setProblem(failure instanceof Error ? failure.message : 'Thông tin chưa hợp lệ.');
          return;
        }
        save.mutate();
      }}
      footer={
        <>
          {owner && (
            <button
              type="button"
              className="button button-secondary fr-dialog-danger"
              disabled={busy}
              onClick={() => {
                save.reset();
                setRemoving(true);
              }}
            >
              Gỡ khỏi cây
            </button>
          )}
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={requestClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || Boolean(parentGenderProblem)}
          >
            {save.isPending ? 'Đang gửi…' : owner ? 'Lưu quan hệ' : 'Gửi đề xuất'}
          </button>
        </>
      }
    >
      <RelationshipWarnings relationship={link} />
      {partnership && (
        <ConsanguinityPanel
          treeId={treeId}
          fromId={person.id}
          toId={draft.otherId}
          people={people}
        />
      )}
      <MemberPicker
        label={partnership ? 'Vợ/chồng hoặc bạn đời' : personIsChild ? 'Cha hoặc mẹ' : 'Người con'}
        value={draft.otherId}
        onChange={(id) => set('otherId', id)}
        people={pickerPeople}
        exclude={[person.id]}
        prefer={
          !partnership && personIsChild
            ? (node) =>
                draft.role === 'MOTHER' ? node.gender === 'FEMALE' : node.gender === 'MALE'
            : undefined
        }
        error={personIsChild ? parentGenderProblem || undefined : undefined}
        helper="Đổi người khi quan hệ đã ghi nhầm người."
        disabled={busy}
        required
      />
      {partnership ? (
        <div className="fr-form-grid">
          <label>
            Hình thức
            <select
              value={draft.partnerType}
              disabled={busy}
              onChange={(event) => set('partnerType', event.target.value as Draft['partnerType'])}
            >
              <option value="SPOUSE">Hôn phối (vợ chồng)</option>
              <option value="PARTNER">Chung sống, không đăng ký</option>
            </select>
          </label>
          <label>
            Tình trạng
            <select
              value={draft.state}
              disabled={busy}
              onChange={(event) => set('state', event.target.value as PartnershipState)}
            >
              {states.map((state) => (
                <option key={state} value={state}>
                  {partnershipTexts[state]}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <div className="fr-form-grid">
          <label>
            Vai trò
            <select
              value={draft.role}
              disabled={busy}
              onChange={(event) => set('role', event.target.value as ParentRole)}
            >
              {(Object.keys(roleTexts) as ParentRole[]).map((role) => (
                <option
                  key={role}
                  value={role}
                  disabled={!personIsChild && !isAllowedParentGender(person.gender, role)}
                >
                  {roleTexts[role]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quan hệ
            <select
              value={draft.kind}
              disabled={busy}
              onChange={(event) => set('kind', event.target.value as ParentKind)}
            >
              {(Object.keys(kindTexts) as ParentKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {kindTexts[kind]}
                </option>
              ))}
            </select>
          </label>
          {!personIsChild && parentGenderProblem && (
            <p className="field-error" role="alert">
              {parentGenderProblem}
            </p>
          )}
        </div>
      )}
      {(partnership || draft.kind !== 'BIOLOGICAL') && (
        <div className="api-form-columns">
          <GenealogyDateField
            label={partnership ? 'Bắt đầu' : 'Ngày nhận'}
            value={draft.from}
            onChange={(value) => set('from', value)}
            disabled={busy}
          />
          <GenealogyDateField
            label="Kết thúc"
            value={draft.until}
            onChange={(value) => set('until', value)}
            disabled={busy}
          />
        </div>
      )}
      <label>
        Nguồn hoặc căn cứ *
        <textarea
          rows={2}
          maxLength={2000}
          value={draft.sourceNote}
          disabled={busy}
          placeholder="Ví dụ: Gia phả chi Hai năm 1998, trang 12."
          onChange={(event) => set('sourceNote', event.target.value)}
        />
      </label>
      <label>
        Ghi chú (không bắt buộc)
        <input
          type="text"
          maxLength={255}
          value={draft.description}
          disabled={busy}
          onChange={(event) => set('description', event.target.value)}
        />
      </label>
      <div className="api-records-choice" role="radiogroup" aria-label="Ai được xem quan hệ này">
        {(['MEMBERS_ONLY', 'RESTRICTED'] as const).map((value) => (
          <label key={value} className={draft.visibility === value ? 'is-selected' : undefined}>
            <input
              type="radio"
              name={`relationship-visibility-${link.id}`}
              checked={draft.visibility === value}
              disabled={busy}
              onChange={() => set('visibility', value)}
            />
            <span>{visibilityTexts[value]}</span>
          </label>
        ))}
      </div>
      {owner && partnership && (
        <HistoricalRecordFields value={history} onChange={setHistory} disabled={busy} />
      )}
      {!owner && (
        <label>
          Lý do đề xuất (không bắt buộc)
          <textarea
            rows={2}
            maxLength={4000}
            value={reason}
            disabled={busy}
            placeholder="Cho chủ dòng họ biết vì sao cần sửa."
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      )}
      {problem && (
        <p className="fr-error" role="alert">
          {problem}
        </p>
      )}
      {shown != null && <ChangeProblem error={shown} title="Chưa lưu được thay đổi" />}
    </RecordDialog>
  );
}

const statusTexts: Record<string, string> = {
  REJECTED: 'Đã gỡ vì ghi sai',
  DISPUTED: 'Còn tranh luận',
  PROPOSED: 'Chờ xác nhận',
};

/**
 * Chủ dòng họ: các quan hệ của người này đang được giữ nhưng không hiện trên cây (đã gỡ, còn tranh
 * luận hoặc chờ xác nhận), kèm nút đưa lại vào cây. Chỉ đọc khi mở mục này.
 */
export function OffTreeLinks({
  treeId,
  person,
  people,
  onRestored,
}: {
  treeId: number;
  person: BackendNode;
  people: BackendNode[];
  onRestored: (text: string) => void;
}) {
  const { userId, isOwner } = useApiClan();
  const [open, setOpen] = useState(false);
  const [historyChoices, setHistoryChoices] = useState<
    Record<number, { version: number; enabled: boolean; reason: string; confirmed: boolean }>
  >({});
  const links = useQuery({
    queryKey: ['api', userId, 'relationships-off-tree', treeId, person.id],
    queryFn: ({ signal }) => repository.offTreeRelationships(treeId, person.id, signal),
    enabled: open,
    retry: false,
  });
  const list = links.data?.links ?? [];
  const others = list
    .map((link) => (link.fromMemberId === person.id ? link.toMemberId : link.fromMemberId))
    .filter((id) => !people.some((node) => node.id === id));
  const extra = useQueries({
    queries: [...new Set(others)].map((id) => ({
      queryKey: ['api', userId, 'relationships-off-tree-member', treeId, id],
      queryFn: ({ signal }: { signal: AbortSignal }) => repository.member(treeId, id, signal),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const name = (id: number) =>
    people.find((node) => node.id === id)?.fullName ??
    extra.find((query) => query.data?.id === id)?.data?.fullName ??
    'Một hồ sơ khác trong cây';
  const restore = useMutation({
    mutationFn: (link: NativeRelationship) => {
      const choice = historyChoices[link.id];
      if (choice && choice.version !== link.version)
        throw new Error('Quan hệ đã đổi phiên bản. Hãy mở lại phần xác nhận lịch sử.');
      return repository.patchRelationship(treeId, link, {
        status: 'ACCEPTED',
        ...(choice
          ? historyFields(choice, { ...inputOf(link), status: 'ACCEPTED' }, inputOf(link), isOwner)
          : {}),
      });
    },
    onSuccess: (link) =>
      onRestored(`Đã đưa quan hệ ${describe(link)} trở lại cây. ${relationshipSavedSummary(link)}`),
  });
  const describe = (link: NativeRelationship) => {
    const other = name(link.fromMemberId === person.id ? link.toMemberId : link.fromMemberId);
    if (link.relationshipType === 'SPOUSE' || link.relationshipType === 'PARTNER')
      return `hôn phối với ${other}`;
    if (link.relationshipType === 'PARENT_CHILD')
      return link.toMemberId === person.id
        ? `${link.parentRole === 'MOTHER' ? 'mẹ' : link.parentRole === 'FATHER' ? 'cha' : 'cha/mẹ'} là ${other}`
        : `con là ${other}`;
    return `với ${other}`;
  };
  const shown =
    restore.error instanceof ApiError && restore.error.status === 409
      ? new Error(restore.error.message)
      : restore.error;
  return (
    <details
      className="card api-records-offtree"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>Quan hệ đã gỡ khỏi cây</summary>
      {!open ? null : links.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tìm quan hệ đã gỡ…" />
      ) : links.isError ? (
        <WorkspaceProblem
          error={links.error}
          scope="quan hệ đã gỡ"
          compact
          retry={() => void links.refetch()}
        />
      ) : (
        <>
          {!links.data.complete && (
            <p className="fr-form-note" role="status">
              <Info size={17} aria-hidden="true" />
              Chưa đọc hết quan hệ của cây. Có thể còn quan hệ của {person.fullName} chưa được hiển
              thị.
            </p>
          )}
          {list.length === 0 ? (
            <p className="muted">
              {links.data.complete
                ? `${person.fullName} không có quan hệ nào đang nằm ngoài cây.`
                : 'Chưa tìm thấy quan hệ ngoài cây trong phần dữ liệu đã đọc.'}
            </p>
          ) : (
            <ul>
              {list.map((link) => (
                <li key={link.id}>
                  <div>
                    <strong>{capitalize(describe(link))}</strong>
                    <small>
                      {statusTexts[link.status] ?? 'Không hiện trên cây'}
                      {link.sourceNote ? ` · Nguồn: ${link.sourceNote}` : ''}
                    </small>
                    {isOwner &&
                      (link.relationshipType === 'SPOUSE' ||
                        link.relationshipType === 'PARTNER') && (
                        <>
                          <button
                            type="button"
                            className="button button-ghost"
                            disabled={restore.isPending}
                            onClick={() =>
                              setHistoryChoices((old) => ({
                                ...old,
                                [link.id]: {
                                  version: link.version,
                                  enabled: true,
                                  reason: link.historicalRecordReason ?? '',
                                  confirmed: false,
                                },
                              }))
                            }
                          >
                            Xác nhận lại sự kiện lịch sử
                          </button>
                          {historyChoices[link.id] && (
                            <HistoricalRecordFields
                              value={historyChoices[link.id]!}
                              disabled={restore.isPending}
                              onChange={(value) =>
                                setHistoryChoices((old) => ({
                                  ...old,
                                  [link.id]: { ...value, version: link.version },
                                }))
                              }
                            />
                          )}
                        </>
                      )}
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={restore.isPending}
                    onClick={() => restore.mutate(link)}
                  >
                    {restore.isPending && restore.variables?.id === link.id
                      ? 'Đang đưa lại…'
                      : 'Đưa lại vào cây'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {shown != null && <ChangeProblem error={shown} title="Chưa đưa lại được quan hệ" />}
    </details>
  );
}

/** Why a change was not made, titled as a change (a denial keeps its own wording). */
function ChangeProblem({ error, title }: { error: unknown; title: string }) {
  const denied = problemKind(error) === 'denied';
  return (
    <WorkspaceProblem
      error={error}
      scope="quan hệ này"
      compact
      title={denied ? 'Bạn chưa có quyền làm việc này' : title}
      description={denied && error instanceof Error ? error.message : undefined}
    />
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
