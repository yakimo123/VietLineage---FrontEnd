import { Link, useLocation } from 'react-router-dom';
import { Plus, ServerCog } from 'lucide-react';
import { useSession } from '@/features/auth/session';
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
  '/members': 'Gia phả',
  '/relationships': 'Gia phả',
  '/family-records': 'Gia phả',
  '/events': 'Hoạt động dòng họ',
  '/donations': 'Hoạt động dòng họ',
  '/heritage': 'Hoạt động dòng họ',
  '/notifications': 'Hộp thư',
  '/requests': 'Hộp thư',
  '/administration': 'Quản lý',
  '/administration/public-page': 'Quản lý',
  '/website': 'Quản lý',
  '/subscription': 'Quản lý',
  '/settings/privacy': 'Quản lý',
  '/account': 'Tài khoản',
};

export function apiNavigation(isOwner: boolean, platformAdmin = false): ShellNavItem[] {
  const items = stitchNavigation
    .filter((item) => item.to !== '/administration' || isOwner)
    .map((item) =>
      item.to === '/members/an'
        ? { ...item, to: '/account' }
        : // A clan may hold several trees: the item opens their list, and stays lit on one tree.
          item.to === '/tree'
          ? { ...item, to: '/trees', activeOn: ['/tree'] }
          : item.to === '/administration/public-page'
            ? isOwner
              ? { ...item, activeOn: ['/website'] }
              : { ...item, to: '/website' }
            : developingPaths.has(item.to)
              ? { ...item, note: 'Đang hoàn thiện' }
              : item,
    )
    .map((item) => ({
      ...item,
      group: item.to === '/dashboard' ? undefined : (groupOf[item.to] ?? 'Gia phả'),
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
  const { clan, state, isOwner, clanId, tree } = useApiClan();
  const owner = isOwner === true;
  const platformAdmin = Boolean(usePlatformAdmin().data);
  const navigation = apiNavigation(owner, platformAdmin).map((item) =>
    item.to === '/administration' && pathname === '/administration/public-page'
      ? { ...item, inactive: true }
      : item,
  );
  const resolved = resolveAppNavigation(pathname, search, '/account', owner);
  // One tree is opened from the clan's tree list.
  const parents =
    pathname === '/tree'
      ? [...resolved.parents, { label: 'Danh sách cây gia phả', to: '/trees' }]
      : resolved.parents;
  // With the server, this screen holds the clan's conventions (the sidebar calls it so too).
  const title = pathname === '/settings/privacy' ? 'Cài đặt dòng họ' : resolved.title;
  const pageIdentity = pathname === '/relationships' ? `${pathname}:${title}` : pathname;
  const addOnTree = pathname === '/tree' && state === 'ready' && Boolean(tree);
  const addParams = new URLSearchParams(search);
  addParams.set('addMember', '1');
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
        title={title}
        parents={parents}
        pageIdentity={`${pageIdentity}#${clanId ?? ''}`}
        outletKey={`${session?.user.id ?? ''}:${personal ? 'personal' : (clanId ?? '')}`}
        accountRole={
          owner ? 'Quản trị dòng họ' : clan ? 'Thành viên dòng họ' : 'Tài khoản VietLineage'
        }
        sidebarLead={<ClanSwitcher />}
        sidebarAction={(close) =>
          owner && (
            <Link
              className="button button-primary full-width sidebar-add"
              to={addOnTree ? { pathname, search: addParams.toString() } : '/members/new'}
              replace={addOnTree}
              preventScrollReset={addOnTree}
              onClick={close}
            >
              <Plus size={20} />
              Thêm thành viên
            </Link>
          )
        }
        supportText={
          <>
            <p>
              Chọn dòng họ ở đầu thanh bên để xem cây gia phả, sự kiện và hoạt động của dòng họ.
              Những gì bạn xem và làm được tùy theo tư cách thành viên của bạn trong từng dòng họ.
            </p>
            <p>
              Dữ liệu được lưu trên hệ thống VietLineage. Những mục ghi “Đang hoàn thiện” chưa hoạt
              động nên chưa ghi nhận thay đổi nào.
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
