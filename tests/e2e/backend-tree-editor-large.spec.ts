import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import {
  answer,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';
import { openTreeTool } from '../support/tree-tools';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Fictional API responses only.');
test.use({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'reduce',
  // Keep action diagnostics without repeatedly capturing the 500-profile DOM.
  trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false, sources: true },
});

test('500 permitted profiles remain navigable and editable at both zoom limits without modifying genealogy', async ({
  page,
}, info) => {
  // Budget the full 19-step zoom stress case on shared CI; individual load/move guards stay strict.
  test.setTimeout(180_000);
  const rec = recording('owner');
  const errors = watchConsole(page);
  const baseProfile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const nodes = Array.from({ length: 500 }, (_, index) => ({
    id: 2000 + index,
    fullName: `Nguyễn — hồ sơ thử ${index + 1}`,
    gender: 'MALE',
    birthYear: 1750 + Math.floor(Math.log2(index + 1)) * 25,
    lifeStatus: 'ALIVE',
    archived: false,
  }));
  const edges = nodes.slice(1).map((child, index) => ({
    id: index + 1,
    version: 0,
    fromMemberId: nodes[Math.floor(index / 2)]!.id,
    toMemberId: child.id,
    type: 'PARENT_CHILD',
    role: 'FATHER',
    kind: 'BIOLOGICAL',
  }));
  const graph = {
    treeId: 3,
    version: 40,
    direction: 'FAMILY',
    depth: 20,
    completeness: 'LIMIT_REACHED',
    limitReached: true,
    hasMore: true,
    nodes,
    edges,
  };
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    'GET /family-trees/3/graph': answer(200, graph),
    ...Object.fromEntries(
      nodes.map((person) => [
        `GET /family-members/${person.id}`,
        answer(200, { ...baseProfile, ...person, familyTreeId: 3, version: 0 }),
      ]),
    ),
  });
  await signIn(page, rec);
  const started = performance.now();
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(500);
  await expect(page.locator('[data-tree-child]')).toHaveCount(499);
  await expect(page.locator('.genealogy-scroll')).not.toHaveAttribute('aria-busy', 'true');
  const initialReadMs = Math.round(performance.now() - started);
  expect(
    initialReadMs,
    'Broad local responsiveness guard, not a cross-machine benchmark',
  ).toBeLessThan(15_000);
  const name = nodes.at(-1)!.fullName;
  await page
    .getByRole('combobox', { name: 'Tìm thành viên trên cây', exact: true })
    .selectOption('2499');
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText(name);
  await openTreeTool(page, 'Sắp xếp bố cục');
  const leaf = page.locator('#api-tree-member-2499');
  const grip = page.getByRole('button', { name: `Di chuyển ${name}`, exact: true });
  const zoomControls = page.locator('.genealogy-zoom');
  const zoomLabel = zoomControls.locator('span');
  const timings: { zoom: number; moveMs: number }[] = [];
  for (const zoom of [0.3, 1.5]) {
    const button = zoomControls.getByRole('button', {
      name: zoom === 0.3 ? 'Thu nhỏ cây' : 'Phóng to cây',
      exact: true,
    });
    const startPercent = zoom === 0.3 ? 100 : 30;
    const targetPercent = zoom * 100;
    const increment = targetPercent > startPercent ? 10 : -10;
    const steps = Math.abs(targetPercent - startPercent) / 10;
    await expect(zoomLabel).toHaveText(`${startPercent}%`);
    // Exercise every 10% step, waiting for the rendered result before the next action.
    for (let step = 1; step <= steps; step++) {
      await expect(button).toBeEnabled();
      await button.click();
      await expect(zoomLabel).toHaveText(`${startPercent + step * increment}%`);
    }
    await expect(button).toBeDisabled();
    await expect(zoomLabel).toHaveText(`${targetPercent}%`);
    const before = await leaf.evaluate((node) => ({
      top: parseFloat((node as HTMLElement).style.top),
      width: parseFloat((node as HTMLElement).style.width),
      renderedWidth: node.getBoundingClientRect().width,
    }));
    expect(before.renderedWidth / before.width).toBeCloseTo(zoom, 2);
    await grip.focus();
    const moveStart = performance.now();
    await grip.press('Shift+ArrowDown');
    await expect
      .poll(() => leaf.evaluate((node) => parseFloat((node as HTMLElement).style.top)))
      .toBeGreaterThan(before.top + 24);
    const moveMs = Math.round(performance.now() - moveStart);
    timings.push({ zoom, moveMs });
    expect(
      moveMs,
      'A bounded presentation move should finish without freezing this desktop',
    ).toBeLessThan(5_000);
    const endpoint = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('#api-tree-member-2499')!;
      const path = document.querySelector<SVGPathElement>('[data-tree-child="2499"]')!;
      const end = path.getPointAtLength(path.getTotalLength());
      return {
        x: end.x,
        y: end.y,
        expectedX: parseFloat(card.style.left) + parseFloat(card.style.width) / 2,
        expectedY: parseFloat(card.style.top),
      };
    });
    expect(endpoint.x).toBeCloseTo(endpoint.expectedX, 1);
    expect(endpoint.y).toBeCloseTo(endpoint.expectedY, 1);
    await expect(page.locator('[data-tree-child]')).toHaveCount(499);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hoàn tác vị trí', exact: true }).click();
    expect(await leaf.evaluate((node) => parseFloat((node as HTMLElement).style.top))).toBe(
      before.top,
    );
  }
  await openTreeTool(page, 'Xuất sơ đồ');
  const dialog = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
  await expect(dialog.getByText('Cây chưa tải đủ dữ liệu.', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Sơ đồ quá lớn cho một ảnh.', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG', exact: true })).toBeDisabled();
  await dialog.getByLabel('Phạm vi', { exact: true }).selectOption('viewport');
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG', exact: true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath('large-500-export-viewport.png') });
  await dialog.getByRole('button', { name: 'Đóng xuất sơ đồ', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
  const observationsPath = info.outputPath('large-tree-observations.json');
  await writeFile(
    observationsPath,
    JSON.stringify({ fictionalProfiles: 500, edges: 499, initialReadMs, timings }, null, 2),
  );
  await info.attach('large-tree-observations.json', {
    contentType: 'application/json',
    path: observationsPath,
  });
});

