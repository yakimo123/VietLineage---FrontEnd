import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  GitFork,
  ImagePlus,
  Info,
  LockKeyhole,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  UserRound,
} from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { ApiError, isUnavailableFeature } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { joinWords, rebaseFields } from '@/shared/lib/rebase';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { memberProfileQuery } from './member-query';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendNode } from '@/features/backend-workspace/model';
import {
  changedFields,
  isNameType,
  nameTypeLabel,
  nameTypeLabels,
  nameTypes,
  savableNames,
  type AliasDraft,
  type MemberCreate,
  type NativeMember,
  type RelationshipInput,
} from '@/features/backend-genealogy/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { memberShortcut } from '@/features/backend-genealogy/tree-editor/tree-member-actions';
import { memberDraft } from '@/features/backend-genealogy/MemberEditor';
import { useTreeFacts } from './queries';
import { dateToDraft, draftToDate, emptyDateDraft, solarBound, type DateDraft } from './date-draft';
import { GenealogyDateField } from './GenealogyDateField';
import { MemberPicker } from './MemberPicker';
import { PersonPortrait } from './PersonPortrait';
import { partnershipTexts, partnerWord } from './labels';
import { TreeMissing } from './TreeMissing';
import '@/features/members/members.css';
import './api-members.css';
import '@/features/backend-events/pages/api-events.css';

type Gender = NonNullable<MemberCreate['gender']>;
type PartnershipState = NonNullable<RelationshipInput['partnershipState']>;
type ParentageKind = NonNullable<RelationshipInput['parentageKind']>;
type Alias = AliasDraft;
/** Profile values as the form sends them; aliases are checked by `savableNames` before saving. */
type ProfilePayload = Omit<MemberCreate, 'names'> & { names: Alias[] };
type Draft = {
  fullName: string;
  gender: Gender;
  lifeStatus: MemberCreate['lifeStatus'];
  hometown: string;
  generationLevel: string;
  birth: DateDraft;
  death: DateDraft;
  anniversary: DateDraft;
  names: Alias[];
  unknownName: boolean;
  biography: string;
  restricted: boolean;
  avatarUrl: string | null;
  fatherId: number | null;
  motherId: number | null;
  spouseId: number | null;
  /** How the new parent links are recorded: by birth, adoption or a legal decision. */
  parentKind: ParentageKind;
  parentFrom: DateDraft;
  spouseType: 'SPOUSE' | 'PARTNER';
  spouseState: PartnershipState;
  spouseFrom: DateDraft;
  spouseUntil: DateDraft;
  relationSource: string;
  reason: string;
};
type Mode = 'create' | 'edit' | 'propose';

const DEFAULT_SOURCE = 'Quản trị viên dòng họ ghi nhận';
const partnershipStates: PartnershipState[] = [
  'ACTIVE',
  'DIVORCED',
  'SEPARATED',
  'WIDOWED',
  'ANNULLED',
  'ENDED',
  'UNKNOWN',
];
/** States that have ended: only these carry an end date. */
const endedStates = new Set<PartnershipState>([
  'DIVORCED',
  'SEPARATED',
  'WIDOWED',
  'ANNULLED',
  'ENDED',
]);
const endLabels: Partial<Record<PartnershipState, string>> = {
  DIVORCED: 'Ngày ly hôn',
  SEPARATED: 'Ngày ly thân',
  ANNULLED: 'Ngày hủy hôn',
};
const parentKindTexts: Record<ParentageKind, string> = {
  BIOLOGICAL: 'Con ruột',
  ADOPTIVE: 'Con nuôi',
  LEGAL: 'Con theo quyết định pháp lý',
};
/** The profile itself; relations and the proposal reason are typed here only, never stored. */
const profileFieldLabels = {
  fullName: 'họ tên',
  gender: 'giới tính',
  lifeStatus: 'tình trạng',
  hometown: 'quê quán',
  generationLevel: 'đời thứ',
  birth: 'ngày sinh',
  death: 'ngày mất',
  anniversary: 'ngày giỗ',
  names: 'tên gọi khác',
  unknownName: 'tên tạm',
  biography: 'câu chuyện cuộc đời',
  restricted: 'quyền xem hồ sơ',
  avatarUrl: 'ảnh đại diện',
} satisfies Partial<Record<keyof Draft, string>>;
const profileKeys = Object.keys(profileFieldLabels) as (keyof typeof profileFieldLabels)[];

function initialDraft(member: NativeMember | undefined, prefill: Partial<Draft>): Draft {
  return {
    fullName: member?.fullName ?? '',
    gender: member?.gender ?? 'MALE',
    lifeStatus: member?.lifeStatus ?? 'ALIVE',
    hometown: member?.hometown ?? '',
    generationLevel: member?.generationLevel ? String(member.generationLevel) : '',
    birth: member?.birthDate
      ? dateToDraft(member.birthDate)
      : member?.dateOfBirth
        ? dateToDraft(memberDraft(member, member.familyTreeId).birthDate)
        : emptyDateDraft(),
    death: member?.deathDate
      ? dateToDraft(member.deathDate)
      : member?.dateOfDeath
        ? dateToDraft(memberDraft(member, member.familyTreeId).deathDate)
        : emptyDateDraft(),
    anniversary: dateToDraft(member?.deathAnniversary, 'LUNAR'),
    names:
      member?.names.map(({ value, nameType, visibility, sourceNote }) => ({
        value,
        nameType,
        visibility,
        sourceNote: sourceNote ?? null,
      })) ?? [],
    unknownName: member?.unknownName ?? false,
    biography: member?.biography ?? '',
    restricted: member?.visibility === 'RESTRICTED',
    avatarUrl: member?.avatarUrl ?? null,
    fatherId: null,
    motherId: null,
    spouseId: null,
    parentKind: 'BIOLOGICAL',
    parentFrom: emptyDateDraft(),
    spouseType: 'SPOUSE',
    spouseState: 'ACTIVE',
    spouseFrom: emptyDateDraft(),
    spouseUntil: emptyDateDraft(),
    relationSource: DEFAULT_SOURCE,
    reason: '',
    ...prefill,
  };
}

