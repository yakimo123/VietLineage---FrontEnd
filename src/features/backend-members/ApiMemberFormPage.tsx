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
import { ApiError, isServiceOutage, isUnavailableFeature } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { joinWords, rebaseFields } from '@/shared/lib/rebase';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { withoutDirectionMarks } from '@/shared/lib/plain-text';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { memberProfileQuery } from './member-query';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendNode } from '@/features/backend-workspace/model';
import {
  changedFields,
  isNameType,
  memberCreateSchema,
  nameTypeLabel,
  nameTypeLabels,
  nameTypes,
  savableNames,
  type AliasDraft,
  type MemberCreate,
  type NativeMember,
} from '@/features/backend-genealogy/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import {
  emptyHistory,
  relationshipSavedSummary,
  relationshipReviewText,
} from '@/features/backend-genealogy/relationship-review';
import {
  ConsanguinityPanel,
  useMarriageCheck,
  HistoricalRecordFields,
} from '@/features/backend-genealogy/RelationshipReview';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { memberShortcut } from '@/features/backend-genealogy/tree-editor/tree-member-actions';
import { memberDraft } from '@/features/backend-genealogy/MemberEditor';
import { useTreeFacts } from './queries';
import {
  dateToDraft,
  draftToDate,
  emptyDateDraft,
  validateLifeDateOrder,
  type DateDraft,
} from './date-draft';
import { GenealogyDateField } from './GenealogyDateField';
import { MemberPicker } from './MemberPicker';
import { PersonPortrait } from './PersonPortrait';
import { partnerWord } from './labels';
import {
  DEFAULT_RELATION_SOURCE,
  childParentPlans,
  initialParentTerms,
  initialSpouseTerms,
  resetSpouseConfirmation,
  partneredOn,
  spousePlan,
  unionWord,
  type KnownParent,
  type ParentTerms,
  type RelationPlan,
  type SpouseTerms,
} from './relation-terms';
import { ParentTermsFields, SpouseTermsFields } from './RelationTermsFields';
import { TreeMissing } from './TreeMissing';
import { DuplicateNameWarning } from './DuplicateNameWarning';
import {
  draftSpouseBloodRelation,
  ineligibleSpouseIds,
  isAllowedParentGender,
  MAX_MANUAL_GENERATION,
  parentGenderError,
  validateParentLinksBeforeSave,
} from './member-guards';
import '@/features/members/members.css';
import './api-members.css';
import '@/features/backend-events/pages/api-events.css';
import { FormSaveBar } from '@/shared/ui/FormSaveBar';

type Gender = NonNullable<MemberCreate['gender']>;
type Alias = AliasDraft;
/** Profile values as the form sends them; aliases are checked by `savableNames` before saving. */
type ProfilePayload = Omit<MemberCreate, 'names'> & { names: Alias[] };
type Draft = {
  fullName: string;
  /** Empty until chosen: a new profile never starts as “Nam” by default (V4). */
  gender: Gender | '';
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
  unnamedOtherParent: boolean;
  spouseId: number | null;
  relationSource: string;
  reason: string;
  /** How new parent links (by birth, adoption or a legal decision) and a marriage are recorded. */
} & ParentTerms &
  SpouseTerms;
type Mode = 'create' | 'edit' | 'propose';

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
    gender: member?.gender ?? '',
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
    unnamedOtherParent: false,
    spouseId: null,
    ...initialParentTerms(),
    ...initialSpouseTerms(),
    relationSource: DEFAULT_RELATION_SOURCE,
    reason: '',
    ...prefill,
  };
}

