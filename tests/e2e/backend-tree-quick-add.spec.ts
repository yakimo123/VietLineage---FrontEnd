import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  expectPlainWords,
  paged,
  recording,
  serve,
  signIn,
  watchButton,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode contracts for the add boxes on the tree, with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const GRAPH = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
const personCard = (page: Page) =>
  page.locator('.api-tree-person').filter({ hasText: 'Lê Đình Hòa' });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true });
const menu = (page: Page) => page.getByRole('menu', { name: 'Lê Đình Hòa', exact: true });

/** The recorded owner on the tree, with a new profile 77 saved by the box. */
async function openTree(page: Page, extra: Record<string, Handler> = {}, empty = false) {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const created = (fields: Record<string, unknown>) => ({
    ...profile,
    id: 77,
    version: 0,
    familyTreeId: 3,
    birthDate: null,
    deathDate: null,
    ...fields,
  });
  const relationships: Record<string, unknown>[] = [];
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-members': (route, call) => {
      const body = call.body as Record<string, unknown>;
      return route.fulfill({
        status: 201,
        json: envelope(201, created({ fullName: body.fullName, gender: body.gender })),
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
    ...extra,
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(
    empty ? page.getByRole('heading', { name: 'Chưa có thành viên' }) : personCard(page),
  ).toBeVisible();
  return { rec, traffic, errors, relationships };
}

test('the tree add shortcuts open one dialog and the first profile appears without a relationship', async ({
  page,
}) => {
  const rec = recording('owner');
  const graph = (rec.reads[GRAPH]!.body as { data: object }).data;
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const name = 'Lê Đình Khởi';
  let saved = false;
  const { traffic } = await openTree(
    page,
    {
      'GET /family-trees/3/graph': (route, call) =>
        answer(200, {
          ...graph,
          edges: [],
          nodes: saved
            ? [{ id: 77, fullName: name, gender: 'UNKNOWN', lifeStatus: 'ALIVE', archived: false }]
            : [],
        })(route, call),
      'GET /family-members/77': answer(200, { ...profile, id: 77, fullName: name }),
      'POST /family-members': (route, call) => {
        saved = true;
        return answer(201, { ...profile, id: 77, fullName: name, gender: 'UNKNOWN' })(route, call);
      },
    },
    true,
  );
  const box = page.getByRole('dialog', { name: 'Thêm thành viên' });
  const actions = page
    .locator('main')
    .getByRole('button', { name: 'Thêm thành viên', exact: true });
  await expect(actions).toHaveCount(2);
  await actions.first().click();
  await expect(box).toBeVisible();
  await box.getByLabel('Họ và tên *').fill('Thông tin đang nhập');
  await page.keyboard.press('Escape');
  await expect(box.getByText('Bỏ thông tin đang nhập?')).toBeVisible();
  await box.getByRole('button', { name: 'Bỏ và đóng' }).click();
  await expect(box).toHaveCount(0);

  await expect(
    page
      .locator('aside.desktop-sidebar')
      .getByRole('link', { name: 'Thêm thành viên', includeHidden: true }),
  ).toHaveCount(0);
  await actions.last().click();
  await expect(box).toBeVisible();
  await box.getByRole('button', { name: 'Hủy' }).click();
  await expect(box).toHaveCount(0);
  expect(traffic.writes).toEqual([]);

  await actions.last().click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&addMember=1$/);
  await expect(box.getByLabel('Họ và tên *')).toBeEmpty();
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box.getByRole('alert')).toHaveText('Hãy nhập họ và tên.');
  await box.getByLabel('Họ và tên *').fill(name);
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  await expect(page.locator('.api-tree-person').filter({ hasText: name })).toBeVisible();
  expect(traffic.writes).toHaveLength(1);
  expect(traffic.writes[0]!.body).toMatchObject({
    familyTreeId: 3,
    fullName: name,
    gender: 'UNKNOWN',
  });
});