/** What the owner typed about relations and the proposal: not part of the stored profile. */
function relationPart(draft: Draft) {
  const { fatherId, motherId, spouseId, relationSource, reason } = draft;
  const { parentKind, parentFrom, spouseType, spouseState, spouseFrom, spouseUntil } = draft;
  return {
    fatherId,
    motherId,
    spouseId,
    parentKind,
    parentFrom,
    spouseType,
    spouseState,
    spouseFrom,
    spouseUntil,
    relationSource,
    reason,
  };
}

/** Server dates rewritten in the form's own shape, so an untouched date never counts as a change. */
function canonical(member: NativeMember | undefined, treeId: number) {
  const base = memberDraft(member, treeId);
  return {
    ...base,
    birthDate: draftToDate(dateToDraft(base.birthDate)),
    deathDate: draftToDate(dateToDraft(base.deathDate)),
    deathAnniversary: draftToDate(dateToDraft(base.deathAnniversary, 'LUNAR')),
  };
}

/** The profile fields as the server expects them, or a plain-language reason they are not ready. */
function profilePayload(draft: Draft, treeId: number, member?: NativeMember): ProfilePayload {
  const fullName = draft.fullName.trim();
  if (!fullName) throw new Error('Hãy nhập họ và tên.');
  const generation = draft.generationLevel.trim();
  if (generation && !/^\d{1,4}$/.test(generation)) throw new Error('Đời thứ chỉ gồm chữ số.');
  const generationLevel = generation ? Number(generation) : null;
  if (generationLevel !== null && (generationLevel < 1 || generationLevel > 1000))
    throw new Error('Đời thứ cần nằm trong khoảng 1–1000.');
  const deceased = draft.lifeStatus === 'DECEASED';
  const names = draft.names.map((name) => ({ ...name, value: name.value.trim() }));
  if (names.some((name) => !name.value))
    throw new Error('Hãy nhập hoặc bỏ dòng tên gọi khác đang trống.');
  return {
    familyTreeId: treeId,
    fullName,
    gender: draft.gender,
    lifeStatus: draft.lifeStatus,
    visibility: draft.restricted ? 'RESTRICTED' : 'MEMBERS_ONLY',
    unknownName: draft.unknownName,
    names,
    birthDate: draftToDate(draft.birth, 'Ngày sinh'),
    // Death facts stay as recorded unless the person is marked deceased here or was before.
    deathDate: deceased
      ? draftToDate(draft.death, 'Ngày mất')
      : member && member.lifeStatus !== 'DECEASED'
        ? draftToDate(dateToDraft(member.deathDate))
        : null,
    deathAnniversary: deceased
      ? draftToDate(draft.anniversary, 'Ngày giỗ')
      : member && member.lifeStatus !== 'DECEASED'
        ? draftToDate(dateToDraft(member.deathAnniversary, 'LUNAR'))
        : null,
    biography: draft.biography.trim() || null,
    hometown: draft.hometown.trim() || null,
    avatarUrl: draft.avatarUrl,
    generationLevel,
  };
}

type RelationPlan = { key: string; title: string; input: RelationshipInput };

function relationPlans(
  draft: Draft,
  memberId: number,
  name: string,
  people: Map<number, BackendNode>,
) {
  const plans: RelationPlan[] = [];
  const sourceNote = draft.relationSource.trim();
  const anyRelation = draft.fatherId || draft.motherId || draft.spouseId;
  if (anyRelation && !sourceNote) throw new Error('Hãy ghi nguồn thông tin cho quan hệ gia đình.');
  // An adoption or legal parentage may carry the day it began; a birth link carries no dates.
  const adopted = draft.parentKind !== 'BIOLOGICAL';
  const parentFrom =
    (draft.fatherId || draft.motherId) && adopted
      ? draftToDate(draft.parentFrom, 'Ngày nhận')
      : null;
  const parent = (id: number, role: 'FATHER' | 'MOTHER') => ({
    key: role,
    title:
      `Thêm ${role === 'FATHER' ? 'cha' : 'mẹ'} ${people.get(id)?.fullName ?? ''} cho ${name}`.replace(
        /\s+/g,
        ' ',
      ),
    input: {
      fromMemberId: id,
      toMemberId: memberId,
      relationshipType: 'PARENT_CHILD' as const,
      parentageKind: draft.parentKind,
      parentRole: role,
      visibility: 'MEMBERS_ONLY' as const,
      status: 'ACCEPTED' as const,
      sourceNote,
      ...(parentFrom ? { validFrom: parentFrom } : {}),
    },
  });
  if (draft.fatherId) plans.push(parent(draft.fatherId, 'FATHER'));
  if (draft.motherId) plans.push(parent(draft.motherId, 'MOTHER'));
  if (draft.spouseId) {
    const ended = endedStates.has(draft.spouseState);
    const validFrom = draftToDate(
      draft.spouseFrom,
      draft.spouseType === 'SPOUSE' ? 'Ngày cưới' : 'Ngày bắt đầu',
    );
    const validUntil = ended
      ? draftToDate(draft.spouseUntil, endLabels[draft.spouseState] ?? 'Ngày kết thúc')
      : null;
    const start = solarBound(validFrom, false);
    const end = solarBound(validUntil, true);
    if (start != null && end != null && end < start)
      throw new Error('Ngày kết thúc hôn phối phải sau ngày bắt đầu.');
    plans.push({
      key: 'SPOUSE',
      title: `Ghi nhận ${draft.spouseType === 'SPOUSE' ? 'hôn phối' : 'chung sống'} của ${name} với ${people.get(draft.spouseId)?.fullName ?? ''}`,
      input: {
        fromMemberId: memberId,
        toMemberId: draft.spouseId,
        relationshipType: draft.spouseType,
        partnershipState: draft.spouseState,
        visibility: 'MEMBERS_ONLY',
        status: 'ACCEPTED',
        sourceNote,
        ...(validFrom ? { validFrom } : {}),
        ...(validUntil ? { validUntil } : {}),
      },
    });
  }
  return plans;
}

