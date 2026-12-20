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
  slowWrites,
  watchButton,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode profile form contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

/** A new profile saved through the form, and every relationship the form then records. */
async function openForm(
  page: Page,
  address: string,
  { gender = 'FEMALE' }: { gender?: 'MALE' | 'FEMALE' | null } = {},
) {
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
  // A new profile starts with no gender chosen (V4); a spouse shortcut fills in the other one.
  const field = page.getByLabel(/^Giới tính/);
  if (gender && (await field.inputValue()) === '') await field.selectOption(gender);
  return { traffic, errors, relationships };
}

test('a double click on “Lưu thành viên” saves the profile once; the button stays locked until the page changes (round 7, P0-1)', async ({
  page,
}) => {
  const { traffic, errors } = await openForm(page, '/members/new?tree=3');
  await slowWrites(page, '**/api/v1/family-members', 60);
  const labels = await watchButton(page, /^(Lưu thành viên|Đang lưu…)$/);
  const save = page.getByRole('button', { name: /^(Lưu thành viên|Đang lưu…)$/ });
  await save.click();
  // The second press of a real double click, about 100 ms later.
  await page.waitForTimeout(100);
  await save.click({ force: true, timeout: 500 }).catch(() => {});
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  expect(traffic.writes.filter((call) => call.path === '/family-members')).toHaveLength(1);
  expect(await labels()).toEqual(['Lưu thành viên', 'Đang lưu…', 'không còn']);
  expect(errors).toEqual([]);
});

test('a spouse is recorded with the marriage state and its dates, checked before saving', async ({
  page,
}, testInfo) => {
  const { traffic, errors, relationships } = await openForm(page, '/members/new?spouse=9&tree=3');
  const terms = page.getByRole('group', { name: 'Hôn phối với Lê Đình Hòa' });
  await expect(terms).toBeVisible();
  await expect(terms.getByLabel('Tình trạng hôn nhân')).toHaveValue('ACTIVE');
  // A historical marriage requires a reason and explicit confirmation for these exact facts.
  const history = page.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true });
  const save = page.getByRole('button', { name: 'Lưu thành viên' });
  await history.check();
  await page.getByLabel('Lý do ghi nhận lịch sử').fill('Đối chiếu sổ họ');
  await expect(save).toBeDisabled();
  await page.getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn').check();
  await expect(save).toBeEnabled();
  await page.getByLabel('Nguồn thông tin quan hệ *').fill('Bản sao sổ họ');
  await expect(save).toBeDisabled();
  await history.uncheck();
  await expect(save).toBeEnabled();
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

test('archiving a new profile whose links failed also archives its temporary parent, and a retry reuses it (N5/N9)', async ({
  page,
}) => {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  let nextId = 77;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-members': (route, call) => {
      const body = (call.body as Record<string, unknown>) ?? {};
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...profile,
          id: nextId++,
          version: 0,
          familyTreeId: 3,
          fullName: body.fullName,
          gender: body.gender,
          lifeStatus: body.lifeStatus ?? 'ALIVE',
          birthDate: null,
          deathDate: null,
          unknownName: Boolean(body.unknownName),
        }),
      });
    },
    // The marriage with the temporary mother and the child's link are both refused, every time.
    'POST /family-trees/3/relationships': answer(409, null, 'PARENT_DATE_CONFLICT'),
    'POST /family-trees/3/members/77/archive': answer(200, { ...profile, id: 77, version: 1 }),
    'POST /family-trees/3/members/78/archive': answer(200, { ...profile, id: 78, version: 1 }),
  });
  await signIn(page, rec);
  await go(page, '/members/new?parent=9&role=FATHER&tree=3');
  await page.getByLabel('Họ và tên', { exact: false }).first().fill('Lê Đình Thử Con');
  await page.getByLabel(/^Giới tính/).selectOption('MALE');
  await page.getByRole('checkbox', { name: /Mẹ chưa rõ tên/ }).check();
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  const recovery = page
    .getByRole('alert')
    .filter({ hasText: 'đã được tạo nhưng chưa nối được quan hệ gia đình' });
  await expect(recovery).toBeVisible();
  // Trying again reuses the temporary mother instead of making a second one.
  await recovery.getByRole('button', { name: 'Thử nối lại quan hệ' }).click();
  await expect(recovery.getByRole('button', { name: 'Thử nối lại quan hệ' })).toBeEnabled();
  expect(traffic.writes.filter((call) => call.path === '/family-members')).toHaveLength(2);
  // Giving up leaves neither the child nor the temporary mother behind on the tree.
  await recovery.getByRole('button', { name: 'Lưu trữ hồ sơ vừa tạo' }).click();
  await expect(page).toHaveURL(/\/members$/);
  expect(
    traffic.writes.filter((call) => call.path.endsWith('/archive')).map((call) => call.path),
  ).toEqual(['/family-trees/3/members/77/archive', '/family-trees/3/members/78/archive']);
});