test('a double click on “Thêm vào gia phả” adds the profile once; the button stays locked until the box closes (round 7, P0-1)', async ({
  page,
}) => {
  const rec = recording('owner');
  const graph = (rec.reads[GRAPH]!.body as { data: object }).data;
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const name = 'Lê Đình Khởi';
  let saved = false;
  const { traffic } = await openTree(
    page,
    {
      'GET /family-trees/3/graph': (route, call) =>
        answer(200, {
          ...graph,
          edges: [],
          nodes: saved
            ? [{ id: 77, fullName: name, gender: 'UNKNOWN', lifeStatus: 'ALIVE', archived: false }]
            : [],
        })(route, call),
      'GET /family-members/77': answer(200, { ...profile, id: 77, fullName: name }),
      'POST /family-members': async (route, call) => {
        saved = true;
        // A server that takes a moment, as on the H2 run of round 7.
        await new Promise((resolve) => setTimeout(resolve, 60));
        return answer(201, { ...profile, id: 77, fullName: name, gender: 'UNKNOWN' })(route, call);
      },
    },
    true,
  );
  await page
    .locator('main')
    .getByRole('button', { name: 'Thêm thành viên', exact: true })
    .last()
    .click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&addMember=1$/);
  const box = page.getByRole('dialog', { name: 'Thêm thành viên' });
  await box.getByLabel('Họ và tên *').fill(name);
  // Every label the save button shows, until the box is gone.
  const labels = await watchButton(page, /^(Thêm vào gia phả|Đang lưu…)$/);
  const add = box.getByRole('button', { name: /^(Thêm vào gia phả|Đang lưu…)$/ });
  await add.click();
  // The second press of a real double click, about 100 ms later.
  await page.waitForTimeout(100);
  await add.click({ force: true, timeout: 1_000 }).catch(() => {});
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  expect(traffic.writes).toHaveLength(1);
  expect(await labels()).toEqual(['Thêm vào gia phả', 'Đang lưu…', 'không còn']);
});

test('a spouse is added in the box with the marriage state and dates, checked before saving', async ({
  page,
}, testInfo) => {
  const { traffic, errors, relationships } = await openTree(page);
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm vợ/chồng', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm vợ / chồng' });
  await expect(box).toBeVisible();
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText('Từ: Lê Đình Hòa (đời 2)');
  // Like the reference box, everything usually filled in shows at once on a 1280×720 screen.
  expect(await box.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
  // The other gender is the usual choice, and stays easy to change.
  await expect(box.getByLabel('Giới tính *')).toHaveValue('FEMALE');
  await box.getByLabel('Họ và tên *').fill('Trần Thị Hoa');
  const terms = box.getByRole('group', { name: 'Hôn phối với Lê Đình Hòa' });
  await expect(terms.getByLabel('Tình trạng hôn nhân')).toHaveValue('ACTIVE');
  await terms.getByLabel('Tình trạng hôn nhân').selectOption('DIVORCED');
  await terms.getByLabel('Ngày cưới (không bắt buộc): năm').fill('1980');
  await terms.getByLabel('Ngày ly hôn (không bắt buộc): năm').fill('1975');
  // “Ngày mất” waits for “Đã mất”.
  await expect(box.getByLabel('Ngày mất: năm')).toBeDisabled();
  await box.getByLabel('Đã mất').check();
  await box.getByLabel('Ngày mất: năm').fill('2010');
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box.getByRole('alert')).toHaveText('Ngày kết thúc hôn phối phải sau ngày bắt đầu.');
  expect(traffic.writes).toEqual([]);
  await terms.getByLabel('Ngày ly hôn (không bắt buộc): năm').fill('1990');
  await box.screenshot({ path: testInfo.outputPath('spouse-box.png') });
  await expectPlainWords(page, 'spouse box');
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thêm thành viên vào cây gia phả.' }),
  ).toBeVisible();
  expect(traffic.writes[0]!.body).toMatchObject({
    familyTreeId: 3,
    fullName: 'Trần Thị Hoa',
    gender: 'FEMALE',
    lifeStatus: 'DECEASED',
    visibility: 'MEMBERS_ONLY',
    deathDate: { calendar: 'SOLAR', precision: 'YEAR', year: 2010 },
  });
  expect(relationships).toEqual([
    expect.objectContaining({
      fromMemberId: 77,
      toMemberId: 9,
      relationshipType: 'SPOUSE',
      partnershipState: 'DIVORCED',
      validFrom: expect.objectContaining({ year: 1980 }),
      validUntil: expect.objectContaining({ year: 1990 }),
    }),
  ]);
  expect(errors).toEqual([]);
});

