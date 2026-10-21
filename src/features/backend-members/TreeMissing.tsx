import { Link } from 'react-router-dom';
import { GitFork } from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';

/** A clan without a family tree yet: the owner is sent to create one, members are told why. */
export function TreeMissing({ title, description }: { title: string; description?: string }) {
  const { isOwner, clan } = useActiveClan();
  return (
    <div className="members-page">
      <PageHeading title={title} description={description} />
      <EmptyState
        title={`${clan.name} chưa có cây gia phả`}
        description={
          isOwner
            ? 'Tạo cây gia phả đầu tiên rồi bổ sung hồ sơ thành viên.'
            : 'Quản trị viên dòng họ chưa tạo cây gia phả. Nội dung sẽ xuất hiện khi cây được tạo.'
        }
        action={
          isOwner ? (
            <Link className="button button-primary" to="/tree">
              <GitFork size={17} aria-hidden="true" />
              Tạo cây gia phả
            </Link>
          ) : (
            <Link className="button button-secondary" to="/dashboard">
              Về tổng quan
            </Link>
          )
        }
      />
    </div>
  );
}
