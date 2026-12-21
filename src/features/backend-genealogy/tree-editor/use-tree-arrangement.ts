import { useState } from 'react';
import type { FamilyLayout } from '../family-layout';
import {
  arrangeFamilyLayout,
  layoutCards,
  positionsFromOffsets,
  type CardKey,
  type Placements,
  type Point,
} from './tree-arrangement';
import { z } from 'zod';
import { useSharedPresentation } from './presentation-store';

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

const offsetsSchema = z.record(z.string(), z.object({ x: z.number(), y: z.number() }));

export function useTreeArrangement(
  base: FamilyLayout | null,
  userId: string | number,
  treeId: number,
  view: string,
) {
  const shared = useSharedPresentation(userId, treeId, view, offsetsSchema, Boolean(base));
  const [draft, setDraft] = useState<{ view: string; version: number; history: History } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  if (draft && draft.view !== view) {
    setDraft(null);
    setNotice('');
  }
  const active = draft?.view === view ? draft : null;
  const saved = shared.data?.value ?? EMPTY.present;
  const current = active?.history ?? { ...EMPTY, present: saved };
  const result = base ? draw(base, current.present) : null;
  const stale = Boolean(result?.problem);
  const layout = result && !stale ? result.layout : base;
  const history = stale ? EMPTY : current;
  const save = (next: History, message: string) => {
    if (saving || !shared.data) return;
    setDraft({ view, version: active?.version ?? shared.data.version, history: next });
    setNotice(message);
  };
  const cancel = () => {
    setDraft(null);
    setNotice('');
  };
  const finish = async () => {
    if (saving || !shared.ready) return false;
    if (!active) {
      cancel();
      return true;
    }
    setSaving(true);
    try {
      await shared.save(history.present, active.version);
      setDraft(null);
      setNotice('Đã lưu bố cục cho mọi người xem cây.');
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Chưa lưu được bố cục.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const move = (card: CardKey, point: Point) => {
    if (!base || !layout || saving) return;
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
      'Đã đổi vị trí. Chọn “Xong sắp xếp” để lưu.',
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
    ready: shared.ready,
    failed: shared.failed,
    retry: shared.retry,
    saving,
    cancel,
    finish,
    notice: stale ? 'Cây đã thay đổi nên đang dùng bố cục tự động.' : notice,
  };
}
