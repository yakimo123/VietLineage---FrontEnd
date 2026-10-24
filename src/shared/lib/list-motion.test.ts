import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createListMotionController,
  LIST_MOTION_LIMIT,
  LIST_MOTION_SCAN_LIMIT,
} from './list-motion';

const rect = (left: number, top: number, width = 600, height = 60) =>
  ({ left, top, right: left + width, bottom: top + height, width, height }) as DOMRect;

function item(key: string, top: number) {
  const animation = () => ({ cancel: vi.fn(), onfinish: null, oncancel: null });
  const row = {
    dataset: { listKey: key },
    box: rect(100, top),
    getBoundingClientRect() {
      return this.box;
    },
    animate: vi.fn<(frames: Keyframe[], options: KeyframeAnimationOptions) => Animation>(
      () => animation() as unknown as Animation,
    ),
  };
  return row;
}
type Row = ReturnType<typeof item>;

let rows: Row[];
let preference: {
  matches: boolean;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
};
let host: HTMLElement;

beforeEach(() => {
  rows = [item('a', 100), item('b', 160), item('c', 220)];
  preference = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', {
    innerHeight: 900,
    innerWidth: 1440,
    matchMedia: () => preference,
  });
  vi.stubGlobal('Element', { prototype: { animate() {} } });
  host = {
    isConnected: true,
    querySelectorAll: () => rows,
    getBoundingClientRect: () => rect(100, 100, 600, 600),
  } as unknown as HTMLElement;
});
afterEach(() => vi.unstubAllGlobals());

