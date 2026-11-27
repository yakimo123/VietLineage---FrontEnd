import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode profile form contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

/** A new profile saved through the form, and every relationship the form then records. */
async function openForm(page: Page, address: string) {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const created = {
    ...profile,
    id: 77,
    version: 0,
    familyTreeId: 3,
    fullName: 'Nguyễn Thị Lan',
    gender: 'FEMALE',
    lifeStatus: 'ALIVE',
    birthDate: null,
    deathDate: null,
  };
  let nextMemberId = 77;
  const relationships: Record<string, unknown>[] = [];
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-members': (route, call) => {
      const body = (call.body as Record<string, unknown>) ?? {};
      const id = nextMemberId++;
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...created,
          id,
          fullName: (body.fullName as string | undefined) ?? created.fullName,
          unknownName: Boolean(body.unknownName),
        }),
      });
    },
    'POST /family-trees/3/relationships': (route, call) => {
      const body = call.body as Record<string, unknown>;
      relationships.push(body);
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...body,
          id: 500 + relationships.length,
          familyTreeId: 3,
          version: 0,
          warnings: [],
        }),
      });
    },
    'GET /family-members/12': answer(200, {
      ...profile,
      id: 12,
      fullName: 'Nguyễn Thị Mai',
      gender: 'FEMALE',
    }),
    'GET /family-members/77': answer(200, created),
  });
  await signIn(page, rec);
  await go(page, address);
  await expect(page.getByRole('heading', { name: 'Thêm thành viên' })).toBeVisible();
  await page.getByLabel('Họ và tên', { exact: false }).first().fill('Nguyễn Thị Lan');
  return { traffic, errors, relationships };
}

test('a spouse is recorded with the marriage state and its dates, checked before saving', async ({
  page,
}, testInfo) => {
  const { traffic, errors, relationships } = await openForm(page, '/members/new?spouse=9&tree=3');
  const terms = page.getByRole('group', { name: 'Hôn phối với Lê Đình Hòa' });
  await expect(terms).toBeVisible();
  await expect(terms.getByLabel('Tình trạng hôn nhân')).toHaveValue('ACTIVE');
  // Only an ended marriage asks for its end.
  await expect(terms.getByRole('group', { name: /Ngày ly hôn/ })).toHaveCount(0);
  await terms.getByLabel('Tình trạng hôn nhân').selectOption('DIVORCED');
  await terms.getByLabel('Ngày cưới (không bắt buộc): năm').fill('1980');
  await terms.getByLabel('Ngày ly hôn (không bắt buộc): năm').fill('1975');
  await page.screenshot({ path: testInfo.outputPath('spouse-terms.png') });
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ngày kết thúc hôn phối' })).toHaveText(
    'Ngày kết thúc hôn phối phải sau ngày bắt đầu.',
  );
  expect(traffic.writes).toEqual([]);
  await terms.getByLabel('Ngày ly hôn (không bắt buộc): năm').fill('1990');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(relationships).toHaveLength(1);
  expect(relationships[0]).toMatchObject({
    fromMemberId: 77,
    toMemberId: 9,
    relationshipType: 'SPOUSE',
    partnershipState: 'DIVORCED',
    validFrom: { calendar: 'SOLAR', precision: 'YEAR', year: 1980 },
    validUntil: { calendar: 'SOLAR', precision: 'YEAR', year: 1990 },
  });
  expect(errors).toEqual([]);
});

test('a living-together partner and a marriage still going on carry no end date', async ({
  page,
}) => {
  const { relationships } = await openForm(page, '/members/new?spouse=9&tree=3');
  const terms = page.getByRole('group', { name: 'Hôn phối với Lê Đình Hòa' });
  await terms.getByLabel('Hình thức').selectOption('PARTNER');
  await expect(page.getByRole('group', { name: 'Chung sống với Lê Đình Hòa' })).toBeVisible();
  const partner = page.getByRole('group', { name: 'Chung sống với Lê Đình Hòa' });
  await partner.getByLabel('Tình trạng hôn nhân').selectOption('DIVORCED');
  await partner.getByLabel('Ngày ly hôn (không bắt buộc): năm').fill('2001');
  // Going back to “đang chung sống” drops the end date that no longer applies.
  await partner.getByLabel('Tình trạng hôn nhân').selectOption('ACTIVE');
  await partner.getByLabel('Ngày bắt đầu (không bắt buộc): năm').fill('1999');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(relationships[0]).toMatchObject({
    relationshipType: 'PARTNER',
    partnershipState: 'ACTIVE',
    validFrom: { year: 1999 },
  });
  expect(relationships[0]).not.toHaveProperty('validUntil');
});

