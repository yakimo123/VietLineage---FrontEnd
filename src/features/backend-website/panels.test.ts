import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
const state = vi.hoisted(() => ({ denied: false, pending: false, queryKeys: [] as unknown[][] }));
vi.mock('@/shared/lib/use-unsaved-changes', () => ({
  useUnsavedChanges: () => ({ markClean: vi.fn(), confirmDiscard: vi.fn() }),
  useConfirmNavigation: () => (action: () => void) => action(),
}));
vi.mock('@/features/auth/session', () => ({
  useSession: () => ({ session: null, signOut: vi.fn(), refreshSession: vi.fn() }),
}));
vi.mock('@tanstack/react-query', () => ({
  useMutation: () => ({ isPending: false, isSuccess: false, isError: false, mutate: vi.fn() }),
  useQuery: (options: { queryKey: unknown[] }) => {
    state.queryKeys.push(options.queryKey);
    const key = options.queryKey;
    let data: unknown;
    if (key[0] === 'backend-account')
      data = {
        id: 42,
        fullName: 'Tài khoản từ máy chủ',
        email: 'test@example.test',
        phoneVerified: false,
        emailVerified: true,
      };
    else if (key[0] === 'backend-clan' && key[3] === 'detail')
      data = { id: 8, name: 'Dòng họ riêng tư cũ', description: 'Không được lộ sau403' };
    else if (key[0] === 'backend-clan' && key[3] === 'roles') data = [];
    else if (key[0] === 'backend-public-website' || key[3] === 'management')
      data = {
        id: 70,
        clanId: 8,
        title: 'Website riêng tư cũ',
        description: '<script>private-content</script>',
        slug: 'dong-ho-thu',
        version: 7,
        theme: 'DEFAULT',
        visibility: 'PRIVATE',
        isPublished: false,
      };
    else data = { content: [], pageNumber: 0, totalPages: 1, last: true };
    return {
      data,
      isPending: state.pending,
      isFetching: state.pending,
      isSuccess: !state.denied && !state.pending,
      isError: state.denied,
      error: state.denied ? new ApiError('Quyền đã thay đổi', 403) : undefined,
      refetch: vi.fn(),
    };
  },
}));
import { BackendWebsitePanel } from './BackendWebsitePanel';
import { BackendPublicWebsite } from './BackendPublicWebsite';
import { BackendAccountPanel, BackendClanPanel } from '@/features/backend-clan';
function website() {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(BackendWebsitePanel, { clanId: 8, identity: '42' }),
    ),
  );
}
beforeEach(() => {
  state.denied = false;
  state.pending = false;
  state.queryKeys = [];
});
describe('native management rendering boundaries', () => {
  it('never displays retained owner website data after denied revalidation', () => {
    state.denied = true;
    const html = website();
    expect(html).toContain('chưa có quyền');
    expect(html).not.toContain('Website riêng tư cũ');
    expect(html).not.toContain('private-content');
    expect(html).not.toContain('Thiết lập website');
  });
  it('website loading never displays cached editable data as success', () => {
    state.pending = true;
    const html = website();
    expect(html).toContain('Đang tải dữ liệu');
    expect(html).not.toContain('Thiết lập website');
  });
  it('native draft controls preserve version/audience and require an unchecked acknowledgement', () => {
    const html = website();
    expect(html).toContain('Phiên bản 7');
    expect(html).toContain('Nội bộ dòng họ');
    expect(html).toContain('Tôi đã rà soát nội dung và đồng ý xuất bản');
    expect(html).not.toContain('checked=""');
    expect(html).toContain('&lt;script&gt;private-content&lt;/script&gt;');
    expect(html).not.toContain('<script>private-content</script>');
  });
  it('clan and account retained private data are hidden when server revokes access', () => {
    state.denied = true;
    const clan = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BackendClanPanel, { identity: '42', clanId: 8 }),
      ),
    );
    const account = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(BackendAccountPanel, { identity: '42' })),
    );
    expect(clan).not.toContain('Dòng họ riêng tư cũ');
    expect(clan).toContain('chưa có quyền');
    expect(account).not.toContain('test@example.test');
    expect(account).not.toContain('Tài khoản từ máy chủ');
  });
  it('guest denied revalidation hides retained site and contains a single Brand anchor', () => {
    state.denied = true;
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BackendPublicWebsite, { websiteSlug: 'dong-ho-thu' }),
      ),
    );
    expect(html).toContain('chưa có quyền');
    expect(html).not.toContain('Website riêng tư cũ');
    expect(html).not.toMatch(/<a[^>]*>\s*<a/);
    expect(html.match(/aria-label="VietLineage — Trang chủ"/g)).toHaveLength(1);
  });
  it('query keys carry caller and clan scope, not local role grants', () => {
    website();
    expect(state.queryKeys).toContainEqual(['backend-website', '42', 8, 'management']);
    expect(state.queryKeys.some((key) => key.includes('clan-admin'))).toBe(false);
  });
});
