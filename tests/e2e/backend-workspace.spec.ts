import { expect, test } from '@playwright/test';
import {
  apiUser,
  chooseMainClan,
  loginApi,
  mainGraph,
  noPersistedTokens,
  stitchContracts,
  writesOf,
} from '../support/stitch-api-fixture';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode intercepted contracts, not live backend or production-ACL evidence.',
);
// Geometry is measured on the settled drawing; the tree's motion has its own spec.
test.use({ reducedMotion: 'reduce' });

test('Stitch tree preserves historical partners, exact parentage and year-only dates without desktop overflow', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await stitchContracts(page);
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.getByRole('heading', { name: 'Cây gia phả', exact: true })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.locator('#api-tree-member-1').click();
  const panel = page.locator('.genealogy-member-panel');
  await expect(panel).toContainText('Trần Thị Ngọc');
  await expect(panel).toContainText('ly hôn');
  await expect(panel).toContainText('Lê Thị Lan');
  await expect(panel).toContainText('1940');
  await expect(panel).toContainText('Quảng Nam');
  await expect(panel).not.toContainText('01/01/1940');
  await page.locator('#api-tree-member-4').click();
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Cha$/ }) }),
  ).toContainText('Nguyễn Văn Khải');
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Mẹ$/ }) }),
  ).toContainText('Trần Thị Ngọc');
  await page.locator('#api-tree-member-5').click();
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Mẹ$/ }) }),
  ).toContainText('Lê Thị Lan');
  const geometry = await page.locator('.api-tree-canvas').evaluate((canvas) => {
    const cards = [...canvas.querySelectorAll<HTMLElement>('.api-tree-person')].map((card) =>
      card.getBoundingClientRect(),
    );
    const paths = [...canvas.querySelectorAll<SVGPathElement>('svg path')];
    const svgRect = canvas.querySelector('svg')!.getBoundingClientRect();
    const card = (id: number) =>
      canvas.querySelector<HTMLElement>(`#api-tree-member-${id}`)!.getBoundingClientRect();
    // Each child hangs from the line of exactly its two parents: the stem leaves the heart
    // between their cards and the child's drop ends on the top of the child's card.
    const parentageErrors = [
      [1, 2, 4],
      [1, 3, 5],
    ].map(([fatherId, motherId, childId]) => {
      const pair = [card(fatherId!), card(motherId!)].sort((a, b) => a.left - b.left);
      const child = card(childId!);
      const origin = {
        x: (pair[0]!.right + pair[1]!.left) / 2 - svgRect.left,
        y: pair[0]!.top + pair[0]!.height / 2 - svgRect.top,
      };
      const target = { x: child.left + child.width / 2 - svgRect.left, y: child.top - svgRect.top };
      const drop = canvas.querySelector<SVGPathElement>(
        `.tree-lineage > path[data-tree-child="${childId}"]`,
      );
      const line = drop?.parentElement;
      const trunk = line?.querySelector<SVGPathElement>(':scope > path:not([data-tree-child])');
      const parents = (line?.getAttribute('data-tree-parents') ?? '').split(',').map(Number);
      if (!drop || !trunk) return Number.POSITIVE_INFINITY;
      if ([...parents].sort().join() !== [fatherId, motherId].sort().join())
        return Number.POSITIVE_INFINITY;
      const start = trunk.getPointAtLength(0);
      const end = drop.getPointAtLength(drop.getTotalLength());
      return (
        Math.abs(start.x - origin.x) +
        Math.abs(start.y - origin.y) +
        Math.abs(end.x - target.x) +
        Math.abs(end.y - target.y)
      );
    });
    return {
      overlap: cards.some((a, i) =>
        cards
          .slice(i + 1)
          .some(
            (b) =>
              a.left < b.right - 1 &&
              a.right > b.left + 1 &&
              a.top < b.bottom - 1 &&
              a.bottom > b.top + 1,
          ),
      ),
      invalidPath: paths.some((path) => /NaN|Infinity/.test(path.getAttribute('d') ?? '')),
      lineagePaths: canvas.querySelectorAll('.tree-lineage').length,
      marriagePaths: canvas.querySelectorAll('.tree-marriage-line').length,
      maxParentageError: Math.max(...parentageErrors),
    };
  });
  expect(geometry).toMatchObject({ overlap: false, invalidPath: false, marriagePaths: 2 });
  expect(geometry.lineagePaths).toBeGreaterThanOrEqual(2);
  expect(geometry.maxParentageError).toBeLessThan(1);
  await expect(page.getByRole('link', { name: 'Chỉnh sửa hồ sơ', exact: true })).toHaveCount(0);
  await noPersistedTokens(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false,
  );
  await expect
    .poll(() =>
      page.locator('.genealogy-workspace').evaluate((node) => node.getBoundingClientRect().width),
    )
    .toBeGreaterThan(650);
  await page.screenshot({
    path: testInfo.outputPath('desktop-stitch-api-tree.png'),
    fullPage: true,
  });
  await page
    .locator('.genealogy-scroll')
    .screenshot({ path: testInfo.outputPath('native-stitch-family-graph.png') });
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('tree tools stay inside the card at laptop widths and a fitted drawing sits in the middle', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  const toolbarProblems = () =>
    page.locator('.genealogy-toolbar').evaluate((bar) => {
      const box = bar.getBoundingClientRect();
      const controls = [
        ...bar.querySelectorAll<HTMLElement>(
          '.genealogy-search, .api-tree-scope, .genealogy-zoom, .genealogy-fit, .genealogy-center',
        ),
      ].map((element) => ({
        name: element.className.split(' ')[0]!,
        rect: element.getBoundingClientRect(),
      }));
      const problems: string[] = [];
      for (const { name, rect } of controls) {
        if (rect.width < 30) problems.push(`${name} squeezed to ${Math.round(rect.width)}px`);
        if (rect.left < box.left - 0.5 || rect.right > box.right + 0.5)
          problems.push(`${name} leaves the card`);
      }
      controls.forEach((a, index) =>
        controls.slice(index + 1).forEach((b) => {
          if (
            a.rect.left < b.rect.right - 1 &&
            a.rect.right > b.rect.left + 1 &&
            a.rect.top < b.rect.bottom - 1 &&
            a.rect.bottom > b.rect.top + 1
          )
            problems.push(`${a.name} overlaps ${b.name}`);
        }),
      );
      return problems;
    });
  // 1093 ≈ a 1366px laptop at 125 %; 841–960 ≈ a window beside another one.
  for (const width of [1440, 1280, 1093, 960, 841]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await toolbarProblems(), `${width}px, whole tree`).toEqual([]);
  }
  // A narrower scope adds “Số đời hiển thị”: the tools wrap instead of squeezing the search.
  await page.locator('#api-tree-member-1').click();
  await page.getByRole('combobox', { name: 'Phạm vi hiển thị' }).selectOption('FAMILY');
  await expect(page.getByRole('combobox', { name: 'Số đời hiển thị' })).toBeVisible();
  for (const width of [1440, 1280, 1093, 960, 841]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await toolbarProblems(), `${width}px, family scope`).toEqual([]);
  }
  await page.getByRole('combobox', { name: 'Phạm vi hiển thị' }).selectOption('all');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
  const fittedOffset = () =>
    page.locator('.genealogy-scroll').evaluate((scroll) => {
      const style = getComputedStyle(scroll);
      const outer = scroll.getBoundingClientRect();
      const drawing = scroll.querySelector('.api-tree-canvas')!.getBoundingClientRect();
      const left = outer.left + scroll.clientLeft + parseFloat(style.paddingLeft);
      const top = outer.top + scroll.clientTop + parseFloat(style.paddingTop);
      const width =
        scroll.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const height =
        scroll.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      return {
        fits: drawing.width <= width + 0.5 && drawing.height <= height + 0.5,
        x: Math.abs(drawing.left + drawing.width / 2 - (left + width / 2)),
        y: Math.abs(drawing.top + drawing.height / 2 - (top + height / 2)),
      };
    });
  // Fit animates scale: assert the settled geometry, not the first animation frame.
  await expect
    .poll(async () => {
      const offset = await fittedOffset();
      return offset.fits && offset.x < 1.5 && offset.y < 1.5;
    })
    .toBe(true);
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('a new scope, person or depth keeps the tools and the drawing on screen until the server answers', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  // Holds scoped graph reads (focusMemberId) until the test lets them through.
  const scoped: string[] = [];
  let hold: Promise<void> | null = null;
  let release = () => {};
  const holdNext = () => {
    hold = new Promise<void>((resolve) => (release = resolve));
  };
  state.graphOverride = async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.has('focusMemberId')) {
      scoped.push(`${query.get('focusMemberId')}:${query.get('direction')}:${query.get('depth')}`);
      if (hold) await hold;
    }
    await route.fulfill({ json: { status: 200, data: mainGraph() } }).catch(() => {});
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  const drawing = page.getByRole('region', { name: 'Sơ đồ gia phả' });
  const steady = async () => {
    await expect(drawing).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.api-tree-updating')).toHaveCount(0);
    await expect(page.locator('.api-tree-canvas')).toHaveCSS('filter', 'none');
  };
  const keptOnScreen = async (person: string) => {
    await expect(drawing).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.api-tree-updating')).toHaveText('Đang cập nhật sơ đồ…');
    // The previous drawing stays, dimmed and not clickable, under the note.
    await expect(page.locator('.api-tree-canvas')).toHaveCSS('filter', 'opacity(0.45)');
    await expect(page.locator('.content-skeleton')).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Phạm vi hiển thị' })).toBeVisible();
    await expect(page.locator('.api-tree-person')).toHaveCount(6);
    await expect(page.locator('.genealogy-member-panel h2')).toHaveText(person);
  };
  await page.locator('#api-tree-member-1').click();
  await steady();

  holdNext();
  await page.getByRole('combobox', { name: 'Phạm vi hiển thị' }).selectOption('FAMILY');
  await expect.poll(() => scoped.at(-1)).toBe('1:FAMILY:3');
  await keptOnScreen('Nguyễn Văn Khải');
  await expect(page.getByRole('combobox', { name: 'Số đời hiển thị' })).toBeVisible();
  release();
  await steady();

  // Inside a scope, picking another person re-reads the family around that person.
  holdNext();
  await page.locator('#api-tree-member-4').click();
  await expect.poll(() => scoped.at(-1)).toBe('4:FAMILY:3');
  await keptOnScreen('Nguyễn Minh Quân');
  release();
  await steady();

  holdNext();
  await page.getByRole('combobox', { name: 'Số đời hiển thị' }).selectOption('5');
  await expect.poll(() => scoped.at(-1)).toBe('4:FAMILY:5');
  await keptOnScreen('Nguyễn Minh Quân');
  release();
  await steady();
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('a scope the server cannot load offers the whole tree again instead of a dead end', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  state.graphOverride = async (route) => {
    if (new URL(route.request().url()).searchParams.has('focusMemberId'))
      return route.fulfill({
        status: 500,
        json: { status: 500, errorCode: 'INTERNAL_ERROR', message: 'Unavailable' },
      });
    return route.fulfill({ json: { status: 200, data: mainGraph() } });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.locator('#api-tree-member-1').click();
  await page.getByRole('combobox', { name: 'Phạm vi hiển thị' }).selectOption('ANCESTORS');
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  await page.getByRole('button', { name: 'Xem toàn bộ cây', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await expect(page.getByRole('combobox', { name: 'Phạm vi hiển thị' })).toHaveValue('all');
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('Stitch relationship lookup uses the server result and both directional terms', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  await loginApi(page, '/relationships');
  await chooseMainClan(page);
  for (const [label, name] of [
    ['Người thứ nhất', 'Nguyễn Minh Quân'],
    ['Người thứ hai', 'Nguyễn Gia Bảo'],
  ]) {
    const picker = page.getByRole('combobox', { name: label, exact: true });
    await picker.click();
    await picker.fill(name!);
    await page.getByRole('option', { name: new RegExp(name!) }).click();
  }
  await page.getByRole('button', { name: 'Tìm quan hệ', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Em trai cùng cha khác mẹ', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.relationship-conclusion')).toContainText('Anh trai cùng cha khác mẹ');
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Minh Quân' }),
  ).toContainText('Trần Thị Ngọc');
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Gia Bảo' }),
  ).toContainText('Lê Thị Lan');
  // Along the path each person says how the first one calls them: the father is asked for too.
  await expect(page.locator('.relationship-path .relationship-calls')).toHaveText([
    'Người thứ nhất',
    'gọi là Cha',
    'gọi là Em trai cùng cha khác mẹ',
  ]);
  const asked = state.requests.filter((request) => request.path.endsWith('/kinship'));
  expect(asked.map((request) => new URLSearchParams(request.query).get('toMemberId'))).toEqual([
    '5',
    '1',
  ]);
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('switching authorized trees and clans clears the previous private graph', async ({ page }) => {
  const state = await stitchContracts(page);
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.getByRole('combobox', { name: 'Chọn cây gia phả', exact: true }).selectOption('12');
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Phúc');
  await expect(page.locator('.api-tree-person')).not.toContainText('Nguyễn Văn Khải');
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect(page.getByRole('combobox', { name: 'Chọn cây gia phả', exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Trần$/ })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Hùng');
  await expect(page.locator('.api-tree-person')).not.toContainText('Trần Văn Phúc');
  expect(state.requests.some((request) => request.path === '/family-trees/41/graph')).toBe(true);
  expect(state.unknown).toEqual([]);
});

for (const status of [403, 404]) {
  test(`remembered clan denied with ${status} never displays cached graph or fallback fixtures`, async ({
    page,
  }) => {
    const state = await stitchContracts(page);
    state.access.set(1, status);
    await page.addInitScript(
      (id) => localStorage.setItem(`vietlineage.api.clan.${id}`, '1'),
      String(apiUser.id),
    );
    await loginApi(page);
    await expect(page.getByRole('alert')).toContainText('Bạn chưa là thành viên');
    await expect(page.locator('.api-tree-person')).toHaveCount(0);
    await expect(page.getByText('Nguyễn Văn Khải', { exact: true })).toHaveCount(0);
    expect(state.requests.filter((request) => request.path.includes('/graph'))).toEqual([]);
    expect(state.requests.filter((request) => request.path === '/clans/1/members')).toEqual([]);
    expect(writesOf(state)).toEqual([]);
    expect(state.unknown).toEqual([]);
  });
}

test('late graph response cannot reappear after a switch to another allowed clan', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  let release!: () => void;
  let requested = false;
  let completed = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  state.graphOverride = async (route, treeId) => {
    if (treeId === 11) {
      requested = true;
      await gate;
      await route.fulfill({ json: { status: 200, data: mainGraph() } }).catch(() => {});
      completed = true;
    } else
      await route.fulfill({
        json: { status: 200, data: { ...mainGraph(treeId), nodes: [], edges: [] } },
      });
  };
  await loginApi(page);
  await chooseMainClan(page);
  await expect.poll(() => requested).toBe(true);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Chưa có thành viên', exact: true }),
  ).toBeVisible();
  release();
  await expect.poll(() => completed).toBe(true);
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  await expect(page.getByText('Nguyễn Văn Khải', { exact: true })).toHaveCount(0);
  expect(state.unknown).toEqual([]);
});

test('a mismatched graph treeId is rejected on the Stitch tree route', async ({ page }) => {
  const state = await stitchContracts(page);
  state.graphOverride = (route) => route.fulfill({ json: { status: 200, data: mainGraph(99) } });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.getByRole('alert')).toContainText('không thuộc cây gia phả đang xem');
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  expect(state.unknown).toEqual([]);
});

test('hasMore from the server is visibly marked as a partial tree even without limitReached', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  state.graphOverride = (route) =>
    route.fulfill({
      json: { status: 200, data: { ...mainGraph(), hasMore: true } },
    });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await expect(page.locator('.genealogy-note')).toContainText('Sơ đồ chỉ hiển thị một phần cây.');
  await expect(page.locator('.genealogy-page-heading')).toContainText(
    '6 người đang hiển thị · còn phần chưa tải',
  );
  expect(state.unknown).toEqual([]);
});