test('with several wives the mother is chosen on purpose, and “Chưa rõ” records the father only', async ({
  page,
}, testInfo) => {
  const rec = recording('owner');
  const graph = rec.reads[GRAPH]!.body as { data: { nodes: object[]; edges: object[] } };
  // Hòa also had an earlier, ended marriage.
  const withEarlier = {
    ...graph.data,
    nodes: [
      ...graph.data.nodes,
      { id: 40, fullName: 'Phan Thị Cúc', gender: 'FEMALE', lifeStatus: 'ALIVE', archived: false },
    ],
    edges: [
      ...graph.data.edges,
      {
        id: 4000,
        version: 0,
        fromMemberId: 9,
        toMemberId: 40,
        type: 'SPOUSE',
        partnershipState: 'DIVORCED',
      },
    ],
  };
  const { traffic, errors, relationships } = await openTree(page, {
    'GET /family-trees/3/graph': answer(200, withEarlier),
  });
  await personCard(page).click();
  // The side panel opens directly on card click (no menu popup to dismiss first).
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Lê Đình Hòa');
  await page
    .locator('.genealogy-member-panel')
    .getByRole('button', { name: 'Thêm con', exact: true })
    .click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  const mother = box.getByRole('combobox', { name: 'Mẹ', exact: true });
  await expect(mother).toHaveValue('choose');
  // The summary names only who is known, from the tree: Hòa is đời 2, so the child is đời 3.
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText('Con của Lê Đình Hòa · đời 3');
  expect(await box.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
  // A biological child needs a mother who is his wife (BE cc80755): “Chưa rõ tên”, not “Chưa rõ”.
  await expect(mother.locator('option:not([disabled])')).toHaveText([
    'Nguyễn Thị Mai',
    'Phan Thị Cúc (đã chia tay)',
    'Chưa rõ tên',
  ]);
  await box.getByLabel('Họ và tên *').fill('Lê Đình Phúc');
  await box.getByLabel('Là con').selectOption('ADOPTIVE');
  await expect(mother.locator('option:not([disabled])')).toHaveText([
    'Nguyễn Thị Mai',
    'Phan Thị Cúc (đã chia tay)',
    'Chưa rõ',
  ]);
  await box.getByLabel('Ngày nhận (không bắt buộc): năm').fill('2001');
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box.getByRole('alert')).toHaveText(
    'Hãy chọn mẹ của người con, hoặc chọn “Chưa rõ”.',
  );
  expect(traffic.writes).toEqual([]);
  await box.screenshot({ path: testInfo.outputPath('child-box.png') });
  await mother.selectOption('none');
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText(
    'Con nuôi của Lê Đình Hòa · đời 3',
  );
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  expect(relationships).toEqual([
    expect.objectContaining({
      fromMemberId: 9,
      toMemberId: 77,
      parentRole: 'FATHER',
      parentageKind: 'ADOPTIVE',
      validFrom: expect.objectContaining({ year: 2001 }),
    }),
  ]);
  expect(errors).toEqual([]);
});

