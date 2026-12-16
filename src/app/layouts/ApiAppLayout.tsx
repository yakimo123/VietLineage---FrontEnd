import { useUserActivity } from '@/features/backend-succession/use-user-activity';
import { useLocation } from 'react-router-dom';
import { FileInput, GitBranch, Globe2, KeyRound, PenLine, ServerCog } from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { useQueries } from '@tanstack/react-query';
import { usePersonalUnread } from '@/features/backend-notifications/use-personal-unread';
import { branchKeys } from '@/features/backend-branches/queries';
import { branchesRepository } from '@/features/backend-branches/repository';
import { roleLabels } from '@/features/backend-clan/model';
import { PageSkeleton } from '@/shared/ui';
import { ApiClanProvider, useApiClan } from '@/features/backend-workspace/clan-context';
import {
  ClanChooserDialog,
  ClanScopeGate,
  ClanSwitcher,
} from '@/features/backend-workspace/ClanChooser';
import { usePlatformAdmin } from '@/features/backend-platform/queries';
import { resolveAppNavigation } from '../routes/navigation-context';
import { stitchNavigation } from './stitch-navigation';
import { StitchShell, type ShellNavItem } from './StitchShell';

/** Screens about the signed-in person rather than one clan. */
const personalPaths = ['/notifications', '/account', '/platform'];
/** Stitch screens whose server features do not exist yet; they stay visible and labelled. */
const developingPaths = new Set<string>();
/** Sidebar groups by what people come to do. Only labels and grouping; routes and access stay. */
const groupOf: Record<string, string> = {
  '/trees': 'Gia phả',
  '/branches': 'Gia phả',
  '/genealogy-imports': 'Gia phả',
  '/members': 'Gia phả',
  '/relationships': 'Gia phả',
  '/family-records': 'Gia phả',
  '/events': 'Hoạt động dòng họ',
  '/donations': 'Hoạt động dòng họ',
  '/heritage': 'Hoạt động dòng họ',
  '/restoration': 'Hoạt động dòng họ',
  '/website': 'Website dòng họ',
  '/website/edit': 'Website dòng họ',
  '/notifications': 'Hộp thư',
  '/requests': 'Hộp thư',
  '/administration': 'Quản lý',
  '/subscription': 'Quản lý',
  '/succession': 'Quản lý',
  '/settings/privacy': 'Quản lý',
  '/account': 'Tài khoản',
};
/**
 * The clan website is a main flow (leader, 14/11): its own group right after the tree, as a
 * page to read for everyone and, for the owner, the page that edits it.
 */
function websiteItems(isOwner: boolean, canManagePosts: boolean): ShellNavItem[] {
  return [
    { to: '/website', label: 'Trang dòng họ', icon: Globe2 },
    ...(isOwner || canManagePosts
      ? [
          {
            to: '/website/edit',
            label: isOwner ? 'Tùy chỉnh trang' : 'Quản lý bài viết',
            icon: PenLine,
          },
        ]
      : []),
  ];
}

export function apiNavigation(
  isOwner: boolean,
  platformAdmin = false,
  canManagePosts = false,
  assigned = false,
): ShellNavItem[] {
  const listed = stitchNavigation
    .filter((item) => item.to !== '/administration' || isOwner)
    .filter((item) => item.to !== '/administration/public-page')
    .map((item) =>
      item.to === '/members/an'
        ? { ...item, to: '/account' }
        : // A clan may hold several trees: the item opens their list, and stays lit on one tree.
          item.to === '/tree'
          ? { ...item, to: '/trees', activeOn: ['/tree', '/linked-trees'] }
          : developingPaths.has(item.to)
            ? { ...item, note: 'Đang hoàn thiện' }
            : item,
    );
  const afterTreesItem = listed.findIndex((item) => item.to === '/trees') + 1;
  const withBranches =
    !isOwner && !assigned
      ? listed
      : afterTreesItem > 0
        ? [
            ...listed.slice(0, afterTreesItem),
            { to: '/branches', label: isOwner ? 'Quản lý chi' : 'Chi được giao', icon: GitBranch },
            ...listed.slice(afterTreesItem),
          ]
        : [
            ...listed,
            { to: '/branches', label: isOwner ? 'Quản lý chi' : 'Chi được giao', icon: GitBranch },
          ];
  const withImports: ShellNavItem[] = isOwner
    ? withBranches.flatMap((item) =>
        item.to === '/branches'
          ? [item, { to: '/genealogy-imports', label: 'Nhập cây hoặc chi', icon: FileInput }]
          : [item],
      )
    : withBranches;
  const afterTree = withImports.findIndex((item) => item.to === '/family-records') + 1;
  const withWebsite = [
    ...withImports.slice(0, afterTree),
    ...websiteItems(isOwner, canManagePosts),
    ...withImports.slice(afterTree),
  ];
  const beforeSettings = withWebsite.findIndex((item) => item.to === '/settings/privacy');
  const withSuccession =
    beforeSettings >= 0
      ? [
          ...withWebsite.slice(0, beforeSettings),
          { to: '/succession', label: 'Kế nhiệm dòng họ', icon: KeyRound },
          ...withWebsite.slice(beforeSettings),
        ]
      : [...withWebsite, { to: '/succession', label: 'Kế nhiệm dòng họ', icon: KeyRound }];
  const items = withSuccession
    .filter((item) => isOwner || item.to !== '/succession')
    .map((item) => ({
      ...item,
      group:
        item.to === '/dashboard'
          ? undefined
          : !isOwner &&
              (item.to === '/subscription' ||
                item.to === '/succession' ||
                item.to === '/settings/privacy')
            ? 'Thông tin dòng họ'
            : (groupOf[item.to] ?? 'Gia phả'),
    }));
  // Only for accounts the server confirms on `/admin/me`; never from a role name.
  return platformAdmin
    ? [
        ...items,
        { to: '/platform', label: 'Quản trị hệ thống', icon: ServerCog, group: 'Hệ thống' },
      ]
    : items;
}

