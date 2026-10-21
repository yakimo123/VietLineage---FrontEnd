import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';

const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** GEDCOM lines must not carry line breaks or the record separator of the format. */
function clean(text: string) {
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/@/g, '')
    .trim();
}

/** Exact day when the bounds agree, a bare year otherwise; nothing is invented. */
function gedcomDate(earliest?: string | null, latest?: string | null, year?: number | null) {
  if (earliest && earliest === latest) {
    const [y, m, d] = earliest.split('-').map(Number);
    return `${d} ${months[(m ?? 1) - 1]} ${y}`;
  }
  if (earliest && latest && earliest.slice(0, 4) === latest.slice(0, 4))
    return earliest.slice(0, 4);
  return year ? String(year) : null;
}

function nameParts(fullName: string) {
  const words = clean(fullName).split(/\s+/).filter(Boolean);
  if (words.length < 2) return { surname: '', given: words.join(' ') };
  return { surname: words[0]!, given: words.slice(1).join(' ') };
}

/**
 * GEDCOM 5.5.1 from the server family graph: people, couples and children exactly as recorded.
 * A child is attached to the recorded father/mother pair; adopted links are marked as such.
 */
export function buildGedcom(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  clanName: string,
  exportedOn: string,
) {
  const people = graph.nodes.filter((node) => !node.archived);
  const known = new Set(people.map((node) => node.id));
  const byId = new Map(people.map((node) => [node.id, node]));
  type Family = {
    key: string;
    husband?: number;
    wife?: number;
    children: { id: number; adopted: boolean }[];
    married: boolean;
    ended: boolean;
  };
  const families = new Map<string, Family>();
  const familyOf = (ids: number[]) => {
    const sorted = [...new Set(ids)].sort((a, b) => a - b);
    const key = sorted.join('-');
    let family = families.get(key);
    if (!family) {
      family = { key, children: [], married: false, ended: false };
      for (const id of sorted) {
        const node = byId.get(id);
        if (node?.gender === 'FEMALE' && family.wife === undefined) family.wife = id;
        else if (family.husband === undefined) family.husband = id;
        else family.wife = id;
      }
      families.set(key, family);
    }
    return family;
  };
  for (const edge of graph.edges) {
    if (
      (edge.type === 'SPOUSE' || edge.type === 'PARTNER') &&
      known.has(edge.fromMemberId) &&
      known.has(edge.toMemberId)
    ) {
      const family = familyOf([edge.fromMemberId, edge.toMemberId]);
      family.married = family.married || edge.type === 'SPOUSE';
      family.ended = ['DIVORCED', 'SEPARATED', 'ANNULLED', 'ENDED'].includes(
        edge.partnershipState ?? '',
      );
    }
  }
  const parentEdges = new Map<number, BackendEdge[]>();
  for (const edge of graph.edges)
    if (edge.type === 'PARENT_CHILD' && known.has(edge.fromMemberId) && known.has(edge.toMemberId))
      parentEdges.set(edge.toMemberId, [...(parentEdges.get(edge.toMemberId) ?? []), edge]);
  for (const [child, edges] of parentEdges) {
    const father =
      edges.find((edge) => edge.role === 'FATHER') ??
      edges.find((edge) => byId.get(edge.fromMemberId)?.gender === 'MALE');
    const mother =
      edges.find((edge) => edge.role === 'MOTHER') ??
      edges.find((edge) => byId.get(edge.fromMemberId)?.gender === 'FEMALE' && edge !== father);
    const chosen = [father, mother].filter((edge): edge is BackendEdge => Boolean(edge));
    const parents = chosen.length ? chosen : edges.slice(0, 2);
    const family = familyOf(parents.map((edge) => edge.fromMemberId));
    family.children.push({
      id: child,
      adopted: parents.some((edge) => (edge.kind ?? 'BIOLOGICAL') !== 'BIOLOGICAL'),
    });
  }
  const ids = new Map([...families.keys()].map((key, index) => [key, `@F${index + 1}@`]));
  const lines = [
    '0 HEAD',
    '1 SOUR VietLineage',
    '2 NAME VietLineage',
    '1 GEDC',
    '2 VERS 5.5.1',
    '2 FORM LINEAGE-LINKED',
    '1 CHAR UTF-8',
    `1 DATE ${exportedOn}`,
    `1 NOTE Gia phả ${clean(clanName)} xuất từ VietLineage.`,
  ];
  const person = (node: BackendNode) => `@I${node.id}@`;
  for (const node of people) {
    const { surname, given } = nameParts(node.fullName);
    lines.push(`0 ${person(node)} INDI`, `1 NAME ${given} /${surname}/`);
    if (surname) lines.push(`2 SURN ${surname}`);
    if (given) lines.push(`2 GIVN ${given}`);
    lines.push(`1 SEX ${node.gender === 'MALE' ? 'M' : node.gender === 'FEMALE' ? 'F' : 'U'}`);
    const birth = gedcomDate(node.earliestBirth, node.latestBirth, node.birthYear);
    if (birth) lines.push('1 BIRT', `2 DATE ${birth}`);
    if (node.lifeStatus === 'DECEASED') {
      const death = gedcomDate(node.earliestDeath, node.latestDeath, null);
      lines.push('1 DEAT', ...(death ? [`2 DATE ${death}`] : []));
    }
    for (const family of families.values()) {
      if (family.children.some((child) => child.id === node.id)) {
        lines.push(`1 FAMC ${ids.get(family.key)}`);
        if (family.children.find((child) => child.id === node.id)?.adopted)
          lines.push('2 PEDI adopted');
      }
      if (family.husband === node.id || family.wife === node.id)
        lines.push(`1 FAMS ${ids.get(family.key)}`);
    }
  }
  for (const family of families.values()) {
    lines.push(`0 ${ids.get(family.key)} FAM`);
    if (family.husband !== undefined) lines.push(`1 HUSB @I${family.husband}@`);
    if (family.wife !== undefined) lines.push(`1 WIFE @I${family.wife}@`);
    if (family.married) lines.push('1 MARR Y');
    if (family.ended) lines.push('1 DIV Y');
    for (const child of family.children) lines.push(`1 CHIL @I${child.id}@`);
  }
  lines.push('0 TRLR');
  return { text: lines.join('\r\n'), people: people.length, families: families.size };
}

/** “21 OCT 2026” for the header, on the Vietnam calendar day. */
export function gedcomToday(wallClock: string) {
  const [y, m, d] = wallClock.slice(0, 10).split('-').map(Number);
  return `${d} ${months[(m ?? 1) - 1]} ${y}`;
}
