import { expect, test, type Page } from '@playwright/test';
import { stitchScreens } from '../../src/app/routes/stitch-screens';
import { registerAccount, signInAccount } from './auth-helpers';

// Screen titles describe design variants; several real product headings use fixture data.
// Checking the expected heading and exact route catches redirects or generic error pages that
// would pass a weak "there is an h1" smoke test.
const screenHeadings: Readonly<Record<number, string>> = {
  1: 'Ban liên lạc & phân quyền',
  2: 'Chào bạn, Nguyễn Đình An',
  3: 'Tạo sự kiện',
  4: 'Lễ giỗ Tổ Nguyễn Đình',
  5: 'Nguyễn Đình Minh',
  6: 'Nguyễn Đình An',
  7: 'Nguyễn Đình Hùng',
  8: 'Cài đặt riêng tư',
  9: 'Cập nhật thành viên',
  10: 'Thêm thành viên',
  11: 'Cây gia phả',
  12: 'Nguyễn Đình Minh',
  14: 'Nhà cung cấp không được hỗ trợ',
  16: 'Nhà cung cấp không được hỗ trợ',
  17: 'Gìn giữ cội nguồn.',
  18: 'Tạo tài khoản',
  19: 'Quên mật khẩu?',
  20: 'Đặt lại mật khẩu',
  21: 'Phục hồi ảnh AI',
  22: 'Phê duyệt thay đổi',
  23: 'Quản trị dòng họ Nguyễn Đình',
  24: 'Lịch sử hoạt động',
  25: 'Mã QR cá nhân',
  26: 'Danh sách thành viên',
  27: 'Sự kiện dòng họ',
  28: 'Tham gia dòng họ',
  29: 'Thông báo',
  30: 'Tất cả tư liệu',
  31: 'Mỗi gia đình là một câu chuyện đáng được lưu truyền',
  32: 'Dòng họ Nguyễn Đình',
  33: 'Tham gia Dòng họ Nguyễn Đình',
  34: 'Tra cứu Đời & Thế hệ',
  35: 'Tra xưng hô',
  36: 'Tùy chỉnh trang dòng họ công khai',
};

// Run the explicit viewport matrix once. The normal E2E suite also exercises Pixel 7.
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'chromium',
    'Explicit desktop/tablet/phone viewport matrix',
  );
});

async function awaitLocalFonts(page: Page) {
  const fontState = await page.evaluate(async () => {
    const fonts = [400, 500, 600, 700].map((weight) => `${weight} 16px "Be Vietnam Pro"`);
    await Promise.all(fonts.map((font) => document.fonts.load(font)));
    await document.fonts.ready;
    return {
      loaded: fonts.every((font) => document.fonts.check(font)),
      family: getComputedStyle(document.body).fontFamily,
    };
  });
  expect(fontState.loaded, 'All locally bundled Vietnamese font weights must load').toBe(true);
  expect(fontState.family).toContain('Be Vietnam Pro');
}

async function expectNoPageOverflow(page: Page, description: string) {
  const size = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect
    .soft(size.content, `${description}: document overflow`)
    .toBeLessThanOrEqual(size.viewport + 1);
}

for (const width of [320, 768, 1024, 1440, 1920]) {
  test(`36 Stitch routes: ${width}px, loaded assets and top-of-page evidence`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 960 });
    const runtimeErrors: string[] = [];
    page.on('pageerror', (error) => runtimeErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && message.text().includes('VietLineage render error'))
        runtimeErrors.push(message.text());
    });
    await signInAccount(page);

    for (const screen of stitchScreens) {
      await test.step(`${screen.id}: ${screen.title}`, async () => {
        // Google sign-in now happens in one step on /login and /register, so these routes only
        // redirect there; backend-google-link and desktop-navigation check that redirect.
        if (/^\/(login|register)\/google$/.test(screen.path)) return;
        const onboarding = screen.id === 28 || screen.id === 33;
        if (onboarding) await registerAccount(page, `audit-${width}-${screen.id}@example.test`);
        await page.goto(screen.path);
        await expect(page, `${screen.path}: no unintended redirect`).toHaveURL(
          (url) => `${url.pathname}${url.search}` === screen.path,
        );
        await expect(
          page.getByRole('heading', { level: 1, name: screenHeadings[screen.id], exact: true }),
          `${screen.path}: expected product heading`,
        ).toBeVisible();
        await expect(
          page.getByRole('heading', {
            name: /^(Không tìm thấy trang|Chưa tìm thấy trang bạn cần|Không thể mở nội dung|Không có quyền quản trị dòng họ|Bạn không có quyền quản lý sự kiện)$/,
          }),
        ).toHaveCount(0);
        await expect(page.getByText('Đã có lỗi xảy ra', { exact: true })).toHaveCount(0);
        await awaitLocalFonts(page);
        await expectNoPageOverflow(page, `${screen.id}: ${screen.title} at ${width}px`);

        // Scroll lazy assets into view, validate them, then reset to the top for useful evidence.
        for (const asset of await page.locator('img').all()) {
          if (await asset.isVisible()) await asset.scrollIntoViewIfNeeded();
          await expect(asset).toHaveJSProperty('complete', true);
          expect
            .soft(
              await asset.evaluate((element) => (element as HTMLImageElement).naturalWidth),
              `${screen.id}: broken image at ${width}px`,
            )
            .toBeGreaterThan(0);
        }
        await page.evaluate(() => {
          // Lazy image inspection can scroll nested previews, not only the document.
          for (const element of document.querySelectorAll('*')) {
            if (element.scrollTop || element.scrollLeft)
              element.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          }
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        await page.screenshot({
          path: test.info().outputPath(`stitch-${String(screen.id).padStart(2, '0')}-${width}.png`),
          fullPage: false,
          animations: 'disabled',
        });
        if (onboarding) await signInAccount(page);
      });
    }
    expect(runtimeErrors).toEqual([]);
  });
}

