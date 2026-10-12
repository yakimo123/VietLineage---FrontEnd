import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, Link, useLocation } from 'react-router-dom';
import { useSession } from '@/features/auth/session';
import { canManageClan, canManageContent } from '@/features/auth/access';
import { isMockMode } from '@/shared/config/env';
import { PageLoading, EmptyState } from '@/shared/ui';
import { AppLayout } from '../layouts/AppLayout';
import { resolveStandalonePageTitle } from './navigation-context';

const HomePage = lazy(() =>
  import('@/features/public/HomePage').then((m) => ({ default: m.HomePage })),
);
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ResetPasswordPage })),
);
const VerifyEmailPage = lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.VerifyEmailPage })),
);
const OAuthPage = lazy(() =>
  import('@/features/auth/OAuthPages').then((m) => ({ default: m.OAuthPage })),
);
const OAuthCallbackPage = lazy(() =>
  import('@/features/auth/OAuthPages').then((m) => ({ default: m.OAuthCallbackPage })),
);
const JoinPage = lazy(() =>
  import('@/features/auth/JoinPage').then((m) => ({ default: m.JoinPage })),
);
const ClanPage = lazy(() =>
  import('@/features/public/ClanPage').then((m) => ({ default: m.ClanPage })),
);
const ClanJoinPage = lazy(() =>
  import('@/features/public/ClanJoinPage').then((m) => ({ default: m.ClanJoinPage })),
);
const PublicMemberPage = lazy(() =>
  import('@/features/public/PublicMemberPage').then((m) => ({ default: m.PublicMemberPage })),
);
const LegalPage = lazy(() =>
  import('@/features/public/LegalPage').then((m) => ({ default: m.LegalPage })),
);
const ScreenCatalogPage = lazy(() =>
  import('./ScreenCatalogPage').then((m) => ({ default: m.ScreenCatalogPage })),
);
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const MembersPage = lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MembersPage })),
);
const MemberDetailPage = lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberDetailPage })),
);
const MemberCreatePage = lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberCreatePage })),
);
const MemberEditPage = lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberEditPage })),
);
const MemberQrPage = lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberQrPage })),
);
const GenealogyPage = lazy(() =>
  import('@/features/genealogy').then((m) => ({ default: m.GenealogyPage })),
);
const RelationshipPage = lazy(() =>
  import('@/features/genealogy').then((m) => ({ default: m.RelationshipPage })),
);
const EventsPage = lazy(() => import('@/features/events').then((m) => ({ default: m.EventsPage })));
const EventDetailPage = lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventDetailPage })),
);
const EventCreatePage = lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventCreatePage })),
);
const EventEditPage = lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventEditPage })),
);
const EventParticipantsPage = lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventParticipantsPage })),
);
const HeritagePage = lazy(() =>
  import('@/features/heritage').then((m) => ({ default: m.HeritagePage })),
);
const RestorationPage = lazy(() =>
  import('@/features/heritage').then((m) => ({ default: m.RestorationPage })),
);
const PrivacyPage = lazy(() =>
  import('@/features/settings/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const NotificationsPage = lazy(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const AdministrationPage = lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.AdministrationPage })),
);
const PermissionsPage = lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.PermissionsPage })),
);
const ApprovalsPage = lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.ApprovalsPage })),
);
const ActivityPage = lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.ActivityPage })),
);
const PublicPageEditorPage = lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.PublicPageEditorPage })),
);

function SessionGate() {
  const { session, isLoading } = useSession();
  const { pathname, search } = useLocation();
  if (isLoading) return <PageLoading />;
  return session ? (
    <Outlet />
  ) : (
    <Navigate to={`/login?returnTo=${encodeURIComponent(pathname + search)}`} replace />
  );
}

function ClanMembershipGate() {
  const { session } = useSession();
  if (!session?.user.clanId) return <Navigate to="/join" replace />;
  if (isMockMode && session.user.clanId !== 'nguyen-dinh')
    return (
      <EmptyState
        title="Không gian dòng họ chưa sẵn sàng"
        description="Tài khoản chưa được kết nối với không gian dòng họ này. Dữ liệu của dòng họ khác không được hiển thị."
        action={
          <Link className="button button-primary" to="/join">
            Quản lý kết nối dòng họ
          </Link>
        }
      />
    );
  return <Outlet />;
}

