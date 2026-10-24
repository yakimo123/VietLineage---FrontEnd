import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CornerDownRight, Heart, HeartCrack } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import { bloodlineInk, type Bloodline } from './bloodline';
import { kinOf } from './kin';
import { CARD_HEIGHT, CARD_WIDTH, PADDING, ROW_GAP, type FamilyLayout } from './family-layout';
import { lifeYears } from './lineage';
import { cardCaption, referenceWhere, statusDotClass } from './tree-text';

export const memberDomId = (id: number) => `api-tree-member-${id}`;

/** CSS custom properties for the motion styles in api-tree.css. */
const vars = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--${key}`, value]),
  ) as CSSProperties;
/** How long the pointer stays on a card before its family lights up (a sweep lights nothing). */
const EXPLORE_DELAY = 70;
const cardOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-person-id]') : null;
/** Row of a drawing position (0 = the top row), which paces the first-open growth. */
const rowAt = (y: number) => Math.max(0, Math.round((y - PADDING) / (CARD_HEIGHT + ROW_GAP)));

/** The family drawing: cards and connectors only; selection is lifted to the page. */
export function ApiFamilyCanvas({
  layout,
  focusId,
  onSelect,
  onFind = onSelect,
  reveal = null,
  onRevealed,
  zoom,
  generations = null,
  bloodline = null,
  growing = false,
}: {
  layout: FamilyLayout;
  focusId: number | null;
  onSelect: (id: number) => void;
  /** A reference card leads to the person's full card elsewhere on the drawing. */
  onFind?: (id: number) => void;
  /** Someone just found: a gold ring glows once around their card. */
  reveal?: { id: number; key: number } | null;
  onRevealed?: () => void;
  zoom: number;
  /** “Đời thứ” per person, from the whole tree; null while it cannot be counted reliably. */
  generations?: ReadonlyMap<number, number> | null;
  /** Dòng trực hệ of the chosen person, drawn in gold over the connectors. */
  bloodline?: Bloodline | null;
  /** First open of the tree: rows appear one generation after another. */
  growing?: boolean;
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
  const ink = useMemo(
    () => (bloodline ? bloodlineInk(layout, bloodline) : null),
    [bloodline, layout],
  );
  // Exploring: while the pointer (or keyboard focus) rests on a card, that person's parents,
  // partners and children light up in gold with the lines that join them; the rest steps back.
  // Tied to the drawing it was made on, so a new drawing starts plain.
  const [explored, setExplored] = useState<{ layout: FamilyLayout; id: number } | null>(null);
  const exploring = explored?.layout === layout ? explored.id : null;
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const explore = (id: number | null, delay = EXPLORE_DELAY) => {
    clearTimeout(wait.current);
    wait.current = setTimeout(
      () =>
        setExplored((current) =>
          id === null
            ? null
            : current?.layout === layout && current.id === id
              ? current
              : { layout, id },
        ),
      delay,
    );
  };
  const kin = useMemo(
    () => (exploring === null ? null : kinOf(layout, exploring)),
    [exploring, layout],
  );
  const revealed = reveal ? layout.people.find((person) => person.node.id === reveal.id) : null;
  const depthOf = useMemo(
    () => new Map(layout.people.map((person) => [person.node.id, person.depth])),
    [layout],
  );
  // While growing, solid lines are measured as length 1 so they can be drawn in; dashed and
  // dotted lines keep their pattern and simply fade in.
  const drawn = growing ? { pathLength: 1 } : {};
  return (
    <div
      className={`genealogy-tree-scale api-tree-canvas${growing ? ' is-growing' : ''}${
        kin ? ' is-exploring' : ''
      }`}
      style={{ zoom, width: layout.width, height: layout.height }}
      onPointerOver={(event) => {
        // Not while a finger taps or the drawing is dragged: only a resting pointer explores.
        if (event.pointerType === 'touch' || event.buttons) return;
        const card = cardOf(event.target);
        explore(card ? Number(card.dataset.personId) : null);
      }}
      onPointerLeave={() => explore(null)}
      onFocus={(event) => {
        const card = cardOf(event.target);
        if (card) explore(Number(card.dataset.personId), 0);
      }}
      onBlur={(event) => {
        if (!cardOf(event.relatedTarget)) explore(null, 0);
      }}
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
              style={growing ? vars({ row: depthOf.get(family.parentIds[0]!) ?? 0 }) : undefined}
            >
              <path d={family.trunk} {...drawn} />
              {family.drops.map((drop) => (
                <path
                  key={`${drop.childId}:${drop.reference ? 'r' : 'p'}`}
                  d={drop.path}
                  data-tree-child={drop.childId}
                  className={drop.adoptive ? 'tree-lineage--adoptive' : undefined}
                  {...(drop.adoptive ? {} : drawn)}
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
            style={growing ? vars({ row: depthOf.get(partner.fromId) ?? 0 }) : undefined}
            {...(partner.ended ? {} : drawn)}
          />
        ))}
        {layout.coParents.map((link) => (
          <path
            key={link.ids.join('-')}
            d={link.path}
            className="tree-coparent-line"
            style={growing ? vars({ row: depthOf.get(link.ids[0]) ?? 0 }) : undefined}
          />
        ))}
        {ink && (
          // Keyed by the line, so choosing someone else draws the new line from the start.
          <g
            key={ink.d}
            className="api-tree-bloodline"
            style={vars({ 'bloodline-steps': Math.min(ink.steps, 8) })}
          >
            <path className="api-tree-bloodline-glow" d={ink.d} pathLength={1} />
            <path className="api-tree-bloodline-ink" d={ink.d} pathLength={1} />
          </g>
        )}
        {kin && kin.paths.length > 0 && (
          // Keyed by the person, so moving to someone else spreads the ink afresh from them.
          <g key={exploring} className="api-tree-kin">
            <path className="api-tree-kin-glow" d={kin.paths.join(' ')} />
            {kin.paths.map((d, index) => (
              <path key={index} className="api-tree-kin-ink" d={d} pathLength={1} />
            ))}
          </g>
        )}
      </svg>
      {layout.partners
        .filter((partner) => partner.heart)
        .map((partner) => (
          <span
            key={partner.id}
            className={`api-tree-heart${partner.ended ? ' is-ended' : ''}${
              exploring !== null && (partner.fromId === exploring || partner.toId === exploring)
                ? ' is-kin'
                : ''
            }`}
            style={{
              left: partner.heart!.x,
              top: partner.heart!.y,
              ...(growing ? vars({ row: rowAt(partner.heart!.y - CARD_HEIGHT / 2) }) : {}),
            }}
            aria-hidden="true"
          >
            {partner.ended ? <HeartCrack size={13} /> : <Heart size={13} />}
          </span>
        ))}
      {layout.coParents.map((link) => (
        <span
          key={link.ids.join('-')}
          className={`api-tree-ring${
            exploring !== null && link.ids.includes(exploring) ? ' is-kin' : ''
          }`}
          style={{
            left: link.ring.x,
            top: link.ring.y,
            ...(growing ? vars({ row: rowAt(link.ring.y - CARD_HEIGHT / 2) }) : {}),
          }}
          aria-hidden="true"
        />
      ))}
      {layout.people.map(({ node, x, y, depth }) => {
        const focused = node.id === focusId;
        const dot = statusDotClass(node.lifeStatus);
        const lineOrder = ink?.order.get(node.id);
        return (
          <button
            key={node.id}
            id={memberDomId(node.id)}
            type="button"
            data-motion-key={`p:${node.id}`}
            data-person-id={node.id}
            className={`tree-person api-tree-person${focused ? ' tree-person--focus' : ''}${
              related.has(node.id) ? ' is-related' : ''
            }${lineOrder !== undefined ? ' is-bloodline' : ''}${
              node.gender === 'FEMALE' ? ' is-female' : ''
            }${kin?.ids.has(node.id) ? ' is-kin' : ''}${node.id === exploring ? ' is-explored' : ''}`}
            style={{
              left: x,
              top: y,
              width: CARD_WIDTH,
              height: CARD_HEIGHT,
              ...vars({
                ...(growing ? { row: depth } : {}),
                ...(lineOrder !== undefined ? { 'bloodline-order': lineOrder } : {}),
              }),
            }}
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
            data-motion-key={`r:${reference.key}`}
            className={`tree-person api-tree-reference${
              reference.node.id === focusId ? ' is-target' : ''
            }${ink?.references.has(reference.key) ? ' is-bloodline' : ''}${
              kin && (kin.ids.has(reference.node.id) || reference.node.id === exploring)
                ? ' is-kin'
                : ''
            }`}
            style={{
              left: reference.x,
              top: reference.y,
              width: CARD_WIDTH,
              height: CARD_HEIGHT,
              ...(growing ? vars({ row: rowAt(reference.y) }) : {}),
            }}
            aria-label={`${reference.node.fullName}, ${where.toLowerCase()}. Đến thẻ đầy đủ trên cây`}
            title="Đến thẻ đầy đủ trên cây"
            onClick={() => onFind(reference.node.id)}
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
      {revealed && (
        <span
          key={reveal!.key}
          className="api-tree-reveal"
          style={{ left: revealed.x, top: revealed.y, width: CARD_WIDTH, height: CARD_HEIGHT }}
          aria-hidden="true"
          onAnimationEnd={() => onRevealed?.()}
        />
      )}
    </div>
  );
}
