import { lazy, useState, type ComponentType } from 'react';
import { Navigate, Route, useLocation } from 'react-router-dom';
import { registerScreens } from '@/shared/lib/screen-preload';
import { ApiAppLayout } from '../layouts/ApiAppLayout';

type Screen = ComponentType & { load: () => Promise<ComponentType> };
/**
 * A screen whose code is fetched on first use. Once the code is here (visited before, or fetched
 * when a link to it was hovered) it renders at once instead of suspending, so a route change is
 * a single update the browser can animate from one screen to the next (view transitions).
 */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): Screen => {
  let ready: ComponentType | undefined;
  const loadScreen = () => load().then((module) => (ready = module[name]));
  const Lazy = lazy(() => loadScreen().then((component) => ({ default: component })));
  const Page = () => {
    // Chosen once per visit: switching from the lazy wrapper to the loaded screen mid-visit
    // would remount the page.
    const [{ Component }] = useState(() => ({ Component: (ready ?? Lazy) as ComponentType }));
    return <Component />;
  };
  return Object.assign(Page, { load: loadScreen });
};

const ApiDashboardPage = page(
  () => import('@/features/backend-workspace/ApiDashboardPage'),
  'ApiDashboardPage',
);
const ApiTreePage = page(() => import('@/features/backend-genealogy/ApiTreePage'), 'ApiTreePage');
const ApiGenealogyImportsPage = page(
  () => import('@/features/backend-genealogy/imports/ApiGenealogyImportsPage'),
  'ApiGenealogyImportsPage',
);
const LinkedTreePage = page(
  () => import('@/features/backend-genealogy/LinkedTreePage'),
  'LinkedTreePage',
);
const ApiTreeListPage = page(
  () => import('@/features/backend-genealogy/ApiTreeListPage'),
  'ApiTreeListPage',
);
const ApiBranchesPage = page(
  () => import('@/features/backend-branches/ApiBranchesPage'),
  'ApiBranchesPage',
);
const ApiMembersPage = page(
  () => import('@/features/backend-members/ApiMembersPage'),
  'ApiMembersPage',
);
const ApiMemberDetailPage = page(
  () => import('@/features/backend-members/ApiMemberDetailPage'),
  'ApiMemberDetailPage',
);
const ApiRelationshipPage = page(
  () => import('@/features/backend-members/ApiRelationshipPage'),
  'ApiRelationshipPage',
);
const memberForms = () => import('@/features/backend-members/ApiMemberFormPage');
const ApiMemberCreatePage = page(memberForms, 'ApiMemberCreatePage');
const ApiMemberEditPage = page(memberForms, 'ApiMemberEditPage');
const eventPages = {
  list: () => import('@/features/backend-events/pages/ApiEventsPage'),
  detail: () => import('@/features/backend-events/pages/ApiEventDetailPage'),
  form: () => import('@/features/backend-events/pages/ApiEventFormPage'),
};
const ApiEventsPage = page(eventPages.list, 'ApiEventsPage');
const ApiEventDetailPage = page(eventPages.detail, 'ApiEventDetailPage');
const ApiEventCreatePage = page(eventPages.form, 'ApiEventCreatePage');
const ApiEventEditPage = page(eventPages.form, 'ApiEventEditPage');
const ApiNotificationsPage = page(
  () => import('@/features/backend-events/pages/ApiNotificationsPage'),
  'ApiNotificationsPage',
);
const adminPages = {
  overview: () => import('@/features/backend-admin/ApiAdministrationPage'),
  permissions: () => import('@/features/backend-admin/ApiPermissionsPage'),
  approvals: () => import('@/features/backend-admin/ApiApprovalsPage'),
  activity: () => import('@/features/backend-admin/ApiActivityPage'),
};
const ApiAdministrationPage = page(adminPages.overview, 'ApiAdministrationPage');
const ApiPermissionsPage = page(adminPages.permissions, 'ApiPermissionsPage');
const ApiApprovalsPage = page(adminPages.approvals, 'ApiApprovalsPage');
const ApiActivityPage = page(adminPages.activity, 'ApiActivityPage');
const websitePages = {
  editor: () => import('@/features/backend-website/pages/ApiWebsiteEditorPage'),
  reader: () => import('@/features/backend-website/pages/ApiWebsitePage'),
};
const ApiWebsiteEditorPage = page(websitePages.editor, 'ApiWebsiteEditorPage');
const ApiWebsitePage = page(websitePages.reader, 'ApiWebsitePage');
const ApiFamilyRecordsPage = page(
  () => import('@/features/backend-genealogy/records/ApiFamilyRecordsPage'),
  'ApiFamilyRecordsPage',
);
const ApiRequestsPage = page(
  () => import('@/features/backend-reports/pages/ApiRequestsPage'),
  'ApiRequestsPage',
);
const ApiDonationsPage = page(
  () => import('@/features/backend-donations/pages/ApiDonationsPage'),
  'ApiDonationsPage',
);
const ApiSettingsPage = page(
  () => import('@/features/backend-settings/ApiSettingsPage'),
  'ApiSettingsPage',
);
const ApiAccountPage = page(
  () => import('@/features/backend-account/ApiAccountPage'),
  'ApiAccountPage',
);
const heritagePages = {
  library: () => import('@/features/backend-heritage/ApiHeritagePage'),
  album: () => import('@/features/backend-heritage/ApiHeritageAlbumPage'),
};
const ApiPlatformPage = page(
  () => import('@/features/backend-platform/ApiPlatformPage'),
  'ApiPlatformPage',
);
const ApiHeritagePage = page(heritagePages.library, 'ApiHeritagePage');
const ApiHeritageAlbumPage = page(heritagePages.album, 'ApiHeritageAlbumPage');
const ApiRestorationPage = page(
  () => import('@/features/backend-restoration/ApiRestorationPage'),
  'ApiRestorationPage',
);
const ApiSubscriptionPage = page(
  () => import('@/features/backend-subscription/ApiSubscriptionPage'),
  'ApiSubscriptionPage',
);
const ApiSuccessionPage = page(
  () => import('@/features/backend-succession/ApiSuccessionPage'),
  'ApiSuccessionPage',
);
const ApiJoinPage = page(() => import('@/features/backend-onboarding/ApiJoinPage'), 'ApiJoinPage');