test('a mother not known by name is saved as a temporary wife first, then the child', async ({
  page,
}) => {
  const profile = (recording('owner').reads['/family-members/9']!.body as { data: object }).data;
  let next = 77;
  const { traffic, errors, relationships } = await openTree(page, {
    'POST /family-members': (route, call) => {
      const body = call.body as Record<string, unknown>;
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...profile,
          ...body,
          id: next++,
          version: 0,
          birthDate: null,
          deathDate: null,
        }),
      });
    },
  });
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await box.getByLabel('Họ và tên *').fill('Lê Đình Khang');
  await box.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('unnamed');
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText(
    'Con của Lê Đình Hòa và mẹ chưa rõ tên · đời 3',
  );
  await expect(box.locator('.tree-quick-add-hint')).toContainText(
    'Sẽ thêm hồ sơ tạm “Mẹ chưa rõ tên” làm mẹ của người con.',
  );
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /family-members',
    'POST /family-members',
    'POST /family-trees/3/relationships',
    'POST /family-trees/3/relationships',
  ]);
  expect(traffic.writes[1]!.body).toMatchObject({
    familyTreeId: 3,
    fullName: 'Mẹ chưa rõ tên',
    gender: 'FEMALE',
    lifeStatus: 'UNKNOWN',
    unknownName: true,
  });
  // Married first, so the server accepts her as the other parent of a biological child.
  expect(relationships).toEqual([
    expect.objectContaining({
      fromMemberId: 9,
      toMemberId: 78,
      relationshipType: 'SPOUSE',
      partnershipState: 'UNKNOWN',
    }),
    expect.objectContaining({
      fromMemberId: 9,
      toMemberId: 77,
      relationshipType: 'PARENT_CHILD',
      parentRole: 'FATHER',
      parentageKind: 'BIOLOGICAL',
      otherParentId: 78,
    }),
  ]);
  expect(errors).toEqual([]);
});

test('closing the box with something typed asks first, and nothing is saved', async ({ page }) => {
  const { traffic, errors } = await openTree(page);
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await expect(box.getByLabel('Họ và tên *')).toBeFocused();
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText(
    'Con của Lê Đình Hòa và Nguyễn Thị Mai · đời 3',
  );
  await box.getByLabel('Họ và tên *').fill('Lê Đình Tâm');
  await page.keyboard.press('Escape');
  await expect(box.getByRole('alert')).toHaveText('Bỏ thông tin đang nhập?');
  await box.getByRole('button', { name: 'Nhập tiếp' }).click();
  await expect(box.getByLabel('Họ và tên *')).toHaveValue('Lê Đình Tâm');
  await box.getByRole('button', { name: 'Hủy' }).click();
  await box.getByRole('button', { name: 'Bỏ và đóng' }).click();
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=9$/);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a person with no wife yet is led to add one before a child, and told why', async ({
  page,
}) => {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const { traffic, errors } = await openTree(page, {
    'GET /family-members/18': answer(200, {
      ...profile,
      id: 18,
      version: 0,
      familyTreeId: 3,
      fullName: 'Lê Đình Khang',
      gender: 'MALE',
    }),
  });
  const reason = 'Con ruột cần cha mẹ là vợ chồng trên cây';
  await page.getByRole('button', { name: 'Thao tác với Lê Đình Khang', exact: true }).click();
  const khang = page.getByRole('menu', { name: 'Lê Đình Khang', exact: true });
  const child = khang.getByRole('menuitem', { name: 'Thêm con', exact: true });
  await expect(child).toHaveAccessibleDescription(reason);
  const items = await khang.getByRole('menuitem').allTextContents();
  expect(items.findIndex((text) => text.startsWith('Thêm vợ/chồng'))).toBeLessThan(
    items.findIndex((text) => text.startsWith('Thêm con')),
  );
  // The side panel keeps the same order and reason.
  await page.keyboard.press('Escape');
  const panel = page.getByRole('group', { name: 'Bổ sung gia đình' });
  await expect(panel.getByRole('button')).toHaveText(['Thêm vợ/chồng', 'Thêm con', 'Thêm tổ tiên']);
  await expect(
    panel.getByRole('button', { name: 'Thêm con', exact: true }),
  ).toHaveAccessibleDescription(`${reason}: thêm vợ/chồng trước.`);
  await panel.getByRole('button', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText(
    'Con của Lê Đình Khang · đời 4',
  );
  await box.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('unnamed');
  await expect(box.locator('.api-panel-dialog-subtitle')).toHaveText(
    'Con của Lê Đình Khang và mẹ chưa rõ tên · đời 4',
  );
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('a link the server refuses opens the saved profile to finish it there', async ({ page }) => {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const { errors } = await openTree(page, {
    'POST /family-trees/3/relationships': (route) =>
      route.fulfill({ status: 409, json: envelope(409, null, 'RELATIONSHIP_CONFLICT') }),
    'GET /family-members/77': answer(200, {
      ...profile,
      id: 77,
      version: 0,
      familyTreeId: 3,
      fullName: 'Lê Đình Tâm',
    }),
  });
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm vợ/chồng', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm vợ / chồng' });
  await box.getByLabel('Họ và tên *').fill('Lê Đình Tâm');
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(page).toHaveURL(/\/members\/77\?created=1&relationIssues=1$/);
  expect(errors.filter((line) => !/409/.test(line))).toEqual([]);
});