/** Lê Đình Thuận (7), with a stored generation and no parents yet, given a father and an unnamed mother. */
async function editWithNewParents(page: Page, link: Handler, archive?: Handler) {
  const rec = recording('owner');
  const stored = (rec.reads['/family-members/7']!.body as { data: Record<string, unknown> }).data;
  const temporary = {
    ...stored,
    id: 77,
    version: 0,
    fullName: 'Mẹ chưa rõ tên',
    gender: 'FEMALE',
    lifeStatus: 'UNKNOWN',
    unknownName: true,
    birthDate: null,
    deathDate: null,
  };
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    // No birth year, so the in-law chosen below may be recorded as his father.
    'GET /family-members/7': answer(200, { ...stored, generationLevel: 1, birthDate: null }),
    'POST /family-members': answer(201, temporary),
    'POST /family-trees/3/relationships': link,
    'POST /family-trees/3/members/77/archive': archive ?? answer(200, { ...temporary, version: 1 }),
  });
  await signIn(page, rec);
  await go(page, '/members/7/edit');
  await page.getByRole('combobox', { name: 'Cha', exact: true }).fill('Trần Văn Bình');
  await page.getByRole('option', { name: /Trần Văn Bình/ }).click();
  await page.getByRole('checkbox', { name: /Mẹ chưa rõ tên/ }).check();
  return traffic;
}

const linked: Handler = (route, call) =>
  route.fulfill({
    status: 201,
    json: envelope(201, {
      ...(call.body as object),
      id: 501,
      familyTreeId: 3,
      version: 0,
      warnings: [],
    }),
  });

test('adding parents while editing keeps the stored generation instead of clearing it (N2)', async ({
  page,
}) => {
  const traffic = await editWithNewParents(page, linked);
  // The generation now follows the new father on the tree and cannot be typed over.
  await expect(page.getByLabel(/^Đời thứ/)).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page).toHaveURL(/\/members\/7\?updated=1$/);
  // Only the temporary mother and the links were sent: the stored "Đời thứ" was left alone.
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /family-members',
    'POST /family-trees/3/relationships',
    'POST /family-trees/3/relationships',
  ]);
});

test('a temporary parent made while editing is archived again when its links fail (N5/N9)', async ({
  page,
}) => {
  let links = 0;
  const traffic = await editWithNewParents(page, (route, call) => {
    links += 1;
    // The marriage goes through; linking the child to both parents is refused.
    if (links === 2)
      return route.fulfill({ status: 409, json: envelope(409, null, 'PARENT_DATE_CONFLICT') });
    return linked(route, call);
  });
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page).toHaveURL(/\/members\/7\?updated=1&relationIssues=1$/);
  expect(traffic.writes.filter((call) => call.path === '/family-members')).toHaveLength(1);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toContain(
    'POST /family-trees/3/members/77/archive',
  );
});

test('a temporary parent that cannot be archived either is linked from the profile page', async ({
  page,
}) => {
  let links = 0;
  await editWithNewParents(
    page,
    (route, call) => {
      links += 1;
      if (links === 2)
        return route.fulfill({ status: 409, json: envelope(409, null, 'PARENT_DATE_CONFLICT') });
      return linked(route, call);
    },
    answer(409, null, 'VERSION_CONFLICT'),
  );
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page).toHaveURL(/\/members\/7\?updated=1&relationIssues=1&tempLeft=77$/);
  const notice = page.getByRole('status').filter({ hasText: 'chưa lưu trữ được' });
  await expect(notice).toContainText('1 quan hệ chưa được ghi nhận');
  await expect(notice.getByRole('link', { name: 'mở hồ sơ tạm' })).toHaveAttribute(
    'href',
    '/members/77',
  );
});

test('a new profile asks for the gender instead of saving it as “Nam” (V4)', async ({ page }) => {
  const { traffic } = await openForm(page, '/members/new?tree=3', { gender: null });
  await expect(page.getByLabel(/^Giới tính/)).toHaveValue('');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Hãy chọn giới tính.' })).toBeVisible();
  expect(traffic.writes).toEqual([]);
  await page.getByLabel(/^Giới tính/).selectOption('FEMALE');
  await expect(page.getByRole('alert').filter({ hasText: 'Hãy chọn giới tính.' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
});

test('a name typed with a reading-direction mark is saved without it (V3)', async ({ page }) => {
  const { traffic } = await openForm(page, '/members/new?tree=3');
  await page.getByLabel('Họ và tên', { exact: false }).first().fill('‮Nguyễn Thị Lan');
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1$/);
  const created = traffic.writes.find((call) => call.path === '/family-members');
  expect((created?.body as { fullName?: string } | null)?.fullName).toBe('Nguyễn Thị Lan');
});

test('the long member form keeps “Lưu thành viên” in sight and leads to the first problem (P1-11)', async ({
  page,
}) => {
  const { traffic } = await openForm(page, '/members/new?tree=3');
  const bar = page.locator('.form-sticky-actions');
  const save = bar.getByRole('button', { name: 'Lưu thành viên', exact: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  // 2.300 px of form on a 720p screen: the buttons stay at the bottom edge all the way down.
  await expect(save).toBeInViewport();
  const name = page.getByLabel('Họ và tên', { exact: false }).first();
  await name.fill('');
  await save.click();
  await expect(bar).toContainText('Còn 1 lỗi');
  await page.mouse.wheel(0, 3000);
  await bar.getByRole('button', { name: 'Đến lỗi đầu tiên', exact: true }).click();
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport();
  expect(traffic.writes).toEqual([]);
});