/** Screens inside the app frame, in route order (static paths before parameters). */
const framedScreens: ReadonlyArray<readonly [string, Screen]> = [
  ['/dashboard', ApiDashboardPage],
  ['/trees', ApiTreeListPage],
  ['/tree', ApiTreePage],
  ['/branches', ApiBranchesPage],
  ['/genealogy-imports', ApiGenealogyImportsPage],
  ['/linked-trees/:linkId', LinkedTreePage],
  ['/members', ApiMembersPage],
  ['/members/new', ApiMemberCreatePage],
  ['/members/:memberId', ApiMemberDetailPage],
  ['/members/:memberId/edit', ApiMemberEditPage],
  ['/relationships', ApiRelationshipPage],
  ['/family-records', ApiFamilyRecordsPage],
  ['/events', ApiEventsPage],
  ['/events/new', ApiEventCreatePage],
  ['/events/:eventId', ApiEventDetailPage],
  ['/events/:eventId/edit', ApiEventEditPage],
  ['/heritage', ApiHeritagePage],
  ['/heritage/albums/:albumId', ApiHeritageAlbumPage],
  ['/restoration', ApiRestorationPage],
  ['/notifications', ApiNotificationsPage],
  ['/requests', ApiRequestsPage],
  ['/donations', ApiDonationsPage],
  ['/subscription', ApiSubscriptionPage],
  ['/succession', ApiSuccessionPage],
  ['/administration', ApiAdministrationPage],
  ['/administration/permissions', ApiPermissionsPage],
  ['/administration/approvals', ApiApprovalsPage],
  ['/administration/activity', ApiActivityPage],
  ['/website', ApiWebsitePage],
  ['/website/edit', ApiWebsiteEditorPage],
  ['/settings/privacy', ApiSettingsPage],
  ['/account', ApiAccountPage],
];

/** The editor left the administration area; its old address (links, bookmarks) still opens it. */
function WebsiteEditorMoved() {
  const { search, hash } = useLocation();
  return <Navigate to={`/website/edit${search}${hash}`} replace />;
}

/** The restoration page moved to its own sidebar route; old bookmarks still open it. */
function RestorationMoved() {
  const { search, hash } = useLocation();
  return <Navigate to={`/restoration${search}${hash}`} replace />;
}

/** Server-connected routes: the same Stitch URLs and frame as the local demo. */
export function apiAppRoutes() {
  registerScreens([...framedScreens, ['/platform', ApiPlatformPage]]);
  return (
    <>
      <Route path="/workspace/*" element={<Navigate to="/dashboard" replace />} />
      <Route path="/join" element={<ApiJoinPage />} />
      <Route path="/families/:familySlug/join" element={<Navigate to="/join" replace />} />
      <Route path="/administration/public-page" element={<WebsiteEditorMoved />} />
      <Route path="/heritage/restore" element={<RestorationMoved />} />
      <Route path="/settings" element={<Navigate to="/settings/privacy" replace />} />
      <Route path="/platform" element={<ApiPlatformPage />} />
      <Route element={<ApiAppLayout />}>
        {framedScreens.map(([path, Screen]) => (
          <Route key={path} path={path} element={<Screen />} />
        ))}
      </Route>
    </>
  );
}
