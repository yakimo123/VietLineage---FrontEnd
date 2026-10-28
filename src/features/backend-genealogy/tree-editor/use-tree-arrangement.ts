import { useState } from 'react';
import type { FamilyLayout } from '../family-layout';
import {
  arrangeFamilyLayout,
  layoutCards,
  type CardKey,
  type Placements,
  type Point,
} from './tree-arrangement';

type Frame = { positions: Placements; layout: FamilyLayout };
type History = {
  base: FamilyLayout | null;
  scope: string;
  past: Frame[];
  present: Frame | null;
  future: Frame[];
  notice: string;
};
const fresh = (base: FamilyLayout | null, scope: string): History => ({
  base,
  scope,
  past: [],
  present: base ? { positions: {}, layout: base } : null,
  future: [],
  notice: '',
});

/** Presentation history lives only in this scoped page session; it never issues a mutation. */
export function useTreeArrangement(base: FamilyLayout | null, scope: string) {
  const [stored, setStored] = useState(() => fresh(base, scope));
  const history = stored.base === base && stored.scope === scope ? stored : fresh(base, scope);
  if (history !== stored) setStored(history);
  const move = (key: CardKey, point: Point) => {
    if (!base || !history.present || !layoutCards(base).some((card) => card.key === key)) return;
    const previous = layoutCards(history.present.layout).find((card) => card.key === key)!;
    if (previous.x === point.x && previous.y === point.y) return;
    const positions = { ...history.present.positions, [key]: point };
    const result = arrangeFamilyLayout(base, positions);
    if (result.problem) {
      setStored({ ...history, notice: result.problem });
      return;
    }
    setStored({
      ...history,
      past: [...history.past, history.present].slice(-40),
      present: { positions, layout: result.layout },
      future: [],
      notice: 'Đã sắp xếp vị trí trong phiên này.',
    });
  };
  const undo = () => {
    const present = history.past.at(-1);
    if (!present || !history.present) return;
    setStored({
      ...history,
      past: history.past.slice(0, -1),
      present,
      future: [history.present, ...history.future],
      notice: 'Đã hoàn tác vị trí.',
    });
  };
  const redo = () => {
    const present = history.future[0];
    if (!present || !history.present) return;
    setStored({
      ...history,
      past: [...history.past, history.present].slice(-40),
      present,
      future: history.future.slice(1),
      notice: 'Đã làm lại vị trí.',
    });
  };
  const reset = () => {
    if (!base || !history.present) return;
    setStored({
      ...history,
      past: [...history.past, history.present].slice(-40),
      present: { positions: {}, layout: base },
      future: [],
      notice: 'Đã khôi phục bố cục tự động.',
    });
  };
  return {
    layout: history.present?.layout ?? base,
    move,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    changed: Object.keys(history.present?.positions ?? {}).length > 0,
    notice: history.notice,
  };
}
