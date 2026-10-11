/** Prefer immutable account IDs. Names are only a conservative guard for older fixtures. */
export function isOwnChangeProposal(
  proposal: { senderId?: string; sender: string },
  actor: { id?: string; fullName: string },
) {
  if (proposal.senderId) return proposal.senderId === actor.id;
  const normalize = (value: string) =>
    value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi-VN');
  return !!normalize(proposal.sender) && normalize(proposal.sender) === normalize(actor.fullName);
}

export const selfReviewMessage =
  'Không thể tự xử lý đề xuất của chính mình. Cần một quản trị viên khác đối chiếu và quyết định.';