function friendlySaveError(error: unknown) {
  if (error instanceof ApiError && error.status === 409 && error.errorCode === 'VERSION_CONFLICT')
    return 'Hồ sơ vừa được cập nhật ở nơi khác nên thay đổi chưa được lưu. Nội dung bạn nhập vẫn giữ nguyên.';
  if (error instanceof ApiError && error.errorCode === 'MEMBER_ARCHIVED')
    return 'Hồ sơ đang được lưu trữ. Hãy khôi phục hồ sơ trước khi chỉnh sửa.';
  return error instanceof Error ? error.message : 'Chưa lưu được hồ sơ. Vui lòng thử lại.';
}

export function ApiMemberCreatePage() {
  const { tree, isOwner } = useActiveClan();
  if (!tree) return <TreeMissing title="Thêm thành viên" />;
  if (isOwner === undefined) return <WorkspaceSkeleton rows={4} label="Đang kiểm tra quyền…" />;
  if (!isOwner)
    return (
      <EmptyState
        title="Chỉ quản trị viên dòng họ được thêm hồ sơ"
        description="Bạn có thể gửi đề xuất chỉnh sửa trên hồ sơ có sẵn hoặc gửi phản ánh để quản trị viên bổ sung người còn thiếu."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách thành viên
          </Link>
        }
      />
    );
  return <MemberForm key={tree.id} mode="create" treeId={tree.id} />;
}

export function ApiMemberEditPage() {
  const { memberId: raw } = useParams();
  const memberId = /^[1-9]\d{0,15}$/.test(raw ?? '') ? Number(raw) : null;
  const { tree, isOwner, userId } = useActiveClan();
  const profile = useQuery({
    ...memberProfileQuery(userId, memberId),
    enabled: memberId !== null,
    retry: false,
    staleTime: 0,
  });
  if (!tree) return <TreeMissing title="Cập nhật thành viên" />;
  if (memberId === null)
    return (
      <EmptyState
        title="Không tìm thấy hồ sơ"
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách thành viên
          </Link>
        }
      />
    );
  if (profile.isPending || isOwner === undefined)
    return <WorkspaceSkeleton rows={5} label="Đang tải hồ sơ…" />;
  // Keep a draft through a temporary read failure, but never retain private fields or a save
  // action after the server explicitly refuses this profile. Unmounting also discards its draft.
  const accessLost =
    profile.isError &&
    profile.error instanceof ApiError &&
    (profile.error.status === 403 || profile.error.status === 404);
  if (!profile.data || accessLost)
    return (
      <WorkspaceProblem
        error={profile.error}
        scope="hồ sơ này"
        retry={() => void profile.refetch()}
      />
    );
  if (profile.data.familyTreeId !== tree.id)
    return (
      <EmptyState
        title="Hồ sơ thuộc cây gia phả khác"
        action={
          <Link className="button button-primary" to={`/members/${memberId}`}>
            Mở hồ sơ
          </Link>
        }
      />
    );
  if (profile.data.archived)
    return (
      <EmptyState
        title="Hồ sơ đang được lưu trữ"
        description="Khôi phục hồ sơ ở trang chi tiết trước khi chỉnh sửa."
        action={
          <Link className="button button-primary" to={`/members/${memberId}`}>
            Về hồ sơ
          </Link>
        }
      />
    );
  return (
    <MemberForm
      key={profile.data.id}
      mode={isOwner ? 'edit' : 'propose'}
      treeId={tree.id}
      member={profile.data}
      onStale={() => void profile.refetch()}
    />
  );
}

