import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { isMockMode } from '@/shared/config/env';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { canManageClan } from '@/features/auth/access';
import { canCreateMember, canEditMember, requiresMemberReview } from './access';
import { membersFixture } from './data';
import type { Member, NewMember, MemberProposal } from './types';
import { createMemberSchema } from './schema';

const memberSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  gender: z.enum(['male', 'female', 'other']),
  birthDate: z.iso.date(),
  deathDate: z.iso.date().optional(),
  generation: z.number().int().min(1).max(20),
  hometown: z.string(),
  occupation: z.string(),
  biography: z.string(),
  fatherId: z.string().optional(),
  motherId: z.string().optional(),
  spouseId: z.string().optional(),
  isDemoAddition: z.boolean().optional(),
  portraitDataUrl: z
    .string()
    .max(1400000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
    .optional(),
  familyVisibility: z.enum(['family', 'private']).optional(),
});
const storageKey = 'members';
const membersQueryKey = ['members', 'demo'] as const;
const proposalsQueryKey = ['members', 'proposals'] as const;
const proposalActorSchema = z.object({ id: z.string(), fullName: z.string() });
const proposalSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  memberName: z.string(),
  input: memberSchema.omit({ id: true, isDemoAddition: true }),
  before: memberSchema.omit({ id: true, isDemoAddition: true }).optional(),
  reason: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
  submittedAt: z.iso.datetime(),
  submittedBy: proposalActorSchema.optional(),
  reviewedAt: z.iso.datetime().optional(),
  reviewedBy: proposalActorSchema.optional(),
  reviewNote: z.string().optional(),
});
const memberStateSchema = z.object({
  updates: z.array(memberSchema),
  proposals: z.array(proposalSchema),
});
type MemberState = z.infer<typeof memberStateSchema>;

function requireDevelopmentAdapter() {
  if (!isMockMode)
    throw new Error(
      'Chưa có hợp đồng API hồ sơ thành viên. Cần tích hợp repository backend; chế độ API không tự thay bằng dữ liệu mẫu.',
    );
}

function persist(key: string, value: unknown) {
  requireDevelopmentAdapter();
  if (!writeDemo(key, value))
    throw new Error('Không thể lưu trên trình duyệt. Hãy kiểm tra bộ nhớ rồi thử lại.');
}
function draftKey(memberId: string) {
  const user = getActiveLocalUser();
  if (!user) throw new Error('Vui lòng đăng nhập để lưu hoặc mở bản nháp cá nhân.');
  return `member-draft:${user.id}:${memberId}`;
}

/** Unlike optional UI preferences, an unreadable genealogy snapshot must never become empty data. */
function readMemberSnapshot<T>(key: string, schema: z.ZodType<T>): T | undefined {
  let raw: string | null;
  try {
    raw = localStorage.getItem(`vietlineage.demo.v1.${key}`);
  } catch {
    throw new Error(
      `Không đọc được dữ liệu thành viên trên thiết bị (${key}). Dữ liệu chưa bị ghi đè.`,
    );
  }
  // Only a missing key permits a migration/default; empty text and JSON null are invalid snapshots.
  if (raw === null) return undefined;
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new Error(
      `Bản lưu dữ liệu thành viên không hợp lệ (${key}). Dữ liệu được giữ nguyên, chưa bị ghi đè.`,
    );
  }
}

function readMemberState(): MemberState {
  requireDevelopmentAdapter();
  const canonical = readMemberSnapshot('member-state', memberStateSchema);
  if (canonical !== undefined) return canonical;
  // Obsolete legacy values cannot block a valid canonical state. If migration is needed,
  // however, preserve an invalid legacy snapshot and require deliberate recovery before writing.
  return {
    updates: readMemberSnapshot('member-updates', z.array(memberSchema)) ?? [],
    proposals: readMemberSnapshot('member-proposals', z.array(proposalSchema)) ?? [],
  };
}
function readUpdates() {
  return readMemberState().updates;
}
function readProposals() {
  return readMemberState().proposals;
}
function currentMembers() {
  requireDevelopmentAdapter();
  const updates = new Map(readUpdates().map((member) => [member.id, member]));
  return [...membersFixture, ...readAdditions()].map((member) => updates.get(member.id) ?? member);
}
function validateChange(id: string, input: NewMember) {
  const records = currentMembers();
  const previous = records.find((record) => record.id === id);
  if (!previous) throw new Error('Hồ sơ không còn tồn tại.');
  createMemberSchema(records, id).parse({
    ...input,
    deathDate: input.deathDate ?? '',
    generation: String(input.generation),
    fatherId: input.fatherId ?? '',
    motherId: input.motherId ?? '',
  });
  return memberSchema.parse({ ...input, id, isDemoAddition: previous.isDemoAddition });
}
function saveUpdate(member: Member) {
  const state = readMemberState();
  persist('member-state', {
    ...state,
    updates: [...state.updates.filter((record) => record.id !== member.id), member],
  });
}

