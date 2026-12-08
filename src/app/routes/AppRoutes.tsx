import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, Link, useLocation, useParams } from 'react-router-dom';
import { useSession } from '@/features/auth/session';
import { canManageClan, canManageContent, canManagePlatform } from '@/features/auth/access';
import { PageLoading, EmptyState } from '@/shared/ui';
import { resolveStandalonePageTitle } from './navigation-context';
import { NotFoundPage } from './NotFoundPage';
import { apiAppRoutes } from './api-routes';

// Read the replaced build flag here so unused lazy routes are removed before chunk generation.
const isMockBuild = import.meta.env.VITE_DATA_MODE !== 'api';

const AppLayout = /* @__PURE__ */ lazy(() =>
  import('../layouts/AppLayout').then((m) => ({ default: m.AppLayout })),
);
const HomePage = /* @__PURE__ */ lazy(() =>
  import('@/features/public/HomePage').then((m) => ({ default: m.HomePage })),
);
const LoginPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ResetPasswordPage })),
);
const VerifyEmailPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/RecoveryPages').then((m) => ({ default: m.VerifyEmailPage })),
);
const ApiForgotPasswordPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/ApiRecoveryPages').then((m) => ({ default: m.ApiForgotPasswordPage })),
);
const ApiResetPasswordPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/ApiRecoveryPages').then((m) => ({ default: m.ApiResetPasswordPage })),
);
const ApiVerifyEmailPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/ApiRecoveryPages').then((m) => ({ default: m.ApiVerifyEmailPage })),
);
const ApiGuestWebsitePage = /* @__PURE__ */ lazy(() =>
  import('@/features/backend-website/pages/ApiGuestWebsitePage').then((m) => ({
    default: m.ApiGuestWebsitePage,
  })),
);
function PublicWebsiteRoute() {
  const { familySlug = '' } = useParams();
  return isMockBuild ? <ClanPage /> : <ApiGuestWebsitePage key={familySlug} />;
}
const OAuthPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/OAuthPages').then((m) => ({ default: m.OAuthPage })),
);
const OAuthCallbackPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/OAuthPages').then((m) => ({ default: m.OAuthCallbackPage })),
);
const JoinPage = /* @__PURE__ */ lazy(() =>
  import('@/features/auth/JoinPage').then((m) => ({ default: m.JoinPage })),
);
const ClanPage = /* @__PURE__ */ lazy(() =>
  import('@/features/public/ClanPage').then((m) => ({ default: m.ClanPage })),
);
const ClanJoinPage = /* @__PURE__ */ lazy(() =>
  import('@/features/public/ClanJoinPage').then((m) => ({ default: m.ClanJoinPage })),
);
const PublicMemberPage = /* @__PURE__ */ lazy(() =>
  import('@/features/public/PublicMemberPage').then((m) => ({ default: m.PublicMemberPage })),
);
const ApiGuestMemberPage = /* @__PURE__ */ lazy(() =>
  import('@/features/backend-members/ApiGuestMemberPage').then((m) => ({
    default: m.ApiGuestMemberPage,
  })),
);
const LegalPage = /* @__PURE__ */ lazy(() =>
  import('@/features/public/LegalPage').then((m) => ({ default: m.LegalPage })),
);
const ScreenCatalogPage = /* @__PURE__ */ lazy(() =>
  import('./ScreenCatalogPage').then((m) => ({ default: m.ScreenCatalogPage })),
);
const DashboardPage = /* @__PURE__ */ lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const MembersPage = /* @__PURE__ */ lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MembersPage })),
);
const MemberDetailPage = /* @__PURE__ */ lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberDetailPage })),
);
const MemberCreatePage = /* @__PURE__ */ lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberCreatePage })),
);
const MemberEditPage = /* @__PURE__ */ lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberEditPage })),
);
const MemberQrPage = /* @__PURE__ */ lazy(() =>
  import('@/features/members').then((m) => ({ default: m.MemberQrPage })),
);
const GenealogyPage = /* @__PURE__ */ lazy(() =>
  import('@/features/genealogy').then((m) => ({ default: m.GenealogyPage })),
);
const RelationshipPage = /* @__PURE__ */ lazy(() =>
  import('@/features/genealogy').then((m) => ({ default: m.RelationshipPage })),
);
const EventsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventsPage })),
);
const EventDetailPage = /* @__PURE__ */ lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventDetailPage })),
);
const EventCreatePage = /* @__PURE__ */ lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventCreatePage })),
);
const EventEditPage = /* @__PURE__ */ lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventEditPage })),
);
const EventParticipantsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/events').then((m) => ({ default: m.EventParticipantsPage })),
);
const HeritagePage = /* @__PURE__ */ lazy(() =>
  import('@/features/heritage').then((m) => ({ default: m.HeritagePage })),
);
const RestorationPage = /* @__PURE__ */ lazy(() =>
  import('@/features/heritage').then((m) => ({ default: m.RestorationPage })),
);
const PrivacyPage = /* @__PURE__ */ lazy(() =>
  import('@/features/settings/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const NotificationsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const AdministrationPage = /* @__PURE__ */ lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.AdministrationPage })),
);
const PermissionsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.PermissionsPage })),
);
const ApprovalsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.ApprovalsPage })),
);
const ActivityPage = /* @__PURE__ */ lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.ActivityPage })),
);
const PublicPageEditorPage = /* @__PURE__ */ lazy(() =>
  import('@/features/administration').then((m) => ({ default: m.PublicPageEditorPage })),
);
const PlatformPage = /* @__PURE__ */ lazy(() =>
  import('@/features/platform/PlatformPage').then((m) => ({ default: m.PlatformPage })),
);
const RequestsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/requests/RequestsPage').then((m) => ({ default: m.RequestsPage })),
);
const SubscriptionPage = /* @__PURE__ */ lazy(() =>
  import('@/features/subscription/SubscriptionPage').then((m) => ({ default: m.SubscriptionPage })),
);
const DonationsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/donations/DonationsPage').then((m) => ({ default: m.DonationsPage })),
);
const FamilyRecordsPage = /* @__PURE__ */ lazy(() =>
  import('@/features/family-records').then((m) => ({ default: m.FamilyRecordsPage })),
);

