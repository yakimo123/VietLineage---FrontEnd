import type { ParentageKind, ParentRole } from '@/features/backend-members/relation-terms';

const childWords: Record<ParentageKind, string> = {
  BIOLOGICAL: 'Con của',
  ADOPTIVE: 'Con nuôi của',
  LEGAL: 'Con theo pháp lý của',
};

/**
 * One line naming the new child's parents and generation, e.g. “Con của A và B · đời 3”.
 * The father comes first, as a gia phả writes it. The generation is the parent's on the tree
 * plus one (an in-law shares their partner's); what is not known yet is left out, not guessed.
 */
export function childSummary({
  parent,
  role,
  other,
  kind,
  generation,
}: {
  /** The person the box was opened from. */
  parent: string;
  /** That person's role for the child; null while not chosen. */
  role: ParentRole | null;
  /** The other parent's name, as recorded on the tree; null while not chosen or unknown. */
  other: string | null;
  kind: ParentageKind;
  /** The parent's generation on the tree, when the tree numbers them. */
  generation?: number;
}) {
  const names = other ? (role === 'MOTHER' ? [other, parent] : [parent, other]) : [parent];
  return `${childWords[kind]} ${names.join(' và ')}${generation ? ` · đời ${generation + 1}` : ''}`;
}
