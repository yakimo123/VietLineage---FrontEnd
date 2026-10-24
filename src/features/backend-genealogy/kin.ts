import {
  CARD_HEIGHT,
  CARD_WIDTH,
  PARTNER_GAP,
  type FamilyLayout,
  type PlacedPerson,
} from './family-layout';

/**
 * A person's closest family on the drawing: what lights up while the pointer (or keyboard focus)
 * rests on their card.
 */
export type Kin = {
  /** Parents, partners and the other parents of their children, and children. */
  ids: Set<number>;
  /**
   * Gold ink from the person to each of them, along the lines already drawn: up their drop to
   * the parents, down their stem to each child, across to a partner. Each path starts at the
   * person, so the ink spreads outwards; parts under a card are hidden by the card.
   */
  paths: string[];
};

type Point = { x: number; y: number };
const middle = (person: PlacedPerson): Point => ({
  x: person.x + CARD_WIDTH / 2,
  y: person.y + CARD_HEIGHT / 2,
});
const svgPath = (points: Point[]) =>
  points
    .filter(
      (point, index) =>
        index === 0 || point.x !== points[index - 1]!.x || point.y !== points[index - 1]!.y,
    )
    .map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`)
    .join(' ');

/** Partners side by side are joined straight across; others by the arc above their cards. */
function partnerPath(from: PlacedPerson, to: PlacedPerson) {
  const a = middle(from),
    b = middle(to);
  if (from.y === to.y && Math.abs(Math.abs(from.x - to.x) - CARD_WIDTH - PARTNER_GAP) < 0.5)
    return svgPath([a, b]);
  const top = Math.min(from.y, to.y) - 22;
  return svgPath([a, { x: a.x, y: top }, { x: b.x, y: top }, b]);
}

export function kinOf(layout: FamilyLayout, id: number): Kin {
  const at = new Map(layout.people.map((person) => [person.node.id, person]));
  const ids = new Set<number>();
  const paths: string[] = [];
  const self = at.get(id);
  if (!self) return { ids, paths };
  const start = middle(self);
  for (const family of layout.families) {
    // Up to the parents: the person's drop, the sibling line, the parents' stem.
    if (family.childIds.includes(id)) {
      family.parentIds.forEach((parentId) => ids.add(parentId));
      for (const drop of family.drops) {
        if (drop.childId !== id) continue;
        // A reference card stands for the person in this family: the ink leaves from it.
        const begin = drop.reference
          ? { x: drop.x, y: drop.top }
          : { x: drop.x, y: drop.top + CARD_HEIGHT / 2 };
        for (const parentId of family.parentIds) {
          const parent = at.get(parentId);
          const stem =
            family.stems.find((item) => item.parentIds.includes(parentId)) ?? family.stems[0];
          if (!parent || !stem) continue;
          paths.push(
            svgPath([
              begin,
              { x: drop.x, y: family.busY },
              { x: stem.x, y: family.busY },
              { x: stem.x, y: stem.y },
              middle(parent),
            ]),
          );
        }
      }
    }
    // Down to the children: the person's stem, the sibling line, each child's drop.
    if (family.parentIds.includes(id)) {
      family.parentIds.forEach((parentId) => ids.add(parentId));
      family.childIds.forEach((childId) => ids.add(childId));
      const stem = family.stems.find((item) => item.parentIds.includes(id)) ?? family.stems[0];
      if (!stem) continue;
      for (const drop of family.drops)
        paths.push(
          svgPath([
            start,
            { x: stem.x, y: stem.y },
            { x: stem.x, y: family.busY },
            { x: drop.x, y: family.busY },
            { x: drop.x, y: drop.top },
            ...(drop.reference ? [] : [{ x: drop.x, y: drop.top + CARD_HEIGHT / 2 }]),
          ]),
        );
    }
  }
  for (const partner of layout.partners) {
    if (partner.fromId !== id && partner.toId !== id) continue;
    const otherId = partner.fromId === id ? partner.toId : partner.fromId;
    ids.add(otherId);
    const other = at.get(otherId);
    if (other) paths.push(partnerPath(self, other));
  }
  for (const link of layout.coParents) {
    if (!link.ids.includes(id)) continue;
    const otherId = link.ids[0] === id ? link.ids[1] : link.ids[0];
    ids.add(otherId);
    const other = at.get(otherId);
    if (other) paths.push(svgPath([start, middle(other)]));
  }
  ids.delete(id);
  return { ids, paths };
}
