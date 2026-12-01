import { z } from 'zod';
import { ApiError, apiDataRequest } from '@/shared/api/client';
import { requestPageSchema, usageSchema } from '@/features/backend-restoration/model';
import { websiteThemeSchema } from '@/features/backend-website/model';
import { pageSchema } from '@/features/backend-workspace/model';
import {
  themeCreateInput,
  themeUpdateInput,
  type ThemeCreate,
  type ThemeUpdate,
} from './website-theme-input';
import {
  adminClanDetailSchema,
  adminUserSchema,
  changeReasons,
  clanSubscriptionSchema,
  pages,
  planSchema,
  previewSchema,
  settingsSchema,
  statsSchema,
  statusReasons,
  userStatuses,
  type ChangeReason,
  type PlanTerms,
  type SettingsTerms,
  type StatusReason,
  type UserStatus,
} from './model';

export const PLATFORM_PAGE = 20;
const id = (value: number) =>
  String(z.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(value));
const pageIndex = (value: number) => String(z.number().int().min(0).max(4999).parse(value));
const code = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,79}$/, 'Mã lọc không hợp lệ.');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.');

function query(page: number, filters: Record<string, string | undefined>) {
  const params = new URLSearchParams({ page: pageIndex(page), size: String(PLATFORM_PAGE) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return params;
}
const text = (value?: string) => value?.trim().slice(0, 255) || undefined;

const quota = z.number().int().min(0).max(1_000_000);
const reasonCode = z.enum(changeReasons.map((item) => item.code) as [ChangeReason]);
const note = (value?: string) => value?.trim().slice(0, 500) || undefined;
type Change = { reasonCode: ChangeReason; note?: string; sourceRevisionId?: number };

/** The settings body the server accepts: every term, the version on screen and why. */
function settingsBody(version: number, terms: SettingsTerms, change: Change, acknowledge = false) {
  return {
    version: z.number().int().nonnegative().parse(version),
    freeMaxTrees: quota.parse(terms.freeMaxTrees),
    freeMaxMembers: quota.parse(terms.freeMaxMembers),
    newOrdersEnabled: z.boolean().parse(terms.newOrdersEnabled),
    renewalsEnabled: z.boolean().parse(terms.renewalsEnabled),
    checkoutTtlMinutes: z.number().int().min(5).max(15).parse(terms.checkoutTtlMinutes),
    retroRequestsEnabled: z.boolean().parse(terms.retroRequestsEnabled),
    ...(acknowledge ? { acknowledgeReduction: true } : {}),
    reasonCode: reasonCode.parse(change.reasonCode),
    ...(note(change.note) ? { note: note(change.note) } : {}),
    ...(change.sourceRevisionId ? { sourceRevisionId: change.sourceRevisionId } : {}),
  };
}

/** A plan's terms as the server checks them: whole VND, sale only from 5 000 ₫. */
export function planTermsProblem(terms: PlanTerms) {
  if (!terms.name.trim()) return 'Nhập tên gói.';
  if (terms.name.trim().length > 255) return 'Tên gói tối đa 255 ký tự.';
  if ((terms.description ?? '').length > 4000) return 'Mô tả tối đa 4 000 ký tự.';
  const price = terms.price ?? 0;
  if (!Number.isInteger(price) || price <= 0 || price > 9_999_999_999)
    return 'Giá là số tiền nguyên, lớn hơn 0 đồng.';
  if (terms.saleEnabled && price < 5000) return 'Gói đang bán cần giá từ 5 000 ₫.';
  if (!Number.isInteger(terms.durationDays) || terms.durationDays < 1 || terms.durationDays > 3650)
    return 'Thời hạn từ 1 đến 3 650 ngày.';
  for (const value of [terms.maxTrees, terms.maxMembers, terms.maxRetroRestorations])
    if (!Number.isInteger(value) || value < 0 || value > 1_000_000)
      return 'Hạn mức là số nguyên từ 0 đến 1 000 000.';
  return null;
}
function planBody(terms: PlanTerms) {
  const problem = planTermsProblem(terms);
  if (problem) throw new Error(problem);
  return {
    name: terms.name.trim(),
    description: terms.description?.trim() || null,
    price: terms.price,
    currency: 'VND',
    durationDays: terms.durationDays,
    maxTrees: terms.maxTrees,
    maxMembers: terms.maxMembers,
    maxRetroRestorations: terms.maxRetroRestorations,
    saleEnabled: terms.saleEnabled,
  };
}
const planCode = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]{1,99}$/, 'Mã gói gồm chữ in hoa, số và dấu gạch dưới, bắt đầu bằng chữ.')
  .refine((code) => code !== 'FREE', 'Mã FREE dành cho gói miễn phí.');
