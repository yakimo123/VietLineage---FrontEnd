import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { isMockMode } from '@/shared/config/env';
import { useSession } from '@/features/auth/session';
import { canMutateAdministration } from './access';
import { administrationFixture, defaultPublicPage } from './data';
import { committeeRoleLabels, permissionGroups } from './types';
import { isOwnChangeProposal, selfReviewMessage } from './review-policy';
import type {
  AdministrationRepository,
  AdministrationState,
  CommitteeRole,
  Permission,
  PublicPageConfig,
} from './types';

const roleSchema = z.enum([
  'elder',
  'coordinator',
  'deputy',
  'secretary',
  'treasurer',
  'education',
  'ceremony',
]);
const permissionSchema = z.enum(
  permissionGroups.flatMap((group) => group.items.map((item) => item.key)) as [
    Permission,
    ...Permission[],
  ],
);
const assetSchema = z
  .string()
  .max(3_000_000)
  .refine(
    (value) =>
      value === '' ||
      /^\/assets\/[a-zA-Z0-9._-]+$/.test(value) ||
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value),
    'Chỉ dùng ảnh PNG, JPG, WebP hoặc tài nguyên nội bộ.',
  );
const colorSchema = z.string().regex(/^#[\da-fA-F]{6}$/, 'Màu phải có dạng #012d1d.');
const sectionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(100),
  visible: z.boolean(),
  content: z.string().max(2000),
});
export const publicPageSchema: z.ZodType<PublicPageConfig> = z
  .object({
    name: z.string().trim().min(3, 'Tên dòng họ cần ít nhất 3 ký tự.').max(100),
    slogan: z.string().trim().max(180),
    description: z.string().trim().min(20, 'Mô tả cần ít nhất 20 ký tự.').max(600),
    foundedYear: z
      .number()
      .int()
      .min(1)
      .max(new Date().getFullYear(), 'Năm khởi lập không thể ở tương lai.'),
    hometown: z.string().trim().min(2, 'Nhập quê quán dòng họ.').max(150),
    slug: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Định danh chỉ dùng chữ thường không dấu, số và dấu gạch ngang.',
      ),
    logo: assetSchema,
    cover: assetSchema,
    showBadge: z.boolean(),
    showHeroLogo: z.boolean(),
    focalPoint: z.enum(['left', 'center', 'right']),
    overlay: z.number().min(0).max(70),
    style: z.enum(['traditional', 'museum', 'elegant', 'minimal']),
    primaryColor: colorSchema,
    accentColor: colorSchema,
    backgroundColor: colorSchema,
    pattern: z.enum(['none', 'dragon', 'drum', 'cloud', 'lotus', 'paper']),
    patternOpacity: z.number().min(0).max(30),
    patternMode: z.enum(['repeat', 'cover']),
    fixedBackground: z.boolean(),
    ornament: z.enum(['light', 'medium', 'strong']),
    titleStyle: z.enum(['classic', 'modern']),
    radius: z.union([z.literal(0), z.literal(8), z.literal(14)]),
    sections: z.array(sectionSchema).length(11),
  })
  .refine(
    (value) => new Set(value.sections.map((section) => section.id)).size === value.sections.length,
    'Các phần nội dung không được trùng nhau.',
  );

const fieldSchema = z.object({ label: z.string(), before: z.string(), after: z.string() });
const stateSchema: z.ZodType<AdministrationState> = z.object({
  version: z.literal(1),
  committee: z.array(
    z.object({
      id: z.string(),
      memberId: z.string(),
      name: z.string(),
      role: roleSchema,
      generation: z.number().int().min(1),
      term: z.enum(['2025–2030', '2020–2025']),
      status: z.enum(['active', 'ended']),
      permissions: z.array(permissionSchema),
    }),
  ),
  proposals: z.array(
    z.object({
      id: z.string(),
      target: z.string(),
      memberId: z.string().optional(),
      sender: z.string(),
      senderId: z.string().optional(),
      type: z.enum(['profile', 'member', 'relationship', 'evidence']),
      impact: z.enum(['profile', 'tree', 'sensitive']),
      createdAt: z.string(),
      description: z.string(),
      fields: z.array(fieldSchema),
      evidence: z.string(),
      evidenceDescription: z.string(),
      status: z.enum(['pending', 'approved', 'rejected']),
      reviewer: z.string().optional(),
      reviewedAt: z.string().optional(),
      reason: z.string().optional(),
    }),
  ),
  activity: z.array(
    z.object({
      id: z.string(),
      createdAt: z.string(),
      actor: z.string(),
      title: z.string(),
      target: z.string(),
      category: z.enum(['members', 'relationship', 'approval', 'permissions', 'public', 'data']),
      result: z.enum(['success', 'pending', 'rejected']),
      importance: z.enum(['normal', 'important', 'security']),
      details: z.string(),
      fields: z.array(fieldSchema).optional(),
      proposalId: z.string().optional(),
    }),
  ),
  draft: publicPageSchema,
  published: publicPageSchema,
  draftSavedAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
});