describe('motion of the current private result list', () => {
  it('keeps the first render still, then moves survivors and introduces only new rows', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 'account:clan:tree', revision: 'a,b,c' });
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    const b = rows[1];
    b.box = rect(100, 100);
    const added = item('d', 160);
    rows = [b, added];
    list.update({ scopeKey: 'account:clan:tree', revision: 'b,d' });
    expect(b.animate.mock.calls[0][0]).toEqual([
      { translate: '0px 60px' },
      { translate: '0px 0px' },
    ]);
    expect(added.animate.mock.calls[0][0]).toMatchObject([{ opacity: 0 }, { opacity: 1 }]);
    list.dispose();
  });

  it('does not replay on an unchanged background read or animate during pending filtering', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    list.update({ scopeKey: 1, revision: 'a,b,c', pending: true });
    list.update({ scopeKey: 1, revision: 'a,b,c', pending: false });
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    list.dispose();
  });

  it('cancels an in-flight result when the next fetch starts, without replaying identical results', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c', pending: false });
    rows = [rows[1]];
    rows[0].box = rect(100, 100);
    list.update({ scopeKey: 1, revision: 'b', pending: false });
    const active = rows[0].animate.mock.results[0].value;
    list.update({ scopeKey: 1, revision: 'b', pending: true });
    expect(active.cancel).toHaveBeenCalledOnce();
    list.update({ scopeKey: 1, revision: 'b', pending: false });
    expect(rows[0].animate).toHaveBeenCalledOnce();
    list.dispose();
  });

  it('cancels motion and never carries the same IDs between private scopes', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 'alice:1:1', revision: 'a,b,c' });
    rows = [rows[1], rows[2]];
    rows[0].box = rect(100, 100);
    rows[1].box = rect(100, 160);
    list.update({ scopeKey: 'alice:1:1', revision: 'b,c' });
    const active = rows[0].animate.mock.results[0].value;
    rows = [item('b', 100), item('c', 160)];
    list.update({ scopeKey: 'bob:2:2', revision: 'b,c' });
    expect(active.cancel).toHaveBeenCalledOnce();
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    list.dispose();
  });

  it('clears the baseline on an error or revoked access without retaining removed nodes', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    rows = [];
    list.update({ scopeKey: 1, revision: '', enabled: false });
    rows = [item('a', 100)];
    list.update({ scopeKey: 1, revision: 'a', enabled: true });
    expect(rows[0].animate).not.toHaveBeenCalled();
    list.dispose();
  });

  it('cancels on reduced-motion changes and starts with a fresh baseline afterwards', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    rows = [rows[1]];
    rows[0].box = rect(100, 100);
    list.update({ scopeKey: 1, revision: 'b' });
    const active = rows[0].animate.mock.results[0].value;
    preference.matches = true;
    preference.addEventListener.mock.calls[0][1]();
    expect(active.cancel).toHaveBeenCalledOnce();
    rows = [item('b', 100), item('d', 160)];
    list.update({ scopeKey: 1, revision: 'b,d' });
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    preference.matches = false;
    preference.addEventListener.mock.calls[0][1]();
    list.update({ scopeKey: 1, revision: 'b,d' });
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    list.dispose();
    expect(preference.removeEventListener).toHaveBeenCalledOnce();
  });

  it('keeps offscreen rows still and caps the animated viewport sample', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    const hidden = item('offscreen', 1100);
    rows = [hidden];
    list.update({ scopeKey: 1, revision: 'offscreen' });
    expect(hidden.animate).not.toHaveBeenCalled();
    rows = Array.from({ length: LIST_MOTION_LIMIT + 1 }, (_, i) => item(String(i), 100));
    list.update({ scopeKey: 1, revision: 'large' });
    expect(rows.filter((r) => r.animate.mock.calls.length)).toHaveLength(LIST_MOTION_LIMIT);
    list.dispose();
  });

  it('supports a long document with only a few visible rows, without unbounded layout reads', () => {
    const list = createListMotionController(host);
    rows = Array.from({ length: 80 }, (_, i) => item(String(i), 1100 + i * 60));
    rows[40].box = rect(100, 100);
    rows[41].box = rect(100, 160);
    list.update({ scopeKey: 1, revision: 'initial' });
    const survivor = rows[41];
    survivor.box = rect(100, 100);
    rows[40].box = rect(100, 1100);
    const added = item('new', 160);
    rows.push(added);
    list.update({ scopeKey: 1, revision: 'changed' });
    expect(survivor.animate).toHaveBeenCalledOnce();
    expect(added.animate).toHaveBeenCalledOnce();
    expect(rows.filter((r) => r.animate.mock.calls.length)).toHaveLength(2);

    rows = Array.from({ length: LIST_MOTION_SCAN_LIMIT + 1 }, (_, i) => item(String(i), 100));
    const measure = vi.spyOn(rows[0], 'getBoundingClientRect');
    list.update({ scopeKey: 1, revision: 'too-large' });
    expect(measure).not.toHaveBeenCalled();
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    list.dispose();
  });

  it('treats a layout change as a brief entry, without scaling table rows into cards', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c', layoutKey: 'table' });
    rows = rows.map((r, i) => item(r.dataset.listKey, 100 + i * 20));
    list.update({ scopeKey: 1, revision: 'a,b,c', layoutKey: 'grid' });
    expect(rows[0].animate.mock.calls[0][0]).toMatchObject([{ opacity: 0 }, { opacity: 1 }]);
    const active = rows[0].animate.mock.results[0].value;
    list.dispose();
    expect(active.cancel).toHaveBeenCalledOnce();
  });

  it('leaves rendering functional without WAAPI or if the browser rejects an animation', () => {
    vi.stubGlobal('Element', { prototype: {} });
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    rows = [item('d', 100)];
    list.update({ scopeKey: 1, revision: 'd' });
    expect(rows[0].animate).not.toHaveBeenCalled();
    vi.stubGlobal('Element', { prototype: { animate() {} } });
    list.update({ scopeKey: 1, revision: 'd' });
    const added = item('e', 160);
    added.animate.mockImplementation(() => {
      throw new Error('Unsupported browser animation');
    });
    rows.push(added);
    expect(() => list.update({ scopeKey: 1, revision: 'd,e' })).not.toThrow();
    expect(added.animate).toHaveBeenCalledOnce();
    list.dispose();
  });

  it('highlights a confirmed visible row once, including the first settled host update', () => {
    const list = createListMotionController(host);
    const options = {
      scopeKey: 1,
      revision: 'a,b,c',
      confirmed: { key: 'b', revision: 1 },
    };
    list.update(options);
    expect(rows[1].animate).toHaveBeenCalledOnce();
    expect(rows[1].animate.mock.calls[0][0]).toMatchObject([
      { boxShadow: expect.any(String) },
      { boxShadow: expect.any(String) },
      { boxShadow: expect.any(String) },
    ]);
    expect(rows[0].animate).not.toHaveBeenCalled();
    expect(rows[2].animate).not.toHaveBeenCalled();
    list.update({ ...options, confirmed: { ...options.confirmed } });
    list.update({ ...options, pending: true });
    list.update({ ...options, pending: false });
    expect(rows[1].animate).toHaveBeenCalledOnce();
    list.update({ ...options, confirmed: { key: 'b', revision: 2 } });
    expect(rows[1].animate).toHaveBeenCalledTimes(2);
    list.dispose();
  });

  it('waits for pending results before consuming a new confirmation or flashing a new row', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    const confirmed = { key: 'created', revision: 1 };
    rows = [];
    list.update({ scopeKey: 1, revision: '', pending: true, confirmed });
    list.update({ scopeKey: 1, revision: '', pending: true, confirmed });
    const added = item('created', 100);
    rows = [added];
    list.update({ scopeKey: 1, revision: 'created', pending: false, confirmed });
    const frames = added.animate.mock.calls.map(([keyframes]) => keyframes);
    expect(frames.some((keyframes) => keyframes.some((f) => 'opacity' in f))).toBe(true);
    expect(frames.some((keyframes) => keyframes.some((f) => 'boxShadow' in f))).toBe(true);
    list.update({ scopeKey: 1, revision: 'created', pending: false, confirmed });
    expect(added.animate).toHaveBeenCalledTimes(2);
    list.dispose();
  });

  it('consumes absent and offscreen confirmations without replay on a later filter or scroll', () => {
    const list = createListMotionController(host);
    const confirmed = { key: 'b', revision: 1 };
    rows[1].box = rect(100, 1100);
    list.update({ scopeKey: 1, revision: 'a,b,c', confirmed });
    expect(rows[1].animate).not.toHaveBeenCalled();
    rows[1].box = rect(100, 160);
    list.update({ scopeKey: 1, revision: 'a,b,c', confirmed });
    expect(rows[1].animate).not.toHaveBeenCalled();
    const absent = { key: 'd', revision: 2 };
    list.update({ scopeKey: 1, revision: 'a,b,c', confirmed: absent });
    const added = item('d', 280);
    rows.push(added);
    list.update({ scopeKey: 1, revision: 'a,b,c,d', confirmed: absent });
    expect(
      added.animate.mock.calls.every(([frames]) => frames.every((f) => !('boxShadow' in f))),
    ).toBe(true);
    list.dispose();
  });

  it('can acknowledge a visible row beyond the first viewport sample without exceeding the row cap', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    rows = Array.from({ length: LIST_MOTION_LIMIT + 8 }, (_, i) => item(String(i), 100 + i * 8));
    const confirmed = { key: rows.at(-1)!.dataset.listKey, revision: 1 };
    list.update({ scopeKey: 1, revision: 'long', confirmed });
    expect(rows.filter((r) => r.animate.mock.calls.length)).toHaveLength(LIST_MOTION_LIMIT);
    expect(
      rows.at(-1)!.animate.mock.calls.some(([frames]) => frames.some((f) => 'boxShadow' in f)),
    ).toBe(true);
    list.dispose();
  });

  it('cancels confirmations immediately across fetches, private scopes, errors and disposal', () => {
    const list = createListMotionController(host);
    const options = { scopeKey: 'alice', revision: 'a,b,c', confirmed: { key: 'b', revision: 1 } };
    list.update(options);
    const active = rows[1].animate.mock.results[0].value;
    list.update({ ...options, pending: true });
    expect(active.cancel).toHaveBeenCalledOnce();
    list.update({ ...options, pending: false });
    expect(rows[1].animate).toHaveBeenCalledOnce();
    list.update({ ...options, confirmed: { key: 'b', revision: 2 } });
    const second = rows[1].animate.mock.results[1].value;
    list.update({ ...options, scopeKey: 'bob', confirmed: { key: 'b', revision: 3 } });
    expect(second.cancel).toHaveBeenCalledOnce();
    list.update({ ...options, scopeKey: 'bob', confirmed: { key: 'b', revision: 3 } });
    expect(rows[1].animate).toHaveBeenCalledTimes(2);
    list.update({ ...options, scopeKey: 'bob', confirmed: { key: 'b', revision: 4 } });
    const beforeError = rows[1].animate.mock.results[2].value;
    list.update({
      ...options,
      scopeKey: 'bob',
      enabled: false,
      confirmed: { key: 'b', revision: 4 },
    });
    expect(beforeError.cancel).toHaveBeenCalledOnce();
    list.update({
      ...options,
      scopeKey: 'bob',
      enabled: true,
      confirmed: { key: 'b', revision: 4 },
    });
    expect(rows[1].animate).toHaveBeenCalledTimes(3);
    list.update({ ...options, scopeKey: 'bob', confirmed: { key: 'b', revision: 5 } });
    const third = rows[1].animate.mock.results[3].value;
    list.dispose();
    expect(third.cancel).toHaveBeenCalledOnce();
  });

  it('discards a pending acknowledgement on access loss even if the reset omits its token', () => {
    const list = createListMotionController(host);
    list.update({ scopeKey: 1, revision: 'a,b,c' });
    const confirmed = { key: 'b', revision: 1 };
    list.update({ scopeKey: 1, revision: 'a,b,c', pending: true, confirmed });
    list.update({ scopeKey: 1, revision: '', enabled: false });
    list.update({ scopeKey: 1, revision: 'a,b,c', confirmed });
    expect(rows.every((r) => r.animate.mock.calls.length === 0)).toBe(true);
    list.dispose();
  });

  it('consumes a pending confirmation when reduced motion changes and never flashes it afterwards', () => {
    const list = createListMotionController(host);
    const options = { scopeKey: 1, revision: 'a,b,c', confirmed: { key: 'b', revision: 1 } };
    list.update(options);
    const active = rows[1].animate.mock.results[0].value;
    preference.matches = true;
    preference.addEventListener.mock.calls[0][1]();
    expect(active.cancel).toHaveBeenCalledOnce();
    list.update({ ...options, pending: true, confirmed: { key: 'b', revision: 2 } });
    preference.matches = false;
    preference.addEventListener.mock.calls[0][1]();
    list.update({ ...options, confirmed: { key: 'b', revision: 2 } });
    expect(rows[1].animate).toHaveBeenCalledOnce();
    list.dispose();
  });
});