function readAdditions(): Member[] {
  const additions = readMemberSnapshot(storageKey, z.array(memberSchema)) ?? [];
  const ids = new Set(membersFixture.map((member) => member.id));
  return additions.filter((member) => {
    if (ids.has(member.id)) return false;
    ids.add(member.id);
    return true;
  });
}

/** Replace this adapter with the backend adapter when its contract is available. */
export const memberRepository = {
  async list(): Promise<Member[]> {
    return currentMembers();
  },
  async create(input: NewMember): Promise<Member> {
    requireDevelopmentAdapter();
    if (!canCreateMember(getActiveLocalUser()))
      throw new Error('Bạn không có quyền thêm thành viên.');
    createMemberSchema(currentMembers()).parse({
      ...input,
      deathDate: input.deathDate ?? '',
      generation: String(input.generation),
      fatherId: input.fatherId ?? '',
      motherId: input.motherId ?? '',
    });
    const member = memberSchema.parse({
      ...input,
      id: `demo-${crypto.randomUUID()}`,
      isDemoAddition: true,
    });
    if (!writeDemo(storageKey, [...readAdditions(), member])) {
      throw new Error(
        'Trình duyệt chưa cho phép lưu dữ liệu. Hãy kiểm tra bộ nhớ trình duyệt rồi thử lại.',
      );
    }
    return member;
  },
  async saveDraft(memberId: string, values: unknown): Promise<void> {
    persist(draftKey(memberId), values);
  },
  readDraft(memberId: string): unknown {
    requireDevelopmentAdapter();
    return readDemo<unknown>(draftKey(memberId), null);
  },
  async update(memberId: string, input: NewMember, before?: NewMember): Promise<Member> {
    const actor = getActiveLocalUser();
    if (!canEditMember(actor, memberId)) throw new Error('Bạn không có quyền chỉnh sửa hồ sơ này.');
    const member = validateChange(memberId, input);
    const previous = currentMembers().find((record) => record.id === memberId)!;
    if (before) {
      const fields = Object.keys(
        memberSchema.omit({ id: true, isDemoAddition: true }).shape,
      ) as (keyof NewMember)[];
      if (fields.some((field) => before[field] !== previous[field]))
        throw new Error(
          'Hồ sơ đã thay đổi từ khi mở chỉnh sửa. Bản nhập đang được giữ; hãy lưu nháp và mở lại hồ sơ mới nhất để đối chiếu trước khi lưu.',
        );
    }
    if ((previous.spouseId ?? '') !== (member.spouseId ?? ''))
      throw new Error('Thay đổi hôn phối cần gửi đề xuất để được xét duyệt.');
    if (requiresMemberReview(actor, previous, member.spouseId))
      throw new Error('Hồ sơ gia phả cần gửi đề xuất để được xét duyệt.');
    saveUpdate(member);
    return member;
  },
  async submitProposal(
    memberId: string,
    input: NewMember,
    reason: string,
  ): Promise<MemberProposal> {
    if (!canEditMember(getActiveLocalUser(), memberId))
      throw new Error('Bạn không có quyền đề xuất chỉnh sửa hồ sơ này.');
    const member = validateChange(memberId, input);
    if (reason.trim().length < 10)
      throw new Error('Vui lòng mô tả lý do chỉnh sửa ít nhất 10 ký tự.');
    if (
      readProposals().some(
        (proposal) => proposal.memberId === memberId && proposal.status === 'pending',
      )
    )
      throw new Error('Hồ sơ đã có đề xuất đang chờ duyệt. Hãy xử lý đề xuất trước khi gửi lại.');
    const before = memberSchema
      .omit({ id: true, isDemoAddition: true })
      .parse(currentMembers().find((record) => record.id === memberId));
    const actor = getActiveLocalUser();
    const proposal: MemberProposal = {
      id: crypto.randomUUID(),
      memberId,
      memberName: member.fullName,
      input,
      before,
      reason: reason.trim(),
      status: 'pending',
      submittedAt: new Date().toISOString(),
      ...(actor ? { submittedBy: { id: actor.id, fullName: actor.fullName } } : {}),
    };
    const state = readMemberState();
    persist('member-state', { ...state, proposals: [proposal, ...state.proposals] });
    return proposal;
  },
  async listProposals(): Promise<MemberProposal[]> {
    return readProposals();
  },
  async reviewProposal({
    id,
    decision,
    note,
  }: {
    id: string;
    decision: 'approved' | 'rejected';
    note: string;
  }): Promise<MemberProposal> {
    const state = readMemberState();
    const records = state.proposals;
    const proposal = records.find((record) => record.id === id);
    if (!proposal || proposal.status !== 'pending')
      throw new Error('Đề xuất không còn trong trạng thái chờ duyệt.');
    const actor = getActiveLocalUser();
    if (!canManageClan(actor)) throw new Error('Bạn không có quyền xét duyệt đề xuất.');
    if (proposal.submittedBy?.id === actor?.id)
      throw new Error(
        'Không thể tự xét duyệt đề xuất của mình. Cần một quản trị viên khác kiểm tra.',
      );
    if (decision === 'rejected' && note.trim().length < 5)
      throw new Error('Cần nêu lý do từ chối ít nhất 5 ký tự.');
    const member =
      decision === 'approved' ? validateChange(proposal.memberId, proposal.input) : null;
    const updates = new Map(state.updates.map((record) => [record.id, record]));
    if (member) {
      const liveMembers = currentMembers();
      const previous = liveMembers.find((record) => record.id === member.id)!;
      // Even a personal-information proposal must not silently restore an outdated spouse link.
      if (
        (proposal.before && (proposal.before.spouseId ?? '') !== (previous.spouseId ?? '')) ||
        (!proposal.before && (member.spouseId ?? '') !== (previous.spouseId ?? ''))
      )
        throw new Error(
          'Quan hệ hôn phối đã thay đổi từ khi gửi đề xuất. Cần đối chiếu và gửi lại.',
        );
      if (proposal.before) {
        const snapshot = memberSchema.omit({ id: true, isDemoAddition: true });
        const fields = Object.keys(snapshot.shape) as (keyof NewMember)[];
        if (fields.some((field) => proposal.before![field] !== previous[field]))
          throw new Error(
            'Hồ sơ đã thay đổi từ khi gửi đề xuất. Cần đối chiếu và gửi lại để không ghi đè dữ liệu mới.',
          );
      }
      if (previous.spouseId) {
        const oldSpouse = liveMembers.find((record) => record.id === previous.spouseId);
        if (!oldSpouse || oldSpouse.spouseId !== member.id)
          throw new Error(
            'Liên kết hôn phối hiện tại không còn nhất quán. Cần đối chiếu trước khi duyệt.',
          );
        if (previous.spouseId !== member.spouseId) {
          const unlinked = { ...oldSpouse };
          delete unlinked.spouseId;
          updates.set(unlinked.id, unlinked);
        }
      }
      if (member.spouseId) {
        const spouse = liveMembers.find((record) => record.id === member.spouseId)!;
        updates.set(spouse.id, { ...spouse, spouseId: member.id });
      }
      updates.set(member.id, member);
    }
    const reviewed = {
      ...proposal,
      status: decision,
      reviewedAt: new Date().toISOString(),
      ...(actor ? { reviewedBy: { id: actor.id, fullName: actor.fullName } } : {}),
      reviewNote: note.trim(),
    };
    persist('member-state', {
      updates: [...updates.values()],
      proposals: records.map((record) => (record.id === id ? reviewed : record)),
    });
    return reviewed;
  },
};

