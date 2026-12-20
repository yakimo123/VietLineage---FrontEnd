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
import { findOnTree, openTreeTool } from '../support/tree-tools';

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
  // P1-9: too large to read whole, it opens on Đời 1–3; everyone is one click away.
  await expect(page.locator('.api-tree-person')).toHaveCount(7);
  await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(500);
  await expect(page.locator('[data-tree-child]')).toHaveCount(499);
  await expect(page.locator('.genealogy-scroll')).not.toHaveAttribute('aria-busy', 'true');
  const initialReadMs = Math.round(performance.now() - started);
  expect(
    initialReadMs,
    'Broad local responsiveness guard, not a cross-machine benchmark',
  ).toBeLessThan(15_000);
  const name = nodes.at(-1)!.fullName;
  await findOnTree(page, name);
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
  // P1-9: it opens on Đời 1–3; showing everyone brings back the N6-8 case.
  await expect(page.locator('.api-tree-person')).toHaveCount(7);
  await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(150);
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  // Fitting all 150 would shrink the cards to dots; the view stops at the smallest zoom (30 %).
  await expect(page.locator('.genealogy-zoom span')).toHaveText('30%');
  await expect(page.getByRole('status').filter({ hasText: 'mức thu nhỏ nhất' })).toBeVisible();
  // Showing fewer generations makes it fit again, and the note goes away.
  await page.getByRole('button', { name: 'Chú thích', exact: true }).click();
  await page.getByRole('combobox', { name: 'Giới hạn số đời' }).selectOption('3');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'mức thu nhỏ nhất' })).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a tree too large to read opens on three generations and the reader’s own branch, with a minimap and search by name (P1-9)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const errors = watchConsole(page);
  const baseProfile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  // 150 fictional people, a binary family over 8 generations: far too wide for one screen.
  const nodes = Array.from({ length: 150 }, (_, index) => ({
    id: 4000 + index,
    fullName: `Trần Văn Nhánh ${index + 1}`,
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
    // The signed-in owner (account 1) is Nhánh 140: Đời 8, under Nhánh 4 of Đời 3.
    'GET /family-trees/3/account-links': answer(
      200,
      paged([
        {
          id: 70,
          version: 1,
          treeId: 3,
          memberId: 4139,
          targetUserId: 1,
          status: 'CONFIRMED',
          confirmedAt: '2026-11-20T08:00:00',
          revokedAt: null,
        },
      ]),
    ),
    'GET /family-trees/3/graph': answer(200, {
      treeId: 3,
      version: 42,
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
  const cards = page.locator('.api-tree-person');
  const note = page.locator('.api-tree-fold-note');
  // Đời 1–3 (7 people) and the 53 people of the reader's own branch, the reader in the middle.
  await expect(cards).toHaveCount(60);
  await expect(note).toContainText('Đang hiện 3 đời đầu và nhánh của bạn');
  await expect(page.locator('#api-tree-member-4139')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#api-tree-member-4139')).toBeInViewport();
  const branch = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(branch('Thu gọn nhánh của Trần Văn Nhánh 4 (53 người)')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(branch('Mở nhánh của Trần Văn Nhánh 5: 30 người')).toHaveText('▸ 30 người');
  await expect(branch('Mở nhánh của Trần Văn Nhánh 6: 30 người')).toBeVisible();
  await expect(branch('Mở nhánh của Trần Văn Nhánh 7: 30 người')).toBeVisible();
  // The minimap shows where the window is on the whole drawing.
  const minimap = page.locator('.api-tree-minimap');
  await expect(minimap).toBeHidden();
  await page.getByRole('button', { name: 'Mở bản đồ cây' }).click();
  await expect(minimap).toBeVisible();
  const mapBox = (await minimap.boundingBox())!;
  expect([Math.round(mapBox.width), Math.round(mapBox.height)]).toEqual([160, 100]);
  await expect(minimap.locator('.api-tree-minimap-view')).toHaveCount(1);

  await branch('Mở nhánh của Trần Văn Nhánh 5: 30 người').click();
  await expect(cards).toHaveCount(90);
  await expect(note).toContainText('Đang hiện 3 đời đầu và 2 nhánh đã mở, có nhánh của bạn');
  // Folding the branch that holds the chosen person moves the choice up to its head.
  await branch('Thu gọn nhánh của Trần Văn Nhánh 4 (53 người)').click();
  await expect(cards).toHaveCount(37);
  await expect(page.locator('#api-tree-member-4003')).toHaveAttribute('aria-pressed', 'true');
  await expect(note).toContainText('Đang hiện 3 đời đầu và 1 nhánh đã mở');

  // Searching by name: type part of it, without accents, and pick from the suggestions.
  for (let step = 0; step < 5; step++)
    await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await expect(page.locator('.genealogy-zoom span')).toHaveText('50%');
  const search = page.getByRole('combobox', { name: 'Tìm thành viên trên cây', exact: true });
  await search.fill('nhanh 127');
  await page.getByRole('option', { name: /Trần Văn Nhánh 127/ }).click();
  await expect(page.locator('.genealogy-zoom span')).toHaveText('100%');
  await expect(page.locator('#api-tree-member-4126')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#api-tree-member-4126')).toBeInViewport();
  await expect(cards).toHaveCount(67);

  // Clicking the minimap's left edge moves the window to the left of the drawing.
  const view = page.locator('.genealogy-scroll');
  const before = await view.evaluate((element) => element.scrollLeft);
  await minimap.click({ position: { x: 4, y: 50 } });
  await expect.poll(() => view.evaluate((element) => element.scrollLeft)).toBeLessThan(before);

  await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  await expect(cards).toHaveCount(150);
  await expect(note).toContainText('Đang hiện đủ 8 đời');
  await page.getByRole('button', { name: 'Thu gọn về 3 đời đầu', exact: true }).click();
  // The chosen person's branch stays open.
  await expect(cards).toHaveCount(37);
  await expect(page.locator('#api-tree-member-4126')).toHaveAttribute('aria-pressed', 'true');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('a wide tree that folding would barely shorten opens whole, as on the Họ Trần demo (P1-9)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const baseProfile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  // A founder, 14 children and 14 grandchildren side by side, and one great-grandchild: too wide
  // for the view at 30 %, yet folding Đời 4 would hide a single person.
  const person = (id: number, name: string, birthYear: number) => ({
    id,
    fullName: name,
    gender: 'MALE',
    birthYear,
    lifeStatus: 'ALIVE',
    archived: false,
  });
  const nodes = [person(5000, 'Trần Văn Cả', 1900)];
  const edges: object[] = [];
  const link = (from: number, to: number) =>
    edges.push({
      id: edges.length + 1,
      version: 0,
      fromMemberId: from,
      toMemberId: to,
      type: 'PARENT_CHILD',
      role: 'FATHER',
      kind: 'BIOLOGICAL',
    });
  for (let index = 1; index <= 14; index++) {
    nodes.push(person(5000 + index, `Trần Văn Con ${index}`, 1930));
    link(5000, 5000 + index);
    nodes.push(person(5100 + index, `Trần Văn Cháu ${index}`, 1960));
    link(5000 + index, 5100 + index);
  }
  nodes.push(person(5200, 'Trần Văn Chắt', 1990));
  link(5101, 5200);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    'GET /family-trees/3/graph': answer(200, {
      treeId: 3,
      version: 43,
      direction: 'FAMILY',
      depth: 20,
      completeness: 'SCOPE_COMPLETE',
      limitReached: false,
      hasMore: false,
      nodes,
      edges,
    }),
    ...Object.fromEntries(
      nodes.map((item) => [
        `GET /family-members/${item.id}`,
        answer(200, { ...baseProfile, ...item, familyTreeId: 3, version: 0 }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(30);
  await expect(page.locator('.api-tree-fold-note')).toHaveCount(0);
  await expect(page.locator('.api-tree-branch')).toHaveCount(0);
  // Seeing it all still takes the minimap or dragging, not a fold that saves one card.
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'mức thu nhỏ nhất' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thu gọn về 3 đời đầu', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Mở bản đồ cây' })).toBeVisible();
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});
