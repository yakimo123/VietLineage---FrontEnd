import type { CommitteeTerm } from './committee-repository';

export type CommitteeAppointment = CommitteeTerm['appointments'][number];
export type CommitteePosition = CommitteeAppointment['position'];

export const committeePositionNames: Record<CommitteePosition, string> = {
  CLAN_HEAD: 'Trưởng ban',
  DEPUTY_HEAD: 'Phó ban',
  SECRETARY: 'Thư ký',
  TREASURER: 'Thủ quỹ',
  MEMBER: 'Thành viên ban',
  OTHER: 'Chức vụ khác',
};

export const committeePositionOrder: Record<CommitteePosition, number> = {
  CLAN_HEAD: 0,
  DEPUTY_HEAD: 1,
  SECRETARY: 2,
  TREASURER: 3,
  MEMBER: 4,
  OTHER: 5,
};

export const committeeStatusNames = {
  DRAFT: 'Bản nháp',
  CURRENT: 'Đương nhiệm',
  PAST: 'Đã kết thúc',
} as const;

export const committeeStatusTone = {
  DRAFT: 'gold',
  CURRENT: 'green',
  PAST: 'neutral',
} as const;

export const committeeStatusOrder = { CURRENT: 0, DRAFT: 1, PAST: 2 } as const;

export function committeeToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** “2030-12-31” as “31/12/2030”, without shifting the day across time zones. */
export function formatCommitteeDay(value: string) {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

export function committeeAppointmentTitle(appointment: CommitteeAppointment) {
  return appointment.customPositionTitle?.trim() || committeePositionNames[appointment.position];
}
