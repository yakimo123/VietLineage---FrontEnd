import { Link, useLocation } from 'react-router-dom';
import { Plus, Settings } from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { canManageClan, canManageContent } from '@/features/auth/access';
import { accountRoleLabels } from '@/features/auth/role-labels';
import { canCreateMember } from '@/features/members/access';
import { NotificationsReadFeedback } from '@/features/notifications/NotificationReadFeedback';
import { resolveAppNavigation } from '../routes/navigation-context';
import { StitchShell } from './StitchShell';
import { stitchNavigation } from './stitch-navigation';

/** Local demo frame: fictional accounts and data stored in this browser. */
export function AppLayout() {
  const { session } = useSession();
  const { pathname, search } = useLocation();
  const personalPath = session?.user.memberId
    ? `/members/${encodeURIComponent(session.user.memberId)}`
    : null;
  const isPersonalPage = Boolean(
    personalPath && (pathname === personalPath || pathname.startsWith(`${personalPath}/`)),
  );
  const navigation = stitchNavigation
    .filter(
      (item) =>
        (item.to !== '/administration' || canManageClan(session?.user)) &&
        (item.to !== '/members/an' || personalPath),
    )
    .map((item) =>
      item.to === '/members/an' && personalPath
        ? { ...item, to: personalPath }
        : item.to === '/members' && isPersonalPage
          ? { ...item, inactive: true }
          : item,
    );
  if (canManageContent(session?.user) && !canManageClan(session?.user)) {
    navigation.splice(
      navigation.findIndex((item) => item.to === '/settings/privacy'),
      0,
      { to: '/administration/public-page', label: 'Tùy chỉnh trang dòng họ', icon: Settings },
    );
  }
  const { title, parents } = resolveAppNavigation(
    pathname,
    search,
    personalPath,
    canManageClan(session?.user),
  );
  // A mode change is a new page, while changing a filter or focused tree node is not.
  const pageIdentity = pathname === '/relationships' ? `${pathname}:${title}` : pathname;
  return (
    <StitchShell
      navigation={navigation}
      title={title}
      parents={parents}
      pageIdentity={pageIdentity}
      accountRole={session ? accountRoleLabels[session.user.role] : ''}
      sidebarAction={(close) =>
        canCreateMember(session?.user) && (
          <Link
            className="button button-primary full-width sidebar-add"
            to="/members/new"
            onClick={close}
          >
            <Plus size={20} />
            Thêm thành viên
          </Link>
        )
      }
      beforeMain={<NotificationsReadFeedback key={session?.user.id} />}
      supportText={
        <>
          <p>
            Tìm kiếm hồ sơ bằng tên hoặc mã thành viên, khám phá cây gia phả và theo dõi sự kiện của
            dòng họ. Quyền chỉnh sửa được hiển thị theo vai trò tài khoản.
          </p>
          <p>
            Phiên bản hiện tại sử dụng tài khoản và dữ liệu hư cấu, lưu trên trình duyệt này để kiểm
            thử frontend. Chưa đồng bộ máy chủ; không nhập mật khẩu cá nhân hoặc giấy tờ thật.
            Google/Facebook, email và xử lý AI cần được kết nối dịch vụ trước khi sử dụng.
          </p>
        </>
      }
    />
  );
}
