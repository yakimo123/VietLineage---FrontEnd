import { expect, test, type Page } from '@playwright/test';
import { administrationFixture } from '../../src/features/administration/data';
import type { PublicPageConfig } from '../../src/features/administration/types';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit'),
);

async function installPublicConfig(page: Page, changes: Partial<PublicPageConfig>) {
  const config = { ...administrationFixture.published, ...changes };
  const state = { ...administrationFixture, published: config, draft: config };
  await page.addInitScript((value) => {
    localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(value));
  }, state);
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
}

async function finishImages(page: Page, selector: string) {
  await expect
    .poll(() =>
      page
        .locator(selector)
        .evaluateAll((images) =>
          images.every(
            (image) =>
              image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
}

async function finishMotion(page: Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => {})),
    );
  });
}

test('public clan keeps its crest, readable desktop identity and sticky navigation', async ({
  page,
}, testInfo) => {
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/families/nguyen-dinh');
    await expect(page.locator('.clan-hero h1')).toHaveText('Dòng họ Nguyễn Đình');
    await page.evaluate(() => document.fonts.ready);
    await finishImages(page, '.clan-header img, .clan-hero img');
    await expect(page.locator('.clan-identity')).toBeVisible();
    await expect(page.locator('.clan-header')).toHaveCSS('position', 'sticky');
    const bounds = await page.locator('.clan-header').evaluate((header) => {
      const identity = header.querySelector('.clan-identity')!.getBoundingClientRect();
      const nav = header.querySelector('.clan-nav')!.getBoundingClientRect();
      return {
        sameRow: identity.y < nav.bottom && nav.y < identity.bottom,
        gap: nav.x - identity.right,
      };
    });
    expect(!bounds.sameRow || bounds.gap >= 0).toBe(true);
    await noOverflow(page);
    await finishMotion(page);
    await page.screenshot({ path: testInfo.outputPath(`clan-hero-after-${width}.png`) });
    await page.locator('.clan-nav').getByRole('link', { name: 'Sự kiện', exact: true }).click();
    await expect(page.locator('#su-kien')).toBeFocused();
    await expect
      .poll(() =>
        page.locator('.clan-header').evaluate((header) => header.getBoundingClientRect().top),
      )
      .toBe(0);
    expect(
      await page.locator('#su-kien').evaluate((section) => {
        const header = document.querySelector('.clan-header')!.getBoundingClientRect();
        return section.getBoundingClientRect().top >= header.bottom - 1;
      }),
    ).toBe(true);
    await finishImages(page, '.clan-event-grid img');
    await finishMotion(page);
    if (width === 1440)
      await page.screenshot({ path: testInfo.outputPath('clan-events-after-1440.png') });
  }
});

test('maximum configured text and failed custom images remain contained and recover locally', async ({
  page,
}, testInfo) => {
  const name = `Dòng họ ${'NguyễnĐình'.repeat(10)}`.slice(0, 100);
  const slogan = 'GìnGiữCộiNguồn'.repeat(15).slice(0, 180);
  const hometown = 'ĐịaDanhGiaTộc'.repeat(15).slice(0, 150);
  const description = 'KýỨcGiaĐình'.repeat(65).slice(0, 600);
  await installPublicConfig(page, {
    name,
    slogan,
    hometown,
    description,
    cover: '/assets/unavailable-clan-cover.jpg',
    logo: '/assets/unavailable-clan-logo.png',
  });
  await page.route('**/assets/unavailable-clan-*', (route) => route.abort());
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero h1')).toHaveText(name);
  await finishImages(page, '.clan-hero img');
  await expect(page.locator('.clan-hero-cover')).toHaveAttribute(
    'src',
    '/assets/stitch-hero-temple.jpg',
  );
  await expect(page.locator('.clan-hero-inner > img')).toHaveAttribute(
    'src',
    '/assets/stitch-logo.png',
  );
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await noOverflow(page);
    expect(
      await page
        .locator('.clan-identity, .clan-hero-inner, .clan-stat-strip, .clan-about > div')
        .evaluateAll((elements) =>
          elements
            .filter((element) => element.scrollWidth > element.clientWidth + 1)
            .map((element) => ({
              className: element.className,
              scroll: element.scrollWidth,
              client: element.clientWidth,
            })),
        ),
    ).toEqual([]);
  }
  await finishMotion(page);
  await page.screenshot({ path: testInfo.outputPath('clan-long-identity-1920.png') });
  await page.locator('.clan-nav').getByRole('link', { name: 'Giới thiệu', exact: true }).click();
  await expect(page.locator('#gioi-thieu')).toBeFocused();
  await noOverflow(page);
});