const post = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });
const websiteThemePage = pageSchema(websiteThemeSchema);

export const platformRepository = {
  websiteThemes(page: number, signal?: AbortSignal) {
    return apiDataRequest(`/admin/website-themes?${query(page, {})}`, websiteThemePage, { signal });
  },
  async websiteTheme(themeId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/admin/website-themes/${id(themeId)}`,
      websiteThemeSchema,
      { signal },
    );
    if (result.id !== themeId) throw new Error('Phản hồi không đúng giao diện vừa chọn.');
    return result;
  },
  async createWebsiteTheme(values: ThemeCreate) {
    const body = themeCreateInput.parse(values);
    const result = await apiDataRequest('/admin/website-themes', websiteThemeSchema, post(body));
    if (result.code !== body.code) throw new Error('Phản hồi không đúng giao diện vừa tạo.');
    return result;
  },
  async updateWebsiteTheme(themeId: number, values: ThemeUpdate) {
    const result = await apiDataRequest(
      `/admin/website-themes/${id(themeId)}`,
      websiteThemeSchema,
      post(themeUpdateInput.parse(values), 'PATCH'),
    );
    if (result.id !== themeId) throw new Error('Phản hồi không đúng giao diện vừa sửa.');
    return result;
  },
  /** The caller's id when the server treats this account as a platform administrator. */
  async me(signal?: AbortSignal) {
    try {
      return await apiDataRequest('/admin/me', z.number().int().positive(), { signal });
    } catch (error) {
      // 403 for every other account; 404 on a server without the console.
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return null;
      throw error;
    }
  },
  stats(signal?: AbortSignal) {
    return apiDataRequest('/admin/stats/overview', statsSchema, { signal });
  },
  users(
    page: number,
    filters: { status?: UserStatus; role?: string; email?: string },
    signal?: AbortSignal,
  ) {
    const params = query(page, {
      status: filters.status && z.enum(userStatuses).parse(filters.status),
      role: filters.role && z.enum(['USER', 'PLATFORM_ADMIN']).parse(filters.role),
      email: text(filters.email),
    });
    return apiDataRequest(`/admin/users?${params}`, pages.users, { signal });
  },
  async user(userId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(`/admin/users/${id(userId)}`, adminUserSchema, { signal });
    if (result.id !== userId) throw new Error('Phản hồi không đúng tài khoản vừa chọn.');
    return result;
  },
  async changeStatus(userId: number, status: UserStatus, reason: StatusReason) {
    const body = {
      status: z.enum(userStatuses).parse(status),
      reasonCode: z.enum(statusReasons.map((item) => item.code) as [StatusReason]).parse(reason),
    };
    const result = await apiDataRequest(`/admin/users/${id(userId)}/status`, adminUserSchema, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    if (result.id !== userId) throw new Error('Phản hồi không đúng tài khoản vừa đổi.');
    return result;
  },
  clans(page: number, name: string | undefined, signal?: AbortSignal) {
    return apiDataRequest(`/admin/clans?${query(page, { name: text(name) })}`, pages.clans, {
      signal,
    });
  },
  async clan(clanId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(`/admin/clans/${id(clanId)}`, adminClanDetailSchema, {
      signal,
    });
    if (result.id !== clanId) throw new Error('Phản hồi không đúng dòng họ vừa chọn.');
    return result;
  },
  audit(
    page: number,
    filters: { action?: string; entityType?: string; from?: string; to?: string },
    signal?: AbortSignal,
  ) {
    const params = query(page, {
      action: filters.action ? code.parse(filters.action.trim()) : undefined,
      entityType: filters.entityType ? code.parse(filters.entityType.trim()) : undefined,
      // The server reads Vietnam wall-clock times; a day filter covers the whole day.
      from: filters.from ? `${day.parse(filters.from)}T00:00:00` : undefined,
      to: filters.to ? `${day.parse(filters.to)}T23:59:59` : undefined,
    });
    return apiDataRequest(`/admin/audit-logs?${params}`, pages.audit, { signal });
  },
  settings(signal?: AbortSignal) {
    return apiDataRequest('/admin/subscription-settings', settingsSchema, { signal });
  },
  /** What saving these terms would touch (dòng họ vượt hạn mức mới, cần xác nhận khi giảm). */
  previewSettings(version: number, terms: SettingsTerms, change: Change) {
    return apiDataRequest(
      '/admin/subscription-settings/preview',
      previewSchema,
      post(settingsBody(version, terms, change)),
    );
  },
  updateSettings(version: number, terms: SettingsTerms, change: Change, acknowledge: boolean) {
    return apiDataRequest(
      '/admin/subscription-settings',
      settingsSchema,
      post(settingsBody(version, terms, change, acknowledge), 'PATCH'),
    );
  },
  settingsRevisions(page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/admin/subscription-settings/revisions?${query(page, {})}`,
      pages.settingsRevisions,
      { signal },
    );
  },
  async createPlan(code: string, terms: PlanTerms, change: Change) {
    return apiDataRequest(
      '/admin/subscription-plans',
      planSchema,
      post({
        code: planCode.parse(code.trim()),
        ...planBody(terms),
        reasonCode: reasonCode.parse(change.reasonCode),
        ...(note(change.note) ? { note: note(change.note) } : {}),
      }),
    );
  },
  async updatePlan(plan: { id: number; version: number }, terms: PlanTerms, change: Change) {
    const result = await apiDataRequest(
      `/admin/subscription-plans/${id(plan.id)}`,
      planSchema,
      post(
        {
          version: plan.version,
          ...planBody(terms),
          reasonCode: reasonCode.parse(change.reasonCode),
          ...(note(change.note) ? { note: note(change.note) } : {}),
          ...(change.sourceRevisionId ? { sourceRevisionId: change.sourceRevisionId } : {}),
        },
        'PATCH',
      ),
    );
    if (result.id !== plan.id) throw new Error('Phản hồi không đúng gói vừa sửa.');
    return result;
  },
  previewPlan(plan: { id: number; version: number }, terms: PlanTerms, change: Change) {
    return apiDataRequest(
      `/admin/subscription-plans/${id(plan.id)}/preview`,
      previewSchema,
      post({
        version: plan.version,
        ...planBody(terms),
        reasonCode: reasonCode.parse(change.reasonCode),
      }),
    );
  },
  planRevisions(planId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/admin/subscription-plans/${id(planId)}/revisions?${query(page, {})}`,
      pages.planRevisions,
      { signal },
    );
  },
  async clanSubscription(clanId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/admin/clans/${id(clanId)}/subscription`,
      clanSubscriptionSchema,
      { signal },
    );
    if (result.clanId !== clanId) throw new Error('Phản hồi không đúng dòng họ vừa chọn.');
    return result;
  },
  clanRetroUsage(clanId: number, signal?: AbortSignal) {
    return apiDataRequest(`/admin/clans/${id(clanId)}/retro-usage`, usageSchema, { signal });
  },
  /** Yêu cầu phục hồi ảnh của mọi dòng họ: chỉ thông tin trạng thái, không có ảnh. */
  restorationRequests(page: number, filters: { status?: string }, signal?: AbortSignal) {
    const params = query(page, { status: filters.status ? code.parse(filters.status) : undefined });
    return apiDataRequest(`/admin/restoration-requests?${params}`, requestPageSchema, { signal });
  },
  plans(page: number, signal?: AbortSignal) {
    return apiDataRequest(`/admin/subscription-plans?${query(page, {})}`, pages.plans, { signal });
  },
  orders(page: number, state: string | undefined, signal?: AbortSignal) {
    const params = query(page, { state: state ? code.parse(state) : undefined });
    return apiDataRequest(`/admin/subscription-orders?${params}`, pages.orders, { signal });
  },
  payments(page: number, result: string | undefined, signal?: AbortSignal) {
    const params = query(page, { result: result ? code.parse(result) : undefined });
    return apiDataRequest(`/admin/subscription-payment-events?${params}`, pages.payments, {
      signal,
    });
  },
};
