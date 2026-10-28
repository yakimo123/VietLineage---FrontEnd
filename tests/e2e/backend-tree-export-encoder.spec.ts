import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Software encoder proof on Vite source modules; no API calls or shared database writes.
test.skip(
  process.env.PLAYWRIGHT_TREE_EXPORT_ENCODER !== 'true',
  'Opt-in encoder proof requires a Vite dev server.',
);
test('exports real PNG and vector PDF with both local Vietnamese fonts', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/');
  for (const font of ['be-vietnam', 'noto-serif']) {
    for (const format of ['png', 'pdf']) {
      const downloadPromise = page.waitForEvent('download');
      const stats = await page.evaluate(
        async ({ font, format }) => {
          const sceneModule = '/src/features/backend-genealogy/tree-export/download.ts';
          const appearanceModule = '/src/features/backend-genealogy/tree-editor/tree-appearance.ts';
          const layoutModule = '/src/features/backend-genealogy/family-layout.ts';
          const { createTreeExport, saveTreeBlob } = await import(sceneModule);
          const { DEFAULT_TREE_APPEARANCE } = await import(appearanceModule);
          const { layoutFamily } = await import(layoutModule);
          const graph = {
            treeId: 1,
            version: 0,
            direction: 'FAMILY',
            depth: 20,
            limitReached: false,
            hasMore: false,
            completeness: 'SCOPE_COMPLETE',
            nodes: [
              {
                id: 1,
                fullName: 'Nguyễn Văn Ánh',
                gender: 'MALE',
                lifeStatus: 'ALIVE',
                birthYear: 1940,
                archived: false,
              },
              {
                id: 2,
                fullName: 'Đỗ Thị Hồng',
                gender: 'FEMALE',
                lifeStatus: 'DECEASED',
                birthYear: 1945,
                earliestDeath: '2020-01-01',
                latestDeath: '2020-12-31',
                archived: false,
              },
              {
                id: 3,
                fullName: 'Nguyễn Minh Phúc',
                gender: 'MALE',
                lifeStatus: 'ALIVE',
                birthYear: 1970,
                archived: false,
              },
            ],
            edges: [
              {
                id: 1,
                version: 0,
                type: 'SPOUSE',
                fromMemberId: 1,
                toMemberId: 2,
                partnershipState: 'ENDED',
              },
              {
                id: 2,
                version: 0,
                type: 'PARENT_CHILD',
                fromMemberId: 1,
                toMemberId: 3,
                role: 'FATHER',
                kind: 'BIOLOGICAL',
              },
              {
                id: 3,
                version: 0,
                type: 'PARENT_CHILD',
                fromMemberId: 2,
                toMemberId: 3,
                role: 'MOTHER',
                kind: 'BIOLOGICAL',
              },
            ],
          };
          const blob: Blob = await createTreeExport(
            {
              layout: layoutFamily(graph),
              appearance: { ...DEFAULT_TREE_APPEARANCE, font },
              title: 'Gia phả Nguyễn — dữ liệu thử',
              scopeLabel: 'Nhánh đang xem',
              partial: true,
              exportedAt: new Date('2026-10-27T10:00:00Z'),
            },
            { format, pngScale: 1, paper: 'a3', pagination: 'poster' },
            new AbortController().signal,
          );
          saveTreeBlob(blob, format);
          return { size: blob.size, type: blob.type };
        },
        { font, format },
      );
      expect(stats.size).toBeGreaterThan(5000);
      const download = await downloadPromise;
      const path = testInfo.outputPath(`tree-${font}.${format}`);
      await download.saveAs(path);
      const bytes = await readFile(path);
      if (format === 'pdf') {
        expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
        expect(bytes.toString()).toContain('/FontFile2');
        expect(bytes.toString()).toContain('/ToUnicode');
      } else expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      await testInfo.attach(`tree-${font}.${format}`, {
        path,
        contentType: format === 'pdf' ? 'application/pdf' : 'image/png',
      });
    }
  }
});

