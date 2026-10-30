import { useEffect, useState } from 'react';
import type { FamilyLayout } from '../family-layout';
import {
  arrangeFamilyLayout,
  layoutCards,
  positionsFromOffsets,
  type CardKey,
  type Placements,
  type Point,
} from './tree-arrangement';
import { usePresentation, writePresentation } from './presentation-store';

/**
 * How far each moved card sits from its automatic place. Kept as offsets, not absolute points, so
 * when the tree data changes (a child added from the menu) the cards move with their branch.
 */
type Offsets = Placements;
type History = { past: Offsets[]; present: Offsets; future: Offsets[] };
const EMPTY: History = Object.freeze({ past: [], present: Object.freeze({}), future: [] });

/** Drawings already routed for this tree data, so undo/redo and revisits never route twice. */
const drawn = new WeakMap<
  Offsets,
  { base: FamilyLayout; result: ReturnType<typeof arrangeFamilyLayout> }
>();
function draw(base: FamilyLayout, offsets: Offsets) {
  const cached = drawn.get(offsets);
  if (cached?.base === base) return cached.result;
  const result = arrangeFamilyLayout(base, positionsFromOffsets(base, offsets));
  drawn.set(offsets, { base, result });
  return result;
}

/**
 * Card positions for one tree view. They stay in memory for this account session (until sign-out
 * or a reload), survive visits to other screens and are re-applied when the tree data changes.
 * Presentation only: it never issues a mutation.
 */
export function useTreeArrangement(base: FamilyLayout | null, scope: string) {
  const key = `arrangement:${scope}`;
  const history = usePresentation<History>(key, EMPTY);
  const [notice, setNotice] = useState('');
  const result = base ? draw(base, history.present) : null;
  // Positions kept from before a data change may no longer fit (a new child took the spot).
  const stale = Boolean(result?.problem);
  const layout = result && !stale ? result.layout : base;
  useEffect(() => {
    if (!stale) return;
    writePresentation(key, EMPTY);
    setNotice('Cây vừa thay đổi nên đã dùng lại bố cục tự động.');
  }, [stale, key]);
  const save = (next: History, message: string) => {
    writePresentation(key, next);
    setNotice(message);
  };
  const move = (card: CardKey, point: Point) => {
    if (!base || !layout || stale) return;
    const previous = layoutCards(layout).find((item) => item.key === card);
    const origin = layoutCards(base).find((item) => item.key === card);
    if (!previous || !origin || (previous.x === point.x && previous.y === point.y)) return;
    const { [card]: _old, ...others } = history.present;
    void _old;
    const present: Offsets =
      point.x === origin.x && point.y === origin.y
        ? others
        : { ...others, [card]: { x: point.x - origin.x, y: point.y - origin.y } };
    const next = draw(base, present);
    if (next.problem) {
      setNotice(next.problem);
      return;
    }
    save(
      { past: [...history.past, history.present].slice(-40), present, future: [] },
      'Đã sắp xếp vị trí trong phiên này.',
    );
  };
  const undo = () => {
    const present = history.past.at(-1);
    if (!present) return;
    save(
      {
        past: history.past.slice(0, -1),
        present,
        future: [history.present, ...history.future],
      },
      'Đã hoàn tác vị trí.',
    );
  };
  const redo = () => {
    const present = history.future[0];
    if (!present) return;
    save(
      {
        past: [...history.past, history.present].slice(-40),
        present,
        future: history.future.slice(1),
      },
      'Đã làm lại vị trí.',
    );
  };
  const reset = () => {
    if (!Object.keys(history.present).length) return;
    save(
      { past: [...history.past, history.present].slice(-40), present: {}, future: [] },
      'Đã khôi phục bố cục tự động.',
    );
  };
  return {
    layout,
    move,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    changed: !stale && Object.keys(history.present).length > 0,
    notice,
  };
}
