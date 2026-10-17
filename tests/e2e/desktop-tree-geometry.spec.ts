import { expect, test, type Page } from '@playwright/test';
import { membersFixture } from '../../src/features/members/data';
import type { Member } from '../../src/features/members/types';
import { signInAccount } from './auth-helpers';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'chromium',
    'Desktop geometry audit',
  );
});

async function openTree(page: Page) {
  await page.goto('/tree');
  await expect(page.getByRole('heading', { name: 'Cây gia phả', exact: true })).toBeVisible();
  await expect(page.locator('[data-tree-child="hung"]')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
}

async function expectPortsAttached(page: Page, expected = 5) {
  await expect(page.locator('[data-tree-child]')).toHaveCount(expected);
  await expect
    .poll(
      async () =>
        page.locator('[data-tree-child]').evaluateAll((paths) =>
          Math.max(
            ...paths.map((element) => {
              const path = element as SVGPathElement;
              const point = path.getPointAtLength(path.getTotalLength());
              const matrix = path.getScreenCTM()!;
              const endpoint = new DOMPoint(point.x, point.y).matrixTransform(matrix);
              const member = document
                .getElementById(`tree-member-${path.dataset.treeChild}`)!
                .getBoundingClientRect();
              return Math.max(
                Math.abs(endpoint.x - member.left - member.width / 2),
                Math.abs(endpoint.y - member.top),
              );
            }),
          ),
        ),
      {
        message:
          'Every bloodline drop must meet its biological child card top centre, including at CSS zoom',
      },
    )
    .toBeLessThan(1.25);
}

async function seedStressFamily(page: Page) {
  const base = membersFixture.find((member) => member.id === 'an')!;
  const additions: Member[] = Array.from({ length: 5 }, (_, index) => ({
    ...base,
    id: `stress-child-${index}`,
    fullName: `Nguyễn Đình Người Con ${index + 1}`,
    birthDate: `199${index + 3}-01-01`,
  }));
  additions.push(
    {
      ...base,
      id: 'stress-partner',
      fullName: 'Người phối ngẫu thử nghiệm',
      fatherId: undefined,
      motherId: undefined,
      spouseId: 'stress-child-0',
    },
    {
      ...base,
      id: 'stress-grandchild',
      fullName: 'Nguyễn Đình Cháu Thử Nghiệm',
      birthDate: '2020-01-01',
      generation: 4,
      fatherId: 'stress-child-0',
      motherId: 'stress-partner',
    },
    {
      ...base,
      id: 'single-parent',
      fullName: 'Một quan hệ mẹ đã ghi nhận',
      fatherId: undefined,
      motherId: 'ha',
    },
    {
      ...base,
      id: 'disconnected',
      fullName: 'Thành viên chưa có liên kết',
      fatherId: undefined,
      motherId: undefined,
    },
  );
  additions[0].spouseId = 'stress-partner';
  const updates = [
    {
      ...membersFixture.find((member) => member.id === 'hung')!,
      fullName:
        'Nguyễn Đình Hùng Với Họ Tên Rất Dài Để Kiểm Tra Căn Chỉnh Chính Xác Đường Nối Khi Nội Dung Xuống Nhiều Dòng',
    },
  ];
  await page.evaluate(
    ({ additions, updates }) => {
      localStorage.setItem('vietlineage.demo.v1.members', JSON.stringify(additions));
      localStorage.setItem(
        'vietlineage.demo.v1.member-state',
        JSON.stringify({ updates, proposals: [] }),
      );
    },
    { additions, updates },
  );
}

test('bloodline drops meet individual cards and marriage unions remain separate at desktop widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await openTree(page);
  await expect(page.locator('[data-tree-marriage]')).toHaveCount(3);
  const description = await page.locator('#tree-parents-hung').boundingBox();
  expect(description!.width).toBeLessThanOrEqual(1);
  expect(description!.height).toBeLessThanOrEqual(1);
  await expectPortsAttached(page);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
    await expectPortsAttached(page);
    const fittedZoom = await page.locator('.genealogy-zoom > span').textContent();
    await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
    await expect(page.locator('.genealogy-zoom > span')).toHaveText(fittedZoom!);
    await expect
      .poll(
        () =>
          page.locator('.genealogy-scroll').evaluate((element) => {
            const viewport = element.getBoundingClientRect();
            return [...element.querySelectorAll('.tree-person')].every((person) => {
              const card = person.getBoundingClientRect();
              return (
                card.left >= viewport.left - 1 &&
                card.right <= viewport.right + 1 &&
                card.top >= viewport.top - 1 &&
                card.bottom <= viewport.bottom + 1
              );
            });
          }),
        { message: 'Fit must reveal all member cards, not just update the percentage label' },
      )
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const marriageEndpoints = await page.locator('[data-tree-marriage]').evaluateAll((elements) =>
      elements.map((element) => {
        const path = element as SVGPathElement;
        const pair = path.dataset.treeMarriage!.split(':');
        const boxes = pair
          .map((id) => document.getElementById(`tree-member-${id}`)!.getBoundingClientRect())
          .sort((left, right) => left.left - right.left);
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        const matrix = path.getScreenCTM()!;
        const first = new DOMPoint(start.x, start.y).matrixTransform(matrix);
        const last = new DOMPoint(end.x, end.y).matrixTransform(matrix);
        return {
          startGap: Math.abs(first.x - boxes[0].right),
          endGap: Math.abs(last.x - boxes[1].left),
        };
      }),
    );
    expect(marriageEndpoints.every((pair) => pair.startGap < 1.25 && pair.endGap < 1.25)).toBe(
      true,
    );
    await page.screenshot({
      path: test.info().outputPath(`tree-after-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('zoom limits, selection, Back/Forward and reduced motion do not detach connectors', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await openTree(page);
  for (let index = 0; index < 5; index += 1)
    await page.getByRole('button', { name: 'Phóng to cây', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Phóng to cây', exact: true })).toBeDisabled();
  await expect(page.locator('.genealogy-zoom > span')).toHaveText('150%');
  await expectPortsAttached(page);
  await page.getByRole('combobox', { name: 'Tìm thành viên trên cây' }).selectOption('ha');
  await expect(page.locator('#tree-member-ha')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.genealogy-selected-avatar h2')).toHaveText('Nguyễn Đình Hà');
  await expectPortsAttached(page);
  await page.getByRole('combobox', { name: 'Tìm thành viên trên cây' }).selectOption('nam');
  await page.goBack();
  await expect(page.locator('#tree-member-ha')).toHaveAttribute('aria-pressed', 'true');
  await page.goForward();
  await expect(page.locator('#tree-member-nam')).toHaveAttribute('aria-pressed', 'true');
  for (let index = 0; index < 14; index += 1)
    await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Thu nhỏ cây', exact: true })).toBeDisabled();
  await expect(page.locator('.genealogy-zoom > span')).toHaveText('10%');
  await expectPortsAttached(page);
  const movement = await page.locator('.tree-person').evaluateAll((elements) =>
    elements.some((element) => {
      const style = getComputedStyle(element);
      return style.transform !== 'none' || style.animationName !== 'none';
    }),
  );
  expect(movement).toBe(false);
  await page.getByRole('combobox', { name: 'Tìm thành viên trên cây' }).selectOption('');
  await expect(page).toHaveURL(/\/tree\?focus=$/);
  await expect(page.locator('.tree-person[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator('.genealogy-context-bar')).toContainText('Chưa chọn thành viên');
  await expect(page.locator('.genealogy-panel-empty')).toBeVisible();
  await expect(page.locator('.genealogy-selected-avatar')).toHaveCount(0);
  await expectPortsAttached(page);
});

test('long names, unequal subtrees, single-parent records and disconnected members retain accurate geometry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await seedStressFamily(page);
  await openTree(page);
  await expect(page.locator('.tree-person')).toHaveCount(18);
  await expectPortsAttached(page, 12);
  const parentSet = await page
    .locator('[data-tree-child="single-parent"]')
    .evaluate((element) => element.parentElement!.getAttribute('data-tree-parents'));
  expect(JSON.parse(parentSet!)).toEqual(['ha']);
  const startIsMother = await page
    .locator('[data-tree-child="single-parent"]')
    .evaluate((element) => {
      const trunk = element.parentElement!.querySelector('.tree-lineage-trunk') as SVGPathElement;
      const point = trunk.getPointAtLength(0);
      const start = new DOMPoint(point.x, point.y).matrixTransform(trunk.getScreenCTM()!);
      const mother = document.getElementById('tree-member-ha')!.getBoundingClientRect();
      return (
        Math.abs(start.x - mother.left - mother.width / 2) < 1.25 &&
        Math.abs(start.y - mother.bottom) < 1.25
      );
    });
  expect(startIsMother).toBe(true);
  await expect(page.locator('[data-tree-child="disconnected"]')).toHaveCount(0);
  await expect(page.locator('.tree-layout-notice')).toHaveCount(0);
  expect(
    await page
      .locator('#tree-member-hung')
      .evaluate((element) => element.getBoundingClientRect().height),
  ).toBeGreaterThan(94);
  const overlaps = await page.locator('.tree-person').evaluateAll((elements) => {
    const boxes = elements.map((element) => element.getBoundingClientRect());
    return boxes.some((box, index) =>
      boxes
        .slice(index + 1)
        .some(
          (other) =>
            Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 &&
            Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1,
        ),
    );
  });
  expect(overlaps).toBe(false);
  await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
  await expectPortsAttached(page, 12);
  await page.screenshot({
    path: test.info().outputPath('tree-stress-fit-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('connector observer follows asynchronous font/content resizing without hover motion', async ({
  page,
}) => {
  await signInAccount(page);
  await openTree(page);
  await page.addStyleTag({ content: '.tree-person-copy strong { font-size: 20px !important; }' });
  await expectPortsAttached(page);
  const cardPosition = () =>
    page.locator('#tree-member-hung').evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const origin = element.closest('.genealogy-tree-scale')!.getBoundingClientRect();
      return {
        x: rect.left - origin.left,
        y: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      };
    });
  const box = await cardPosition();
  await page.locator('#tree-member-hung').hover();
  expect(await cardPosition()).toEqual(box);
  await expectPortsAttached(page);
});

test('canvas keyboard and pointer panning stay usable without stealing member-card clicks', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAccount(page);
  await openTree(page);
  const viewport = page.getByRole('region', { name: 'Sơ đồ gia phả', exact: true });
  await viewport.evaluate((element) => {
    element.scrollLeft = 0;
    element.scrollTop = 0;
  });
  await viewport.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const region = await viewport.boundingBox();
  const before = await viewport.evaluate((element) => element.scrollLeft);
  await page.mouse.move(region!.x + 160, region!.y + 20);
  await page.mouse.down();
  await page.mouse.move(region!.x + 60, region!.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(before);
  await expect(viewport).not.toHaveClass(/genealogy-scroll--panning/);
  await page.locator('#tree-member-ha').click();
  await expect(page.locator('#tree-member-ha')).toHaveAttribute('aria-pressed', 'true');
  await expectPortsAttached(page);
});
