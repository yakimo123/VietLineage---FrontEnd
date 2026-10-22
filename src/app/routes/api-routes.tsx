import { lazy } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { ApiAppLayout } from '../layouts/ApiAppLayout';

const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((module) => ({ default: module[name] })));

const ApiDashboardPage = page(
  () => import('@/features/backend-workspace/ApiDashboardPage'),
  'ApiDashboardPage',
);
const ApiTreePage = page(() => import('@/features/backend-genealogy/ApiTreePage'), 'ApiTreePage');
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
const pages = () => import('./api-pages');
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
const ApiHeritagePage = page(pages, 'ApiHeritagePage');
const ApiRestorationPage = page(pages, 'ApiRestorationPage');
const ApiSubscriptionPage = page(
  () => import('@/features/backend-subscription/ApiSubscriptionPage'),
  'ApiSubscriptionPage',
);
const ApiJoinPage = page(() => import('@/features/backend-onboarding/ApiJoinPage'), 'ApiJoinPage');

/** Server-connected routes: the same Stitch URLs and frame as the local demo. */
export function apiAppRoutes() {
  return (
    <>
      <Route path="/workspace/*" element={<Navigate to="/dashboard" replace />} />
      <Route path="/platform" element={<Navigate to="/dashboard" replace />} />
      <Route path="/join" element={<ApiJoinPage />} />
      <Route path="/families/:familySlug/join" element={<Navigate to="/join" replace />} />
      <Route element={<ApiAppLayout />}>
        <Route path="/dashboard" element={<ApiDashboardPage />} />
        <Route path="/tree" element={<ApiTreePage />} />
        <Route path="/members" element={<ApiMembersPage />} />
        <Route path="/members/new" element={<ApiMemberCreatePage />} />
        <Route path="/members/:memberId" element={<ApiMemberDetailPage />} />
        <Route path="/members/:memberId/edit" element={<ApiMemberEditPage />} />
        <Route path="/relationships" element={<ApiRelationshipPage />} />
        <Route path="/family-records" element={<ApiFamilyRecordsPage />} />
        <Route path="/events" element={<ApiEventsPage />} />
        <Route path="/events/new" element={<ApiEventCreatePage />} />
        <Route path="/events/:eventId" element={<ApiEventDetailPage />} />
        <Route path="/events/:eventId/edit" element={<ApiEventEditPage />} />
        <Route path="/heritage" element={<ApiHeritagePage />} />
        <Route path="/heritage/restore" element={<ApiRestorationPage />} />
        <Route path="/notifications" element={<ApiNotificationsPage />} />
        <Route path="/requests" element={<ApiRequestsPage />} />
        <Route path="/donations" element={<ApiDonationsPage />} />
        <Route path="/subscription" element={<ApiSubscriptionPage />} />
        <Route path="/administration" element={<ApiAdministrationPage />} />
        <Route path="/administration/permissions" element={<ApiPermissionsPage />} />
        <Route path="/administration/approvals" element={<ApiApprovalsPage />} />
        <Route path="/administration/activity" element={<ApiActivityPage />} />
        <Route path="/administration/public-page" element={<ApiWebsiteEditorPage />} />
        <Route path="/website" element={<ApiWebsitePage />} />
        <Route path="/settings/privacy" element={<ApiSettingsPage />} />
        <Route path="/account" element={<ApiAccountPage />} />
      </Route>
    </>
  );
}
