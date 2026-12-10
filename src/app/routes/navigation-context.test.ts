import { describe, expect, it } from 'vitest';
import { resolveAppNavigation, resolveStandalonePageTitle } from './navigation-context';

describe('standalone page titles', () => {
  it.each([
    ['/login/google', 'Đăng nhập bằng Google'],
    ['/login/facebook', 'Đăng nhập bằng Facebook'],
    ['/register/google', 'Đăng ký bằng Google'],
    ['/register/facebook', 'Đăng ký bằng Facebook'],
    ['/auth/callback', 'Kết quả xác thực'],
    ['/login/unsupported', 'Nhà cung cấp không được hỗ trợ'],
    ['/families/nguyen-dinh', 'Trang dòng họ công khai'],
    ['/families/nguyen-dinh/join', 'Tham gia dòng họ'],
    ['/public/members/vl-minh', 'Hồ sơ thành viên công khai'],
    ['/legal/privacy', 'Chính sách quyền riêng tư'],
    ['/legal/terms', 'Điều khoản sử dụng'],
  ])('identifies %s without retaining the previous screen title', (path, title) => {
    expect(resolveStandalonePageTitle(path)).toBe(title);
  });
  it('leaves application layout titles to AppLayout', () => {
    expect(resolveStandalonePageTitle('/members/an/edit')).toBeUndefined();
    expect(resolveStandalonePageTitle('/events')).toBeUndefined();
    expect(resolveStandalonePageTitle('/families/nguyen-dinh/unsupported')).toBeUndefined();
  });
});

describe('application page navigation', () => {
  it('distinguishes relationship modes without depending on member filters', () => {
    expect(
      resolveAppNavigation('/relationships', '?view=generations&from=hung', null, false),
    ).toEqual({
      title: 'Tra cứu Đời & Thế hệ',
      parents: [{ label: 'Tra xưng hô', to: '/relationships' }],
    });
    expect(resolveAppNavigation('/relationships', '?from=an&to=nam', null, false).title).toBe(
      'Tra xưng hô',
    );
  });

  it.each([
    ['/members/new', 'Thêm thành viên'],
    ['/members/hung/edit', 'Cập nhật thành viên'],
    ['/members/hung/qr', 'Mã QR cá nhân'],
    ['/events/new', 'Tạo sự kiện'],
    ['/events/gio-to-2026', 'Chi tiết sự kiện'],
    ['/events/gio-to-2026/edit', 'Chỉnh sửa sự kiện'],
    ['/events/gio-to-2026/participants', 'Quản lý người tham dự'],
    ['/settings/privacy', 'Cài đặt riêng tư'],
    ['/succession', 'Kế nhiệm dòng họ'],
    ['/branches', 'Quản lý chi'],
  ])('uses the actual page title for %s', (path, title) => {
    expect(resolveAppNavigation(path, '', '/members/an', true).title).toBe(title);
  });

  it('uses the linked personal profile instead of a hard-coded seed identity', () => {
    expect(resolveAppNavigation('/members/hung', '', '/members/hung', false).title).toBe(
      'Hồ sơ cá nhân',
    );
    expect(resolveAppNavigation('/members/an', '', '/members/hung', false).title).toBe(
      'Chi tiết thành viên',
    );
    expect(resolveAppNavigation('/members/hung/edit', '', '/members/hung', false).parents).toEqual([
      { label: 'Thành viên gia phả', to: '/members' },
      { label: 'Hồ sơ cá nhân', to: '/members/hung' },
    ]);
  });

  it('never offers a content manager an admin-only breadcrumb', () => {
    expect(resolveAppNavigation('/administration/public-page', '', null, false).parents).toEqual(
      [],
    );
    expect(resolveAppNavigation('/administration/public-page', '', null, true).parents).toEqual([]);
  });

  it('puts the website editor under the clan website, never under administration', () => {
    for (const owner of [true, false])
      expect(resolveAppNavigation('/website/edit', '', null, owner)).toEqual({
        title: 'Tùy chỉnh trang dòng họ',
        parents: [{ label: 'Trang dòng họ', to: '/website' }],
      });
  });

  it('names a tree shared by another clan and files it under the tree', () => {
    for (const owner of [true, false])
      expect(resolveAppNavigation('/linked-trees/2', '', null, owner)).toEqual({
        title: 'Gia phả liên kết',
        parents: [{ label: 'Cây gia phả', to: '/tree' }],
      });
  });

  it('keeps unknown routes generic rather than claiming they are member details', () => {
    expect(resolveAppNavigation('/members/unrelated/unsupported', '', null, true)).toEqual({
      title: 'VietLineage',
      parents: [],
    });
  });
});
