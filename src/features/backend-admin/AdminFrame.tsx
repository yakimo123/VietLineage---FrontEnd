import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import '@/features/administration/administration.css';
import '@/features/backend-members/api-members.css';
import './api-admin.css';

/** Stitch administration heading with the section tabs; scoped to the open clan. */
export function ApiAdminHeader({
  title,
  description,
  actions,
  overview = false,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  overview?: boolean;
}) {
  const { clan } = useActiveClan();
  return (
    <div className="api-admin-frame-head">
      <PageHeading
        eyebrow={overview ? 'KHÔNG GIAN QUẢN TRỊ DÒNG HỌ' : undefined}
        title={title}
        description={overview ? description : clan.name}
        actions={actions}
      />
      <nav className="admin-navigation" aria-label="Chức năng quản trị">
        <NavLink end to="/administration">
          Tổng quan
        </NavLink>
        <NavLink to="/administration/permissions">Thành viên & phân quyền</NavLink>
        <NavLink to="/administration/approvals">Trung tâm xử lý</NavLink>
        <NavLink to="/administration/activity">Lịch sử hoạt động</NavLink>
      </nav>
    </div>
  );
}

/**
 * Administration is the clan owner's space: the server answers every write there only for the
 * owner, so other members are told so instead of seeing forms that would be refused.
 */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { isOwner } = useActiveClan();
  if (isOwner === undefined)
    return <WorkspaceSkeleton rows={4} label="Đang kiểm tra quyền quản trị…" />;
  if (!isOwner)
    return (
      <div className="administration-page">
        <EmptyState
          icon={<LockKeyhole size={32} aria-hidden="true" />}
          headingLevel="h1"
          title="Khu vực dành cho quản trị viên dòng họ"
          description="Tài khoản của bạn không phải quản trị viên của dòng họ này. Bạn vẫn có thể gửi đề xuất chỉnh sửa hồ sơ hoặc phản ánh để quản trị viên xử lý."
          action={
            <Link className="button button-primary" to="/dashboard">
              <ShieldCheck size={17} aria-hidden="true" />
              Về bảng điều khiển
            </Link>
          }
        />
      </div>
    );
  return <>{children}</>;
}