function AccountJoinPage() {
  const { session } = useSession();
  return <JoinPage key={session?.user.id} />;
}

function AccountClanJoinPage() {
  const { session } = useSession();
  return <ClanJoinPage key={session?.user.id} />;
}

function ClanManagementGate() {
  const { session } = useSession();
  return canManageClan(session?.user) ? (
    <Outlet />
  ) : (
    <EmptyState
      title="Không có quyền quản trị dòng họ"
      description="Tài khoản hiện tại không có vai trò quản trị. Quyền thực tế phải được máy chủ kiểm tra."
      action={
        <Link className="button button-primary" to="/dashboard">
          Về bảng điều khiển
        </Link>
      }
    />
  );
}

function ContentManagementGate() {
  const { session } = useSession();
  return canManageContent(session?.user) ? (
    <Outlet />
  ) : (
    <EmptyState
      title="Không có quyền quản lý nội dung"
      description="Chỉ người quản lý nội dung hoặc quản trị viên được tùy chỉnh trang dòng họ. Quyền thực tế phải được máy chủ kiểm tra."
      action={
        <Link className="button button-primary" to="/dashboard">
          Về bảng điều khiển
        </Link>
      }
    />
  );
}

function RouteEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    const title = resolveStandalonePageTitle(pathname);
    if (title) document.title = `${title} · VietLineage`;
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function AppRoutes() {
  return (
    <>
      <RouteEffects />
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login/:provider" element={<OAuthPage intent="login" />} />
          <Route path="/register/:provider" element={<OAuthPage intent="register" />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/families/:familySlug" element={<ClanPage />} />
          <Route path="/public/members/:publicId" element={<PublicMemberPage />} />
          <Route path="/legal/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/legal/terms" element={<LegalPage kind="terms" />} />
          {import.meta.env.DEV && import.meta.env.VITE_ENABLE_SCREEN_CATALOG === 'true' && (
            <Route path="/screens" element={<ScreenCatalogPage />} />
          )}
          <Route element={<SessionGate />}>
            <Route path="/join" element={<AccountJoinPage />} />
            <Route path="/families/:familySlug/join" element={<AccountClanJoinPage />} />
            <Route element={<ClanMembershipGate />}>
              <Route element={<AppLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/members" element={<MembersPage />} />
                <Route path="/members/new" element={<MemberCreatePage />} />
                <Route path="/members/:memberId" element={<MemberDetailPage />} />
                <Route path="/members/:memberId/edit" element={<MemberEditPage />} />
                <Route path="/members/:memberId/qr" element={<MemberQrPage />} />
                <Route path="/tree" element={<GenealogyPage />} />
                <Route path="/relationships" element={<RelationshipPage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/events/new" element={<EventCreatePage />} />
                <Route path="/events/:eventId" element={<EventDetailPage />} />
                <Route path="/events/:eventId/edit" element={<EventEditPage />} />
                <Route path="/events/:eventId/participants" element={<EventParticipantsPage />} />
                <Route path="/heritage" element={<HeritagePage />} />
                <Route path="/heritage/restore" element={<RestorationPage />} />
                <Route path="/settings/privacy" element={<PrivacyPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route element={<ClanManagementGate />}>
                  <Route path="/administration" element={<AdministrationPage />} />
                  <Route path="/administration/permissions" element={<PermissionsPage />} />
                  <Route path="/administration/approvals" element={<ApprovalsPage />} />
                  <Route path="/administration/activity" element={<ActivityPage />} />
                </Route>
                <Route element={<ContentManagementGate />}>
                  <Route path="/administration/public-page" element={<PublicPageEditorPage />} />
                </Route>
              </Route>
            </Route>
          </Route>
          <Route
            path="*"
            element={
              <EmptyState
                title="Không tìm thấy trang"
                description="Đường dẫn không tồn tại hoặc nội dung đã được chuyển."
                action={
                  <Link className="button button-primary" to="/">
                    Về trang chủ
                  </Link>
                }
              />
            }
          />
        </Routes>
      </Suspense>
    </>
  );
}