test('mobile navigation is modal, traps focus, restores focus and closes on desktop resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await signInAccount(page);
  const opener = page.getByRole('button', { name: 'Mở menu', exact: true });
  const drawer = page.getByRole('dialog', { name: 'Điều hướng VietLineage', exact: true });
  const drawerElement = page.locator('#mobile-navigation');
  await expect(page.locator('.desktop-sidebar')).not.toBeVisible();
  await expect(drawer).not.toBeVisible();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');

  // A closed native dialog and the hidden desktop sidebar cannot receive sequential focus.
  await opener.focus();
  for (let index = 0; index < 20; index++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest('#mobile-navigation, .desktop-sidebar')),
      ),
      'Closed navigation must not leave off-screen keyboard targets',
    ).toBe(false);
  }

  await opener.click();
  await expect(drawer).toBeVisible();
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(drawerElement).toHaveJSProperty('open', true);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  for (let index = 0; index < 24; index++) {
    await page.keyboard.press(index % 2 ? 'Shift+Tab' : 'Tab');
    expect(
      await drawerElement.evaluate((element) => element.contains(document.activeElement)),
      'Native modal navigation must contain keyboard focus',
    ).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');

  await opener.click();
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.locator('.desktop-sidebar')).toBeVisible();
  await expect(drawer).not.toBeVisible();
  await expect(drawerElement).toHaveJSProperty('open', false);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await expect(drawer).not.toBeVisible();
});

test('mobile navigation closes after route change and moves focus to the new page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await signInAccount(page);
  await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Điều hướng VietLineage', exact: true });
  await drawer.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect(page).toHaveURL(/\/heritage$/);
  await expect(drawer).not.toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tất cả tư liệu', exact: true }),
  ).toBeVisible();
});

test('reduced-motion preference suppresses decorative movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 900 });
  await signInAccount(page);
  await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Điều hướng VietLineage' })).toBeVisible();
  const motion = await page.evaluate(() => {
    const milliseconds = (value: string) =>
      Math.max(
        ...value.split(',').map((duration) => {
          const number = Number.parseFloat(duration);
          return duration.trim().endsWith('ms') ? number : number * 1000;
        }),
      );
    return {
      preference: matchMedia('(prefers-reduced-motion: reduce)').matches,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      durations: [...document.querySelectorAll('.button, .navigation-dialog, .main-content')].map(
        (element) => {
          const style = getComputedStyle(element);
          return Math.max(
            milliseconds(style.animationDuration),
            milliseconds(style.transitionDuration),
          );
        },
      ),
    };
  });
  expect(motion.preference).toBe(true);
  expect(motion.scrollBehavior).toBe('auto');
  expect(motion.durations.every((duration) => duration <= 1)).toBe(true);
});

