import { relationshipLabels, type GenealogyDate } from '@/features/backend-workspace/model';
import { nameTypeLabel, type NativeMember } from '@/features/backend-genealogy/model';
import { describeAnniversary, describeDate } from '@/features/backend-members/date-draft';
import {
  genderLabels,
  lifeStatusText,
  partnershipTexts,
  visibilityTexts,
} from '@/features/backend-members/labels';

export type FieldChange = {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
};

const memberLabels: Record<string, string> = {
  fullName: 'Họ và tên',
  gender: 'Giới tính',
  lifeStatus: 'Tình trạng',
  birthDate: 'Ngày sinh',
  deathDate: 'Ngày mất',
  deathAnniversary: 'Ngày giỗ',
  dateOfBirth: 'Ngày sinh',
  dateOfDeath: 'Ngày mất',
  hometown: 'Quê quán',
  biography: 'Tiểu sử',
  generationLevel: 'Đời thứ',
  names: 'Tên gọi khác',
  visibility: 'Quyền xem',
  avatarUrl: 'Ảnh đại diện',
  unknownName: 'Tên tạm',
};

const otherLabels: Record<string, string> = {
  relationshipType: 'Loại quan hệ',
  parentRole: 'Vai trò',
  parentageKind: 'Hình thức cha mẹ – con',
  otherParentId: 'Cha/mẹ còn lại',
  partnershipState: 'Tình trạng hôn phối',
  sourceNote: 'Ghi chú nguồn',
  historicalRecordReason: 'Lý do ghi nhận lịch sử',
  status: 'Trạng thái',
  archived: 'Lưu trữ',
  title: 'Tiêu đề',
  description: 'Mô tả',
};

const statusTexts: Record<string, string> = {
  PENDING: 'Đang chờ',
  OPEN: 'Đang mở',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  DRAFT: 'Cần bổ sung',
  CONFIRMED: 'Đã xác nhận',
  DISMISSED: 'Đã bỏ qua',
  ACCEPTED: 'Đã xác nhận',
  ACTIVE: 'Đang hiệu lực',
  REVOKED: 'Đã gỡ',
  PROPOSED: 'Chờ xác nhận',
  DISPUTED: 'Còn ý kiến khác nhau',
};

/** Readable name of a stored field, or null for internal bookkeeping fields. */
export function fieldLabel(key: string) {
  return memberLabels[key] ?? otherLabels[key] ?? null;
}

type Alias = { value: string; nameType: string };
const personId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** One field of a profile written for reading (“Năm 1950”, “Nam”, “Có ảnh”…). */
export function memberValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Chưa ghi';
  switch (key) {
    case 'gender':
      return genderLabels[String(value)] ?? 'Chưa rõ';
    case 'lifeStatus':
      return lifeStatusText(String(value));
    case 'birthDate':
    case 'deathDate':
      return describeDate(value as GenealogyDate) || 'Chưa ghi';
    case 'deathAnniversary':
      return describeAnniversary(value as GenealogyDate) || 'Chưa ghi';
    case 'dateOfBirth':
    case 'dateOfDeath':
      return String(value).split('-').reverse().join('/');
    case 'names':
      return (value as Alias[]).length
        ? (value as Alias[])
            .map((alias) => `${alias.value} (${nameTypeLabel(alias.nameType)})`)
            .join(', ')
        : 'Không có';
    case 'visibility':
      return visibilityTexts[value as keyof typeof visibilityTexts] ?? String(value);
    case 'avatarUrl':
      return value ? 'Có ảnh mới' : 'Không có ảnh';
    case 'unknownName':
      return value ? 'Đang dùng tên tạm' : 'Tên thật';
    case 'generationLevel':
      return `Đời thứ ${value}`;
    case 'relationshipType':
      return relationshipLabels[value as keyof typeof relationshipLabels] ?? 'Quan hệ khác';
    case 'parentRole':
      return value === 'MOTHER' ? 'Mẹ' : value === 'FATHER' ? 'Cha' : 'Cha hoặc mẹ';
    case 'parentageKind':
      return value === 'ADOPTIVE'
        ? 'Cha mẹ nuôi'
        : value === 'LEGAL'
          ? 'Theo pháp lý'
          : 'Ruột thịt';
    case 'otherParentId':
      return 'Người trong cây';
    case 'partnershipState':
      return partnershipTexts[String(value)] ?? 'Chưa rõ';
    case 'archived':
      return value ? 'Đang lưu trữ' : 'Đang hiển thị';
    case 'status':
      return statusTexts[String(value)] ?? 'Đã cập nhật';
    case 'biography': {
      const text = String(value);
      return text.length > 220 ? `${text.slice(0, 220)}…` : text;
    }
    default:
      return String(value);
  }
}