function PlatformGate() {
  const { session } = useSession();
  return canManagePlatform(session?.user) ? (
    <Outlet />
  ) : (
    <main className="main-content">
      <EmptyState
        title="Không có quyền quản trị nền tảng"
        description="Quản trị dòng họ không đồng nghĩa với quản trị toàn hệ thống."
        action={
          <Link className="button button-primary" to="/dashboard">
            Về không gian của bạn
          </Link>
        }
      />
    </main>
  );
}

function SessionGate() {
  const { session, isLoading, restoreError, retryRestore } = useSession();
  const { pathname, search, hash } = useLocation();
  if (isLoading) return <PageLoading />;
  if (restoreError)
    return (
      <main className="main-content">
        <EmptyState
          title="Chưa thể khôi phục phiên đăng nhập"
          description="Kết nối có thể đang gián đoạn. Hãy kiểm tra mạng và thử lại; trang hiện tại vẫn được giữ."
          action={
            <button type="button" className="button button-primary" onClick={retryRestore}>
              Thử lại
            </button>
          }
        />
      </main>
    );
  return session ? (
    <Outlet />
  ) : (
    <Navigate to={`/login?returnTo=${encodeURIComponent(pathname + search + hash)}`} replace />
  );
}

function ClanMembershipGate() {
  const { session } = useSession();
  if (canManagePlatform(session?.user)) return <Navigate to="/platform" replace />;
  if (!session?.user.clanId) return <Navigate to="/join" replace />;
  if (session.user.clanId !== 'nguyen-dinh')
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
  if (canManagePlatform(session?.user)) return <Navigate to="/platform" replace />;
  return <JoinPage key={session?.user.id} />;
}

function AccountClanJoinPage() {
  const { session } = useSession();
  if (canManagePlatform(session?.user)) return <Navigate to="/platform" replace />;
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

const PublicProfilePage = lazy(() =>
  import('@/features/backend-profile-share/PublicProfilePage').then((m) => ({
    default: m.PublicProfilePage,
  })),
);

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
          <Route
            path="/forgot-password"
            element={isMockBuild ? <ForgotPasswordPage /> : <ApiForgotPasswordPage />}
          />
          <Route
            path="/reset-password"
            element={isMockBuild ? <ResetPasswordPage /> : <ApiResetPasswordPage />}
          />
          <Route
            path="/verify-email"
            element={isMockBuild ? <VerifyEmailPage /> : <ApiVerifyEmailPage />}
          />
          <Route path="/families/:familySlug" element={<PublicWebsiteRoute />} />
          <Route
            path="/public/members/:publicId"
            element={isMockBuild ? <PublicMemberPage /> : <ApiGuestMemberPage />}
          />
          <Route path="/shared/profiles/:token" element={<PublicProfilePage />} />
          <Route path="/legal/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/legal/terms" element={<LegalPage kind="terms" />} />
          {import.meta.env.DEV && import.meta.env.VITE_ENABLE_SCREEN_CATALOG === 'true' && (
            <Route path="/screens" element={<ScreenCatalogPage />} />
          )}
          <Route element={<SessionGate />}>
            {isMockBuild ? (
              <>
                <Route path="/workspace/*" element={<Navigate to="/dashboard" replace />} />
                <Route element={<PlatformGate />}>
                  <Route path="/platform" element={<PlatformPage />} />
                </Route>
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
                    <Route path="/family-records" element={<FamilyRecordsPage />} />
                    <Route path="/subscription" element={<SubscriptionPage />} />
                    <Route path="/donations" element={<DonationsPage />} />
                    <Route path="/requests" element={<RequestsPage />} />
                    <Route path="/events" element={<EventsPage />} />
                    <Route path="/events/new" element={<EventCreatePage />} />
                    <Route path="/events/:eventId" element={<EventDetailPage />} />
                    <Route path="/events/:eventId/edit" element={<EventEditPage />} />
                    <Route
                      path="/events/:eventId/participants"
                      element={<EventParticipantsPage />}
                    />
                    <Route path="/heritage" element={<HeritagePage />} />
                    <Route
                      path="/heritage/restore"
                      element={<Navigate to="/restoration" replace />}
                    />
                    <Route path="/restoration" element={<RestorationPage />} />
                    <Route path="/settings/privacy" element={<PrivacyPage />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route element={<ClanManagementGate />}>
                      <Route path="/administration" element={<AdministrationPage />} />
                      <Route path="/administration/permissions" element={<PermissionsPage />} />
                      <Route path="/administration/approvals" element={<ApprovalsPage />} />
                      <Route path="/administration/activity" element={<ActivityPage />} />
                    </Route>
                    <Route element={<ContentManagementGate />}>
                      <Route
                        path="/administration/public-page"
                        element={<PublicPageEditorPage />}
                      />
                    </Route>
                  </Route>
                </Route>
              </>
            ) : (
              apiAppRoutes()
            )}
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}
