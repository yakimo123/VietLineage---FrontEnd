import { describe, expect, it } from 'vitest';
import type { BackendNode } from '@/features/backend-workspace/model';
import type { FamilyLayout } from '../family-layout';
import {
  DEFAULT_TREE_APPEARANCE,
  treeBackgroundInk,
  treeColorContrast,
} from '../tree-editor/tree-appearance';
import {
  buildTreeScene,
  escapeXml,
  exportBounds,
  pngDimensions,
  posterPages,
  wrapTreeText,
} from './scene';

const node: BackendNode = {
  id: 1,
  fullName: 'Nguyễn Thị Ánh',
  gender: 'FEMALE',
  lifeStatus: 'DECEASED',
  birthYear: 1940,
  earliestDeath: '2020-01-01',
  latestDeath: '2020-12-31',
  archived: false,
};
const layout: FamilyLayout = {
  people: [{ node, x: 40, y: 40, depth: 0 }],
  references: [],
  partners: [],
  coParents: [],
  families: [],
  width: 300,
  height: 200,
  generations: 1,
  otherRelations: 0,
};
const input = {
  layout,
  appearance: DEFAULT_TREE_APPEARANCE,
  title: 'Gia phả Nguyễn',
  scopeLabel: 'Nhánh đang xem',
  partial: false,
  exportedAt: new Date('2026-10-27T10:00:00Z'),
};

describe('tree export scene', () => {
  it('uses the shared positions, card dimensions, year precision and chosen font', () => {
    const scene = buildTreeScene({
      ...input,
      layout: { ...layout, cardWidth: 240, cardHeight: 120 },
      appearance: { ...DEFAULT_TREE_APPEARANCE, font: 'noto-serif', fontSize: 16 },
      generations: new Map([[1, 2]]),
    });
    expect(scene.svg).toContain('x="40" y="40" width="240" height="120"');
    expect(scene.svg).toContain('font-family="Noto Serif"');
    expect(scene.svg).toContain('1940 – 2020');
    expect(scene.svg).not.toContain('01/01/2020');
    expect(scene.svg).toContain('Đời thứ 2');
    expect(scene.svg).not.toContain('<button');
    // svg2pdf interprets percentages differently from an SVG image viewport.
    expect(scene.svg).not.toContain('width="100%"');
    expect(scene.peopleCount).toBe(1);
  });
  it('escapes all user text and removes XML control bytes', () => {
    const scene = buildTreeScene({
      ...input,
      title: '<script onload="x">&\u0001',
      layout: {
        ...layout,
        people: [
          {
            node: { ...node, fullName: 'A <image href="https://evil.test"/>' },
            x: 40,
            y: 40,
            depth: 0,
          },
        ],
      },
    });
    expect(scene.svg).toContain('&lt;script onload=&quot;x&quot;&gt;&amp;');
    expect(scene.svg).not.toContain('<script');
    expect(scene.svg).not.toContain('<image href=');
    expect(scene.svg).not.toContain('\u0001');
    expect(escapeXml('\'"&<>')).toBe('&apos;&quot;&amp;&lt;&gt;');
  });
  it('preserves adopted and ended relationship styling and exact routed paths', () => {
    const scene = buildTreeScene({
      ...input,
      layout: {
        ...layout,
        families: [
          {
            id: 'f',
            parentIds: [1],
            childIds: [2],
            trunk: 'M 10 10 L 20 20',
            drops: [
              {
                childId: 2,
                path: 'M 20 20 L 30 30',
                adoptive: true,
                reference: false,
                x: 30,
                top: 30,
              },
            ],
            busY: 20,
            stems: [],
          },
        ],
        partners: [{ id: 2, fromId: 1, toId: 3, path: 'M 1 2 L 3 4', ended: true }],
        coParents: [],
      },
    });
    expect(scene.svg).toContain('d="M 10 10 L 20 20"');
    expect(scene.svg).toContain('d="M 20 20 L 30 30" stroke-dasharray="6 4"');
    expect(scene.svg).toContain('d="M 1 2 L 3 4" stroke-dasharray="6 4"');
  });
  it('rejects an invalid connector instead of embedding markup', () => {
    expect(() =>
      buildTreeScene({
        ...input,
        layout: {
          ...layout,
          partners: [{ id: 1, fromId: 1, toId: 2, path: 'M 0 0"/><script>', ended: false }],
        },
      }),
    ).toThrow('Đường nối');
  });
  it('labels truncated data instead of claiming a complete tree', () => {
    const svg = buildTreeScene({ ...input, partial: true }).svg;
    expect(svg).toContain('Dữ liệu chưa đầy đủ');
    expect(svg).toContain('Nhánh đang xem');
    expect(svg).toContain('27/10/2026');
  });
  it('uses light headings and footer ink on a dark custom background', () => {
    const scene = buildTreeScene({
      ...input,
      appearance: { ...DEFAULT_TREE_APPEARANCE, backgroundColor: '#012d1d' },
    });
    expect(scene.svg).toContain('fill="#fff9eb" font-size="22"');
    expect(scene.svg).toContain('fill="#e2e9db" font-size="9"');
    // Person cards remain light with their own dark ink.
    expect(scene.svg).toContain('fill="#fffdf8"');
  });
  it('uses the readable shared palette for connector paths and contrasting under-strokes', () => {
    const background = '#012d1d',
      palette = treeBackgroundInk(background);
    const scene = buildTreeScene({
      ...input,
      appearance: { ...DEFAULT_TREE_APPEARANCE, backgroundColor: background },
      layout: {
        ...layout,
        families: [
          {
            id: 'family',
            parentIds: [1],
            childIds: [2],
            trunk: 'M 10 10 L 20 20',
            drops: [],
            busY: 20,
            stems: [],
          },
        ],
      },
    });
    expect(scene.svg).toContain(`stroke="${palette.lineage}" stroke-width="1.6"`);
    expect(scene.svg).toContain(`stroke="${palette.halo}" stroke-width="3.8"`);
    expect(treeColorContrast(palette.lineage, background)).toBeGreaterThanOrEqual(3);
  });
  it('crops exactly the requested viewport and excludes unrelated off-screen cards', () => {
    const second = { ...node, id: 2, fullName: 'Hồ sơ ngoài phạm vi' };
    const scene = buildTreeScene({
      ...input,
      layout: {
        ...layout,
        width: 2000,
        people: [...layout.people, { node: second, x: 1500, y: 40, depth: 0 }],
      },
      bounds: { x: 0, y: 0, width: 500, height: 200 },
    });
    expect(scene.peopleCount).toBe(1);
    expect(scene.svg).not.toContain('Hồ sơ ngoài phạm vi');
    expect(scene.bounds.width).toBe(500);
  });
  it('counts a reference and its full card as one profile', () => {
    const scene = buildTreeScene({
      ...input,
      layout: {
        ...layout,
        references: [{ key: 'ref1', node, x: 40, y: 150, via: null, relation: 'other' }],
      },
    });
    expect(scene.peopleCount).toBe(1);
    expect(scene.svg).toContain('stroke-dasharray="5 4"');
  });
  it('only includes inline raster image data, not a user external or SVG URL', () => {
    for (const imageDataUrl of ['https://evil.test/a.png', 'data:image/svg+xml;base64,AAAA'])
      expect(buildTreeScene({ ...input, imageDataUrl }).svg).not.toContain('<image');
    expect(buildTreeScene({ ...input, imageDataUrl: 'data:image/png;base64,AAAA' }).svg).toContain(
      '<image',
    );
  });
});

