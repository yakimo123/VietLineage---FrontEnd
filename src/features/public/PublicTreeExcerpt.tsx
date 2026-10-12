import { Link } from 'react-router-dom';
import { Avatar } from '@/shared/ui';
import { publicMemberFixtures, type PublicMember } from './public-repository';

function PublicTreeCard({
  member,
  portrait = false,
}: {
  member: PublicMember;
  portrait?: boolean;
}) {
  return (
    <Link
      className="clan-tree-card"
      data-public-member={member.publicId}
      to={`/public/members/${member.publicId}`}
    >
      {portrait && <Avatar name={member.name} />}
      <strong>{member.name}</strong>
      <small>
        Đời thứ {member.generation}
        {member.lifeYears ? ` · ${member.lifeYears}` : ''}
      </small>
    </Link>
  );
}

/** Fixed, selected public excerpt. Layout must never infer a parent from a visual row. */
export function PublicTreeExcerpt() {
  const byId = (id: string) => publicMemberFixtures.find((member) => member.publicId === id)!;
  const minh = byId('vl-minh');
  const lan = byId('vl-lan');
  const hung = byId('vl-hung');
  const ha = byId('vl-ha');
  const an = byId('vl-an');
  return (
    <>
      <div className="clan-tree-excerpt" role="group" aria-label="Trích lục gia phả công khai">
        <div className="clan-tree-pair">
          <PublicTreeCard member={minh} portrait />
          <PublicTreeCard member={lan} portrait />
          <span
            className="clan-tree-marriage"
            data-public-relationship="marriage"
            data-from={minh.publicId}
            data-to={lan.publicId}
            aria-hidden="true"
          >
            <span>Hôn phối</span>
          </span>
        </div>
        <div className="clan-tree-parent-rail" aria-hidden="true">
          <span className="clan-tree-parent-source" />
          <span className="clan-tree-sibling-rail" />
          <span
            className="clan-tree-child-port clan-tree-child-port-left"
            data-public-relationship="parent"
            data-from={minh.publicId}
            data-to={hung.publicId}
          />
          <span
            className="clan-tree-child-port clan-tree-child-port-right"
            data-public-relationship="parent"
            data-from={minh.publicId}
            data-to={ha.publicId}
          />
        </div>
        <div className="clan-tree-children">
          <PublicTreeCard member={hung} />
          <PublicTreeCard member={ha} />
        </div>
        <span
          className="clan-tree-descendant-connector"
          data-public-relationship="parent"
          data-from={hung.publicId}
          data-to={an.publicId}
          aria-hidden="true"
        />
        <div className="clan-tree-descendant">
          <PublicTreeCard member={an} />
        </div>
      </div>
      <p className="clan-tree-explanation">
        Minh – Lan: hôn phối. Minh là cha của Hùng và Hà; Hùng là cha của An.
        <br />
        Đường nối chỉ thể hiện quan hệ trong các trích lục được chọn công khai.
      </p>
    </>
  );
}