test('fitting a tree too wide for one screen stops at the smallest zoom and says how to see the rest (N6-8)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const baseProfile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  // 150 fictional people, 7 generations of a binary family: far wider than one 1280 px screen.
  const nodes = Array.from({ length: 150 }, (_, index) => ({
    id: 3000 + index,
    fullName: `Phan Văn Rộng ${index + 1}`,
    gender: 'MALE',
    birthYear: 1800 + Math.floor(Math.log2(index + 1)) * 25,
    lifeStatus: 'ALIVE',
    archived: false,
  }));
  const edges = nodes.slice(1).map((child, index) => ({
    id: index + 1,
    version: 0,
    fromMemberId: nodes[Math.floor(index / 2)]!.id,
    toMemberId: child.id,
    type: 'PARENT_CHILD',
    role: 'FATHER',
    kind: 'BIOLOGICAL',
  }));
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    'GET /family-trees/3/graph': answer(200, {
      treeId: 3,
      version: 41,
      direction: 'FAMILY',
      depth: 20,
      completeness: 'SCOPE_COMPLETE',
      limitReached: false,
      hasMore: false,
      nodes,
      edges,
    }),
    ...Object.fromEntries(
      nodes.map((person) => [
        `GET /family-members/${person.id}`,
        answer(200, { ...baseProfile, ...person, familyTreeId: 3, version: 0 }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(150);
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  // Fitting all 150 would shrink the cards to dots; the view stops at the smallest zoom (30 %).
  await expect(page.locator('.genealogy-zoom span')).toHaveText('30%');
  await expect(page.getByRole('status').filter({ hasText: 'mức thu nhỏ nhất' })).toBeVisible();
  // Showing fewer generations makes it fit again, and the note goes away.
  await page.getByRole('combobox', { name: 'Giới hạn số đời' }).selectOption('3');
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'mức thu nhỏ nhất' })).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});