export interface AdministrationStore {
  load(): unknown;
  save(value: AdministrationState): boolean;
}
const localStore: AdministrationStore = {
  load: () => readDemo<unknown>('administration', null),
  save: (value) => writeDemo('administration', value),
};

/** Local development adapter. Replace with a server adapter once the BE contract exists. */
export function createAdministrationRepository(
  store: AdministrationStore = localStore,
  useLocalData = isMockMode,
  actorName = 'Người quản trị',
  actorId?: string,
): AdministrationRepository {
  function readState(): AdministrationState {
    if (!useLocalData)
      throw new Error(
        'Chưa có hợp đồng API quản trị dòng họ. Cần tích hợp repository backend trước khi dùng chế độ API; dữ liệu mẫu không được tự động thay thế.',
      );
    const parsed = stateSchema.safeParse(store.load());
    return structuredClone(parsed.success ? parsed.data : administrationFixture);
  }
  function saveState(state: AdministrationState): AdministrationState {
    const next = stateSchema.parse(state);
    if (!store.save(next))
      throw new Error(
        'Không lưu được vào trình duyệt. Dữ liệu chưa được ghi nhận; thử giảm dung lượng ảnh hoặc kiểm tra bộ nhớ.',
      );
    return structuredClone(next);
  }
  function addActivity(
    state: AdministrationState,
    activity: Omit<AdministrationState['activity'][number], 'id' | 'createdAt' | 'actor'>,
  ) {
    state.activity.unshift({
      ...activity,
      id: `ACT-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
      actor: actorName,
    });
  }
  return {
    async read() {
      return readState();
    },
    async updatePerson(id, changes) {
      const input = z
        .object({ role: roleSchema, permissions: z.array(permissionSchema) })
        .parse(changes);
      const state = readState();
      const person = state.committee.find((item) => item.id === id);
      if (!person || person.status !== 'active')
        throw new Error('Không thể cập nhật nhân sự không còn trong nhiệm kỳ.');
      const before = person.role;
      const previousPermissionCount = person.permissions.length;
      person.role = input.role;
      person.permissions = [...new Set(input.permissions)];
      addActivity(state, {
        title: 'Cập nhật chức vụ và quyền được giao',
        target: person.name,
        category: 'permissions',
        result: 'success',
        importance: 'security',
        details: 'Đã lưu cấu hình quyền cục bộ. Quyền truy cập thật phải do backend kiểm tra.',
        fields: [
          {
            label: 'Chức vụ',
            before: committeeRoleLabels[before],
            after: committeeRoleLabels[person.role],
          },
          {
            label: 'Quyền trực tiếp',
            before: `${previousPermissionCount} quyền`,
            after: `${person.permissions.length} quyền`,
          },
        ],
      });
      return saveState(state);
    },
    async addPerson(input) {
      const parsed = z
        .object({
          memberId: z.string().min(1),
          name: z.string().trim().min(2).max(100),
          generation: z.number().int().min(1).max(20),
          role: roleSchema,
        })
        .parse(input);
      const state = readState();
      if (
        state.committee.some(
          (item) => item.memberId === parsed.memberId && item.status === 'active',
        )
      )
        throw new Error('Thành viên này đã có trong ban liên lạc đang hoạt động.');
      state.committee.push({
        ...parsed,
        id: `staff-${crypto.randomUUID()}`,
        term: '2025–2030',
        status: 'active',
        permissions: ['tree.read', 'members.read'],
      });
      addActivity(state, {
        title: 'Bổ sung nhân sự ban liên lạc',
        target: parsed.name,
        category: 'permissions',
        result: 'success',
        importance: 'important',
        details:
          'Bổ sung vào danh sách phát triển cục bộ, chưa phải quyết định bổ nhiệm có hiệu lực.',
      });
      return saveState(state);
    },
    async review(id, decision, reason, confirmed) {
      if (!confirmed) throw new Error('Cần xác nhận đã kiểm tra nội dung đề xuất.');
      const note = reason.trim();
      if (decision === 'rejected' && note.length < 10)
        throw new Error('Vui lòng nêu lý do từ chối ít nhất 10 ký tự.');
      if (note.length > 1000) throw new Error('Ghi chú không quá 1.000 ký tự.');
      const state = readState();
      const proposal = state.proposals.find((item) => item.id === id);
      if (!proposal) throw new Error('Không tìm thấy yêu cầu.');
      if (proposal.status !== 'pending')
        throw new Error('Yêu cầu đã được xử lý. Không thể ghi đè quyết định.');
      if (isOwnChangeProposal(proposal, { id: actorId, fullName: actorName }))
        throw new Error(selfReviewMessage);
      proposal.status = decision;
      proposal.reviewer = actorName;
      proposal.reviewedAt = new Date().toISOString();
      proposal.reason = note;
      addActivity(state, {
        title: decision === 'approved' ? 'Phê duyệt đề xuất (cục bộ)' : 'Từ chối đề xuất (cục bộ)',
        target: proposal.target,
        category: 'approval',
        result: decision === 'approved' ? 'success' : 'rejected',
        importance: proposal.impact === 'tree' ? 'important' : 'normal',
        details:
          note ||
          'Đã đối chiếu nội dung mẫu. Quyết định chưa cập nhật dữ liệu máy chủ hoặc cây gia phả.',
        fields: proposal.fields,
        proposalId: proposal.id,
      });
      return saveState(state);
    },
    async recordMemberReview(input) {
      const parsed = z
        .object({
          proposalId: z.string().min(1),
          target: z.string().min(1),
          decision: z.enum(['approved', 'rejected']),
          reason: z.string().max(1000),
          fields: z.array(fieldSchema),
        })
        .parse(input);
      const state = readState();
      addActivity(state, {
        title:
          parsed.decision === 'approved'
            ? 'Phê duyệt cập nhật hồ sơ cục bộ'
            : 'Từ chối cập nhật hồ sơ cục bộ',
        target: parsed.target,
        category: 'approval',
        result: parsed.decision === 'approved' ? 'success' : 'rejected',
        importance: 'important',
        details: parsed.reason || 'Đã xử lý đề xuất cập nhật hồ sơ trên trình duyệt hiện tại.',
        fields: parsed.fields,
        proposalId: parsed.proposalId,
      });
      return saveState(state);
    },
    async savePublicPage(config, publish) {
      const parsed = publicPageSchema.parse(config);
      const state = readState();
      state.draft = structuredClone(parsed);
      state.draftSavedAt = new Date().toISOString();
      if (publish) {
        state.published = structuredClone(parsed);
        state.publishedAt = state.draftSavedAt;
      }
      addActivity(state, {
        title: publish ? 'Áp dụng bản xem trước công khai' : 'Lưu bản nháp trang dòng họ',
        target: parsed.name,
        category: 'public',
        result: 'success',
        importance: 'normal',
        details: publish
          ? 'Cấu hình được áp dụng vào bản xem trước trên máy này; chưa xuất bản lên Internet.'
          : 'Bản nháp chỉ lưu trên trình duyệt hiện tại.',
      });
      return saveState(state);
    },
    async resetPublicDraft() {
      const state = readState();
      state.draft = structuredClone(defaultPublicPage);
      state.draftSavedAt = new Date().toISOString();
      addActivity(state, {
        title: 'Khôi phục cấu hình trang mặc định',
        target: state.draft.name,
        category: 'public',
        result: 'success',
        importance: 'normal',
        details: 'Chỉ khôi phục bản nháp. Bản xem trước đã áp dụng không bị thay đổi.',
      });
      return saveState(state);
    },
  };
}

export const administrationRepository = createAdministrationRepository();
export async function readPublicPage(): Promise<PublicPageConfig> {
  return (await administrationRepository.read()).published;
}
export const administrationQueryKey = ['administration', 'development'] as const;
export function useAdministration() {
  return useQuery({ queryKey: administrationQueryKey, queryFn: administrationRepository.read });
}
type MutationInput =
  | { action: 'person'; id: string; role: CommitteeRole; permissions: Permission[] }
  | {
      action: 'add-person';
      memberId: string;
      name: string;
      generation: number;
      role: CommitteeRole;
    }
  | {
      action: 'review';
      id: string;
      decision: 'approved' | 'rejected';
      reason: string;
      confirmed: boolean;
    }
  | {
      action: 'member-review-log';
      proposalId: string;
      target: string;
      decision: 'approved' | 'rejected';
      reason: string;
      fields: AdministrationState['activity'][number]['fields'];
    }
  | { action: 'public'; config: PublicPageConfig; publish: boolean }
  | { action: 'reset-public' };
export function useAdministrationMutation() {
  const { session } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MutationInput) => {
      if (!canMutateAdministration(session?.user, input.action))
        throw new Error('Bạn không có quyền thực hiện thao tác quản trị này.');
      const accountRepository = createAdministrationRepository(
        localStore,
        isMockMode,
        session!.user.fullName,
        session!.user.id,
      );
      switch (input.action) {
        case 'person':
          return accountRepository.updatePerson(input.id, input);
        case 'add-person':
          return accountRepository.addPerson(input);
        case 'review':
          return accountRepository.review(input.id, input.decision, input.reason, input.confirmed);
        case 'member-review-log':
          return accountRepository.recordMemberReview({
            ...input,
            fields: input.fields ?? [],
          });
        case 'public':
          return accountRepository.savePublicPage(input.config, input.publish);
        case 'reset-public':
          return accountRepository.resetPublicDraft();
      }
    },
    onSuccess: (state) => {
      queryClient.setQueryData(administrationQueryKey, state);
      void queryClient.invalidateQueries({ queryKey: [...administrationQueryKey, 'public'] });
    },
  });
}
