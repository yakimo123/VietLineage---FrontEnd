import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
import { BackendWorkspacePage } from './BackendWorkspacePage';

const context = vi.hoisted(() => ({
  query: {} as {
    data?: unknown;
    isPending: boolean;
    isSuccess: boolean;
    isError: boolean;
    isFetching: boolean;
    error?: Error;
    refetch: () => Promise<void>;
  },
  queryOptions: {} as { queryKey?: unknown[]; enabled?: boolean },
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: (options: typeof context.queryOptions) => {
    context.queryOptions = options;
    return context.query;
  },
}));
vi.mock('@/shared/lib/use-unsaved-changes', () => ({
  useConfirmNavigation: () => (action: () => void) => action(),
}));
vi.mock('@/features/auth/session', () => ({
  useSession: () => ({
    session: {
      name: 'Tài khoản máy chủ',
      mode: 'api',
      user: { id: '42', source: 'backend', role: 'member' },
    },
    signOut: vi.fn(),
  }),
}));
function render() {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(BackendWorkspacePage)),
  );
}
beforeEach(() => {
  context.query = {
    isPending: false,
    isSuccess: true,
    isError: false,
    isFetching: false,
    refetch: vi.fn(async () => {}),
    data: { content: [{ id: 1, name: 'Dòng họ từ máy chủ', code: 'NGUYEN' }], last: true },
  };
});
describe('native backend workspace entry', () => {
  it('clearly distinguishes catalogue metadata from membership and server authority', () => {
    const html = render();
    expect(html).toContain('Danh mục máy chủ không phải danh sách dòng họ bạn đã tham gia');
    expect(html).toContain('Dòng họ từ máy chủ');
    expect(html).toContain('Không suy quyền từ tên vai trò');
    expect(html).toContain('Không dùng dữ liệu mô phỏng thay thế');
    expect(html).not.toContain('Nguyễn Văn Minh');
    expect(context.queryOptions.queryKey).toEqual(['backend-workspace', '42', 'clans', 0]);
  });
  it('uses the existing Brand link once, with no nested anchor', () => {
    const html = render();
    expect(html.match(/aria-label="VietLineage — Trang chủ"/g)).toHaveLength(1);
    expect(html).not.toMatch(/<a[^>]*>\s*<a/);
  });
  it('shows catalogue loading, not a fictional empty success', () => {
    context.query = { ...context.query, data: undefined, isPending: true, isSuccess: false };
    const html = render();
    expect(html).toContain('Đang tải danh mục…');
    expect(html).not.toContain('Chưa có dòng họ trong danh mục');
  });
  it('hides cached catalogue content on permission revalidation failure', () => {
    context.query = {
      ...context.query,
      isError: true,
      isSuccess: false,
      error: new ApiError('Denied', 403),
    };
    const html = render();
    expect(html).toContain('Không thể mở nội dung này');
    expect(html).not.toContain('Dòng họ từ máy chủ');
    expect(html).not.toContain('role="clan-admin"');
  });
  it('offers ordinary login after session expiry rather than a role bypass', () => {
    context.query = {
      ...context.query,
      data: undefined,
      isError: true,
      isSuccess: false,
      error: new ApiError('Expired', 401),
    };
    const html = render();
    expect(html).toContain('/login?returnTo=%2Fworkspace');
    expect(html).not.toContain('Đổi vai trò');
  });
});