/**
 * Current record beside the proposed fields; only fields the proposal touches and that have a
 * readable name are listed. `current` undefined means it is still loading (or not needed).
 */
export function fieldChanges(
  current: object | undefined,
  payload: Record<string, unknown>,
  nameOf?: (id: number) => string,
): FieldChange[] {
  return Object.entries(payload)
    .filter(([key]) => key !== 'expectedVersion' && fieldLabel(key))
    .map(([key, after]) => {
      const before = current ? (current as Record<string, unknown>)[key] : undefined;
      const valueText = (value: unknown) =>
        key === 'otherParentId' && personId(value) && nameOf
          ? nameOf(value)
          : memberValue(key, value);
      const beforeText = current ? valueText(before) : 'Đang tải…';
      const afterText = valueText(after);
      return {
        key,
        label: fieldLabel(key)!,
        before: beforeText,
        after: afterText,
        changed: beforeText !== afterText,
      };
    });
}
/** Profile edits: the member profile beside the proposed fields. */
export function memberChanges(member: NativeMember | undefined, payload: Record<string, unknown>) {
  return fieldChanges(member, payload);
}

/** True when the record was edited after the proposal captured its revision. */
export function staleAgainst(
  current: { version?: number } | undefined,
  payload: Record<string, unknown> | null,
) {
  return Boolean(
    current &&
    payload &&
    typeof payload.expectedVersion === 'number' &&
    typeof current.version === 'number' &&
    current.version !== payload.expectedVersion,
  );
}

export function parsePayload(json?: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** “Lê Đình Hòa là cha của Lê Thị Ngọc” from a relationship payload and the tree names. */
export function relationSentence(
  payload: Record<string, unknown>,
  nameOf: (id: number) => string,
  genderOf: (id: number) => string | null | undefined,
) {
  const from = Number(payload.fromMemberId);
  const to = Number(payload.toMemberId);
  const type = String(payload.relationshipType ?? '');
  if (type === 'PARENT_CHILD') {
    const otherParent = payload.otherParentId;
    if (
      payload.parentageKind === 'BIOLOGICAL' &&
      personId(otherParent) &&
      otherParent !== from &&
      otherParent !== to
    )
      return `${nameOf(from)} và ${nameOf(otherParent)} là cha mẹ ruột của ${nameOf(to)}`;
    const role =
      payload.parentRole === 'MOTHER' ||
      (payload.parentRole !== 'FATHER' && genderOf(from) === 'FEMALE')
        ? 'mẹ'
        : 'cha';
    const kind =
      payload.parentageKind === 'ADOPTIVE'
        ? ' nuôi'
        : payload.parentageKind === 'LEGAL'
          ? ' (theo pháp lý)'
          : '';
    return `${nameOf(from)} là ${role}${kind} của ${nameOf(to)}`;
  }
  if (type === 'SPOUSE' || type === 'PARTNER') {
    const state = payload.partnershipState
      ? ` · ${partnershipTexts[String(payload.partnershipState)] ?? ''}`
      : '';
    return `${nameOf(from)} và ${nameOf(to)} là ${type === 'SPOUSE' ? 'vợ chồng' : 'bạn đời'}${state}`;
  }
  return `${nameOf(from)} có quan hệ với ${nameOf(to)}`;
}
