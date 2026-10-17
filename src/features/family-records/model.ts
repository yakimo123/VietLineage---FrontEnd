import { z } from 'zod';
import type { AuthUser } from '@/features/auth/schemas';

export const uncertainDateSchema = z.discriminatedUnion('precision', [
  z.object({ precision: z.literal('exact'), value: z.iso.date() }),
  z.object({ precision: z.literal('year'), value: z.string().regex(/^\d{4}$/) }),
  z.object({ precision: z.literal('unknown'), value: z.literal('') }),
]);
export type RecordedDate = z.infer<typeof uncertainDateSchema>;
export const personRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  birth: uncertainDateSchema,
  deceased: z.boolean(),
  death: uncertainDateSchema,
  supplemental: z.boolean().optional(),
  note: z.string().max(1200),
});
export type RecordedPerson = z.infer<typeof personRecordSchema>;
export const unionSchema = z.object({
  id: z.string().min(1),
  partners: z.tuple([z.string().min(1), z.string().min(1)]),
  start: uncertainDateSchema,
  end: uncertainDateSchema,
  status: z.enum(['ongoing', 'ended', 'unknown']),
  note: z.string().trim().min(5, 'Bổ sung ít nhất 5 ký tự ghi chú.').max(1200),
  source: z.string().trim().min(5, 'Ghi nguồn đối chiếu (ít nhất 5 ký tự).').max(500),
});
export type FamilyUnion = z.infer<typeof unionSchema>;
export const parentageSchema = z.object({
  childId: z.string().min(1),
  fatherId: z.string().min(1),
  motherId: z.string().min(1),
  unionId: z.string().min(1),
});
export type Parentage = z.infer<typeof parentageSchema>;
export const lifeEventSchema = z.object({
  id: z.string().min(1),
  personId: z.string().min(1),
  kind: z.enum(['education', 'career', 'relocation', 'memory', 'other']),
  title: z.string().trim().min(3, 'Tiêu đề cần ít nhất 3 ký tự.').max(120),
  date: uncertainDateSchema,
  place: z.string().trim().max(160),
  description: z.string().trim().min(10, 'Nội dung cần ít nhất 10 ký tự.').max(1200),
  source: z.string().trim().min(5, 'Ghi nguồn đối chiếu (ít nhất 5 ký tự).').max(500),
});
export type LifeEvent = z.infer<typeof lifeEventSchema>;
export const familySnapshotSchema = z.object({
  treeId: z.string().min(1),
  version: z.number().int().positive(),
  people: z.array(personRecordSchema),
  unions: z.array(unionSchema),
  parentage: z.array(parentageSchema),
  events: z.array(lifeEventSchema),
});
export type FamilySnapshot = z.infer<typeof familySnapshotSchema>;
export const familyChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('union'), union: unionSchema, parentage: parentageSchema.optional() }),
  z.object({ kind: z.literal('event'), event: lifeEventSchema }),
  z.object({
    kind: z.literal('correction'),
    personId: z.string().min(1),
    birth: uncertainDateSchema,
    deceased: z.boolean(),
    death: uncertainDateSchema,
    note: z.string().trim().min(10, 'Nội dung đối chiếu cần ít nhất 10 ký tự.').max(1200),
  }),
]);
export type FamilyChange = z.infer<typeof familyChangeSchema>;
const actorSchema = z.object({ id: z.string(), name: z.string() });
export const familyProposalSchema = z.object({
  id: z.string(),
  treeId: z.string(),
  baseVersion: z.number().int().positive(),
  change: familyChangeSchema,
  reason: z.string().trim().min(10).max(1200),
  actor: actorSchema,
  submittedAt: z.iso.datetime(),
  status: z.enum(['pending', 'approved', 'rejected']),
  reviewedAt: z.iso.datetime().optional(),
  reviewer: actorSchema.optional(),
  reviewNote: z.string().max(1200).optional(),
  before: familySnapshotSchema,
  after: familySnapshotSchema.optional(),
});
export type FamilyProposal = z.infer<typeof familyProposalSchema>;
export const familyStateSchema = z.object({
  records: z.array(familySnapshotSchema),
  proposals: z.array(familyProposalSchema),
});
export type FamilyState = z.infer<typeof familyStateSchema>;
export type TreeContext = {
  id: string;
  title: string;
  description: string;
  visibility: 'public' | 'member' | 'private';
  access: boolean;
  canPropose: boolean;
};

