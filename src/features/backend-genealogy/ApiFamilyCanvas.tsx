import { useMemo } from 'react';
import { CornerDownRight, Heart, HeartCrack } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import { CARD_HEIGHT, CARD_WIDTH, type FamilyLayout } from './family-layout';
import { lifeYears } from './lineage';
import { cardCaption, referenceWhere, statusDotClass } from './tree-text';

export const memberDomId = (id: number) => `api-tree-member-${id}`;

/** The family drawing: cards and connectors only; selection is lifted to the page. */
export function ApiFamilyCanvas({
  layout,
  focusId,
  onSelect,
  zoom,
  generations = null,
}: {
  layout: FamilyLayout;
  focusId: number | null;
  onSelect: (id: number) => void;
  zoom: number;
  /** “Đời thứ” per person, from the whole tree; null while it cannot be counted reliably. */
  generations?: ReadonlyMap<number, number> | null;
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
    for (const link of layout.coParents)
      if (link.ids.includes(focusId)) link.ids.forEach((id) => ids.add(id));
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
        {layout.families.map((family) => {
          const selected =
            focusId !== null &&
            (family.parentIds.includes(focusId) || family.childIds.includes(focusId));
          return (
            <g
              key={family.id}
              className={`tree-lineage${selected ? ' tree-lineage--selected' : ''}`}
              data-tree-parents={family.parentIds.join(',')}
            >
              <path d={family.trunk} />
              {family.drops.map((drop) => (
                <path
                  key={`${drop.childId}:${drop.reference ? 'r' : 'p'}`}
                  d={drop.path}
                  data-tree-child={drop.childId}
                  className={drop.adoptive ? 'tree-lineage--adoptive' : undefined}
                />
              ))}
            </g>
          );
        })}
        {layout.partners.map((partner) => (
          <path
            key={partner.id}
            d={partner.path}
            className={`tree-marriage-line${partner.ended ? ' is-ended' : ''}`}
          />
        ))}
        {layout.coParents.map((link) => (
          <path key={link.ids.join('-')} d={link.path} className="tree-coparent-line" />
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
      {layout.coParents.map((link) => (
        <span
          key={link.ids.join('-')}
          className="api-tree-ring"
          style={{ left: link.ring.x, top: link.ring.y }}
          aria-hidden="true"
        />
      ))}
      {layout.people.map(({ node, x, y }) => {
        const focused = node.id === focusId;
        const dot = statusDotClass(node.lifeStatus);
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
                {dot !== null && <i className={dot} />}
                <span className="api-tree-caption">
                  {cardCaption(node, generations?.get(node.id))}
                </span>
              </small>
            </span>
          </button>
        );
      })}
      {layout.references.map((reference) => {
        const where = referenceWhere(reference);
        return (
          <button
            key={reference.key}
            type="button"
            className={`tree-person api-tree-reference${
              reference.node.id === focusId ? ' is-target' : ''
            }`}
            style={{ left: reference.x, top: reference.y, width: CARD_WIDTH, height: CARD_HEIGHT }}
            aria-label={`${reference.node.fullName}, ${where.toLowerCase()}. Đến thẻ đầy đủ trên cây`}
            title="Đến thẻ đầy đủ trên cây"
            onClick={() => onSelect(reference.node.id)}
          >
            <Avatar name={reference.node.fullName} />
            <span className="tree-person-copy">
              <strong>{reference.node.fullName}</strong>
              <small>
                <CornerDownRight size={12} aria-hidden="true" />
                <span>{where}</span>
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
