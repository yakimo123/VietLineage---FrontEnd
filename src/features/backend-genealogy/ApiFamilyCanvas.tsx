import { useMemo } from 'react';
import { Heart, HeartCrack } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import type { BackendNode } from '@/features/backend-workspace/model';
import { CARD_HEIGHT, CARD_WIDTH, type FamilyLayout } from './family-layout';
import { lifeYears } from './lineage';

export const lifeLabels: Record<BackendNode['lifeStatus'], string> = {
  ALIVE: 'Đang sống',
  DECEASED: 'Đã mất',
  UNKNOWN: 'Chưa rõ',
  MISSING: 'Mất tích',
};
export const memberDomId = (id: number) => `api-tree-member-${id}`;

/** The family drawing: cards and connectors only; selection is lifted to the page. */
export function ApiFamilyCanvas({
  layout,
  focusId,
  onSelect,
  zoom,
}: {
  layout: FamilyLayout;
  focusId: number | null;
  onSelect: (id: number) => void;
  zoom: number;
}) {
  const related = useMemo(() => {
    const ids = new Set<number>();
    if (focusId === null) return ids;
    for (const family of layout.families)
      if (family.parentIds.includes(focusId) || family.childIds.includes(focusId)) {
        family.parentIds.forEach((id) => ids.add(id));
        family.childIds.forEach((id) => ids.add(id));
      }
    for (const partner of layout.partners)
      if (partner.fromId === focusId || partner.toId === focusId) {
        ids.add(partner.fromId);
        ids.add(partner.toId);
      }
    ids.delete(focusId);
    return ids;
  }, [focusId, layout]);
  return (
    <div
      className="genealogy-tree-scale api-tree-canvas"
      style={{ zoom, width: layout.width, height: layout.height }}
    >
      <svg
        className="tree-connectors"
        width={layout.width}
        height={layout.height}
        aria-hidden="true"
        focusable="false"
      >
        {layout.families.map((family) => (
          <path
            key={family.id}
            d={family.path}
            className={`tree-lineage${
              focusId !== null &&
              (family.parentIds.includes(focusId) || family.childIds.includes(focusId))
                ? ' tree-lineage--selected'
                : ''
            }${family.adoptive ? ' tree-lineage--adoptive' : ''}`}
          />
        ))}
        {layout.crossLinks.map((link) => (
          <path
            key={link.id}
            d={link.path}
            className={`tree-lineage tree-lineage--cross${
              focusId === link.parentId || focusId === link.childId ? ' tree-lineage--selected' : ''
            }`}
          />
        ))}
        {layout.partners.map((partner) => (
          <path
            key={partner.id}
            d={partner.path}
            className={`tree-marriage-line${partner.ended ? ' is-ended' : ''}`}
          />
        ))}
      </svg>
      {layout.partners
        .filter((partner) => partner.heart)
        .map((partner) => (
          <span
            key={partner.id}
            className={`api-tree-heart${partner.ended ? ' is-ended' : ''}`}
            style={{ left: partner.heart!.x, top: partner.heart!.y }}
            aria-hidden="true"
          >
            {partner.ended ? <HeartCrack size={13} /> : <Heart size={13} />}
          </span>
        ))}
      {layout.people.map(({ node, x, y }) => {
        const focused = node.id === focusId;
        return (
          <button
            key={node.id}
            id={memberDomId(node.id)}
            type="button"
            className={`tree-person api-tree-person${focused ? ' tree-person--focus' : ''}${
              related.has(node.id) ? ' is-related' : ''
            }${node.gender === 'FEMALE' ? ' is-female' : ''}`}
            style={{ left: x, top: y, width: CARD_WIDTH, height: CARD_HEIGHT }}
            aria-pressed={focused}
            onClick={() => onSelect(node.id)}
          >
            <Avatar name={node.fullName} />
            <span className="tree-person-copy">
              <strong>{node.fullName}</strong>
              <span>{lifeYears(node)}</span>
              <small>
                <i className={node.lifeStatus === 'DECEASED' ? 'tree-status-deceased' : ''} />
                {lifeLabels[node.lifeStatus]}
                {node.archived ? ' · Lưu trữ' : ''}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