export function canViewFamilyTree(user: AuthUser | null, treeId: string): boolean {
  if (treeId === 'tran-public') return true;
  if (treeId === 'nguyen-main')
    return user?.clanId === 'nguyen-dinh' && user.role !== 'platform-admin';
  // An explicit per-account grant, not an inferred right from a surname or administrator role.
  return (
    treeId === 'maternal-private' && user?.id === 'local-member' && user.clanId === 'nguyen-dinh'
  );
}
export function canProposeFamilyChange(user: AuthUser | null, treeId: string): boolean {
  return treeId === 'nguyen-main' && canViewFamilyTree(user, treeId);
}
export function canReviewFamilyChange(user: AuthUser | null, treeId: string): boolean {
  return treeId === 'nguyen-main' && user?.role === 'clan-admin' && user.clanId === 'nguyen-dinh';
}
export function familyTreeContexts(user: AuthUser | null): TreeContext[] {
  const privateAccess = canViewFamilyTree(user, 'maternal-private');
  return [
    {
      id: 'nguyen-main',
      title: 'Gia phả Nguyễn Đình',
      description: 'Cây chính · Hồ sơ mở rộng của dòng họ',
      visibility: 'member',
      access: canViewFamilyTree(user, 'nguyen-main'),
      canPropose: canProposeFamilyChange(user, 'nguyen-main'),
    },
    {
      id: 'tran-public',
      title: 'Tư liệu họ Trần · Công khai',
      description: 'Cùng hồ sơ Trần Thị Lan, chỉ những trường đã công khai',
      visibility: 'public',
      access: true,
      canPropose: false,
    },
    {
      id: 'maternal-private',
      title: privateAccess ? 'Nhánh ngoại · Tư liệu được chia sẻ' : 'Một cây được chia sẻ riêng',
      description: privateAccess
        ? 'Quyền xem cấp riêng cho tài khoản của bạn'
        : 'Bạn chưa được cấp quyền. Nội dung và thành viên được ẩn.',
      visibility: 'private',
      access: privateAccess,
      canPropose: false,
    },
  ];
}

