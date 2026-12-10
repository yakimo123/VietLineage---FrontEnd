import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  go,
  recording,
  serve,
  signIn,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted API contracts, not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const heritagePath = '/clans/3/heritage-profile';
const unconfiguredHeritage = {
  clanId: 3,
  version: 0,
  configured: false,
  ancestralTemples: [],
  ancestralTombs: [],
};
test('heritage version conflicts keep the unsaved draft', async ({ page }) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    [`GET ${heritagePath}`]: answer(200, unconfiguredHeritage),
    [`PATCH ${heritagePath}`]: answer(409, null, 'VERSION_CONFLICT'),
  });
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  const heritage = page.getByRole('region', { name: 'Thông tin di sản dòng họ' });
  await heritage.getByRole('button', { name: 'Chỉnh sửa thông tin di sản' }).click();
  const input = heritage.getByLabel('Bản quán', { exact: true });
  await input.fill('Nghệ An');
  await heritage.getByRole('button', { name: 'Lưu thông tin di sản' }).click();
  await expect(heritage.getByRole('alert')).toContainText('Hồ sơ di sản đã thay đổi');
  await expect(input).toHaveValue('Nghệ An');
  expect(traffic.writes).toHaveLength(1);
});

test('a clan member sees heritage from the server without edit controls', async ({ page }) => {
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    [`GET ${heritagePath}`]: answer(200, {
      ...unconfiguredHeritage,
      configured: true,
      ancestralHomeland: 'Nam Định',
    }),
  });
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  const heritage = page.getByRole('region', { name: 'Thông tin di sản dòng họ' });
  await expect(heritage).toContainText('Nam Định');
  await expect(heritage.getByRole('button', { name: 'Chỉnh sửa thông tin di sản' })).toHaveCount(0);
  expect(traffic.writes).toHaveLength(0);
});

test('owner finds, edits and clears grouped kinship terms without losing other groups', async ({
  page,
}, info) => {
  const rec = recording('owner');
  let tree = {
    ...(rec.reads['/family-trees/3']!.body as { data: Record<string, unknown> }).data,
    version: 40,
    kinshipPolicy: 'PARENT_ORDER',
    kinshipTermOverrides: { PATERNAL_OLDER_BROTHER: 'Bác Hai', FATHER: 'Ba' } as Record<
      string,
      string
    >,
  };
  const traffic = await serve(page, rec, {
    'GET /family-trees/3': (route) => route.fulfill({ json: envelope(200, tree) }),
    'PATCH /family-trees/3/settings': (route, call) => {
      expect(call.body).toMatchObject({ expectedVersion: tree.version });
      tree = { ...tree, ...(call.body as typeof tree), version: Number(tree.version) + 1 };
      return route.fulfill({ json: envelope(200, tree) });
    },
  });
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  await page.locator('.kinship-overrides > summary').click();
  const editor = page.locator('.kinship-overrides');
  await expect(editor.getByLabel('Cha', { exact: true })).toHaveValue('Ba');
  await editor.getByLabel('Cha', { exact: true }).fill('Bố');
  await editor.getByRole('button', { name: /Anh chị em dâu rể/ }).click();
  await editor.getByLabel('Vợ của anh trai', { exact: true }).fill('Chị dâu');
  await editor.getByRole('button', { name: /Bên nội/ }).click();
  await expect(editor.getByLabel('Anh trai của cha', { exact: true })).toHaveValue('Bác Hai');
  await editor
    .getByRole('button', { name: 'Dùng mặc định cho anh trai của cha', exact: true })
    .click();
  await editor.getByLabel('Tìm quan hệ', { exact: true }).fill('ong ngoai');
  await expect(editor.getByLabel('Ông ngoại', { exact: true })).toBeVisible();
  await expect(editor.locator('.kinship-override-row')).toHaveCount(1);
  await editor.getByLabel('Ông ngoại', { exact: true }).fill('Ông ngoại kính yêu');
  await editor.getByLabel('Tìm quan hệ', { exact: true }).fill('');
  await editor.getByLabel(/Chỉ cách gọi riêng/).check();
  await expect(editor.locator('.kinship-override-row')).toHaveCount(3);
  await expectNoSideScroll(page);
  await editor.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('kinship-custom-1280.png') });
  await page.getByRole('button', { name: 'Lưu quy ước', exact: true }).click();
  await expect.poll(() => traffic.writes.length).toBe(1);
  expect(traffic.writes[0]!.body).toMatchObject({
    kinshipTermOverrides: {
      FATHER: 'Bố',
      OLDER_BROTHER_WIFE: 'Chị dâu',
      MATERNAL_GRANDFATHER: 'Ông ngoại kính yêu',
    },
  });
  expect(
    (traffic.writes[0]!.body as { kinshipTermOverrides: object }).kinshipTermOverrides,
  ).not.toHaveProperty('PATERNAL_OLDER_BROTHER');
  await expect(
    page.getByText('Đã lưu quy ước. Kết quả xưng hô sẽ tính theo cài đặt mới.'),
  ).toBeVisible();
  await page.locator('.kinship-overrides > summary').click();
  await page.getByRole('radio', { name: 'Miền Nam', exact: true }).click();
  await expect(editor).toContainText('Mặc định: ông cố');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSideScroll(page);
});

test('invalid words block save and a failed write keeps the complete draft', async ({ page }) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'PATCH /family-trees/3/settings': answer(409, null, 'VERSION_CONFLICT'),
  });
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  await page.locator('.kinship-overrides > summary').click();
  const input = page.getByLabel('Cha', { exact: true });
  await input.fill('<b>');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: 'Lưu quy ước' })).toBeDisabled();
  expect(traffic.writes).toHaveLength(0);
  await input.fill('Ba kính yêu');
  await page.getByRole('button', { name: 'Lưu quy ước' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue('Ba kính yêu');
});

test('ordinary member cannot change vocabulary or overrides', async ({ page }) => {
  const rec = recording('member');
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  await page.locator('.kinship-overrides > summary').click();
  await expect(page.getByLabel('Cha', { exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Lưu quy ước' })).toHaveCount(0);
  expect(traffic.writes).toHaveLength(0);
});
