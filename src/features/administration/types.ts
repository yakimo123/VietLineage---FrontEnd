export const committeeRoleLabels = {
  elder: 'Trưởng tộc',
  coordinator: 'Trưởng ban liên lạc',
  deputy: 'Phó ban',
  secretary: 'Thư ký',
  treasurer: 'Thủ quỹ',
  education: 'Ban khuyến học',
  ceremony: 'Ban nghi lễ',
} as const;
export type CommitteeRole = keyof typeof committeeRoleLabels;

export const permissionGroups = [
  {
    title: 'Cây gia phả',
    items: [
      { key: 'tree.read', label: 'Xem dữ liệu gia phả' },
      { key: 'tree.propose', label: 'Đề xuất chỉnh sửa' },
    ],
  },
  {
    title: 'Thành viên',
    items: [
      { key: 'members.read', label: 'Xem hồ sơ thành viên' },
      { key: 'members.edit', label: 'Cập nhật thông tin cơ bản' },
    ],
  },
  { title: 'Sự kiện dòng họ', items: [{ key: 'events.edit', label: 'Tạo và chỉnh sửa sự kiện' }] },
  {
    title: 'Trang dòng họ công khai',
    items: [
      { key: 'content.edit', label: 'Soạn nội dung' },
      { key: 'content.propose', label: 'Gửi yêu cầu công bố' },
    ],
  },
  {
    title: 'Thư viện di sản',
    items: [
      { key: 'heritage.upload', label: 'Tải tài liệu lên' },
      { key: 'heritage.edit', label: 'Chỉnh sửa mô tả' },
    ],
  },
] as const;
export type Permission = (typeof permissionGroups)[number]['items'][number]['key'];

export interface CommitteePerson {
  id: string;
  memberId: string;
  name: string;
  role: CommitteeRole;
  generation: number;
  term: '2025–2030' | '2020–2025';
  status: 'active' | 'ended';
  permissions: Permission[];
}
export const proposalTypeLabels = {
  profile: 'Cập nhật hồ sơ',
  member: 'Thêm thành viên',
  relationship: 'Cập nhật quan hệ gia đình',
  evidence: 'Bổ sung nguồn minh chứng',
} as const;
export type ProposalType = keyof typeof proposalTypeLabels;
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export interface ReviewField {
  label: string;
  before: string;
  after: string;
}
export interface ChangeProposal {
  id: string;
  target: string;
  memberId?: string;
  sender: string;
  senderId?: string;
  type: ProposalType;
  impact: 'profile' | 'tree' | 'sensitive';
  createdAt: string;
  description: string;
  fields: ReviewField[];
  evidence: string;
  evidenceDescription: string;
  status: ReviewStatus;
  reviewer?: string;
  reviewedAt?: string;
  reason?: string;
}
export const activityCategoryLabels = {
  members: 'Hồ sơ thành viên',
  relationship: 'Quan hệ gia đình',
  approval: 'Phê duyệt thay đổi',
  permissions: 'Ban liên lạc & phân quyền',
  public: 'Trang dòng họ công khai',
  data: 'Dữ liệu gia phả',
} as const;
export type ActivityCategory = keyof typeof activityCategoryLabels;
export interface AdministrationActivity {
  id: string;
  createdAt: string;
  actor: string;
  title: string;
  target: string;
  category: ActivityCategory;
  result: 'success' | 'pending' | 'rejected';
  importance: 'normal' | 'important' | 'security';
  details: string;
  fields?: ReviewField[];
  proposalId?: string;
}
export type PublicStyle = 'traditional' | 'museum' | 'elegant' | 'minimal';
export interface PublicSection {
  id: string;
  label: string;
  visible: boolean;
  content: string;
}
export interface PublicPageConfig {
  name: string;
  slogan: string;
  description: string;
  foundedYear: number;
  hometown: string;
  slug: string;
  logo: string;
  cover: string;
  showBadge: boolean;
  showHeroLogo: boolean;
  focalPoint: 'left' | 'center' | 'right';
  overlay: number;
  style: PublicStyle;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  pattern: 'none' | 'dragon' | 'drum' | 'cloud' | 'lotus' | 'paper';
  patternOpacity: number;
  patternMode: 'repeat' | 'cover';
  fixedBackground: boolean;
  ornament: 'light' | 'medium' | 'strong';
  titleStyle: 'classic' | 'modern';
  radius: 0 | 8 | 14;
  sections: PublicSection[];
}
export interface AdministrationState {
  version: 1;
  committee: CommitteePerson[];
  proposals: ChangeProposal[];
  activity: AdministrationActivity[];
  draft: PublicPageConfig;
  published: PublicPageConfig;
  draftSavedAt: string | null;
  publishedAt: string | null;
}
export interface AdministrationRepository {
  read(): Promise<AdministrationState>;
  updatePerson(
    id: string,
    changes: { role: CommitteeRole; permissions: Permission[] },
  ): Promise<AdministrationState>;
  addPerson(input: {
    memberId: string;
    name: string;
    generation: number;
    role: CommitteeRole;
  }): Promise<AdministrationState>;
  review(
    id: string,
    decision: 'approved' | 'rejected',
    reason: string,
    confirmed: boolean,
  ): Promise<AdministrationState>;
  recordMemberReview(input: {
    proposalId: string;
    target: string;
    decision: 'approved' | 'rejected';
    reason: string;
    fields: ReviewField[];
  }): Promise<AdministrationState>;
  savePublicPage(config: PublicPageConfig, publish: boolean): Promise<AdministrationState>;
  resetPublicDraft(): Promise<AdministrationState>;
}
