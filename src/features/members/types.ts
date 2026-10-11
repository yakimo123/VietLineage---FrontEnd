export interface Member {
  id: string;
  fullName: string;
  gender: 'male' | 'female' | 'other';
  birthDate: string;
  deathDate?: string;
  generation: number;
  hometown: string;
  occupation: string;
  biography: string;
  fatherId?: string;
  motherId?: string;
  spouseId?: string;
  isDemoAddition?: boolean;
  portraitDataUrl?: string;
  familyVisibility?: 'family' | 'private';
}

export type NewMember = Omit<Member, 'id' | 'isDemoAddition'>;

export interface MemberProposal {
  id: string;
  memberId: string;
  memberName: string;
  input: NewMember;
  before?: NewMember;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  submittedBy?: { id: string; fullName: string };
  reviewedAt?: string;
  reviewedBy?: { id: string; fullName: string };
  reviewNote?: string;
}
