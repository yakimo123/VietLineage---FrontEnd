import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'chromium',
    'Desktop logic audit',
  ),
);

async function applyPublicDraft(page: Page) {
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Áp dụng xem trước', exact: true })).toBeDisabled();
}

test('public profile keeps the applied family display identity and canonical public links', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const familyName = 'Dòng họ Nguyễn Đình – Ký ức quê nhà';
  await page.getByRole('textbox', { name: 'Tên hiển thị dòng họ', exact: true }).fill(familyName);
  await page
    .getByRole('textbox', { name: 'Định danh trang dòng họ', exact: true })
    .fill('nguyen-dinh-ky-uc');
  await applyPublicDraft(page);
  await page.goto('/public/members/vl-an');
  await expect(page.locator('.public-profile-hero h1')).toHaveText('Nguyễn Đình An');
  await expect(page.locator('.clan-identity strong')).toHaveText(
    familyName.toLocaleUpperCase('vi-VN'),
  );
  await expect(
    page
      .locator('.clan-discover-card')
      .getByRole('link', { name: 'Xem trang dòng họ', exact: true }),
  ).toHaveAttribute('href', '/families/nguyen-dinh-ky-uc');
  await expect(
    page
      .locator('.clan-discover-card')
      .getByRole('link', { name: 'Gửi yêu cầu kết nối', exact: true }),
  ).toHaveAttribute('href', '/families/nguyen-dinh-ky-uc/join');
});

test('changing a public member clears an unsent report instead of assigning the old draft to another person', async ({
  page,
}) => {
  await page.goto('/public/members/vl-an');
  await page.getByRole('button', { name: 'Báo sai sót', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Thông tin cần đối chiếu', exact: true })
    .fill('Góp ý riêng về hồ sơ của Nguyễn Đình An.');
  await page
    .locator('.public-relative-list')
    .getByRole('link', { name: /Nguyễn Đình Hùng/ })
    .click();
  await expect(page.locator('.public-profile-hero h1')).toHaveText('Nguyễn Đình Hùng');
  await expect(page.locator('.clan-report-form')).toHaveCount(0);
  await page.getByRole('button', { name: 'Báo sai sót', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Thông tin cần đối chiếu', exact: true }),
  ).toHaveValue('');
});

test('hidden public tree sections do not leave a broken tree call to action on public profiles', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  await page.getByRole('checkbox', { name: /Gia phả công khai/ }).uncheck();
  await applyPublicDraft(page);
  await page.goto('/public/members/vl-an');
  await expect(page.locator('.public-profile-hero h1')).toHaveText('Nguyễn Đình An');
  await expect(page.getByRole('link', { name: 'Gia phả công khai', exact: true })).toHaveCount(0);
  await expect(
    page
      .locator('.clan-discover-card')
      .getByRole('link', { name: 'Xem trang dòng họ', exact: true }),
  ).toBeVisible();
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero h1')).toBeVisible();
  await expect(page.locator('#pha-he')).toHaveCount(0);
});

test('applied public section order also controls reading and keyboard DOM order', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  await page.getByRole('button', { name: 'Đưa Lịch sử và các cột mốc lên', exact: true }).click();
  await applyPublicDraft(page);
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('#lich-su')).toBeVisible();
  const order = await page
    .locator('.clan-page > section')
    .evaluateAll((sections) => sections.map((section) => section.id));
  expect(order.indexOf('lich-su')).toBeLessThan(order.indexOf('gioi-thieu'));
});

test('direct and public-profile hash navigation lands at the requested public section', async ({
  page,
}) => {
  await page.goto('/families/nguyen-dinh#pha-he');
  const tree = page.locator('#pha-he');
  await expect(tree).toBeVisible();
  await expect
    .poll(async () =>
      tree.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= -2 && box.top < window.innerHeight / 2;
      }),
    )
    .toBe(true);
  await expect(tree).toBeFocused();
  await page.goto('/public/members/vl-an');
  await page
    .locator('.clan-discover-card')
    .getByRole('link', { name: 'Gia phả công khai', exact: true })
    .click();
  await expect(page).toHaveURL(/\/families\/nguyen-dinh#pha-he$/);
  await expect
    .poll(async () =>
      tree.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= -2 && box.top < window.innerHeight / 2;
      }),
    )
    .toBe(true);
  await expect(tree).toBeFocused();
});