export function formatRecordedDate(date: RecordedDate): string {
  if (date.precision === 'unknown') return 'Chưa rõ thời điểm';
  if (date.precision === 'year') return `Năm ${date.value}`;
  return date.value.split('-').reverse().join('/');
}
function dateRange(date: RecordedDate): [string, string] | null {
  if (date.precision === 'unknown') return null;
  return date.precision === 'year'
    ? [`${date.value}-01-01`, `${date.value}-12-31`]
    : [date.value, date.value];
}
export function assertRecordedDate(date: RecordedDate) {
  uncertainDateSchema.parse(date);
  if (date.precision === 'unknown') return;
  const year = Number(date.value.slice(0, 4));
  if (year < 1000 || year > new Date().getFullYear())
    throw new Error('Thời điểm ghi chép phải từ năm 1000 đến năm hiện tại.');
  if (date.precision === 'exact' && date.value > new Date().toISOString().slice(0, 10))
    throw new Error('Sự kiện đã xảy ra không thể nằm trong tương lai.');
}
function isDefinitelyBefore(first: RecordedDate, second: RecordedDate) {
  const firstRange = dateRange(first);
  const secondRange = dateRange(second);
  return Boolean(firstRange && secondRange && firstRange[1] < secondRange[0]);
}
export function validateFamilySnapshot(snapshot: FamilySnapshot) {
  familySnapshotSchema.parse(snapshot);
  const people = new Map(snapshot.people.map((person) => [person.id, person]));
  if (people.size !== snapshot.people.length) throw new Error('Hồ sơ thành viên bị trùng mã.');
  const unions = new Map(snapshot.unions.map((union) => [union.id, union]));
  if (unions.size !== snapshot.unions.length) throw new Error('Quan hệ hôn phối bị trùng mã.');
  const unionFingerprints = new Set<string>();
  for (const person of snapshot.people) {
    assertRecordedDate(person.birth);
    assertRecordedDate(person.death);
    if (!person.deceased && person.death.precision !== 'unknown')
      throw new Error('Hồ sơ đang sống không có thời điểm mất.');
    if (person.deceased && isDefinitelyBefore(person.death, person.birth))
      throw new Error('Thời điểm mất không thể trước thời điểm sinh.');
  }
  for (const union of snapshot.unions) {
    const fingerprint = JSON.stringify([
      [...union.partners].sort(),
      union.start,
      union.end,
      union.status,
    ]);
    if (unionFingerprints.has(fingerprint))
      throw new Error('Quan hệ hôn phối cùng người và cùng thời điểm đã được ghi nhận.');
    unionFingerprints.add(fingerprint);
    const partners = union.partners.map((id) => people.get(id));
    if (union.partners[0] === union.partners[1] || partners.some((person) => !person))
      throw new Error('Hôn phối cần hai hồ sơ khác nhau thuộc cây được phép xem.');
    assertRecordedDate(union.start);
    assertRecordedDate(union.end);
    if (union.status === 'ongoing' && union.end.precision !== 'unknown')
      throw new Error('Quan hệ đang tiếp diễn không có thời điểm kết thúc.');
    if (union.status === 'ongoing' && partners.some((person) => person?.deceased))
      throw new Error('Hồ sơ đã mất không thể có quan hệ hôn phối đang tiếp diễn.');
    if (isDefinitelyBefore(union.end, union.start))
      throw new Error('Thời điểm kết thúc không thể trước khi bắt đầu.');
    if (partners.some((person) => person && isDefinitelyBefore(union.start, person.birth)))
      throw new Error('Thời điểm hôn phối không thể trước thời điểm sinh.');
    if (
      partners.some((person) => person?.deceased && isDefinitelyBefore(person.death, union.start))
    )
      throw new Error('Thời điểm hôn phối không thể sau thời điểm mất.');
  }
  const assignedChildren = new Set<string>();
  const parents = new Map<string, string[]>();
  for (const relation of snapshot.parentage) {
    const union = unions.get(relation.unionId);
    if (
      !people.has(relation.childId) ||
      !union ||
      relation.fatherId === relation.motherId ||
      !union.partners.includes(relation.fatherId) ||
      !union.partners.includes(relation.motherId) ||
      union.partners.includes(relation.childId)
    )
      throw new Error('Cha, mẹ và con phải đúng với quan hệ hôn phối đã chọn.');
    if (assignedChildren.has(relation.childId))
      throw new Error('Một hồ sơ con chỉ có một ánh xạ cha–mẹ trong bản ghi này.');
    assignedChildren.add(relation.childId);
    parents.set(relation.childId, [relation.fatherId, relation.motherId]);
    const child = people.get(relation.childId)!;
    if (
      [relation.fatherId, relation.motherId].some((id) =>
        isDefinitelyBefore(child.birth, people.get(id)!.birth),
      )
    )
      throw new Error('Thời điểm sinh của con không thể trước cha hoặc mẹ.');
  }
  for (const person of snapshot.people) {
    const seen = new Set<string>();
    const visit = (id: string) => {
      if (id === person.id && seen.size > 0)
        throw new Error('Quan hệ cha–mẹ tạo vòng lặp tổ tiên.');
      if (seen.has(id)) return;
      seen.add(id);
      for (const parent of parents.get(id) ?? []) visit(parent);
    };
    visit(person.id);
  }
  const eventIds = new Set<string>();
  for (const event of snapshot.events) {
    if (eventIds.has(event.id)) throw new Error('Sự kiện bị trùng mã.');
    eventIds.add(event.id);
    const person = people.get(event.personId);
    if (!person) throw new Error('Sự kiện không thuộc hồ sơ được phép xem.');
    assertRecordedDate(event.date);
    if (
      isDefinitelyBefore(event.date, person.birth) ||
      (person.deceased && isDefinitelyBefore(person.death, event.date))
    )
      throw new Error('Sự kiện cuộc đời phải nằm trong khoảng đời đã biết.');
  }
  return snapshot;
}

export function applyFamilyChange(snapshot: FamilySnapshot, input: FamilyChange): FamilySnapshot {
  const change = familyChangeSchema.parse(input);
  const next: FamilySnapshot = structuredClone(snapshot);
  if (change.kind === 'union') {
    next.unions.push(change.union);
    if (change.parentage) next.parentage.push(change.parentage);
  } else if (change.kind === 'event') next.events.push(change.event);
  else {
    const person = next.people.find((item) => item.id === change.personId);
    if (!person) throw new Error('Hồ sơ không thuộc cây được phép xem.');
    Object.assign(person, {
      birth: change.birth,
      deceased: change.deceased,
      death: change.death,
      note: change.note,
    });
  }
  next.version += 1;
  return validateFamilySnapshot(next);
}