export function useMembers() {
  return useQuery({ queryKey: membersQueryKey, queryFn: memberRepository.list });
}

export function useMemberProposals() {
  return useQuery({ queryKey: proposalsQueryKey, queryFn: memberRepository.listProposals });
}
export function useReviewMemberProposal() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: memberRepository.reviewProposal,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: membersQueryKey });
      void client.invalidateQueries({ queryKey: proposalsQueryKey });
    },
  });
}
export function useUpdateMember() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      input,
      before,
    }: {
      memberId: string;
      input: NewMember;
      before: NewMember;
    }) => memberRepository.update(memberId, input, before),
    onSuccess: () => void client.invalidateQueries({ queryKey: membersQueryKey }),
  });
}
export function useSubmitMemberProposal() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      input,
      reason,
    }: {
      memberId: string;
      input: NewMember;
      reason: string;
    }) => memberRepository.submitProposal(memberId, input, reason),
    onSuccess: () => void client.invalidateQueries({ queryKey: proposalsQueryKey }),
  });
}

export function useMember(id: string | undefined) {
  const query = useMembers();
  return { ...query, member: query.data?.find((member) => member.id === id) };
}

export function useCreateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: memberRepository.create,
    onSuccess: (member) => {
      queryClient.setQueryData<Member[]>(membersQueryKey, (existing) => [
        ...(existing ?? membersFixture),
        member,
      ]);
    },
  });
}