/** What the owner typed about relations and the proposal: not part of the stored profile. */
function relationPart(draft: Draft) {
  const { fatherId, motherId, unnamedOtherParent, spouseId, relationSource, reason } = draft;
  const { parentKind, parentFrom, spouseType, spouseState, spouseFrom, spouseUntil } = draft;
  return {
    fatherId,
    motherId,
    unnamedOtherParent,
    spouseId,
    parentKind,
    parentFrom,
    spouseType,
    spouseState,
    spouseFrom,
    spouseUntil,
    spouseHistory: draft.spouseHistory,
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
function profilePayload(
  draft: Draft,
  treeId: number,
  member?: NativeMember,
  parentDerivedGeneration?: number,
): ProfilePayload {
  const fullName = withoutDirectionMarks(draft.fullName).trim();
  if (!fullName) throw new Error('Hãy nhập họ và tên.');
  if (!/\p{L}/u.test(fullName)) throw new Error('Họ tên cần có ít nhất một chữ cái.');
  const gender = draft.gender;
  if (!gender) throw new Error(GENDER_MISSING);
  let generationLevel: number | null;
  if (parentDerivedGeneration != null) {
    // Generation follows the parents on the tree and cannot be typed over: a new profile leaves it
    // to the tree, and an edit never changes or clears the value already stored.
    generationLevel = member ? (member.generationLevel ?? null) : null;
  } else {
    const generation = draft.generationLevel.trim();
    if (generation && !/^\d{1,4}$/.test(generation)) throw new Error('Đời thứ chỉ gồm chữ số.');
    generationLevel = generation ? Number(generation) : null;
    if (
      generationLevel !== null &&
      (generationLevel < 1 || generationLevel > MAX_MANUAL_GENERATION)
    )
      throw new Error(`Đời thứ cần nằm trong khoảng 1–${MAX_MANUAL_GENERATION}.`);
  }
  const deceased = draft.lifeStatus === 'DECEASED';
  const names = draft.names.map((name) => ({
    ...name,
    value: withoutDirectionMarks(name.value).trim(),
  }));
  if (names.some((name) => !name.value))
    throw new Error('Hãy nhập hoặc bỏ dòng tên gọi khác đang trống.');
  const birthDate = draftToDate(draft.birth, 'Ngày sinh');
  // Death facts stay as recorded unless the person is marked deceased here or was before.
  const deathDate = deceased
    ? draftToDate(draft.death, 'Ngày mất')
    : member && member.lifeStatus !== 'DECEASED'
      ? draftToDate(dateToDraft(member.deathDate))
      : null;
  validateLifeDateOrder(birthDate, deathDate, undefined, draft.lifeStatus);
  return {
    familyTreeId: treeId,
    fullName,
    gender,
    lifeStatus: draft.lifeStatus,
    visibility: draft.restricted ? 'RESTRICTED' : 'MEMBERS_ONLY',
    unknownName: draft.unknownName,
    names,
    birthDate,
    deathDate,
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

/** The member's biological parents already on the tree, and who is partnered with whom there. */
type FamilyFacts = { existing: KnownParent[]; partnered: (a: number, b: number) => boolean };
type UnnamedOtherParent = {
  id: number;
  /** Needed to archive the temporary profile again when its links fail. */
  version: number;
  role: 'FATHER' | 'MOTHER';
  fullName: string;
  partnerId: number;
};

const unknownUnion: SpouseTerms = {
  spouseType: 'SPOUSE',
  spouseState: 'UNKNOWN',
  spouseFrom: emptyDateDraft(),
  spouseUntil: emptyDateDraft(),
};

function unnamedParentCreate(
  treeId: number,
  role: 'FATHER' | 'MOTHER',
  restricted: boolean,
): MemberCreate {
  return {
    familyTreeId: treeId,
    fullName: role === 'MOTHER' ? 'Mẹ chưa rõ tên' : 'Cha chưa rõ tên',
    gender: role === 'MOTHER' ? 'FEMALE' : 'MALE',
    lifeStatus: 'UNKNOWN',
    visibility: restricted ? 'RESTRICTED' : 'MEMBERS_ONLY',
    unknownName: true,
    names: [],
    birthDate: null,
    deathDate: null,
    deathAnniversary: null,
    biography: 'Chưa rõ tên thật. Đây là hồ sơ tạm; có thể sửa tên khi biết thông tin.',
    hometown: null,
    avatarUrl: null,
    generationLevel: null,
  };
}

function relationPlans(
  draft: Draft,
  memberId: number,
  name: string,
  people: Map<number, BackendNode>,
  family: FamilyFacts,
  unnamedOther?: UnnamedOtherParent,
) {
  const plans: RelationPlan[] = [];
  const sourceNote = draft.relationSource.trim();
  const anyRelation = draft.fatherId || draft.motherId || draft.spouseId;
  if (anyRelation && !sourceNote) throw new Error('Hãy ghi nguồn thông tin cho quan hệ gia đình.');
  const nameOf = (id: number) =>
    unnamedOther && id === unnamedOther.id
      ? unnamedOther.fullName
      : (people.get(id)?.fullName ?? '');
  if (unnamedOther) {
    plans.push(
      spousePlan({
        fromId: unnamedOther.partnerId,
        toId: unnamedOther.id,
        terms: unknownUnion,
        sourceNote,
        title: `Ghi nhận hôn phối của ${nameOf(unnamedOther.partnerId)} với ${unnamedOther.fullName}`,
      }),
    );
  }
  const chosen = [
    ...(draft.fatherId ? [{ id: draft.fatherId, role: 'FATHER' as const }] : []),
    ...(draft.motherId ? [{ id: draft.motherId, role: 'MOTHER' as const }] : []),
    ...(unnamedOther ? [{ id: unnamedOther.id, role: unnamedOther.role }] : []),
  ];
  plans.push(
    ...childParentPlans({
      childId: memberId,
      childName: name,
      chosen,
      existing: family.existing,
      partnered: (a, b) =>
        family.partnered(a, b) ||
        (unnamedOther != null &&
          [a, b].includes(unnamedOther.partnerId) &&
          [a, b].includes(unnamedOther.id)),
      nameOf,
      terms: draft,
      sourceNote,
    }),
  );
  if (draft.spouseId)
    plans.push(
      spousePlan({
        fromId: memberId,
        toId: draft.spouseId,
        terms: draft,
        sourceNote,
        title: `Ghi nhận ${unionWord(draft)} của ${name} với ${people.get(draft.spouseId)?.fullName ?? ''}`,
      }),
    );
  return plans;
}

const GENDER_MISSING = 'Hãy chọn giới tính.';

function isRelationError(message: string) {
  return /Quan hệ gia đình|Con ruột|vợ chồng|nguồn thông tin|hôn phối|không thể chọn làm (Cha|Mẹ)|không còn trong phạm vi cây/i.test(
    message,
  );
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
        icon={<LockKeyhole size={30} aria-hidden="true" />}
        title="Chủ dòng họ thêm người mới"
        description="Bạn có thể quay về danh sách thành viên để xem hồ sơ đã có."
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
  const { tree, canManageMemberProfiles, userId } = useActiveClan();
  const profile = useQuery({
    ...memberProfileQuery(userId, memberId),
    enabled: memberId !== null,
    retry: false,
    staleTime: 0,
  });
  if (!tree) return <TreeMissing title="Cập nhật thành viên" />;
  const missingProfile = profile.error instanceof ApiError && profile.error.status === 404;
  if (memberId === null || missingProfile)
    return (
      <div role={missingProfile ? 'alert' : undefined}>
        <EmptyState
          title="Không tìm thấy hồ sơ"
          action={
            <div className="inline-actions">
              <Link className="button button-primary" to="/members">
                Về danh sách thành viên
              </Link>
              {missingProfile && profile.data && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void profile.refetch()}
                >
                  Thử lại
                </button>
              )}
            </div>
          }
        />
      </div>
    );
  if (profile.isPending || canManageMemberProfiles === undefined)
    return <WorkspaceSkeleton rows={5} label="Đang tải hồ sơ…" />;
  // Keep a draft through a temporary read failure, but never retain private fields or a save
  // action after the server explicitly refuses this profile. Unmounting also discards its draft.
  const accessLost = profile.error instanceof ApiError && profile.error.status === 403;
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
        description={
          profile.data.importedToTreeId
            ? 'Hồ sơ đã chuyển sang dòng họ khác. Chỉ có thể xem lịch sử.'
            : 'Khôi phục hồ sơ ở trang chi tiết trước khi chỉnh sửa.'
        }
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
      mode={canManageMemberProfiles ? 'edit' : 'propose'}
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
  const { refresh, userId, isOwner } = useActiveClan();
  const shortcut = useMemo(
    () => (mode === 'create' && isOwner ? memberShortcut(params, treeId) : null),
    [mode, params, treeId, isOwner],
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
  const family = useMemo<FamilyFacts>(
    () => ({
      existing: (current?.parents ?? [])
        .filter(({ edge }) => (edge.kind ?? 'BIOLOGICAL') === 'BIOLOGICAL')
        .map(({ node, edge }) => ({
          id: node.id,
          role:
            edge.role === 'FATHER' || edge.role === 'MOTHER'
              ? edge.role
              : node.gender === 'MALE'
                ? 'FATHER'
                : node.gender === 'FEMALE'
                  ? 'MOTHER'
                  : 'UNSPECIFIED',
        })),
      partnered: partneredOn(tree.facts?.graph.edges ?? []),
    }),
    [current, tree.facts],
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
          : {
              ...previous,
              spouseId: shortcut.memberId,
              // Usually the other gender; shown in the form and easy to change.
              gender:
                previous.gender ||
                (shortcutPerson.gender === 'MALE'
                  ? 'FEMALE'
                  : shortcutPerson.gender === 'FEMALE'
                    ? 'MALE'
                    : ''),
            }
        : role && !previous.fatherId && !previous.motherId
          ? { ...previous, [role === 'MOTHER' ? 'motherId' : 'fatherId']: shortcut.memberId }
          : previous;
    setInitial(apply);
    setDraft(apply);
  }, [shortcut, shortcutPerson, treeId]);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const genderRef = useRef<HTMLSelectElement>(null);
  const datesHeading = useRef<HTMLHeadingElement>(null);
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
  const [recovery, setRecovery] = useState<{
    member: NativeMember;
    /** The temporary “chưa rõ tên” parent made for this profile, archived with it. */
    temp?: UnnamedOtherParent;
    pendingPlans: RelationPlan[];
    lastError: string;
    busy: boolean;
  } | null>(null);
  const [photo, setPhoto] = useState<{ state: 'idle' | 'uploading' | 'failed'; message?: string }>({
    state: 'idle',
  });
  const submitting = useRef(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => resetSpouseConfirmation(previous, { [key]: value } as Partial<Draft>));
  const patch = (values: Partial<Draft>) =>
    setDraft((previous) => resetSpouseConfirmation(previous, values));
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
    dirty: !recovery && (dirty || photo.state === 'uploading'),
    pending: busy,
    description:
      mode === 'create'
        ? 'Thông tin thành viên mới chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.'
        : 'Thay đổi hồ sơ chưa được gửi. Rời trang sẽ bỏ các thay đổi.',
  });
  const deceased = draft.lifeStatus === 'DECEASED';
  const parentDerivedGeneration = (() => {
    const parentIds = [
      ...(draft.fatherId ? [draft.fatherId] : []),
      ...(draft.motherId ? [draft.motherId] : []),
      ...(current?.parents.map((p) => p.node.id) ?? []),
    ];
    const parentGens = parentIds
      .map((id) => generations?.get(id))
      .filter((value): value is number => value !== undefined);
    return parentGens.length ? Math.min(...parentGens) + 1 : undefined;
  })();
  const derivedGeneration =
    parentDerivedGeneration ??
    (draft.spouseId ? generations?.get(draft.spouseId) : undefined) ??
    (member ? generations?.get(member.id) : undefined);
  const exclude = member ? [member.id] : [];
  const fatherPeople = useMemo(
    () =>
      people.filter(
        (node) => isAllowedParentGender(node.gender, 'FATHER') || node.id === draft.fatherId,
      ),
    [people, draft.fatherId],
  );
  const motherPeople = useMemo(
    () =>
      people.filter(
        (node) => isAllowedParentGender(node.gender, 'MOTHER') || node.id === draft.motherId,
      ),
    [people, draft.motherId],
  );
  const fatherGenderErr = parentGenderError(byId.get(draft.fatherId ?? 0), 'FATHER');
  const motherGenderErr = parentGenderError(byId.get(draft.motherId ?? 0), 'MOTHER');
  const genderBlocked = Boolean(fatherGenderErr || motherGenderErr);
  const draftMarriageRisk =
    mode === 'create' && draft.parentKind === 'BIOLOGICAL'
      ? draftSpouseBloodRelation(
          tree.facts?.graph,
          [draft.fatherId, draft.motherId],
          draft.spouseId,
        )
      : null;
  const marriage = useMarriageCheck(
    treeId,
    member?.id ?? null,
    draft.spouseId,
    Boolean(member && draft.spouseId),
  );
  const marriageBlocked =
    draft.spouseId && draft.spouseHistory?.enabled
      ? !isOwner || !draft.spouseHistory.confirmed || !draft.spouseHistory.reason.trim()
      : Boolean(
          draftMarriageRisk ||
          (marriage.valid &&
            (marriage.query.isError ||
              marriage.query.isPending ||
              marriage.query.isFetching ||
              marriage.query.data?.status.startsWith('PROHIBITED_'))),
        );
  const draftMarriageMessage = draftMarriageRisk ? relationshipReviewText(draftMarriageRisk) : '';
  const spouseExclude = useMemo(
    () =>
      isOwner && draft.spouseHistory?.enabled
        ? [...(member ? [member.id] : []), ...(current?.partners.map(({ node }) => node.id) ?? [])]
        : ineligibleSpouseIds(
            tree.facts?.graph,
            member?.id ?? null,
            draft.fatherId,
            draft.motherId,
          ),
    [
      isOwner,
      draft.spouseHistory?.enabled,
      current?.partners,
      tree.facts?.graph,
      member,
      draft.fatherId,
      draft.motherId,
    ],
  );
  const singleKnownParentRole: 'FATHER' | 'MOTHER' | null =
    draft.fatherId && !draft.motherId && !hasMother
      ? 'FATHER'
      : draft.motherId && !draft.fatherId && !hasFather
        ? 'MOTHER'
        : null;
  const canUseUnnamedOtherParent =
    mode !== 'propose' && draft.parentKind === 'BIOLOGICAL' && singleKnownParentRole !== null;
  const unnamedOtherRole: 'FATHER' | 'MOTHER' | null = canUseUnnamedOtherParent
    ? singleKnownParentRole === 'FATHER'
      ? 'MOTHER'
      : 'FATHER'
    : null;
  const useUnnamedOtherParent = canUseUnnamedOtherParent && draft.unnamedOtherParent;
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
        message:
          isUnavailableFeature(cause) || isServiceOutage(cause)
            ? 'Hiện chưa thể tải ảnh lên. Hồ sơ vẫn lưu được bình thường và bạn có thể thêm ảnh sau.'
            : cause instanceof Error
              ? cause.message
              : 'Chưa tải được ảnh.',
      });
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || photo.state === 'uploading' || blocked || marriageBlocked || recovery)
      return;
    setError('');
    setMerged('');
    let payload: ProfilePayload;
    let unnamedProfile: MemberCreate | null = null;
    try {
      if (shortcutPending) throw new Error('Đang kiểm tra hồ sơ được chọn. Vui lòng chờ một chút.');
      if (fatherGenderErr) throw new Error(fatherGenderErr);
      if (motherGenderErr) throw new Error(motherGenderErr);
      if (draftMarriageMessage && !draft.spouseHistory?.enabled)
        throw new Error(draftMarriageMessage);
      for (const id of [draft.fatherId, draft.motherId, draft.spouseId])
        if (id && !byId.has(id))
          throw new Error(
            'Một người được chọn không còn trong phạm vi cây đang xem. Hãy chọn lại quan hệ.',
          );
      payload = profilePayload(draft, treeId, base, parentDerivedGeneration);
      // A stored alias type the form no longer offers only matters when the names are saved.
      if (
        mode === 'create' ||
        JSON.stringify(canonical(base, treeId).names) !== JSON.stringify(payload.names)
      )
        savableNames(payload.names);
      const chosenParents: Array<{ node: BackendNode; role: 'FATHER' | 'MOTHER' }> = [];
      if (draft.fatherId && byId.has(draft.fatherId))
        chosenParents.push({ node: byId.get(draft.fatherId)!, role: 'FATHER' });
      if (draft.motherId && byId.has(draft.motherId))
        chosenParents.push({ node: byId.get(draft.motherId)!, role: 'MOTHER' });
      validateParentLinksBeforeSave({
        childId: member?.id ?? null,
        childBirth: payload.birthDate,
        parents: chosenParents,
        graph: tree.facts?.graph,
      });
      let previewUnnamed: UnnamedOtherParent | undefined;
      if (useUnnamedOtherParent && unnamedOtherRole) {
        const partnerId = unnamedOtherRole === 'MOTHER' ? draft.fatherId! : draft.motherId!;
        unnamedProfile = unnamedParentCreate(treeId, unnamedOtherRole, draft.restricted);
        if (!memberCreateSchema.safeParse(unnamedProfile).success)
          throw new Error('Thông tin hồ sơ cha/mẹ chưa rõ tên chưa hợp lệ. Vui lòng kiểm tra lại.');
        previewUnnamed = {
          id: -1,
          version: 0,
          role: unnamedOtherRole,
          fullName: unnamedProfile.fullName,
          partnerId,
        };
      }
      relationPlans(draft, member?.id ?? 1, name, byId, family, previewUnnamed);
      if (mode === 'propose' && draft.reason.trim().length < 10)
        throw new Error('Hãy ghi lý do và nguồn đối chiếu (ít nhất 10 ký tự).');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Thông tin chưa hợp lệ.';
      setError(message);
      if (message === 'Hãy nhập họ và tên.') {
        fullNameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        fullNameRef.current?.focus({ preventScroll: true });
      } else if (message === GENDER_MISSING) {
        genderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        genderRef.current?.focus({ preventScroll: true });
      } else if (
        message.includes('Ngày sinh') ||
        message.includes('Ngày mất') ||
        message.includes('Ngày giỗ')
      ) {
        datesHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (isRelationError(message)) {
        relationHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    submitting.current = true;
    setBusy(true);
    // Saved and on the way to the next page: the lock stays until this form is gone, or a click
    // while that page loads would save a second time (round 7, P0-1).
    let leaving = false;
    try {
      const resolveUnnamed = async (): Promise<UnnamedOtherParent | undefined> => {
        if (!unnamedProfile || !unnamedOtherRole) return undefined;
        const partnerId = unnamedOtherRole === 'MOTHER' ? draft.fatherId! : draft.motherId!;
        const temp = await genealogyRepository.createMember(unnamedProfile);
        return {
          id: temp.id,
          version: temp.version,
          role: unnamedOtherRole,
          fullName: temp.fullName,
          partnerId,
        };
      };
      if (mode === 'create') {
        const created = await genealogyRepository.createMember({
          ...payload,
          names: savableNames(payload.names),
        });
        let unnamed: UnnamedOtherParent | undefined;
        try {
          unnamed = await resolveUnnamed();
        } catch (cause) {
          guard.markClean();
          refresh();
          setRecovery({
            member: created,
            pendingPlans: [],
            lastError:
              cause instanceof Error
                ? cause.message
                : 'Chưa tạo được hồ sơ cha/mẹ chưa rõ tên để nối quan hệ.',
            busy: false,
          });
          return;
        }
        const plans = relationPlans(draft, created.id, created.fullName, byId, family, unnamed);
        const failedPlans: RelationPlan[] = [];
        const notes: string[] = [];
        let firstReason = '';
        for (const plan of plans) {
          try {
            notes.push(
              relationshipSavedSummary(
                await genealogyRepository.saveRelationship(treeId, plan.input),
              ),
            );
          } catch (cause) {
            failedPlans.push(plan);
            if (!firstReason)
              firstReason =
                cause instanceof Error ? cause.message : 'Chưa nối được quan hệ gia đình.';
          }
        }
        guard.markClean();
        refresh();
        if (failedPlans.length) {
          setRecovery({
            member: created,
            temp: unnamed,
            pendingPlans: failedPlans,
            lastError: firstReason,
            busy: false,
          });
          return;
        }
        leaving = true;
        void navigate(
          fromTree ? `/tree?focus=${created.id}&saved=created` : `/members/${created.id}?created=1`,
          {
            state: {
              relationshipNotice: notes.filter(Boolean).join(' '),
              relationshipNoticeUserId: userId,
            },
          },
        );
        return;
      }
      const stored = canonical(base, treeId);
      const fields = changedFields(
        stored as unknown as Record<string, unknown>,
        payload as unknown as Record<string, unknown>,
      );
      delete fields.familyTreeId;
      const previewUnnamed =
        unnamedProfile && unnamedOtherRole
          ? {
              id: -1,
              version: 0,
              role: unnamedOtherRole,
              fullName: unnamedProfile.fullName,
              partnerId: unnamedOtherRole === 'MOTHER' ? draft.fatherId! : draft.motherId!,
            }
          : undefined;
      const previewPlans = relationPlans(
        draft,
        member!.id,
        member!.fullName,
        byId,
        family,
        previewUnnamed,
      );
      if (!Object.keys(fields).length && !previewPlans.length) {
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
        const notes: string[] = [];
        let unnamed: UnnamedOtherParent | undefined;
        try {
          unnamed = await resolveUnnamed();
        } catch {
          failed += 1;
        }
        const plans =
          unnamedProfile && !unnamed
            ? []
            : relationPlans(draft, member!.id, member!.fullName, byId, family, unnamed);
        for (const plan of plans) {
          try {
            notes.push(
              relationshipSavedSummary(
                await genealogyRepository.saveRelationship(treeId, plan.input),
              ),
            );
          } catch (cause) {
            if (cause instanceof Error) notes.push(cause.message);
            failed += 1;
          }
        }
        // A temporary parent made only for this change is not left behind when its links failed:
        // archive it, so the next attempt starts from a fresh one instead of piling up copies.
        let tempLeft = 0;
        if (unnamed && failed) {
          try {
            await genealogyRepository.lifecycle(treeId, unnamed.id, unnamed.version, 'archive');
          } catch {
            // It could not be archived either: the profile page links to it so the owner can.
            tempLeft = unnamed.id;
          }
        }
        guard.markClean();
        refresh();
        leaving = true;
        void navigate(
          fromTree && !failed
            ? `/tree?focus=${member!.id}&saved=updated`
            : `/members/${member!.id}?updated=1${failed ? `&relationIssues=${failed}` : ''}${tempLeft ? `&tempLeft=${tempLeft}` : ''}`,
          {
            state: {
              relationshipNotice: notes.filter(Boolean).join(' '),
              relationshipNoticeUserId: userId,
            },
          },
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
      for (const plan of previewPlans) {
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
      leaving = true;
      void navigate(
        `/members/${member!.id}?proposed=${sent}${failed ? `&relationIssues=${failed}` : ''}`,
      );
    } catch (cause) {
      setError(friendlySaveError(cause));
      // Read the profile again: the newer copy and what changed appear above the buttons.
      if (cause instanceof ApiError && cause.status === 409) onStale?.();
    } finally {
      if (!leaving) {
        submitting.current = false;
        setBusy(false);
      }
    }
  };

  const retryRecovery = async () => {
    if (!recovery || recovery.busy) return;
    setRecovery((cur) => (cur ? { ...cur, busy: true } : null));
    const stillFailed: RelationPlan[] = [];
    const notes: string[] = [];
    let firstReason = '';
    for (const plan of recovery.pendingPlans) {
      try {
        notes.push(
          relationshipSavedSummary(await genealogyRepository.saveRelationship(treeId, plan.input)),
        );
      } catch (cause) {
        stillFailed.push(plan);
        if (!firstReason)
          firstReason = cause instanceof Error ? cause.message : 'Chưa nối được quan hệ gia đình.';
      }
    }
    refresh();
    if (!stillFailed.length) {
      const targetId = recovery.member.id;
      guard.markClean();
      // The box stays busy until the profile opens: clearing it now would unlock “Lưu thành
      // viên”, and a click while the page loads would create the profile again (round 7, P0-1).
      void navigate(
        fromTree ? `/tree?focus=${targetId}&saved=created` : `/members/${targetId}?created=1`,
        {
          state: {
            relationshipNotice: notes.filter(Boolean).join(' '),
            relationshipNoticeUserId: userId,
          },
        },
      );
      return;
    }
    setRecovery((cur) =>
      cur ? { ...cur, pendingPlans: stillFailed, lastError: firstReason, busy: false } : null,
    );
  };

  const archiveRecoveryMember = async () => {
    if (!recovery || recovery.busy) return;
    setRecovery((cur) => (cur ? { ...cur, busy: true } : null));
    try {
      await genealogyRepository.lifecycle(
        treeId,
        recovery.member.id,
        recovery.member.version,
        'archive',
      );
      // The temporary “chưa rõ tên” parent existed only for this profile: archive it as well.
      let temp = '';
      if (recovery.temp) {
        try {
          await genealogyRepository.lifecycle(
            treeId,
            recovery.temp.id,
            recovery.temp.version,
            'archive',
          );
          temp = ` và hồ sơ tạm ${recovery.temp.fullName}`;
        } catch {
          temp = `. Hồ sơ tạm ${recovery.temp.fullName} chưa lưu trữ được, hãy lưu trữ trong danh sách thành viên`;
        }
      }
      guard.markClean();
      refresh();
      // Stays busy until the list opens, so nothing on this form can be pressed again.
      void navigate('/members', {
        replace: true,
        state: { notice: `Đã lưu trữ hồ sơ vừa tạo ${recovery.member.fullName}${temp}.` },
      });
    } catch (cause) {
      setRecovery((cur) =>
        cur
          ? {
              ...cur,
              busy: false,
              lastError:
                cause instanceof Error ? cause.message : 'Chưa lưu trữ được hồ sơ vừa tạo.',
            }
          : null,
      );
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
            description: `Thay đổi cho hồ sơ ${member!.fullName} sẽ được gửi tới chủ dòng họ xét duyệt trước khi áp dụng.`,
          };

  return (
    <div className={`member-create-page${member ? ' member-edit-page' : ''}`}>
      <PageHeading
        {...heading}
        actions={
          <Link className="button button-secondary" to={back}>
            <ArrowLeft size={17} aria-hidden="true" />
            {member ? `Về hồ sơ ${member.fullName}` : 'Tất cả thành viên'}
          </Link>
        }
      />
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
                    ref={fullNameRef}
                    className="input"
                    autoComplete="off"
                    maxLength={255}
                    placeholder="Nhập họ và tên đầy đủ"
                    aria-invalid={error === 'Hãy nhập họ và tên.'}
                    aria-describedby={
                      error === 'Hãy nhập họ và tên.' ? 'api-member-fullname-error' : undefined
                    }
                    value={draft.fullName}
                    onChange={(event) => {
                      set('fullName', event.target.value);
                      if (error === 'Hãy nhập họ và tên.') setError('');
                    }}
                  />
                  {error === 'Hãy nhập họ và tên.' && (
                    <span id="api-member-fullname-error" className="field-error" role="alert">
                      {error}
                    </span>
                  )}
                </label>
                <label className="field">
                  Giới tính *
                  <select
                    ref={genderRef}
                    className="select"
                    value={draft.gender}
                    aria-invalid={error === GENDER_MISSING}
                    onChange={(event) => {
                      set('gender', event.target.value as Gender);
                      if (error === GENDER_MISSING) setError('');
                    }}
                  >
                    <option value="" disabled>
                      Chưa chọn
                    </option>
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                    <option value="UNKNOWN">Chưa rõ</option>
                  </select>
                  {error === GENDER_MISSING && (
                    <span className="field-error" role="alert">
                      {error}
                    </span>
                  )}
                </label>
                {/* Under the name and gender, so the name field never moves while typing. */}
                {isOwner && mode === 'create' && !draft.unknownName && (
                  <DuplicateNameWarning
                    className="member-form-duplicate"
                    treeId={treeId}
                    name={draft.fullName}
                    year={draft.birth.year}
                    fatherId={draft.fatherId}
                    motherId={draft.motherId}
                  />
                )}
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
                  {parentDerivedGeneration != null ? (
                    <>
                      <input
                        className="input"
                        readOnly
                        aria-readonly="true"
                        value={`Đời ${parentDerivedGeneration} (tính từ cha/mẹ)`}
                      />
                      <small className="muted">
                        Tự động tính theo đời của cha/mẹ trên cây để tránh lệch thế hệ.
                      </small>
                    </>
                  ) : (
                    <>
                      <input
                        className="input"
                        inputMode="numeric"
                        maxLength={2}
                        placeholder={
                          derivedGeneration ? `Theo cây: Đời ${derivedGeneration}` : 'Ví dụ: 5'
                        }
                        aria-invalid={error.includes('Đời thứ')}
                        value={draft.generationLevel}
                        onChange={(event) => {
                          set('generationLevel', event.target.value.replace(/\D/g, ''));
                          if (error.includes('Đời thứ')) setError('');
                        }}
                      />
                      {error.includes('Đời thứ') ? (
                        <span className="field-error" role="alert">
                          {error}
                        </span>
                      ) : (
                        <small className="muted">
                          Nhập tay từ 1–{MAX_MANUAL_GENERATION} khi chưa có cha/mẹ trên cây, hoặc để
                          trống để tự tính.
                        </small>
                      )}
                    </>
                  )}
                </label>
                <label className="field member-field-wide">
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
            <h2 ref={datesHeading} style={{ scrollMarginTop: 24 }}>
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
            {(error.includes('Ngày sinh') ||
              error.includes('Ngày mất') ||
              error.includes('Ngày giỗ')) && (
              <p className="field-error" role="alert">
                {error}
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
          {(isOwner || mode === 'propose') && (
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
                      onChange={(id) => {
                        patch({ fatherId: id, ...(id ? {} : { unnamedOtherParent: false }) });
                        if (isRelationError(error)) setError('');
                      }}
                      people={fatherPeople}
                      generations={generations}
                      exclude={[...exclude, ...(draft.motherId ? [draft.motherId] : [])]}
                      prefer={(node) => node.gender === 'MALE'}
                      helper="Để trống khi chưa có thông tin."
                      error={fatherGenderErr || undefined}
                      suggestions={
                        draft.motherId === shortcutPerson?.id
                          ? partnerChoices.filter((choice) =>
                              isAllowedParentGender(byId.get(choice.id)?.gender, 'FATHER'),
                            )
                          : []
                      }
                    />
                  )}
                  {!hasMother && (
                    <MemberPicker
                      label="Mẹ"
                      value={draft.motherId}
                      onChange={(id) => {
                        patch({ motherId: id, ...(id ? {} : { unnamedOtherParent: false }) });
                        if (isRelationError(error)) setError('');
                      }}
                      people={motherPeople}
                      generations={generations}
                      exclude={[...exclude, ...(draft.fatherId ? [draft.fatherId] : [])]}
                      prefer={(node) => node.gender === 'FEMALE'}
                      helper="Để trống khi chưa có thông tin."
                      error={motherGenderErr || undefined}
                      suggestions={
                        draft.fatherId === shortcutPerson?.id
                          ? partnerChoices.filter((choice) =>
                              isAllowedParentGender(byId.get(choice.id)?.gender, 'MOTHER'),
                            )
                          : []
                      }
                    />
                  )}
                  {canUseUnnamedOtherParent && unnamedOtherRole && (
                    <label className="api-inline-check member-field-wide">
                      <input
                        type="checkbox"
                        checked={draft.unnamedOtherParent}
                        onChange={(event) => {
                          set('unnamedOtherParent', event.target.checked);
                          if (isRelationError(error)) setError('');
                        }}
                      />
                      {unnamedOtherRole === 'MOTHER'
                        ? 'Mẹ chưa rõ tên (tự tạo hồ sơ tạm “Mẹ chưa rõ tên” để nối quan hệ)'
                        : 'Cha chưa rõ tên (tự tạo hồ sơ tạm “Cha chưa rõ tên” để nối quan hệ)'}
                    </label>
                  )}
                  {(draft.fatherId || draft.motherId) && (
                    <ParentTermsFields value={draft} onChange={patch} />
                  )}
                  {(draft.fatherId || draft.motherId) &&
                    draft.parentKind === 'BIOLOGICAL' &&
                    !useUnnamedOtherParent && (
                      <p className="muted member-form-helper member-field-wide">
                        Con ruột cần đủ cả cha và mẹ đã là vợ chồng trên cây. Nếu chỉ biết một bên,
                        đánh dấu ô “Chưa rõ tên” ở ngay trên để hệ thống tạo hồ sơ tạm.
                      </p>
                    )}
                  {error && isRelationError(error) && error !== draftMarriageMessage && (
                    <p className="field-error member-field-wide" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="member-field-wide">
                    {isOwner && mode !== 'propose' && (
                      <HistoricalRecordFields
                        value={draft.spouseHistory ?? emptyHistory()}
                        onChange={(spouseHistory) => patch({ spouseHistory })}
                      />
                    )}
                    <MemberPicker
                      label={current?.partners.length ? 'Thêm vợ/chồng' : 'Vợ/chồng'}
                      value={draft.spouseId}
                      onChange={(id) => {
                        set('spouseId', id);
                        if (isRelationError(error)) setError('');
                      }}
                      people={people}
                      generations={generations}
                      exclude={
                        draftMarriageRisk
                          ? spouseExclude.filter((id) => id !== draft.spouseId)
                          : spouseExclude
                      }
                      prefer={(node) => node.gender !== draft.gender}
                      helper="Người đã có trong cây gia phả."
                    />
                    {draftMarriageMessage && (
                      <p className="field-error" role="status">
                        {draftMarriageMessage}
                      </p>
                    )}
                  </div>
                  {draft.spouseId && (
                    <SpouseTermsFields
                      showHistory={false}
                      value={draft}
                      onChange={patch}
                      partnerName={byId.get(draft.spouseId)?.fullName ?? 'người đã chọn'}
                    />
                  )}
                  {member && draft.spouseId && (
                    <ConsanguinityPanel
                      auto
                      people={people}
                      treeId={treeId}
                      fromId={member.id}
                      toId={draft.spouseId}
                    />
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
          )}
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
                    Tắt để chỉ chủ dòng họ xem được hồ sơ này. Khi bật, khách cũng xem được nếu cây
                    này được mở cho khách trên trang dòng họ.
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
          {error &&
            error !== 'Hãy nhập họ và tên.' &&
            error !== GENDER_MISSING &&
            !error.includes('Đời thứ') &&
            !error.includes('Ngày sinh') &&
            !error.includes('Ngày mất') &&
            !error.includes('Ngày giỗ') &&
            !isRelationError(error) && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          {recovery && (
            <div className="api-changed-elsewhere" role="alert">
              <strong>
                Hồ sơ {recovery.member.fullName} đã được tạo nhưng chưa nối được quan hệ gia đình
              </strong>
              <p>{recovery.lastError}</p>
              <div className="inline-actions">
                {recovery.pendingPlans.length > 0 && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={recovery.busy}
                    onClick={() => void retryRecovery()}
                  >
                    {recovery.busy ? 'Đang thử lại…' : 'Thử nối lại quan hệ'}
                  </button>
                )}
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={recovery.busy}
                  onClick={() => void archiveRecoveryMember()}
                >
                  Lưu trữ hồ sơ vừa tạo
                </button>
                <Link className="button button-ghost" to={`/members/${recovery.member.id}`}>
                  Mở hồ sơ vừa tạo
                </Link>
              </div>
            </div>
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
          <FormSaveBar
            note={dirty ? <span className="muted">Có thay đổi chưa được lưu.</span> : undefined}
          >
            <Link className="button button-secondary" to={back}>
              Hủy
            </Link>
            <button
              className="button button-primary"
              type="submit"
              disabled={
                busy ||
                photo.state === 'uploading' ||
                blocked ||
                marriageBlocked ||
                genderBlocked ||
                Boolean(recovery)
              }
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
          </FormSaveBar>
          <p className="sr-only" aria-live="polite">
            {busy ? `Đang lưu hồ sơ ${name}` : ''}
          </p>
        </fieldset>
      </form>
    </div>
  );
}
