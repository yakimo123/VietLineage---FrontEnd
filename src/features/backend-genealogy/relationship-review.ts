import { z } from 'zod';
import { serverId, serverVersion } from './model';
import type { NativeRelationship, RelationshipInput } from './model';

export const reviewLabels: Record<string, string> = {
  PROHIBITED_DIRECT_BLOOD: 'Hai người có quan hệ huyết thống trực hệ.',
  PROHIBITED_THREE_GENERATIONS: 'Hai người có họ trong phạm vi ba đời.',
  PROHIBITED_ADOPTIVE_PARENT: 'Hai người có quan hệ cha/mẹ nuôi – con nuôi.',
  PROHIBITED_IN_LAW: 'Hai người có quan hệ thông gia thuộc diện cấm hôn phối.',
  PROHIBITED_STEP_PARENT: 'Hai người có quan hệ cha dượng/mẹ kế – con riêng thuộc diện cấm.',
  REVIEW_REQUIRED_ASSERTION: 'Có lời khai quan hệ họ hàng cần đối chiếu thêm.',
  REVIEW_REQUIRED_PARENTAGE: 'Cần đối chiếu dữ kiện cha mẹ và nuôi dưỡng.',
  REVIEW_REQUIRED_AFFINITY: 'Cần đối chiếu quan hệ thông gia hoặc cha dượng, mẹ kế.',
  CONSANGUINITY_CHECK_INCOMPLETE: 'Chưa kiểm tra hết dữ liệu quan hệ; cần xem xét thêm.',
  PARTNERSHIP_PERIODS_MAY_OVERLAP:
    'Thời gian của các hôn phối có thể chồng lấn; cần đối chiếu nguồn.',
  UNUSUAL_BIOLOGICAL_PARENT_AGE_REVIEW_SOURCE: 'Tuổi cha/mẹ khi sinh con cần được đối chiếu lại.',
};
export function relationshipReviewText(code: string): string {
  if (code.startsWith('PARTNERSHIP_REVIEW:')) {
    const status = code.split(':').at(-1) ?? '';
    return `Hôn phối cần xem xét: ${reviewLabels[status] ?? 'cần đối chiếu nguồn.'}`;
  }
  return reviewLabels[code] ?? 'Quan hệ có lưu ý cần đối chiếu thêm.';
}
export const consanguinitySchema = z.object({
  treeId: serverId,
  graphVersion: serverVersion,
  fromMemberId: serverId,
  toMemberId: serverId,
  status: z.enum([
    'PROHIBITED_DIRECT_BLOOD',
    'PROHIBITED_THREE_GENERATIONS',
    'PROHIBITED_ADOPTIVE_PARENT',
    'PROHIBITED_IN_LAW',
    'PROHIBITED_STEP_PARENT',
    'REVIEW_REQUIRED_ASSERTION',
    'REVIEW_REQUIRED_PARENTAGE',
    'REVIEW_REQUIRED_AFFINITY',
    'UNDETERMINED',
  ]),
  commonAncestorId: serverId.nullish(),
  fromPath: z.array(serverId).max(10000),
  toPath: z.array(serverId).max(10000),
  limitReached: z.boolean(),
});
export type HistoryChoice = { enabled: boolean; reason: string; confirmed: boolean };
export const emptyHistory = (): HistoryChoice => ({ enabled: false, reason: '', confirmed: false });
export function historyFields(
  choice: HistoryChoice,
  next: RelationshipInput,
  existing?: RelationshipInput,
  owner = true,
): { historicalRecordReason?: string | null } {
  if (!owner) return {};
  if (!choice.enabled)
    return existing?.historicalRecordReason ? { historicalRecordReason: null } : {};
  if (!['SPOUSE', 'PARTNER'].includes(next.relationshipType)) return {};
  const reason = choice.reason.trim();
  if (!reason || reason.length > 2000)
    throw new Error('Hãy ghi lý do xác nhận lịch sử, tối đa 2.000 ký tự.');
  const fields = [
    'fromMemberId',
    'toMemberId',
    'relationshipType',
    'episode',
    'status',
    'sourceNote',
  ] as const;
  const reattest =
    !existing?.historicalRecordReason ||
    reason !== existing.historicalRecordReason ||
    fields.some((key) => next[key] !== existing[key]) ||
    (next.partnershipState === 'ACTIVE' && existing.partnershipState !== 'ACTIVE');
  if (reattest && !choice.confirmed)
    throw new Error('Chủ dòng họ cần xác nhận đây là sự kiện đã xảy ra và đã đối chiếu nguồn.');
  return reattest ? { historicalRecordReason: reason } : {};
}
export function relationshipSavedSummary(result: NativeRelationship): string {
  const notes = (result.warnings ?? []).map(relationshipReviewText);
  const affected = result.affectedPartnerships?.length ?? 0;
  if (affected) notes.push(`Có ${affected} hôn phối liên quan cần xem xét trong hồ sơ gia đình.`);
  if (result.affectedPartnershipsTruncated)
    notes.push('Danh sách cần xem xét chưa đầy đủ; hãy rà tiếp quan hệ của cây.');
  return notes.join(' ');
}