test('exports a tiled poster with a local raster background and supports cancellation', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const downloadPromise = page.waitForEvent('download');
  const result = await page.evaluate(async () => {
    const downloadPath = '/src/features/backend-genealogy/tree-export/download.ts';
    const appearancePath = '/src/features/backend-genealogy/tree-editor/tree-appearance.ts';
    const { createTreeExport, saveTreeBlob } = await import(downloadPath);
    const { DEFAULT_TREE_APPEARANCE } = await import(appearancePath);
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#98b6c3';
    context.fillRect(0, 0, 32, 32);
    const background = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/png'),
    );
    const imageUrl = URL.createObjectURL(background);
    const layout = {
      width: 1800,
      height: 900,
      cardWidth: 204,
      cardHeight: 104,
      people: [
        {
          node: {
            id: 1,
            fullName: 'Nguyễn Ánh Hồng',
            lifeStatus: 'ALIVE',
            archived: false,
            birthYear: 1940,
          },
          x: 40,
          y: 40,
          depth: 0,
        },
        {
          node: {
            id: 2,
            fullName: 'Đỗ Minh Phúc',
            lifeStatus: 'ALIVE',
            archived: false,
            birthYear: 2000,
          },
          x: 1600,
          y: 740,
          depth: 1,
        },
      ],
      references: [],
      families: [],
      partners: [],
      coParents: [],
      generations: 2,
      otherRelations: 0,
    };
    const input = {
      layout,
      appearance: { ...DEFAULT_TREE_APPEARANCE, imageUrl, imageOpacity: 0.5, pattern: 'plain' },
      title: 'Bản in nhiều trang — dữ liệu thử',
      scopeLabel: 'Dữ liệu đã tải',
      partial: false,
    };
    try {
      const controller = new AbortController();
      controller.abort();
      let canceled = false;
      try {
        await createTreeExport(
          input,
          { format: 'png', pngScale: 1, paper: 'a4', pagination: 'poster' },
          controller.signal,
        );
      } catch (error) {
        canceled = error instanceof DOMException && error.name === 'AbortError';
      }
      const blob = await createTreeExport(
        input,
        { format: 'pdf', pngScale: 1, paper: 'a4', pagination: 'poster' },
        new AbortController().signal,
      );
      saveTreeBlob(blob, 'pdf');
      return { canceled, size: blob.size };
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  });
  expect(result.canceled).toBe(true);
  expect(result.size).toBeGreaterThan(5000);
  const download = await downloadPromise;
  const path = testInfo.outputPath('tree-poster-background.pdf');
  await download.saveAs(path);
  const bytes = await readFile(path);
  expect([...bytes.toString().matchAll(/\/Type\s*\/Page(?:\s|\/)/g)].length).toBeGreaterThan(1);
  expect(bytes.toString()).toContain('/Subtype /Image');
  await testInfo.attach('tree-poster-background.pdf', { path, contentType: 'application/pdf' });
});

for (const mime of ['image/jpeg', 'image/webp'])
  test(`exports the supported ${mime} local background`, async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(async (mime) => {
      const modulePath = '/src/features/backend-genealogy/tree-export/download.ts';
      const appearancePath = '/src/features/backend-genealogy/tree-editor/tree-appearance.ts';
      const { createTreeExport } = await import(modulePath);
      const { DEFAULT_TREE_APPEARANCE } = await import(appearancePath);
      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#64967e';
      context.fillRect(0, 0, 24, 24);
      const background = await new Promise<Blob>((resolve) =>
        canvas.toBlob((blob) => resolve(blob!), mime),
      );
      const imageUrl = URL.createObjectURL(background);
      try {
        const layout = {
          width: 400,
          height: 240,
          people: [],
          references: [],
          families: [],
          partners: [],
          coParents: [],
          generations: 0,
          otherRelations: 0,
        };
        const input = {
          layout,
          appearance: { ...DEFAULT_TREE_APPEARANCE, imageUrl },
          title: 'Nền ảnh — dữ liệu thử',
          scopeLabel: 'Phạm vi thử',
          partial: false,
        };
        const sizes = [];
        for (const format of ['png', 'pdf']) {
          const blob = await createTreeExport(
            input,
            { format, pngScale: 1, paper: 'a4', pagination: 'fit' },
            new AbortController().signal,
          );
          sizes.push(blob.size);
        }
        return { type: background.type, sizes };
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
    }, mime);
    expect(result.type).toBe(mime);
    expect(result.sizes.every((size) => size > 1000)).toBe(true);
  });
