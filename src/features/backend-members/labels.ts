export const genderLabels: Record<string, string> = {
  MALE: 'Nam',
  FEMALE: 'Nữ',
  OTHER: 'Khác',
  UNKNOWN: 'Chưa rõ',
};

const lifeTexts: Record<string, string> = {
  ALIVE: 'Đang sống',
  DECEASED: 'Đã mất',
  MISSING: 'Mất tích',
  UNKNOWN: 'Chưa rõ',
};
export function lifeStatusText(status?: string | null) {
  return (status ? lifeTexts[status] : undefined) ?? 'Chưa rõ';
}
export function lifeTone(status?: string | null): 'green' | 'gold' | 'neutral' {
  return status === 'ALIVE' ? 'green' : status === 'MISSING' ? 'gold' : 'neutral';
}

export const visibilityTexts = {
  MEMBERS_ONLY: 'Thành viên dòng họ được xem',
  RESTRICTED: 'Chỉ quản trị viên xem',
} as const;

export const parentKindTexts: Record<string, string> = {
  BIOLOGICAL: 'ruột',
  ADOPTIVE: 'nuôi',
  LEGAL: 'theo pháp lý',
};

export const partnershipTexts: Record<string, string> = {
  ACTIVE: 'Đang chung sống',
  DIVORCED: 'Đã ly hôn',
  SEPARATED: 'Đã ly thân',
  WIDOWED: 'Góa',
  ANNULLED: 'Hủy hôn',
  ENDED: 'Đã kết thúc',
  UNKNOWN: 'Chưa rõ',
};

/** “Vợ” / “Chồng” / “Vợ/chồng” from the partner's recorded gender. */
export function partnerWord(gender: string | null | undefined, type: string) {
  if (type === 'PARTNER') return 'Bạn đời';
  return gender === 'FEMALE' ? 'Vợ' : gender === 'MALE' ? 'Chồng' : 'Vợ/chồng';
}
export function childWord(gender: string | null | undefined) {
  return gender === 'FEMALE' ? 'Con gái' : gender === 'MALE' ? 'Con trai' : 'Con';
}