function MemberForm({
  mode,
  treeId,
  member,
  onStale,
}: {
  mode: Mode;
  treeId: number;
  member?: NativeMember;
  /** Read the profile again after the server refused a stale save. */
  onStale?: () => void;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refresh, userId } = useActiveClan();
  const shortcut = useMemo(
    () => (mode === 'create' ? memberShortcut(params, treeId) : null),
    [mode, params, treeId],
  );
  const shortcutProfile = useQuery({
    queryKey: ['api', userId, 'member-shortcut', treeId, shortcut?.memberId],
    queryFn: ({ signal }) => genealogyRepository.member(treeId, shortcut!.memberId, signal),
    enabled: Boolean(shortcut),
    retry: false,
    staleTime: 0,
  });
  const shortcutPerson =
    shortcutProfile.isError || shortcutProfile.isFetching || shortcutProfile.data?.archived
      ? undefined
      : shortcutProfile.data;
  const shortcutPending = Boolean(shortcut && shortcutProfile.isPending);
  const tree = useTreeFacts(treeId);
  const people = useMemo(() => {
    const nodes = tree.facts?.graph.nodes ?? [];
    if (!shortcutPerson || nodes.some((node) => node.id === shortcutPerson.id)) return nodes;
    // A focused branch can include a permitted person beyond the initial graph's cap.
    const node: BackendNode = {
      id: shortcutPerson.id,
      fullName: shortcutPerson.fullName,
      gender: shortcutPerson.gender,
      lifeStatus: shortcutPerson.lifeStatus,
      birthYear: shortcutPerson.birthDate?.year,
      archived: shortcutPerson.archived,
    };
    return [...nodes, node];
  }, [tree.facts, shortcutPerson]);
  const byId = useMemo(
    () => new Map<number, BackendNode>(people.map((node) => [node.id, node])),
    [people],
  );
  const generations = tree.facts?.generations.of;
  // Opened from a card menu on the tree: saving (or cancelling) goes back to that tree.
  const fromTree = params.get('from') === 'tree';
  // Adding a child from one parent's card: that parent's partners are offered for the other
  // parent as one-click choices. Never filled in: a child may come from an earlier marriage.
  const partnerChoices = useMemo(() => {
    if (shortcut?.kind !== 'parent' || !shortcutPerson || !tree.facts) return [];
    const ended = new Set(['DIVORCED', 'SEPARATED', 'ANNULLED', 'ENDED']);
    return tree.facts.graph.edges
      .filter(
        (edge) =>
          (edge.type === 'SPOUSE' || edge.type === 'PARTNER') &&
          (edge.fromMemberId === shortcutPerson.id || edge.toMemberId === shortcutPerson.id),
      )
      .map((edge) => ({
        node: byId.get(
          edge.fromMemberId === shortcutPerson.id ? edge.toMemberId : edge.fromMemberId,
        ),
        ended: ended.has(edge.partnershipState ?? ''),
      }))
      .filter((choice): choice is { node: BackendNode; ended: boolean } => !!choice.node)
      .map(({ node, ended: past }) => ({
        id: node.id,
        label: past ? `${node.fullName} (đã chia tay)` : node.fullName,
      }));
  }, [shortcut, shortcutPerson, tree.facts, byId]);
  const current = useMemo(
    () => (member && tree.facts ? familyOf(tree.facts.graph, member.id) : null),
    [member, tree.facts],
  );
  const hasFather = current?.parents.some(
    (p) => p.edge.role === 'FATHER' || (p.edge.role !== 'MOTHER' && p.node.gender === 'MALE'),
  );
  const hasMother = current?.parents.some(
    (p) => p.edge.role === 'MOTHER' || (p.edge.role !== 'FATHER' && p.node.gender === 'FEMALE'),
  );
  const [initial, setInitial] = useState(() => initialDraft(member, {}));
  const [draft, setDraft] = useState(initial);
  const appliedShortcut = useRef<string | null>(null);
  useEffect(() => {
    if (!shortcut || !shortcutPerson) return;
    const signature = `${treeId}:${shortcut.kind}:${shortcut.memberId}`;
    if (appliedShortcut.current === signature) return;
    appliedShortcut.current = signature;
    const role =
      shortcut.kind === 'parent'
        ? (shortcut.role ??
          (shortcutPerson.gender === 'FEMALE'
            ? 'MOTHER'
            : shortcutPerson.gender === 'MALE'
              ? 'FATHER'
              : null))
        : null;
    // Unknown parent roles need an explicit choice in the form, never a guessed father.
    const apply = (previous: Draft): Draft =>
      shortcut.kind === 'spouse'
        ? previous.spouseId
          ? previous
          : { ...previous, spouseId: shortcut.memberId }
        : role && !previous.fatherId && !previous.motherId
          ? { ...previous, [role === 'MOTHER' ? 'motherId' : 'fatherId']: shortcut.memberId }
          : previous;
    setInitial(apply);
    setDraft(apply);
  }, [shortcut, shortcutPerson, treeId]);
  const relationHeading = useRef<HTMLHeadingElement>(null);
  const sectionFocused = useRef(false);
  useEffect(() => {
    if (params.get('section') !== 'relations' || tree.isPending || sectionFocused.current) return;
    sectionFocused.current = true;
    relationHeading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    relationHeading.current?.focus({ preventScroll: true });
  }, [params, tree.isPending]);
  /** The server copy the owner started from; saves and proposals carry its version. */
  const [base, setBase] = useState(member);
  const [merged, setMerged] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<{ state: 'idle' | 'uploading' | 'failed'; message?: string }>({
    state: 'idle',
  });
  const submitting = useRef(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  // Someone else saved the profile since the form opened (seen on a re-read or after a refusal).
  const newer = member && base && member.version > base.version ? member : null;
  const rebased = useMemo(() => {
    if (!newer) return null;
    const latest = { ...initialDraft(newer, {}), ...relationPart(initial) };
    return { latest, ...rebaseFields(initial, draft, latest, profileKeys) };
  }, [newer, initial, draft]);
  useEffect(() => {
    // Nothing typed yet: simply follow the newer copy.
    if (!newer || dirty || !rebased) return;
    setBase(newer);
    setInitial(rebased.latest);
    setDraft(rebased.latest);
  }, [newer, dirty, rebased]);
  const blocked = Boolean(newer && dirty);
  const takeNewer = (keepMine: boolean) => {
    if (!newer || !rebased) return;
    setBase(newer);
    setInitial(rebased.latest);
    setDraft(keepMine ? rebased.draft : rebased.latest);
    setError('');
    setMerged(
      keepMine
        ? 'Đã gộp: các mục bạn không sửa lấy theo bản mới nhất, phần bạn đã sửa được giữ. Kiểm tra lại rồi lưu.'
        : 'Đã mở bản mới nhất; thay đổi của bạn đã được bỏ.',
    );
  };
  const guard = useUnsavedChanges({
    dirty: dirty || photo.state === 'uploading',
    pending: busy,
    description:
      mode === 'create'
        ? 'Thông tin thành viên mới chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.'
        : 'Thay đổi hồ sơ chưa được gửi. Rời trang sẽ bỏ các thay đổi.',
  });
  const deceased = draft.lifeStatus === 'DECEASED';
  const derivedGeneration = (() => {
    const parents = [draft.fatherId, draft.motherId]
      .map((id) => (id ? generations?.get(id) : undefined))
      .filter((value): value is number => value !== undefined);
    if (parents.length) return Math.min(...parents) + 1;
    if (draft.spouseId) return generations?.get(draft.spouseId);
    return member ? generations?.get(member.id) : undefined;
  })();
  const exclude = member ? [member.id] : [];
  const name = draft.fullName.trim() || member?.fullName || 'thành viên mới';

  const selectPhoto = async (file: File) => {
    const problem = checkImage(file, 'FAMILY_MEMBER_AVATAR');
    if (problem) {
      setPhoto({ state: 'failed', message: problem });
      return;
    }
    setPhoto({ state: 'uploading' });
    try {
      const url = await uploadImage(file, 'FAMILY_MEMBER_AVATAR');
      set('avatarUrl', url);
      setPhoto({ state: 'idle' });
    } catch (cause) {
      setPhoto({
        state: 'failed',
        message: isUnavailableFeature(cause)
          ? 'Dịch vụ lưu ảnh đang được hoàn thiện. Hồ sơ vẫn lưu được, ảnh có thể thêm sau.'
          : cause instanceof Error
            ? cause.message
            : 'Chưa tải được ảnh.',
      });
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || photo.state === 'uploading' || blocked) return;
    setError('');
    setMerged('');
    let payload: ProfilePayload;
    try {
      if (shortcutPending) throw new Error('Đang kiểm tra hồ sơ được chọn. Vui lòng chờ một chút.');
      for (const id of [draft.fatherId, draft.motherId, draft.spouseId])
        if (id && !byId.has(id))
          throw new Error(
            'Một người được chọn không còn trong phạm vi cây đang xem. Hãy chọn lại quan hệ.',
          );
      payload = profilePayload(draft, treeId, base);
      // A stored alias type the form no longer offers only matters when the names are saved.
      if (
        mode === 'create' ||
        JSON.stringify(canonical(base, treeId).names) !== JSON.stringify(payload.names)
      )
        savableNames(payload.names);
      relationPlans(draft, member?.id ?? 1, name, byId);
      if (mode === 'propose' && draft.reason.trim().length < 10)
        throw new Error('Hãy ghi lý do và nguồn đối chiếu (ít nhất 10 ký tự).');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Thông tin chưa hợp lệ.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      if (mode === 'create') {
        const created = await genealogyRepository.createMember({
          ...payload,
          names: savableNames(payload.names),
        });
        const plans = relationPlans(draft, created.id, created.fullName, byId);
        let failed = 0;
        for (const plan of plans) {
          try {
            await genealogyRepository.saveRelationship(treeId, plan.input);
          } catch {
            failed += 1;
          }
        }
        guard.markClean();
        refresh();
        void navigate(
          fromTree && !failed
            ? `/tree?focus=${created.id}&saved=created`
            : `/members/${created.id}?created=1${failed ? `&relationIssues=${failed}` : ''}`,
        );
        return;
      }
      const stored = canonical(base, treeId);
      const fields = changedFields(
        stored as unknown as Record<string, unknown>,
        payload as unknown as Record<string, unknown>,
      );
      delete fields.familyTreeId;
      const plans = relationPlans(draft, member!.id, member!.fullName, byId);
      if (!Object.keys(fields).length && !plans.length) {
        setError('Chưa có thay đổi nào để gửi.');
        return;
      }
      if (mode === 'edit') {
        if (Object.keys(fields).length)
          await genealogyRepository.patchMember(treeId, member!.id, {
            ...fields,
            expectedVersion: base!.version,
          });
        let failed = 0;
        for (const plan of plans) {
          try {
            await genealogyRepository.saveRelationship(treeId, plan.input);
          } catch {
            failed += 1;
          }
        }
        guard.markClean();
        refresh();
        void navigate(
          fromTree && !failed
            ? `/tree?focus=${member!.id}&saved=updated`
            : `/members/${member!.id}?updated=1${failed ? `&relationIssues=${failed}` : ''}`,
        );
        return;
      }
      let sent = 0;
      let failed = 0;
      const reason = draft.reason.trim();
      if (Object.keys(fields).length) {
        await genealogyRepository.propose(treeId, {
          action: 'PATCH_MEMBER',
          targetId: member!.id,
          title: `Cập nhật hồ sơ ${member!.fullName}`,
          description: reason,
          payload: { ...fields, expectedVersion: base!.version },
        });
        sent += 1;
      }
      for (const plan of plans) {
        const { status: _status, ...input } = plan.input;
        void _status;
        try {
          await genealogyRepository.propose(treeId, {
            action: 'CREATE_RELATIONSHIP',
            title: plan.title,
            description: reason,
            payload: input,
          });
          sent += 1;
        } catch (cause) {
          // Nothing sent yet: stay on the form. Otherwise what was sent is already waiting for
          // review, and staying would invite sending it a second time.
          if (!sent) throw cause;
          failed += 1;
        }
      }
      guard.markClean();
      refresh();
      void navigate(
        `/members/${member!.id}?proposed=${sent}${failed ? `&relationIssues=${failed}` : ''}`,
      );
    } catch (cause) {
      setError(friendlySaveError(cause));
      // Read the profile again: the newer copy and what changed appear above the buttons.
      if (cause instanceof ApiError && cause.status === 409) onStale?.();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const treeFocus = member?.id ?? shortcut?.memberId;
  const back = fromTree
    ? `/tree${treeFocus ? `?focus=${treeFocus}` : ''}`
    : member
      ? `/members/${member.id}`
      : '/members';
  const heading =
    mode === 'create'
      ? {
          eyebrow: 'BỔ SUNG THÀNH VIÊN MỚI',
          title: 'Thêm thành viên',
          description: 'Nhập thông tin đã biết và nối hồ sơ vào cây gia phả của dòng họ.',
        }
      : mode === 'edit'
        ? {
            eyebrow: 'CẬP NHẬT HỒ SƠ',
            title: 'Cập nhật thành viên',
            description: `Chỉnh sửa hồ sơ ${member!.fullName}. Thay đổi được lưu ngay sau khi bấm lưu.`,
          }
        : {
            eyebrow: 'ĐỀ XUẤT CHỈNH SỬA',
            title: 'Đề xuất cập nhật hồ sơ',
            description: `Thay đổi cho hồ sơ ${member!.fullName} sẽ được gửi tới quản trị viên dòng họ xét duyệt trước khi áp dụng.`,
          };

  return (
    <div className={`member-create-page${member ? ' member-edit-page' : ''}`}>
      <Link className="members-back-link" to={back}>
        <ArrowLeft size={17} />
        {member ? `Về hồ sơ ${member.fullName}` : 'Tất cả thành viên'}
      </Link>
      <PageHeading {...heading} />
      {shortcut && (
        <div className="members-notice" role="status">
          <Info size={18} />
          <p>
            {shortcutPending
              ? 'Đang kiểm tra thành viên được chọn từ cây gia phả…'
              : shortcutPerson
                ? shortcut.kind === 'spouse'
                  ? `Ghi nhận hôn phối mới với ${shortcutPerson.fullName}. Kiểm tra thông tin và nguồn trước khi lưu.`
                  : shortcut.role ||
                      shortcutPerson.gender === 'FEMALE' ||
                      shortcutPerson.gender === 'MALE'
                    ? `Thêm con cho ${shortcutPerson.fullName}. Chọn cha/mẹ còn lại khi đã biết (có nút chọn nhanh vợ/chồng); không tự điền.`
                    : `Chưa xác định vai cha/mẹ của ${shortcutPerson.fullName}. Chọn người này ở ô Cha hoặc Mẹ trong phần Quan hệ gia đình.`
                : 'Không dùng được thông tin điền sẵn. Hãy chọn lại người trong phần Quan hệ gia đình.'}
          </p>
        </div>
      )}
      <form
        className="card member-create-form"
        aria-busy={busy}
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <fieldset disabled={busy || shortcutPending} className="api-form-fieldset">
          <section>
            <h2>
              <UserRound size={21} />
              Thông tin cơ bản
            </h2>
            <p className="muted member-form-helper">
              Trường có dấu * cần được điền. Những mục khác có thể bổ sung sau.
            </p>
            <div className="member-basic-layout">
              <div className="member-portrait-input">
                <label className="member-portrait-upload" htmlFor="api-member-portrait">
                  {draft.avatarUrl ? (
                    <img
                      src={draft.avatarUrl}
                      alt="Ảnh đại diện xem trước"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <>
                      <ImagePlus size={34} />
                      <span>
                        {photo.state === 'uploading' ? 'Đang tải ảnh…' : 'Thêm ảnh đại diện'}
                      </span>
                    </>
                  )}
                  <input
                    id="api-member-portrait"
                    type="file"
                    aria-label="Chọn ảnh đại diện thành viên"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={photo.state === 'uploading'}
                    aria-describedby={photo.message ? 'api-member-portrait-error' : undefined}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void selectPhoto(file);
                    }}
                  />
                </label>
                <p>PNG, JPG hoặc WebP · tối đa 5 MB</p>
                {draft.avatarUrl && (
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => set('avatarUrl', null)}
                  >
                    Bỏ ảnh
                  </button>
                )}
                {photo.message && (
                  <span className="field-error" id="api-member-portrait-error" role="alert">
                    {photo.message}
                  </span>
                )}
              </div>
              <div className="form-grid">
                <label className="field">
                  Họ và tên *
                  <input
                    className="input"
                    autoComplete="off"
                    maxLength={255}
                    placeholder="Ví dụ: Lê Đình Bình"
                    value={draft.fullName}
                    onChange={(event) => set('fullName', event.target.value)}
                  />
                </label>
                <label className="field">
                  Giới tính
                  <select
                    className="select"
                    value={draft.gender}
                    onChange={(event) => set('gender', event.target.value as Gender)}
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                    <option value="UNKNOWN">Chưa rõ</option>
                  </select>
                </label>
                <label className="field">
                  Tình trạng
                  <select
                    className="select"
                    value={draft.lifeStatus}
                    onChange={(event) =>
                      set('lifeStatus', event.target.value as Draft['lifeStatus'])
                    }
                  >
                    <option value="ALIVE">Đang sống</option>
                    <option value="DECEASED">Đã mất</option>
                    <option value="MISSING">Mất tích</option>
                    <option value="UNKNOWN">Chưa rõ</option>
                  </select>
                </label>
                <label className="field">
                  Đời thứ
                  <input
                    className="input"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={
                      derivedGeneration ? `Theo cây: Đời ${derivedGeneration}` : 'Ví dụ: 5'
                    }
                    value={draft.generationLevel}
                    onChange={(event) =>
                      set('generationLevel', event.target.value.replace(/\D/g, ''))
                    }
                  />
                  <small className="muted">Để trống nếu muốn tính theo quan hệ trên cây.</small>
                </label>
                <label className="field">
                  Quê quán
                  <input
                    className="input"
                    maxLength={255}
                    placeholder="Ví dụ: Tiên Điền, Nghi Xuân, Hà Tĩnh"
                    value={draft.hometown}
                    onChange={(event) => set('hometown', event.target.value)}
                  />
                </label>
              </div>
            </div>
          </section>
          <section>
            <h2>
              <CalendarDays size={21} />
              Ngày tháng
            </h2>
            <div className="api-form-columns">
              <GenealogyDateField
                label="Ngày sinh"
                value={draft.birth}
                onChange={(value) => set('birth', value)}
              />
              {deceased && (
                <GenealogyDateField
                  label="Ngày mất"
                  value={draft.death}
                  onChange={(value) => set('death', value)}
                />
              )}
              {deceased && (
                <GenealogyDateField
                  label="Ngày giỗ"
                  kind="anniversary"
                  value={draft.anniversary}
                  onChange={(value) => set('anniversary', value)}
                />
              )}
            </div>
            {!deceased && (
              <p className="muted member-form-helper">
                Chọn tình trạng “Đã mất” để ghi ngày mất và ngày giỗ.
              </p>
            )}
          </section>
          <section>
            <h2>
              <BookOpen size={21} />
              Tên gọi khác
            </h2>
            <p className="muted member-form-helper">
              Tên húy, tên tự, tên thường gọi… giúp con cháu tìm đúng người.
            </p>
            <div className="api-alias-list">
              {draft.names.map((alias, index) => (
                <div className="api-alias-row" key={index}>
                  <label className="field">
                    Tên
                    <input
                      className="input"
                      maxLength={255}
                      value={alias.value}
                      onChange={(event) =>
                        set(
                          'names',
                          draft.names.map((item, i) =>
                            i === index ? { ...item, value: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    Loại tên
                    <select
                      className="select"
                      value={alias.nameType}
                      onChange={(event) =>
                        set(
                          'names',
                          draft.names.map((item, i) =>
                            i === index
                              ? { ...item, nameType: event.target.value as Alias['nameType'] }
                              : item,
                          ),
                        )
                      }
                    >
                      {!isNameType(alias.nameType) && (
                        <option value={alias.nameType} disabled>
                          {nameTypeLabel(alias.nameType)} — chọn loại khác để lưu
                        </option>
                      )}
                      {nameTypes.map((type) => (
                        <option key={type} value={type}>
                          {nameTypeLabels[type]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Bỏ tên ${alias.value || index + 1}`}
                    onClick={() =>
                      set(
                        'names',
                        draft.names.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <div className="inline-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={draft.names.length >= 30}
                onClick={() =>
                  set('names', [
                    ...draft.names,
                    { value: '', nameType: 'ALIAS', visibility: 'MEMBERS_ONLY', sourceNote: null },
                  ])
                }
              >
                <Plus size={16} aria-hidden="true" />
                Thêm tên gọi khác
              </button>
              <label className="api-inline-check">
                <input
                  type="checkbox"
                  checked={draft.unknownName}
                  onChange={(event) => set('unknownName', event.target.checked)}
                />
                Chưa rõ tên thật (đang dùng tên tạm)
              </label>
            </div>
          </section>
          <section>
            <h2 ref={relationHeading} tabIndex={-1} style={{ scrollMarginTop: 24 }}>
              <GitFork size={21} />
              Quan hệ gia đình
            </h2>
            {current &&
              (current.parents.length > 0 ||
                current.partners.length > 0 ||
                current.children.length > 0) && (
                <>
                  <p className="muted member-form-helper">Quan hệ đã ghi nhận trong cây:</p>
                  <ul className="api-relation-current">
                    {[...current.parents, ...current.partners, ...current.children].map(
                      ({ node, edge }) => (
                        <li key={edge.id}>
                          <PersonPortrait name={node.fullName} size="sm" />
                          <span>
                            <strong>{node.fullName}</strong>
                            <small>
                              {edge.type === 'PARENT_CHILD'
                                ? edge.toMemberId === member!.id
                                  ? edge.role === 'MOTHER' || node.gender === 'FEMALE'
                                    ? 'Mẹ'
                                    : 'Cha'
                                  : 'Con'
                                : partnerWord(node.gender, edge.type)}
                            </small>
                          </span>
                        </li>
                      ),
                    )}
                  </ul>
                </>
              )}
            <div className="members-notice">
              <Info size={18} />
              <p>
                {mode === 'propose'
                  ? 'Quan hệ thêm mới được gửi kèm đề xuất để quản trị viên xét duyệt.'
                  : 'VietLineage kiểm tra vòng lặp, trùng lặp và ngày tháng trước khi nối quan hệ.'}{' '}
                {member && (
                  <Link to={`/family-records?member=${member.id}`}>
                    Sửa hoặc gỡ quan hệ hiện có
                  </Link>
                )}
              </p>
            </div>
            {tree.isPending ? (
              <WorkspaceSkeleton rows={2} label="Đang tải cây gia phả…" />
            ) : tree.isError ? (
              <WorkspaceProblem
                error={tree.error}
                scope="cây gia phả"
                compact
                retry={() => void tree.refetch()}
              />
            ) : (
              <div className="form-grid">
                {!hasFather && (
                  <MemberPicker
                    label="Cha"
                    value={draft.fatherId}
                    onChange={(id) => set('fatherId', id)}
                    people={people}
                    generations={generations}
                    exclude={[...exclude, ...(draft.motherId ? [draft.motherId] : [])]}
                    prefer={(node) => node.gender === 'MALE'}
                    helper="Để trống khi chưa có thông tin."
                    warning={
                      byId.get(draft.fatherId ?? 0)?.gender === 'FEMALE'
                        ? 'Người này đang ghi giới tính nữ. Kiểm tra lại: có phải là mẹ?'
                        : undefined
                    }
                    suggestions={draft.motherId === shortcutPerson?.id ? partnerChoices : []}
                  />
                )}
                {!hasMother && (
                  <MemberPicker
                    label="Mẹ"
                    value={draft.motherId}
                    onChange={(id) => set('motherId', id)}
                    people={people}
                    generations={generations}
                    exclude={[...exclude, ...(draft.fatherId ? [draft.fatherId] : [])]}
                    prefer={(node) => node.gender === 'FEMALE'}
                    helper="Để trống khi chưa có thông tin."
                    warning={
                      byId.get(draft.motherId ?? 0)?.gender === 'MALE'
                        ? 'Người này đang ghi giới tính nam. Kiểm tra lại: có phải là cha?'
                        : undefined
                    }
                    suggestions={draft.fatherId === shortcutPerson?.id ? partnerChoices : []}
                  />
                )}
                {(draft.fatherId || draft.motherId) && (
                  <fieldset className="api-relation-terms">
                    <legend>Quan hệ cha mẹ – con</legend>
                    <label className="field">
                      Là con
                      <select
                        className="select"
                        value={draft.parentKind}
                        onChange={(event) => set('parentKind', event.target.value as ParentageKind)}
                      >
                        {(Object.keys(parentKindTexts) as ParentageKind[]).map((kind) => (
                          <option key={kind} value={kind}>
                            {parentKindTexts[kind]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {draft.parentKind !== 'BIOLOGICAL' && (
                      <GenealogyDateField
                        label="Ngày nhận (không bắt buộc)"
                        value={draft.parentFrom}
                        onChange={(value) => set('parentFrom', value)}
                      />
                    )}
                  </fieldset>
                )}
                <MemberPicker
                  label={current?.partners.length ? 'Thêm vợ/chồng' : 'Vợ/chồng'}
                  value={draft.spouseId}
                  onChange={(id) => set('spouseId', id)}
                  people={people}
                  generations={generations}
                  exclude={[
                    ...exclude,
                    ...(current?.partners.map((p) => p.node.id) ?? []),
                    ...(draft.fatherId ? [draft.fatherId] : []),
                    ...(draft.motherId ? [draft.motherId] : []),
                  ]}
                  prefer={(node) => node.gender !== draft.gender}
                  helper="Người đã có trong cây gia phả."
                />
                {draft.spouseId && (
                  <fieldset className="api-relation-terms">
                    <legend>
                      {draft.spouseType === 'SPOUSE' ? 'Hôn phối' : 'Chung sống'} với{' '}
                      {byId.get(draft.spouseId)?.fullName ?? 'người đã chọn'}
                    </legend>
                    <label className="field">
                      Hình thức
                      <select
                        className="select"
                        value={draft.spouseType}
                        onChange={(event) =>
                          set('spouseType', event.target.value as Draft['spouseType'])
                        }
                      >
                        <option value="SPOUSE">Hôn phối (vợ chồng)</option>
                        <option value="PARTNER">Chung sống, không đăng ký</option>
                      </select>
                    </label>
                    <label className="field">
                      Tình trạng hôn nhân
                      <select
                        className="select"
                        value={draft.spouseState}
                        onChange={(event) =>
                          set('spouseState', event.target.value as PartnershipState)
                        }
                      >
                        {partnershipStates.map((state) => (
                          <option key={state} value={state}>
                            {partnershipTexts[state]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <GenealogyDateField
                      label={
                        draft.spouseType === 'SPOUSE'
                          ? 'Ngày cưới (không bắt buộc)'
                          : 'Ngày bắt đầu (không bắt buộc)'
                      }
                      value={draft.spouseFrom}
                      onChange={(value) => set('spouseFrom', value)}
                    />
                    {endedStates.has(draft.spouseState) && (
                      <GenealogyDateField
                        label={`${endLabels[draft.spouseState] ?? 'Ngày kết thúc'} (không bắt buộc)`}
                        value={draft.spouseUntil}
                        onChange={(value) => set('spouseUntil', value)}
                      />
                    )}
                  </fieldset>
                )}
                {(draft.fatherId || draft.motherId || draft.spouseId) && (
                  <label className="field">
                    Nguồn thông tin quan hệ *
                    <input
                      className="input"
                      maxLength={2000}
                      value={draft.relationSource}
                      onChange={(event) => set('relationSource', event.target.value)}
                    />
                    <small className="muted">
                      Ví dụ: Gia phả bản 1990, lời kể của ông Lê Đình Hòa.
                    </small>
                  </label>
                )}
              </div>
            )}
          </section>
          <section>
            <h2>
              <BookOpen size={21} />
              Câu chuyện cuộc đời
            </h2>
            <label className="field">
              Đôi nét về thành viên
              <textarea
                className="textarea"
                rows={5}
                maxLength={5000}
                placeholder="Một kỷ niệm, một điều đáng nhớ, hay câu chuyện muốn gửi lại cho thế hệ sau…"
                value={draft.biography}
                onChange={(event) => set('biography', event.target.value)}
              />
            </label>
          </section>
          {mode !== 'propose' && (
            <section>
              <h2>
                <LockKeyhole size={21} />
                Cài đặt riêng tư
              </h2>
              <label className="member-edit-privacy">
                <span>
                  <strong>Hiển thị với thành viên dòng họ</strong>
                  <small>
                    Tắt để chỉ quản trị viên dòng họ xem được hồ sơ này. Không liên quan tới việc
                    công khai trên Internet.
                  </small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={!draft.restricted}
                  onChange={(event) => set('restricted', !event.target.checked)}
                />
              </label>
            </section>
          )}
          {mode === 'propose' && (
            <section>
              <h2>
                <Send size={21} />
                Lý do và nguồn đối chiếu
              </h2>
              <label className="field member-edit-bio">
                Lý do chỉnh sửa *
                <textarea
                  className="textarea"
                  rows={3}
                  maxLength={4000}
                  placeholder="Mô tả thông tin cần sửa và nguồn đối chiếu (ít nhất 10 ký tự)."
                  value={draft.reason}
                  onChange={(event) => set('reason', event.target.value)}
                />
              </label>
            </section>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {merged && (
            <p className="notice" role="status">
              {merged}
            </p>
          )}
          {blocked && rebased && (
            <div className="api-changed-elsewhere" role="status">
              <strong>
                <RefreshCw size={16} aria-hidden="true" /> Có bản mới hơn của hồ sơ này
              </strong>
              <p>
                {rebased.theirs.length
                  ? `Người khác vừa đổi ${joinWords(rebased.theirs.map((key) => profileFieldLabels[key]))}.`
                  : 'Người khác vừa lưu hồ sơ này.'}{' '}
                {rebased.both.length
                  ? `Bạn cũng đã sửa ${joinWords(rebased.both.map((key) => profileFieldLabels[key]))}: khi gộp, phần bạn nhập được giữ.`
                  : 'Những gì bạn đã sửa vẫn còn trên màn hình.'}
              </p>
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => takeNewer(true)}
                >
                  Gộp vào bản mới nhất
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => takeNewer(false)}
                >
                  Bỏ thay đổi của tôi
                </button>
              </div>
            </div>
          )}
          <div className="member-form-actions">
            {dirty && <span className="muted">Có thay đổi chưa được lưu.</span>}
            <Link className="button button-secondary" to={back}>
              Hủy
            </Link>
            <button
              className="button button-primary"
              type="submit"
              disabled={busy || photo.state === 'uploading' || blocked}
            >
              {mode === 'propose' ? <Send size={17} /> : <Save size={17} />}
              {busy
                ? 'Đang lưu…'
                : mode === 'create'
                  ? 'Lưu thành viên'
                  : mode === 'edit'
                    ? 'Lưu thay đổi'
                    : 'Gửi đề xuất'}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {busy ? `Đang lưu hồ sơ ${name}` : ''}
          </p>
        </fieldset>
      </form>
    </div>
  );
}
