import { z } from 'zod';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { isMockMode } from '@/shared/config/env';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { initialFamilyRecords } from './data';
import {
  applyFamilyChange,
  canProposeFamilyChange,
  canReviewFamilyChange,
  canViewFamilyTree,
  familyChangeSchema,
  familyStateSchema,
  validateFamilySnapshot,
  type FamilyChange,
  type FamilyProposal,
  type FamilyState,
} from './model';

const key = 'extended-family-records.v1';
function requireAdapter() {
  if (!isMockMode)
    throw new Error(
      'Hồ sơ mở rộng chưa có hợp đồng API. Chế độ API không dùng dữ liệu minh họa thay thế.',
    );
}
function readState(): FamilyState {
  requireAdapter();
  return readDemo<FamilyState>(
    key,
    { records: initialFamilyRecords(), proposals: [] },
    (value): value is FamilyState => {
      const parsed = familyStateSchema.safeParse(value);
      if (!parsed.success) return false;
      try {
        parsed.data.records.forEach(validateFamilySnapshot);
        return (
          new Set(parsed.data.records.map((record) => record.treeId)).size ===
          parsed.data.records.length
        );
      } catch {
        return false;
      }
    },
  );
}
function persist(state: FamilyState) {
  if (!writeDemo(key, familyStateSchema.parse(state)))
    throw new Error(
      'Không thể lưu trên trình duyệt. Kiểm tra bộ nhớ rồi thử lại; chưa có dữ liệu nào được cập nhật.',
    );
}
function recordIn(state: FamilyState, treeId: string) {
  const record = state.records.find((item) => item.treeId === treeId);
  if (!record) throw new Error('Không tìm thấy cây trong phạm vi được cấp quyền.');
  return record;
}
function currentActor() {
  requireAdapter();
  const actor = getActiveLocalUser();
  if (!actor) throw new Error('Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.');
  return actor;
}

export const familyRecordsRepository = {
  read(treeId: string) {
    requireAdapter();
    const actor = getActiveLocalUser();
    if (!canViewFamilyTree(actor, treeId))
      throw new Error('Tài khoản chưa được cấp quyền xem cây này.');
    const state = readState();
    const review = canReviewFamilyChange(actor, treeId);
    return {
      snapshot: structuredClone(recordIn(state, treeId)),
      proposals: structuredClone(
        state.proposals.filter(
          (proposal) => proposal.treeId === treeId && (review || proposal.actor.id === actor?.id),
        ),
      ),
    };
  },
  submit(input: { treeId: string; baseVersion: number; change: FamilyChange; reason: string }) {
    const actor = currentActor();
    if (!canProposeFamilyChange(actor, input.treeId))
      throw new Error('Bạn chưa có quyền gửi đề xuất cho cây này.');
    const reason = z
      .string()
      .trim()
      .min(10, 'Lý do cần ít nhất 10 ký tự.')
      .max(1200)
      .parse(input.reason);
    const change = familyChangeSchema.parse(input.change);
    const state = readState();
    const snapshot = recordIn(state, input.treeId);
    if (snapshot.version !== input.baseVersion)
      throw new Error('Hồ sơ đã thay đổi. Tải lại dữ liệu và đối chiếu trước khi gửi.');
    applyFamilyChange(snapshot, change);
    const proposal: FamilyProposal = {
      id: crypto.randomUUID(),
      treeId: input.treeId,
      baseVersion: snapshot.version,
      change,
      reason,
      actor: { id: actor.id, name: actor.fullName },
      submittedAt: new Date().toISOString(),
      status: 'pending',
      before: structuredClone(snapshot),
    };
    persist({ ...state, proposals: [proposal, ...state.proposals] });
    return proposal;
  },
  review(input: { id: string; decision: 'approved' | 'rejected'; note: string }) {
    const actor = currentActor();
    const state = readState();
    const proposal = state.proposals.find((item) => item.id === input.id);
    if (!proposal || !canReviewFamilyChange(actor, proposal.treeId))
      throw new Error('Bạn không có quyền duyệt đề xuất trong cây này.');
    if (proposal.status !== 'pending') throw new Error('Đề xuất không còn ở trạng thái chờ duyệt.');
    if (proposal.actor.id === actor.id)
      throw new Error(
        'Không thể tự duyệt đề xuất của chính mình. Cần quản trị viên khác kiểm tra.',
      );
    const note = z
      .string()
      .trim()
      .min(5, 'Ghi nhận kết quả đối chiếu hoặc lý do từ chối (ít nhất 5 ký tự).')
      .max(1200)
      .parse(input.note);
    const snapshot = recordIn(state, proposal.treeId);
    const updated = {
      ...proposal,
      status: input.decision,
      reviewedAt: new Date().toISOString(),
      reviewer: { id: actor.id, name: actor.fullName },
      reviewNote: note,
    };
    if (input.decision === 'approved') {
      if (snapshot.version !== proposal.baseVersion)
        throw new Error(
          'Phiên bản đã thay đổi sau khi gửi đề xuất. Không ghi đè; từ chối và yêu cầu người gửi đối chiếu lại.',
        );
      const after = applyFamilyChange(snapshot, proposal.change);
      persist({
        records: state.records.map((record) =>
          record.treeId === proposal.treeId ? after : record,
        ),
        proposals: state.proposals.map((item) =>
          item.id === proposal.id ? { ...updated, after: structuredClone(after) } : item,
        ),
      });
    } else
      persist({
        ...state,
        proposals: state.proposals.map((item) => (item.id === proposal.id ? updated : item)),
      });
    return updated;
  },
};