test('gallery lightboxes open every public image and return keyboard focus', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/families/nguyen-dinh#thu-vien');
  const gallery = page.locator('.clan-heritage-grid');
  await expect(gallery).toBeVisible();
  await finishImages(page, '.clan-heritage-grid img');
  const captions = [
    'Kiến trúc từ đường truyền thống',
    'Khoảnh khắc nghi lễ tưởng niệm',
    'Gìn giữ nếp nhà qua các thế hệ',
    'Không khí ngày hội sum họp',
  ];
  for (const caption of captions) {
    const opener = gallery.getByRole('button', { name: caption, exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: caption, exact: true });
    await expect(dialog).toBeVisible();
    const close = dialog.getByRole('button', { name: 'Đóng', exact: true });
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await finishImages(page, '.clan-story-modal img');
    await noOverflow(page);
    if (caption === captions[0])
      await page.screenshot({ path: testInfo.outputPath('clan-gallery-dialog-1440.png') });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await opener.hover();
    await expect(opener.locator('img')).toHaveCSS('transform', 'none');
  }
  expect(
    await page
      .locator('.clan-page')
      .evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('hidden sections have no dangling navigation or private data in public projection', async ({
  page,
}, testInfo) => {
  await installPublicConfig(page, {
    sections: administrationFixture.published.sections.map((section) => ({
      ...section,
      visible: ['notice', 'about', 'contact'].includes(section.id),
    })),
    showHeroLogo: false,
    showBadge: false,
    slogan: '',
  });
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero h1')).toBeVisible();
  await expect(page.locator('#pha-he, #lich-su, #su-kien, #thu-vien')).toHaveCount(0);
  await expect(page.locator('.clan-hero .inline-actions > a')).toHaveCount(0);
  await expect(page.locator('.clan-hero-inner > img')).toHaveCount(0);
  await expect(page.locator('.clan-nav').getByRole('link')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Thư viện di sản', exact: true })).toHaveCount(0);
  await expect(page.locator('.clan-stat-strip > div').first()).toHaveText(
    '5Trích lục được chia sẻ',
  );
  await expect(page.locator('.clan-page')).not.toContainText('09/10/1937');
  await expect(page.locator('.clan-page')).not.toContainText('Thông tin liên hệ cá nhân');
  await noOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('clan-hidden-sections-1440.png') });
  await page
    .locator('.clan-nav')
    .getByRole('link', { name: 'Tham gia dòng họ', exact: true })
    .click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ffamilies%2Fnguyen-dinh%2Fjoin$/);
  await expect(page.getByRole('heading', { name: 'Chào mừng trở về', exact: true })).toBeVisible();
});

test('repeated section navigation focuses the target without reloading the document', async ({
  page,
}) => {
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero h1')).toBeVisible();
  const loadIdentity = await page.evaluate(() => performance.timeOrigin);
  const treeLink = page
    .locator('.clan-nav')
    .getByRole('link', { name: 'Gia phả công khai', exact: true });
  await treeLink.click();
  await expect(page.locator('#pha-he')).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await treeLink.click();
  await expect(page.locator('#pha-he')).toBeFocused();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(loadIdentity);
  await expect(page.locator('[data-public-member]')).toHaveCount(5);
  await expect(page.locator('[data-public-relationship="parent"]')).toHaveCount(3);
  await noOverflow(page);
});