test('members see no add buttons in the side panel', async ({ page }) => {
  const rec = recording('member');
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await page.locator('.api-tree-person').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.genealogy-member-panel h2')).not.toBeEmpty();
  await expect(page.locator('.api-tree-panel-add')).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a name already on the tree is flagged under the name field, which stays where it is', async ({
  page,
}) => {
  const lookAlikes = [9, 101, 102, 103, 104].map((memberId, index) => ({
    memberId,
    fullName: index % 2 ? 'Lê Đình Hoà' : 'Lê Đình Hòa',
    birthYear: 1960 + index,
    parents: [],
    exactName: index % 2 === 0,
    sharedParent: false,
    sameBirthYear: false,
  }));
  const { traffic, errors } = await openTree(page, {
    'POST /family-trees/3/members/duplicate-check': answer(200, {
      treeId: 3,
      total: 5,
      candidates: lookAlikes,
    }),
  });
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await expect(box).toBeVisible();
  const name = box.getByLabel('Họ và tên *');
  const photo = box.locator('.tree-quick-add-photo');
  const birth = box.getByRole('group', { name: 'Ngày sinh' });
  const death = box.getByRole('group', { name: 'Ngày mất' });
  const before = (await name.boundingBox())!.y;
  const photoBefore = (await photo.boundingBox())!;
  await name.fill('Lê Đình Hòa');
  const warning = box.getByLabel('Cảnh báo trùng tên');
  await expect(warning).toBeVisible();
  // The warning opens below the field being typed in; the field, photo, and dates never jump or collide.
  expect((await name.boundingBox())!.y).toBe(before);
  const warningBox = (await warning.boundingBox())!;
  const photoAfter = (await photo.boundingBox())!;
  const birthBox = (await birth.boundingBox())!;
  const deathBox = (await death.boundingBox())!;
  expect(warningBox.y).toBeGreaterThan(before);
  expect(Math.abs(photoAfter.height - photoBefore.height)).toBeLessThanOrEqual(1);
  expect(birthBox.x).toBeGreaterThanOrEqual(photoAfter.x + photoAfter.width - 1);
  expect(birthBox.y).toBeGreaterThanOrEqual(warningBox.y + warningBox.height - 1);
  expect(birthBox.x + birthBox.width).toBeLessThanOrEqual(deathBox.x + 1);
  // A short list: three look-alikes, the rest counted.
  await expect(warning.getByRole('listitem')).toHaveCount(3);
  await expect(warning).toContainText('Có 5 hồ sơ có tên trùng hoặc gần giống');
  await expect(warning).toContainText('Và 2 hồ sơ khác.');
  await expectPlainWords(page, 'quick add look-alikes');
  await warning.getByRole('button', { name: 'Vẫn thêm người mới' }).click();
  await expect(warning).toHaveCount(0);
  expect((await name.boundingBox())!.y).toBe(before);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});