/** The server-connected app: same Stitch frame, scoped to one clan chosen by the account. */
export function ApiAppLayout() {
  return (
    <ApiClanProvider>
      <ScopedLayout />
    </ApiClanProvider>
  );
}

function ScopedLayout() {
  const { session } = useSession();
  const { pathname, search } = useLocation();
  const {
    clan,
    state,
    isOwner,
    canManagePosts,
    canManageEvents,
    canManageMemberProfiles,
    clanId,
    tree,
    trees,
    userId,
  } = useApiClan();
  const activityFailed = useUserActivity(userId);
  const personalUnread = usePersonalUnread(userId, Boolean(session));
  const branchQueries = useQueries({
    queries: trees.map((t) => ({
      queryKey: branchKeys.allOfTree(userId, t.id, 'ACTIVE'),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        branchesRepository.listAll(t.id, 'ACTIVE', signal),
      enabled: isOwner === false && state === 'ready',
      retry: false,
      staleTime: 15000,
    })),
  });
  const assigned = branchQueries
    .flatMap((q) => q.data ?? [])
    .filter((b) => b.status === 'ACTIVE' && String(b.headUserId) === userId);
  const managed = assigned.filter((b) => b.managementEnabled && b.rootMemberId);
  const head = assigned.find((b) => b.treeId === tree?.id) ?? assigned[0];
  const owner = isOwner === true;
  const manager = canManageMemberProfiles || canManageEvents || canManagePosts;
  const platformAdmin = Boolean(usePlatformAdmin().data);
  const clanRequired = clanId === null && state !== 'loading';
  // The page to read sits above its editor in the URL: only the editor is lit while editing.
  const navigation = apiNavigation(
    owner,
    platformAdmin,
    canManagePosts === true,
    managed.length > 0,
  ).map((item) => {
    if (item.to === '/branches' && !owner && managed.length) {
      const active = managed.find((b) => b.treeId === tree?.id) ?? managed[0]!;
      return { ...item, to: '/branches?treeId=' + active.treeId, activeOn: ['/branches'] };
    }
    const isPersonalItem = personalPaths.some(
      (path) => item.to === path || item.to.startsWith(`${path}/`),
    );
    if (clanRequired && !isPersonalItem) {
      return { ...item, disabled: true, inactive: true };
    }
    return item.to === '/website' && pathname === '/website/edit'
      ? { ...item, inactive: true }
      : item;
  });
  const resolved = resolveAppNavigation(pathname, search, '/account', owner);
  // One tree is opened from the clan's tree list.
  const parents =
    pathname === '/tree'
      ? [...resolved.parents, { label: 'Danh sách cây gia phả', to: '/trees' }]
      : resolved.parents;
  // With the server, align breadcrumb titles with the page headings.
  const title =
    pathname === '/settings/privacy'
      ? 'Cài đặt dòng họ'
      : pathname === '/administration/approvals'
        ? 'Trung tâm xử lý'
        : resolved.title;
  const pageIdentity = pathname === '/relationships' ? `${pathname}:${title}` : pathname;
  const personal = personalPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  const scopeContent =
    personal || state === 'ready' ? undefined : clanId !== null && state === 'loading' ? (
      <PageSkeleton variant="dashboard" label="Đang mở dòng họ…" />
    ) : (
      <ClanScopeGate name={session?.user.fullName ?? ''} />
    );
  return (
    <>
      <StitchShell
        navigation={navigation}
        showDonationBell
        unreadNotificationCount={personalUnread.isError ? undefined : personalUnread.data}
        title={title}
        parents={parents}
        pageIdentity={`${pageIdentity}#${clanId ?? ''}`}
        outletKey={`${session?.user.id ?? ''}:${personal ? 'personal' : (clanId ?? '')}`}
        accountRole={
          owner
            ? roleLabels.CLAN_ADMINISTRATOR
            : head
              ? 'Trưởng chi · ' + head.name
              : clan
                ? manager
                  ? 'Quản lý dòng họ'
                  : 'Thành viên dòng họ'
                : 'Tài khoản VietLineage'
        }
        sidebarLead={
          <>
            <ClanSwitcher />
            {activityFailed && owner && (
              <p role="alert">
                Chưa ghi nhận được hoạt động. Kiểm tra kết nối hoặc vào Kế nhiệm dòng họ để xác nhận
                bạn vẫn đang quản lý.
              </p>
            )}
          </>
        }
        compactNavigation
        supportText={
          <>
            <p>
              Chọn dòng họ ở đầu thanh bên để xem cây gia phả, sự kiện và hoạt động của dòng họ.
              Những gì bạn xem và làm được tùy theo tư cách thành viên của bạn trong từng dòng họ.
            </p>
            <p>
              Dữ liệu được lưu trữ an toàn trên hệ thống VietLineage và phân quyền theo vai trò
              trong dòng họ.
            </p>
          </>
        }
      >
        {scopeContent}
      </StitchShell>
      <ClanChooserDialog />
    </>
  );
}
