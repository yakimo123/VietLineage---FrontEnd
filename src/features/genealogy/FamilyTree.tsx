import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { formatLifeYears } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import { Avatar } from '@/shared/ui';
import type { FamilyNode } from './family-tree';
import { buildTreeGeometry, type TreeCardBox } from './tree-geometry';

const emptyGeometry = { marriages: [], lineages: [], unplacedRelationships: 0 };

function TreePerson({
  member,
  focused,
  onSelect,
  byId,
}: {
  member: Member;
  focused: boolean;
  onSelect: (id: string) => void;
  byId: ReadonlyMap<string, Member>;
}) {
  const parents = [
    member.fatherId && byId.get(member.fatherId)?.fullName,
    member.motherId && byId.get(member.motherId)?.fullName,
  ].filter(Boolean);
  return (
    <button
      id={`tree-member-${member.id}`}
      type="button"
      className={`tree-person${focused ? ' tree-person--focus' : ''}`}
      data-tree-member={member.id}
      onClick={() => onSelect(member.id)}
      aria-pressed={focused}
      aria-describedby={parents.length ? `tree-parents-${member.id}` : undefined}
    >
      <Avatar name={member.fullName} />
      <span className="tree-person-copy">
        <strong>{member.fullName}</strong>
        <span>{formatLifeYears(member)}</span>
        <small>
          <i className={member.deathDate ? 'tree-status-deceased' : ''} />
          Đời thứ {member.generation}
        </small>
      </span>
      {parents.length > 0 && (
        <span className="sr-only" id={`tree-parents-${member.id}`}>
          Cha, mẹ đã ghi nhận: {parents.join(', ')}.
        </span>
      )}
    </button>
  );
}

function FamilyBranch({
  node,
  depth,
  rowHeights,
  focusId,
  onSelect,
  byId,
}: {
  node: FamilyNode;
  depth: number;
  rowHeights: Record<number, number>;
  focusId: string;
  onSelect: (id: string) => void;
  byId: ReadonlyMap<string, Member>;
}) {
  return (
    <li className="family-branch">
      <div
        className="tree-household"
        data-tree-depth={depth}
        data-tree-pair={node.spouse ? JSON.stringify([node.member.id, node.spouse.id]) : undefined}
        style={{ minHeight: rowHeights[depth] ?? 94 }}
      >
        <TreePerson
          member={node.member}
          focused={node.member.id === focusId}
          onSelect={onSelect}
          byId={byId}
        />
        {node.spouse && (
          <>
            <div className="tree-spouse-divider" aria-label="Quan hệ hôn phối">
              <Heart size={13} aria-hidden="true" />
            </div>
            <TreePerson
              member={node.spouse}
              focused={node.spouse.id === focusId}
              onSelect={onSelect}
              byId={byId}
            />
          </>
        )}
      </div>
      {node.children.length > 0 && (
        <ul className="family-children">
          {node.children.map((child) => (
            <FamilyBranch
              key={child.member.id}
              node={child}
              depth={depth + 1}
              rowHeights={rowHeights}
              focusId={focusId}
              onSelect={onSelect}
              byId={byId}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function FamilyTree({
  forest,
  members,
  focusId,
  onSelect,
  zoom,
}: {
  forest: FamilyNode[];
  members: Member[];
  focusId: string;
  onSelect: (id: string) => void;
  zoom: number;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [rowHeights, setRowHeights] = useState<Record<number, number>>({});
  const [geometry, setGeometry] = useState<ReturnType<typeof buildTreeGeometry>>(emptyGeometry);
  const byId = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);

  useLayoutEffect(() => {
    const element = surface.current;
    if (!element) return;
    let active = true;
    let frame = 0;
    const measure = () => {
      if (!active) return;
      const origin = element.getBoundingClientRect();
      const cards = new Map<string, TreeCardBox>();
      const heights: Record<number, number> = {};
      for (const person of element.querySelectorAll<HTMLElement>('[data-tree-member]')) {
        const rect = person.getBoundingClientRect();
        cards.set(person.dataset.treeMember!, {
          left: (rect.left - origin.left) / zoom,
          top: (rect.top - origin.top) / zoom,
          width: rect.width / zoom,
          height: rect.height / zoom,
        });
        const depth = Number(person.closest<HTMLElement>('[data-tree-depth]')?.dataset.treeDepth);
        heights[depth] = Math.max(heights[depth] ?? 94, Math.ceil(rect.height / zoom));
      }
      setRowHeights((previous) =>
        JSON.stringify(previous) === JSON.stringify(heights) ? previous : heights,
      );
      const households = [...element.querySelectorAll<HTMLElement>('[data-tree-pair]')].map(
        (household) => JSON.parse(household.dataset.treePair!) as [string, string],
      );
      const next = buildTreeGeometry(members, cards, households);
      setGeometry((previous) =>
        JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    element
      .querySelectorAll('.tree-person, .tree-household')
      .forEach((person) => observer.observe(person));
    window.addEventListener('resize', schedule);
    void document.fonts.ready.then(() => active && schedule());
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [members, zoom]);

  return (
    <div ref={surface} className="genealogy-tree-scale" style={{ zoom }}>
      <svg className="tree-connectors" aria-hidden="true" focusable="false">
        {geometry.marriages.map((marriage) => (
          <path
            key={marriage.id}
            className="tree-marriage-line"
            data-tree-marriage={marriage.id}
            d={marriage.path}
          />
        ))}
        {geometry.lineages.map((lineage) => (
          <g
            key={lineage.id}
            className={`tree-lineage${lineage.parentIds.includes(focusId) || lineage.children.some((child) => child.memberId === focusId) ? ' tree-lineage--selected' : ''}`}
            data-tree-parents={JSON.stringify(lineage.parentIds)}
          >
            <path d={lineage.trunk} className="tree-lineage-trunk" />
            {lineage.children.map((child) => (
              <path key={child.memberId} data-tree-child={child.memberId} d={child.path} />
            ))}
          </g>
        ))}
      </svg>
      <ul className="family-forest">
        {forest.map((node) => (
          <FamilyBranch
            key={node.member.id}
            node={node}
            depth={0}
            rowHeights={rowHeights}
            focusId={focusId}
            onSelect={onSelect}
            byId={byId}
          />
        ))}
      </ul>
      {geometry.unplacedRelationships > 0 && (
        <p className="tree-layout-notice" role="status">
          Một số liên kết cha/mẹ không nằm trên sơ đồ phân tầng này. Xem hồ sơ hoặc Tìm quan hệ để
          đối chiếu đầy đủ.
        </p>
      )}
    </div>
  );
}
