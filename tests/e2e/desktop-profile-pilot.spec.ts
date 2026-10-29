import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop profile and controls pilot');
  await signInAccount(page);
});

async function openProfile(page: Page, suffix = '') {
  await page.goto(`/members/minh${suffix}`);
  await expect(page.getByRole('tablist', { name: 'Nội dung hồ sơ' })).toBeVisible();
}

test('profile tabs expose one roving stop, keyboard selection and a correctly labelled panel', async ({
  page,
}) => {
  await openProfile(page);
  const story = page.getByRole('tab', { name: 'Tiểu sử', exact: true });
  const photos = page.getByRole('tab', { name: 'Thư viện ảnh', exact: true });
  await expect(story).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
  await story.focus();
  await page.keyboard.press('ArrowRight');
  await expect(photos).toBeFocused();
  await expect(photos).toHaveAttribute('aria-selected', 'true');
  const panel = page.getByRole('tabpanel', { name: 'Thư viện ảnh', exact: true });
  await expect(panel).toHaveAttribute('id', (await photos.getAttribute('aria-controls'))!);
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
  await photos.focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Dòng thời gian', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Hồ sơ', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Dòng thời gian', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Hồ sơ', exact: true })).toBeFocused();
});

test('selected profile tab survives refresh and history; invalid tabs and a different person use safe defaults', async ({
  page,
}) => {
  await openProfile(page, '?tab=photos');
  await expect(page.getByRole('tab', { name: 'Thư viện ảnh', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.reload();
  await expect(page.getByRole('tabpanel', { name: 'Thư viện ảnh', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Dòng thời gian', exact: true }).click();
  await expect(page).toHaveURL(/tab=timeline$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Thư viện ảnh', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goForward();
  await expect(page.getByRole('tabpanel', { name: 'Dòng thời gian', exact: true })).toBeVisible();
  await openProfile(page, '?tab=untrusted');
  await expect(page.getByRole('tab', { name: 'Tiểu sử', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goto('/members/lan');
  await expect(page.getByRole('tab', { name: 'Hồ sơ', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('profile selection fades in place, keeps its click target fixed and respects reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openProfile(page);
  const tab = page.getByRole('tab', { name: 'Hồ sơ', exact: true });
  const position = await tab.boundingBox();
  await tab.hover();
  expect(await tab.boundingBox()).toEqual(position);
  await tab.click();
  await expect(page.getByRole('tabpanel')).toHaveCSS('animation-duration', '0.18s');
  await expect(tab).toHaveCSS('transform', 'none');
  await expect(tab).toHaveCSS('border-bottom-color', 'rgb(198, 146, 46)');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const story = page.getByRole('tab', { name: 'Tiểu sử', exact: true });
  await story.click();
  await expect(story).toHaveAttribute('aria-selected', 'true');
  const storyPanel = page.getByRole('tabpanel', { name: 'Tiểu sử', exact: true });
  await expect(storyPanel).toBeVisible();
  // Tab navigation replaces the keyed panel; sample the incoming panel after it settles.
  await expect(async () => {
    const sample = await storyPanel.evaluate((element) => ({
      connected: element.isConnected,
      duration: getComputedStyle(element).animationDuration,
    }));
    expect(sample.connected).toBe(true);
    expect(sample.duration).not.toBe('');
    for (const value of sample.duration.split(',')) {
      const time = value.trim();
      const seconds = time.endsWith('ms')
        ? Number(time.slice(0, -2)) / 1000
        : time.endsWith('s')
          ? Number(time.slice(0, -1))
          : Number.NaN;
      expect(Number.isFinite(seconds)).toBe(true);
      expect(seconds).toBeLessThanOrEqual(0.001);
    }
  }).toPass({ timeout: 5000 });
});

for (const width of [1280, 1366, 1440, 1920]) {
  test(`desktop controls visual sample ${width}: tabs, long table, permission labels, form and review dialog`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    async function capture(name: string) {
      await page.evaluate(() => document.fonts.ready);
      // Focus may scroll the table into view; keep fixed sidebar captures at the page origin.
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        animations: 'disabled',
        fullPage: true,
      });
    }
    await openProfile(page);
    await capture('profile-tabs');
    await page.goto('/administration/activity');
    const table = page.getByRole('region', {
      name: 'Bảng nhật ký hoạt động, cuộn ngang để xem đầy đủ',
      exact: true,
    });
    await expect(table).toBeVisible();
    await table.focus();
    await expect(table).toBeFocused();
    await capture('activity-table');
    await page.goto('/administration/permissions');
    await expect(page.locator('.admin-permission-row').first()).toBeVisible();
    await capture('permissions');
    await page.goto('/members/new');
    await expect(page.locator('.member-create-form')).toBeVisible();
    await capture('member-form');
    await page.goto('/administration/approvals');
    await page
      .locator('#proposal-YC-2026-003')
      .getByRole('button', { name: 'Từ chối', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Từ chối yêu cầu', exact: true });
    await dialog
      .getByRole('textbox')
      .fill('Cần bổ sung nguồn phả ký và đối chiếu với bản ghi gia đình trước khi quyết định.');
    await expect(dialog).toBeVisible();
    await capture('review-dialog');
    expect(errors).toEqual([]);
  });
}