describe('export bounds and budgets', () => {
  it('clamps a viewport to actual drawing bounds', () => {
    expect(exportBounds(layout, { x: -20, y: 180, width: 500, height: 200 })).toEqual({
      x: 0,
      y: 180,
      width: 300,
      height: 20,
    });
  });
  it.each([NaN, Infinity, 0, -1])('rejects invalid dimension %s', (value) => {
    expect(() => exportBounds({ width: value, height: 200 })).toThrow();
    expect(() => pngDimensions(value, 100, 1)).toThrow();
  });
  it('guards image edge and pixel area limits without silently changing requested resolution', () => {
    expect(pngDimensions(1000, 500, 2)).toEqual({ width: 2000, height: 1000 });
    expect(() => pngDimensions(17_000, 100, 1)).toThrow('quá lớn');
    expect(() => pngDimensions(8000, 5000, 1)).toThrow('quá lớn');
    expect(() => pngDimensions(100, 100, 4)).toThrow();
  });
  it('uses overlapping poster tiles and keeps every tile within scope', () => {
    const bounds = { x: 80, y: 30, width: 2800, height: 1800 };
    const pages = posterPages(bounds, 'a3');
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1]!.bounds.x).toBeLessThan(pages[0]!.bounds.x + pages[0]!.bounds.width - 204);
    for (const page of pages) {
      expect(page.bounds.x).toBeGreaterThanOrEqual(bounds.x);
      expect(page.bounds.y).toBeGreaterThanOrEqual(bounds.y);
      expect(page.bounds.x + page.bounds.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(page.bounds.y + page.bounds.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
  });
  it('rejects a poster that would lock up the browser with too many pages', () => {
    expect(() => posterPages({ x: 0, y: 0, width: 20000, height: 20000 }, 'a4')).toThrow(
      '48 trang',
    );
  });
  it('wraps Vietnamese graphemes without splitting surrogate characters', () => {
    const lines = wrapTreeText('Nguyễn Thị Ánh Hồng', 100, 14, 4);
    expect(lines.join(' ')).toBe('Nguyễn Thị Ánh Hồng');
    expect(wrapTreeText('A rất rất rất rất rất rất dài', 50, 14, 2)).toHaveLength(2);
  });
});