test('an adopted child is recorded as adopted with the day of adoption, and incompatible parent genders are excluded', async ({
  page,
}) => {
  const { relationships } = await openForm(page, '/members/new?parent=9&role=FATHER&tree=3');
  const father = page.getByRole('combobox', { name: 'Cha', exact: true });
  await expect(father).toHaveValue('Lê Đình Hòa');
  // Generation follows the chosen parent on the tree (N2) instead of accepting arbitrary numbers.
  await expect(page.getByLabel(/^Đời thứ/)).toHaveAttribute('readonly', '');
  const terms = page.getByRole('group', { name: 'Quan hệ cha mẹ – con' });
  await expect(terms.getByLabel('Là con')).toHaveValue('BIOLOGICAL');
  await expect(terms.getByRole('group', { name: /Ngày nhận/ })).toHaveCount(0);
  await terms.getByLabel('Là con').selectOption('ADOPTIVE');
  await terms.getByLabel('Ngày nhận (không bắt buộc): năm').fill('2001');
  // CN2: a male member cannot be suggested in the Mother picker.
  const mother = page.getByRole('combobox', { name: 'Mẹ', exact: true });
  await mother.fill('Lê Đình Thuận');
  await expect(page.getByRole('option', { name: /Lê Đình Thuận/ })).toHaveCount(0);
  await expect(page.getByText('Không thấy người phù hợp trong cây.')).toBeVisible();
  await mother.fill('Nguyễn Thị Mai');
  await page.getByRole('option', { name: /Nguyễn Thị Mai/ }).click();
  await expectPlainWords(page, 'profile form relation terms');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(relationships).toHaveLength(2);
  for (const relationship of relationships)
    expect(relationship).toMatchObject({
      relationshipType: 'PARENT_CHILD',
      parentageKind: 'ADOPTIVE',
      validFrom: { calendar: 'SOLAR', precision: 'YEAR', year: 2001 },
    });
  expect(relationships.map((item) => item.parentRole)).toEqual(['FATHER', 'MOTHER']);
});

test('blocks incompatible prefilled parent gender, generation 999, living year 1, and supports unknown co-parent in full form (CN2/N2/N3/N9)', async ({
  page,
}) => {
  // CN2: female prefilled via URL as Father shows red alert and disables save.
  const { traffic: t1 } = await openForm(page, '/members/new?parent=12&role=FATHER&tree=3');
  await expect(page.getByRole('alert').filter({ hasText: 'không thể chọn làm Cha' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu thành viên' })).toBeDisabled();
  expect(t1.writes).toEqual([]);

  // Clearing the incompatible father unlocks manual Đời thứ & save again.
  await page.getByRole('button', { name: 'Bỏ chọn Nguyễn Thị Mai' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'không thể chọn làm Cha' })).toHaveCount(
    0,
  );
  // N2 + N3: manual generation > 50 and living year 1 are refused before any write.
  await page.getByLabel(/^Đời thứ/).fill('99');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Đời thứ cần nằm trong khoảng 1–50.' }),
  ).toBeVisible();
  await page.getByLabel(/^Đời thứ/).fill('');
  await page.getByLabel('Ngày sinh: năm', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'năm sinh cần từ năm 1000 trở lên' }),
  ).toBeVisible();
  expect(t1.writes).toEqual([]);

  // N9: biological child with only Father + "Mẹ chưa rõ tên" creates temporary co-parent & links cleanly.
  await page.getByLabel('Ngày sinh: năm', { exact: true }).fill('1980');
  const father = page.getByRole('combobox', { name: 'Cha', exact: true });
  await father.fill('Lê Đình Hòa');
  await page.getByRole('option', { name: /Lê Đình Hòa/ }).click();
  await page.getByRole('checkbox', { name: /Mẹ chưa rõ tên/ }).check();
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(t1.writes.filter((call) => call.path === '/family-members')).toHaveLength(2);
  expect(t1.writes.filter((call) => call.path === '/family-trees/3/relationships')).toHaveLength(2);
});

test('offers inline retry or archive recovery instead of silently leaving an orphan when linking fails (N5)', async ({
  page,
}) => {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const created = {
    ...profile,
    id: 77,
    version: 0,
    familyTreeId: 3,
    fullName: 'Lê Đình Mồ Côi Thử',
    gender: 'MALE',
    lifeStatus: 'ALIVE',
    birthDate: null,
    deathDate: null,
  };
  let attempts = 0;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-members': (route) => route.fulfill({ status: 201, json: envelope(201, created) }),
    'GET /family-members/77': answer(200, created),
    'POST /family-trees/3/relationships': (route, call) => {
      attempts += 1;
      if (attempts === 1)
        return route.fulfill({ status: 409, json: envelope(409, null, 'PARENT_DATE_CONFLICT') });
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...(call.body as object),
          id: 501,
          familyTreeId: 3,
          version: 0,
          warnings: [],
        }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/members/new?spouse=9&tree=3');
  await page.getByLabel('Họ và tên', { exact: false }).first().fill('Lê Đình Mồ Côi Thử');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  // First link attempt fails: stays on page with explicit recovery options and never duplicates member.
  const recovery = page
    .getByRole('alert')
    .filter({ hasText: 'đã được tạo nhưng chưa nối được quan hệ gia đình' });
  await expect(recovery).toBeVisible();
  await expect(recovery.getByRole('button', { name: 'Lưu trữ hồ sơ vừa tạo' })).toBeVisible();
  await recovery.getByRole('button', { name: 'Thử nối lại quan hệ' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(traffic.writes.filter((call) => call.path === '/family-members')).toHaveLength(1);
  expect(
    traffic.writes.filter((call) => call.path === '/family-trees/3/relationships'),
  ).toHaveLength(2);
});