test('event date/time and agenda controls remain usable and never overlap across phone to desktop widths', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAccount(page);
  await page.goto('/events/new');
  await expect(page.getByRole('heading', { name: 'Tạo sự kiện', exact: true })).toBeVisible();
  await awaitLocalFonts(page);
  await page.getByRole('button', { name: 'Thêm hoạt động', exact: true }).click();
  await expect(page.locator('.event-agenda-editor')).toHaveCount(1);
  for (const width of [320, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    const controls = page.locator(
      '.event-time-grid input, .event-agenda-editor input, .event-agenda-editor button',
    );
    await expect(controls).toHaveCount(8);
    const boxes = await controls.evaluateAll((elements) =>
      elements.map((element) => {
        const control = element.getBoundingClientRect();
        const label = element.closest('label')?.getBoundingClientRect();
        const section = element.closest('.event-form-section')!.getBoundingClientRect();
        return {
          name: element.getAttribute('aria-label') ?? element.closest('label')?.textContent?.trim(),
          nativeTime: element.getAttribute('type') === 'time',
          nativeDate: element.getAttribute('type') === 'date',
          control: {
            left: control.left,
            right: control.right,
            top: control.top,
            bottom: control.bottom,
            width: control.width,
            height: control.height,
          },
          container: {
            left: (label ?? section).left,
            right: (label ?? section).right,
            top: (label ?? section).top,
            bottom: (label ?? section).bottom,
          },
        };
      }),
    );
    for (const [index, box] of boxes.entries()) {
      const description = `${width}px ${box.name ?? `control ${index + 1}`}`;
      expect
        .soft(box.control.left, `${description}: left edge`)
        .toBeGreaterThanOrEqual(box.container.left - 1);
      expect
        .soft(box.control.right, `${description}: right edge`)
        .toBeLessThanOrEqual(box.container.right + 1);
      expect
        .soft(box.control.top, `${description}: top edge`)
        .toBeGreaterThanOrEqual(box.container.top - 1);
      expect
        .soft(box.control.bottom, `${description}: bottom edge`)
        .toBeLessThanOrEqual(box.container.bottom + 1);
      expect
        .soft(box.control.height, `${description}: usable target height`)
        .toBeGreaterThanOrEqual(43);
      if (box.nativeDate || box.nativeTime)
        expect
          .soft(box.control.width, `${description}: native date/time content has room to render`)
          .toBeGreaterThanOrEqual(140);
      for (const other of boxes.slice(index + 1)) {
        const horizontalIntersection =
          Math.min(box.control.right, other.control.right) -
          Math.max(box.control.left, other.control.left);
        const verticalIntersection =
          Math.min(box.control.bottom, other.control.bottom) -
          Math.max(box.control.top, other.control.top);
        expect
          .soft(
            horizontalIntersection > 1 && verticalIntersection > 1,
            `${description} and ${other.name}: controls must not overlap`,
          )
          .toBe(false);
      }
    }
    await expectNoPageOverflow(page, `Event form at ${width}px`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({
      path: test.info().outputPath(`event-form-${width}.png`),
      animations: 'disabled',
    });
  }
});

test('desktop activity date filters keep native controls inside their labels', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/administration/activity');
  await expect(page.getByRole('heading', { name: 'Lịch sử hoạt động', exact: true })).toBeVisible();
  const from = page.getByLabel('Từ ngày', { exact: true });
  const to = page.getByLabel('Đến ngày', { exact: true });
  await from.fill('2026-09-01');
  await to.fill('2026-10-11');
  await expect(from).toHaveAttribute('max', '2026-10-11');
  await expect(to).toHaveAttribute('min', '2026-09-01');

  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    const controls = await page.locator('.admin-date-filters input').evaluateAll((elements) =>
      elements.map((element) => {
        const input = element.getBoundingClientRect();
        const label = element.closest('label')!.getBoundingClientRect();
        return {
          left: input.left,
          right: input.right,
          top: input.top,
          bottom: input.bottom,
          width: input.width,
          labelLeft: label.left,
          labelRight: label.right,
        };
      }),
    );
    expect(controls).toHaveLength(2);
    for (const control of controls) {
      expect
        .soft(control.width, `${width}px: readable native date control`)
        .toBeGreaterThanOrEqual(140);
      expect
        .soft(control.left, `${width}px: label left edge`)
        .toBeGreaterThanOrEqual(control.labelLeft - 1);
      expect
        .soft(control.right, `${width}px: label right edge`)
        .toBeLessThanOrEqual(control.labelRight + 1);
    }
    const [first, second] = controls;
    const horizontalOverlap =
      Math.min(first.right, second.right) - Math.max(first.left, second.left);
    const verticalOverlap = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
    expect
      .soft(horizontalOverlap > 1 && verticalOverlap > 1, `${width}px: dates never overlap`)
      .toBe(false);
    await expectNoPageOverflow(page, `Activity date filters at ${width}px`);
    if (width === 1440)
      await page.screenshot({
        path: test.info().outputPath('activity-date-filters-1440.png'),
        fullPage: true,
        animations: 'disabled',
      });
  }
  await page.getByRole('button', { name: 'Đặt lại bộ lọc', exact: true }).click();
  await expect(from).toHaveValue('');
  await expect(to).toHaveValue('');
});
