import type {
  BackendEdge,
  BackendGraph,
  BackendNode,
  GenealogyDate,
} from '@/features/backend-workspace/model';
import { describeAnniversary, describeDate } from '@/features/backend-members/date-draft';
import { childWord, parentKindTexts } from '@/features/backend-members/labels';

type Graph = Pick<BackendGraph, 'nodes' | 'edges'>;
type Bounds = BackendEdge['validFrom'];

const partnerTypes = new Set(['SPOUSE', 'PARTNER']);

/** “Năm 1968”, “Tháng 03/1968”, “Khoảng năm 1968”… from the graph's date bounds. */
export function describeBounds(bounds: Bounds) {
  if (!bounds) return '';
  const value = bounds.earliest ?? bounds.latest;
  if (!value) return '';
  const [year, month, day] = value.split('-');
  const body =
    bounds.precision === 'DAY' && day
      ? `${day}/${month}/${year}`
      : bounds.precision === 'MONTH' && month
        ? `tháng ${month}/${year}`
        : `năm ${year}`;
  const prefix =
    bounds.qualifier === 'APPROXIMATE' || bounds.qualifier === 'RANGE'
      ? 'Khoảng '
      : bounds.qualifier === 'BEFORE'
        ? 'Trước '
        : bounds.qualifier === 'AFTER'
          ? 'Sau '
          : '';
  const text = `${prefix}${body}${bounds.calendar === 'LUNAR' ? ' âm lịch' : ''}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const birthKey = (node: BackendNode | undefined) =>
  node?.earliestBirth ?? (node?.birthYear ? `${node.birthYear}` : '9999');

export type Union = {
  edge: BackendEdge;
  partnerId: number;
  /** Children recorded with both partners as parents. */
  children: number[];
};

/** Marriages and partnerships of one person, oldest first; each edge stays its own record. */
export function unionsOf(graph: Graph, personId: number): Union[] {
  const childrenOfParent = (parentId: number) =>
    new Set(
      graph.edges
        .filter((edge) => edge.type === 'PARENT_CHILD' && edge.fromMemberId === parentId)
        .map((edge) => edge.toMemberId),
    );
  const mine = childrenOfParent(personId);
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return graph.edges
    .filter(
      (edge) =>
        partnerTypes.has(edge.type) &&
        (edge.fromMemberId === personId || edge.toMemberId === personId),
    )
    .map((edge) => {
      const partnerId = edge.fromMemberId === personId ? edge.toMemberId : edge.fromMemberId;
      const theirs = childrenOfParent(partnerId);
      const children = [...mine]
        .filter((child) => theirs.has(child))
        .sort((a, b) => birthKey(byId.get(a)).localeCompare(birthKey(byId.get(b))));
      return { edge, partnerId, children };
    })
    .sort(
      (a, b) =>
        (a.edge.validFrom?.earliest ?? '9999').localeCompare(
          b.edge.validFrom?.earliest ?? '9999',
        ) || a.edge.id - b.edge.id,
    );
}

export type ParentLink = { parentId: number; word: string; kind: string; edge: BackendEdge };

/** “Cha”, “Mẹ” (with ruột/nuôi) as recorded on each parent link, never guessed from a marriage. */
export function parentsOf(graph: Graph, personId: number): ParentLink[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return graph.edges
    .filter((edge) => edge.type === 'PARENT_CHILD' && edge.toMemberId === personId)
    .map((edge) => {
      const gender = byId.get(edge.fromMemberId)?.gender;
      const word =
        edge.role === 'FATHER' || (edge.role !== 'MOTHER' && gender === 'MALE')
          ? 'Cha'
          : edge.role === 'MOTHER' || gender === 'FEMALE'
            ? 'Mẹ'
            : 'Cha/mẹ';
      return {
        parentId: edge.fromMemberId,
        word,
        kind: edge.kind && edge.kind !== 'BIOLOGICAL' ? (parentKindTexts[edge.kind] ?? '') : '',
        edge,
      };
    })
    .sort((a, b) => (a.word === 'Cha' ? -1 : 1) - (b.word === 'Cha' ? -1 : 1));
}

export type ChildLink = {
  childId: number;
  father?: number;
  mother?: number;
  /** Non-biological links worded for display, e.g. “con nuôi”. */
  note: string;
};

/** Each child of the person with the father and mother recorded for that child. */
export function childrenOf(graph: Graph, personId: number): ChildLink[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const kids = graph.edges
    .filter((edge) => edge.type === 'PARENT_CHILD' && edge.fromMemberId === personId)
    .map((edge) => edge.toMemberId);
  return [...new Set(kids)]
    .map((childId) => {
      const parents = parentsOf(graph, childId);
      const own = parents.find((parent) => parent.parentId === personId);
      return {
        childId,
        father: parents.find((parent) => parent.word === 'Cha')?.parentId,
        mother: parents.find((parent) => parent.word === 'Mẹ')?.parentId,
        note: own?.kind ? `con ${own.kind}` : '',
      };
    })
    .sort((a, b) => birthKey(byId.get(a.childId)).localeCompare(birthKey(byId.get(b.childId))));
}

const precisionTexts: Record<string, string> = {
  DAY: 'Ngày chính xác',
  MONTH: 'Biết tháng và năm',
  YEAR: 'Chỉ biết năm',
  UNKNOWN: 'Chưa rõ thời điểm',
};
function dateNote(date: GenealogyDate | null | undefined) {
  if (!date) return 'Chưa rõ thời điểm';
  if (date.qualifier === 'APPROXIMATE' || date.qualifier === 'RANGE') return 'Ước đoán';
  return precisionTexts[date.precision] ?? 'Chưa rõ thời điểm';
}
function dateKey(date: GenealogyDate | null | undefined) {
  if (!date) return '';
  if (date.qualifier === 'RANGE' && date.rangeStart) return date.rangeStart;
  if (date.year == null) return '';
  return `${date.year}-${String(date.month ?? 0).padStart(2, '0')}-${String(date.day ?? 0).padStart(2, '0')}`;
}

export type TimelineEntry = {
  key: string;
  when: string;
  note: string;
  title: string;
  detail?: string;
  sort: string;
};

type Profile = {
  birthDate?: GenealogyDate | null;
  deathDate?: GenealogyDate | null;
  deathAnniversary?: GenealogyDate | null;
  dateOfBirth?: string | null;
  dateOfDeath?: string | null;
  lifeStatus?: string;
  hometown?: string | null;
};

/**
 * The person's life in order: birth, marriages, children, endings and death. Dates keep the
 * precision recorded (a year stays a year); undated moments come after the dated ones.
 */
export function timelineOf(
  person: BackendNode,
  profile: Profile | undefined,
  graph: Graph,
): TimelineEntry[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const name = (id: number) => byId.get(id)?.fullName ?? 'người trong cây';
  const entries: TimelineEntry[] = [];
  const birth = profile?.birthDate;
  entries.push({
    key: 'birth',
    when:
      describeDate(birth, profile?.dateOfBirth) ||
      (person.birthYear ? `Năm ${person.birthYear}` : 'Chưa rõ'),
    note: birth ? dateNote(birth) : person.birthYear ? 'Chỉ biết năm' : 'Chưa rõ thời điểm',
    title: 'Chào đời',
    detail: profile?.hometown ? `Quê quán: ${profile.hometown}` : undefined,
    sort: dateKey(birth) || (person.birthYear ? `${person.birthYear}` : '0000'),
  });
  for (const union of unionsOf(graph, person.id)) {
    const word = union.edge.type === 'PARTNER' ? 'Chung sống với' : 'Kết hôn với';
    entries.push({
      key: `union-${union.edge.id}`,
      when: describeBounds(union.edge.validFrom) || 'Chưa rõ',
      note: union.edge.validFrom ? 'Theo tư liệu' : 'Chưa rõ thời điểm',
      title: `${word} ${name(union.partnerId)}`,
      sort: union.edge.validFrom?.earliest ?? '',
    });
    if (union.edge.validUntil) {
      const state = union.edge.partnershipState;
      entries.push({
        key: `union-end-${union.edge.id}`,
        when: describeBounds(union.edge.validUntil),
        note: 'Theo tư liệu',
        title:
          state === 'DIVORCED'
            ? `Ly hôn với ${name(union.partnerId)}`
            : state === 'WIDOWED'
              ? `${name(union.partnerId)} qua đời`
              : `Kết thúc hôn phối với ${name(union.partnerId)}`,
        sort: union.edge.validUntil.earliest ?? '',
      });
    }
  }
  for (const child of childrenOf(graph, person.id)) {
    const node = byId.get(child.childId);
    if (!node) continue;
    const year = node.earliestBirth?.slice(0, 4) ?? (node.birthYear ? String(node.birthYear) : '');
    entries.push({
      key: `child-${child.childId}`,
      when: year ? `Năm ${year}` : 'Chưa rõ',
      note: year ? 'Chỉ biết năm' : 'Chưa rõ thời điểm',
      title: `${childWord(node.gender)} ${node.fullName} chào đời`,
      detail: child.note ? `Ghi nhận là ${child.note}` : undefined,
      sort: node.earliestBirth ?? (node.birthYear ? `${node.birthYear}` : ''),
    });
  }
  const dead = profile?.lifeStatus === 'DECEASED' || person.lifeStatus === 'DECEASED';
  const death = profile?.deathDate;
  if (dead || death) {
    const anniversary = describeAnniversary(profile?.deathAnniversary);
    entries.push({
      key: 'death',
      when: describeDate(death, profile?.dateOfDeath) || 'Chưa rõ',
      note: death ? dateNote(death) : 'Chưa rõ thời điểm',
      title: 'Qua đời',
      detail: anniversary ? `Ngày giỗ: ${anniversary}` : undefined,
      sort: dateKey(death) || '9999',
    });
  }
  // Dated moments in order; undated ones after them; death stays last when its date is unknown.
  return entries.sort((a, b) => {
    const left = a.sort || '9998';
    const right = b.sort || '9998';
    return left.localeCompare(right);
  });
}

export const privacyTexts: Record<string, { text: string; tone: 'gold' | 'green' | 'neutral' }> = {
  PENDING: { text: 'Chờ quản trị viên xử lý', tone: 'gold' },
  PROCESSING: { text: 'Đang xóa thông tin', tone: 'gold' },
  REQUIRES_MANUAL_REVIEW: { text: 'Cần xử lý thủ công', tone: 'neutral' },
  COMPLETED: { text: 'Đã xóa thông tin định danh', tone: 'green' },
};

export const signalTexts: Record<string, string> = {
  NORMALIZED_FULL_NAME_MATCH: 'Trùng họ tên',
  ALIAS_NAME_MATCH: 'Trùng tên gọi khác',
  BIRTH_DATE_MATCH: 'Trùng ngày sinh',
  BIRTH_YEAR_MATCH: 'Trùng năm sinh',
  DEATH_DATE_MATCH: 'Trùng ngày mất',
  SHARED_PARENT: 'Cùng cha hoặc mẹ',
  SHARED_PARTNER: 'Cùng vợ/chồng',
};
export const warningTexts: Record<string, string> = {
  MANUAL_REVIEW_REQUIRED: 'Cần người kiểm tra trực tiếp',
  BIRTH_DATE_CONFLICT: 'Ngày sinh khác nhau',
  DEATH_DATE_CONFLICT: 'Ngày mất khác nhau',
  GENDER_CONFLICT: 'Giới tính khác nhau',
  PARTIAL_BIRTH_DATE_ONLY: 'Chỉ khớp một phần ngày sinh',
  SHARED_FAMILY_IS_NOT_IDENTITY: 'Cùng gia đình chưa chắc là cùng một người',
  DIRECT_RELATIONSHIP_BETWEEN_PROFILES: 'Hai hồ sơ đang có quan hệ trực tiếp với nhau',
};
export const reviewTexts: Record<string, string> = {
  PENDING: 'Chưa kết luận',
  CONFIRMED: 'Đã xác nhận là cùng một người',
  REJECTED: 'Đã xác nhận là hai người khác nhau',
  MERGED: 'Đã gộp',
};
export const mergeWarningTexts: Record<string, string> = {
  MOST_RESTRICTIVE_VISIBILITY: 'Quyền xem sau khi gộp theo mức chặt chẽ hơn của hai hồ sơ.',
  SOURCE_ID_RETAINED_ARCHIVED: 'Hồ sơ bị gộp được lưu trữ, không xóa hẳn.',
  DUPLICATE_ASSERTIONS_RETAINED_DISPUTED:
    'Quan hệ bị trùng sau khi gộp được giữ lại ở trạng thái cần đối chiếu.',
  MANUAL_RECOVERY_ONLY: 'Không có nút hoàn tác; khôi phục phải làm thủ công.',
};
export const mergeFieldTexts: Record<string, string> = {
  fullName: 'Họ và tên',
  gender: 'Giới tính',
  birthDate: 'Ngày sinh',
  deathDate: 'Ngày mất',
  deathAnniversary: 'Ngày giỗ',
  lifeStatus: 'Tình trạng',
  biography: 'Tiểu sử',
  hometown: 'Quê quán',
  avatarUrl: 'Ảnh đại diện',
  generationLevel: 'Đời thứ',
};
export const referenceTexts: Record<string, string> = {
  aliases: 'tên gọi khác',
  evidence: 'nguồn tư liệu',
  relationships: 'quan hệ',
  siblingOrders: 'thứ bậc anh chị em',
  media: 'ảnh',
  events: 'sự kiện',
  duplicateSuggestions: 'gợi ý trùng',
};
