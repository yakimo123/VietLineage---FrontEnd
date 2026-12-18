type Breadcrumb = { label: string; to: string };
type NavigationContext = { title: string; parents: Breadcrumb[] };

/** Standalone screens do not mount AppLayout, so they need their own page identity. */
export function resolveStandalonePageTitle(pathname: string): string | undefined {
  const standaloneTitles: Readonly<Record<string, string>> = {
    '/': 'Gìn giữ cội nguồn',
    '/login': 'Đăng nhập',
    '/register': 'Tạo tài khoản',
    '/join': 'Tham gia dòng họ',
    '/forgot-password': 'Quên mật khẩu',
    '/reset-password': 'Đặt lại mật khẩu',
    '/verify-email': 'Xác minh email',
    '/auth/callback': 'Kết quả xác thực',
    '/legal/privacy': 'Chính sách quyền riêng tư',
    '/legal/terms': 'Điều khoản sử dụng',
    '/screens': 'Danh mục màn hình',
    '/platform': 'Quản trị nền tảng',
  };
  if (standaloneTitles[pathname]) return standaloneTitles[pathname];
  const oauth = /^\/(login|register)\/(google|facebook)$/.exec(pathname);
  if (oauth)
    return `${oauth[1] === 'login' ? 'Đăng nhập' : 'Đăng ký'} bằng ${oauth[2] === 'google' ? 'Google' : 'Facebook'}`;
  if (/^\/(login|register)\/[^/]+$/.test(pathname)) return 'Nhà cung cấp không được hỗ trợ';
  if (/^\/families\/[^/]+\/join$/.test(pathname)) return 'Tham gia dòng họ';
  if (/^\/families\/[^/]+$/.test(pathname)) return 'Trang dòng họ công khai';
  if (/^\/public\/members\/[^/]+$/.test(pathname)) return 'Hồ sơ thành viên công khai';
  return undefined;
}

const titles: Readonly<Record<string, string>> = {
  '/dashboard': 'Bảng điều khiển',
  '/tree': 'Cây gia phả',
  '/trees': 'Danh sách cây gia phả',
  '/branches': 'Quản lý chi',
  '/genealogy-imports': 'Nhập cây hoặc chi',
  '/family-records': 'Quan hệ & tư liệu',
  '/subscription': 'Gói dịch vụ',
  '/succession': 'Kế nhiệm dòng họ',
  '/donations': 'Đóng góp dòng họ',
  '/requests': 'Yêu cầu & phản ánh',
  '/members': 'Thành viên gia phả',
  '/members/new': 'Thêm thành viên',
  '/events': 'Sự kiện dòng họ',
  '/events/new': 'Tạo sự kiện',
  '/heritage': 'Thư viện di sản',
  '/restoration': 'Phục hồi ảnh AI',
  '/notifications': 'Thông báo',
  '/settings/privacy': 'Cài đặt riêng tư',
  '/administration': 'Quản trị dòng họ',
  '/administration/permissions': 'Thành viên & phân quyền',
  '/administration/approvals': 'Phê duyệt thay đổi',
  '/administration/activity': 'Lịch sử hoạt động',
  '/administration/public-page': 'Tùy chỉnh trang dòng họ',
  '/website': 'Trang dòng họ',
  '/website/edit': 'Tùy chỉnh trang dòng họ',
  '/account': 'Hồ sơ cá nhân',
  '/platform': 'Quản trị hệ thống',
};

/** Navigation is derived from the URL, not a partial prefix match against sidebar links. */
export function resolveAppNavigation(
  pathname: string,
  search: string,
  personalPath: string | null,
  clanAdministrator: boolean,
): NavigationContext {
  if (pathname === '/relationships') {
    const generations = new URLSearchParams(search).get('view') === 'generations';
    return {
      title: generations ? 'Tra cứu Đời & Thế hệ' : 'Tra xưng hô',
      parents: generations ? [{ label: 'Tra xưng hô', to: '/relationships' }] : [],
    };
  }

  const parents: Breadcrumb[] = [];
  if (pathname.startsWith('/members/'))
    parents.push({ label: 'Thành viên gia phả', to: '/members' });
  if (pathname.startsWith('/events/')) parents.push({ label: 'Sự kiện dòng họ', to: '/events' });
  if (pathname.startsWith('/heritage/'))
    parents.push({ label: 'Thư viện di sản', to: '/heritage' });
  // The editor belongs to the clan website, not to the administration area.
  if (pathname === '/website/edit') parents.push({ label: 'Trang dòng họ', to: '/website' });
  // Content managers can open the editor but must not be sent to an admin-only parent.
  if (
    pathname.startsWith('/administration/') &&
    pathname !== '/administration/public-page' &&
    clanAdministrator
  )
    parents.push({ label: 'Quản trị dòng họ', to: '/administration' });

  if (titles[pathname]) return { title: titles[pathname], parents };

  const member = /^\/members\/([^/]+)(?:\/(edit|qr))?$/.exec(pathname);
  if (member) {
    const profilePath = `/members/${member[1]}`;
    const personal = profilePath === personalPath;
    if (member[2])
      parents.push({ label: personal ? 'Hồ sơ cá nhân' : 'Chi tiết thành viên', to: profilePath });
    return {
      title:
        member[2] === 'edit'
          ? 'Cập nhật thành viên'
          : member[2] === 'qr'
            ? 'Mã QR cá nhân'
            : personal
              ? 'Hồ sơ cá nhân'
              : 'Chi tiết thành viên',
      parents,
    };
  }

  const event = /^\/events\/([^/]+)(?:\/(edit|participants))?$/.exec(pathname);
  if (event) {
    if (event[2]) parents.push({ label: 'Chi tiết sự kiện', to: `/events/${event[1]}` });
    return {
      title:
        event[2] === 'edit'
          ? 'Chỉnh sửa sự kiện'
          : event[2] === 'participants'
            ? 'Quản lý người tham dự'
            : 'Chi tiết sự kiện',
      parents,
    };
  }
  if (/^\/heritage\/albums\/[^/]+$/.test(pathname)) return { title: 'Album tư liệu', parents };
  // Another clan's tree, opened read only from a profile in one's own tree.
  if (/^\/linked-trees\/[^/]+$/.test(pathname))
    return { title: 'Gia phả liên kết', parents: [{ label: 'Cây gia phả', to: '/tree' }] };
  return { title: 'VietLineage', parents: [] };
}
