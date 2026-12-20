import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
  uiLogout,
  type Tokens,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in only, writes fictional fixtures to the separately owned loopback H2 BE.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
});
test.setTimeout(180_000);
const password = 'NativeGenealogyTest2026!';
type Member = {
  id: number;
  version: number;
  fullName: string;
  hometown?: string | null;
  birthDate?: { precision: string; year: number; month?: number | null; day?: number | null };
  names: { value: string }[];
};
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

/** A fresh owner with one clan and tree holding a father, a mother and their child. */
async function setup(request: APIRequestContext) {
  const ownerEmail = fixtureEmail();
  const suffix = suffixOf(ownerEmail);
  const owner = await register(request, ownerEmail, password, 'Chủ gia phả kiểm thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ gia phả ${suffix}`,
      code: `GP-${suffix}`,
      description: 'Dữ liệu giả kiểm thử gia phả, không phải gia phả thật.',
    },
    owner.accessToken,
  );
  const tree = await call<{ id: number }>(
    request,
    '/family-trees',
    'POST',
    { clanId: clan.id, name: `Gia phả kiểm thử ${suffix}` },
    owner.accessToken,
  );
  const person = (fullName: string, year: number, gender = 'UNKNOWN') =>
    call<Member>(
      request,
      '/family-members',
      'POST',
      {
        familyTreeId: tree.id,
        fullName,
        gender,
        lifeStatus: 'ALIVE',
        visibility: 'MEMBERS_ONLY',
        birthDate: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year },
        names: [],
      },
      owner.accessToken,
    );
  const father = await person('Nguyễn Cha — hồ sơ thử', 1940, 'MALE');
  const mother = await person('Trần Mẹ — hồ sơ thử', 1945, 'FEMALE');
  const child = await person('Nguyễn Con — hồ sơ thử', 1970, 'MALE');
  return { ownerEmail, owner, clan, tree, father, mother, child, suffix };
}

const parentOf = (
  request: APIRequestContext,
  owner: Tokens,
  treeId: number,
  parent: Member,
  child: Member,
  mother: Member,
) =>
  call(
    request,
    `/family-trees/${treeId}/relationships`,
    'POST',
    {
      fromMemberId: parent.id,
      toMemberId: child.id,
      relationshipType: 'PARENT_CHILD',
      parentageKind: 'BIOLOGICAL',
      parentRole: 'FATHER',
      otherParentId: mother.id,
      sourceNote: 'Dữ liệu giả kiểm thử quan hệ',
      status: 'ACCEPTED',
    },
    owner.accessToken,
  );

test('the owner records a year-only profile with a mother; a member proposes, the owner approves', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  const memberEmail = fixtureEmail();
  const member = await register(request, memberEmail, password, 'Thành viên đề xuất thử riêng');
  await call(
    request,
    `/clans/${fixture.clan.id}/members`,
    'POST',
    { userId: member.user.id },
    fixture.owner.accessToken,
  );

  await uiLogin(page, fixture.ownerEmail, password, fixture.clan.name);
  await go(page, '/members/new');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Nguyễn Mới — kiểm thử UI');
  await page.getByLabel(/^Giới tính/).selectOption('FEMALE');
  await page.getByLabel('Ngày sinh: năm').fill('2000');
  await page.getByRole('button', { name: 'Thêm tên gọi khác' }).click();
  await page.locator('.api-alias-row').getByLabel('Tên', { exact: true }).fill('Bí danh thử');
  const mother = page.getByRole('combobox', { name: 'Mẹ', exact: true });
  await mother.click();
  await mother.fill('Trần Mẹ');
  await page.getByRole('option', { name: /Trần Mẹ — hồ sơ thử/ }).click();
  await page.getByRole('checkbox', { name: /^Cha chưa rõ tên/ }).check();
  const creating = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/v1/family-members' &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().fullName === 'Nguyễn Mới — kiểm thử UI',
  );
  await page.getByRole('button', { name: 'Lưu thành viên' }).click();
  const created = ((await (await creating).json()) as { data: Member }).data;
  await expect(page).toHaveURL(new RegExp(`/members/${created.id}\\?created=1$`));
  expect(created.birthDate).toMatchObject({ precision: 'YEAR', year: 2000 });
  expect(created.birthDate?.day ?? null).toBeNull();
  expect(created.names.map((name) => name.value)).toContain('Bí danh thử');
  const graph = await call<{ edges: { fromMemberId: number; toMemberId: number; role: string }[] }>(
    request,
    `/family-trees/${fixture.tree.id}/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(graph.edges).toContainEqual(
    expect.objectContaining({
      fromMemberId: fixture.mother.id,
      toMemberId: created.id,
      role: 'MOTHER',
    }),
  );
  await uiLogout(page);

  // A member cannot change the tree directly: the same form sends a proposal.
  await uiLogin(page, memberEmail, password, fixture.clan.name);
  await go(page, `/members/${created.id}/edit`);
  await expect(page.getByRole('heading', { name: 'Đề xuất cập nhật hồ sơ' })).toBeVisible();
  await page.getByLabel('Quê quán', { exact: true }).fill('Quảng Nam — qua đề xuất UI');
  await page
    .getByLabel('Lý do chỉnh sửa *')
    .fill('Nguồn hoàn toàn giả để kiểm thử quy trình duyệt.');
  await page.getByRole('button', { name: 'Gửi đề xuất' }).click();
  await expect(page).toHaveURL(new RegExp(`/members/${created.id}\\?proposed=1$`));
  const untouched = await call<Member>(
    request,
    `/family-members/${created.id}`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(untouched.hometown ?? null).toBeNull();
  await uiLogout(page);

  await uiLogin(page, fixture.ownerEmail, password, fixture.clan.name);
  await go(page, '/administration/approvals');
  await page.getByRole('button', { name: 'Phê duyệt' }).first().click();
  const decision = page.getByRole('dialog', { name: 'Xác nhận phê duyệt' });
  await decision.getByRole('checkbox').check();
  await decision.getByRole('button', { name: 'Xác nhận phê duyệt' }).click();
  await expect(page.getByText(/Đã duyệt đề xuất/)).toBeVisible();
  const updated = await call<Member>(
    request,
    `/family-members/${created.id}`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(updated.hometown).toBe('Quảng Nam — qua đề xuất UI');
  expect(updated.birthDate).toMatchObject({ precision: 'YEAR', year: 2000 });
  const history = await call<{ content: { action?: string; entityId?: number }[] }>(
    request,
    `/family-trees/${fixture.tree.id}/history?page=0&size=20`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(history.content.length).toBeGreaterThan(0);
  await go(page, `/members/${created.id}`);
  await expect(page.locator('main')).toContainText('Quảng Nam — qua đề xuất UI');
  await expect(page.locator('main')).toContainText('Năm 2000');
  await expectNoSideScroll(page);
});

test('a stale profile save keeps the typed text, guards leaving, and merges on request', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  await uiLogin(page, fixture.ownerEmail, password, fixture.clan.name);
  await go(page, `/members/${fixture.father.id}/edit`);
  const hometown = page.getByLabel('Quê quán', { exact: true });
  await hometown.fill('Bản nhập phải được giữ');
  // Another administrator saves first.
  await call(
    request,
    `/family-members/${fixture.father.id}`,
    'PATCH',
    { expectedVersion: fixture.father.version, hometown: 'Bản cập nhật khác trên server' },
    fixture.owner.accessToken,
  );
  const save = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/v1/family-members/${fixture.father.id}` &&
      r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  expect((await save).status()).toBe(409);
  await expect(page.locator('.member-create-form [role="alert"]')).toContainText(
    'vừa được cập nhật ở nơi khác',
  );
  await expect(hometown).toHaveValue('Bản nhập phải được giữ');
  const panel = page.locator('.api-changed-elsewhere');
  await expect(panel).toContainText('Bạn cũng đã sửa quê quán');
  await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  // Leaving asks first.
  await page.locator('aside.desktop-sidebar').getByRole('link', { name: 'Cây gia phả' }).click();
  const leave = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(hometown).toHaveValue('Bản nhập phải được giữ');
  const server = await call<Member>(
    request,
    `/family-members/${fixture.father.id}`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(server.hometown).toBe('Bản cập nhật khác trên server');
  // Merging keeps the owner's own text for the field both changed, then saves on the newer copy.
  await panel.getByRole('button', { name: 'Gộp vào bản mới nhất' }).click();
  await expect(hometown).toHaveValue('Bản nhập phải được giữ');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page).toHaveURL(new RegExp(`/members/${fixture.father.id}\\?updated=1$`));
  const merged = await call<Member>(
    request,
    `/family-members/${fixture.father.id}`,
    'GET',
    undefined,
    fixture.owner.accessToken,
  );
  expect(merged.hometown).toBe('Bản nhập phải được giữ');
  expect(merged.version).toBe(server.version + 1);
});

test('sources, a self-confirmed account link, birth order, tree rules and an erasure request persist', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  const { owner, tree, father, child } = fixture;
  const sibling = await call<Member>(
    request,
    '/family-members',
    'POST',
    { familyTreeId: tree.id, fullName: 'Nguyễn Em — hồ sơ thử', lifeStatus: 'ALIVE', names: [] },
    owner.accessToken,
  );
  await call(
    request,
    '/family-trees/' + tree.id + '/relationships',
    'POST',
    {
      fromMemberId: father.id,
      toMemberId: fixture.mother.id,
      relationshipType: 'SPOUSE',
      partnershipState: 'ACTIVE',
      sourceNote: 'Dữ liệu giả kiểm thử quan hệ',
      status: 'ACCEPTED',
    },
    owner.accessToken,
  );
  await parentOf(request, owner, tree.id, father, child, fixture.mother);
  await parentOf(request, owner, tree.id, father, sibling, fixture.mother);
  const read = <T>(path: string) => call<T>(request, path, 'GET', undefined, owner.accessToken);
  await uiLogin(page, fixture.ownerEmail, password, fixture.clan.name);

  // A source for the father's profile.
  await go(page, `/family-records?member=${father.id}&tab=sources`);
  await page.getByRole('button', { name: 'Thêm nguồn tư liệu' }).first().click();
  const source = page.getByRole('dialog', { name: /Thêm nguồn tư liệu/ });
  await source.getByLabel('Tên nguồn *').fill('Sổ gia phả giả kiểm thử');
  await source.getByRole('button', { name: 'Thêm nguồn' }).click();
  await expect(page.getByRole('heading', { name: 'Sổ gia phả giả kiểm thử' })).toBeVisible();
  const evidence = await read<{ content: { title: string }[] }>(
    `/family-trees/${tree.id}/evidence?memberId=${father.id}&page=0&size=20`,
  );
  expect(evidence.content.map((item) => item.title)).toContain('Sổ gia phả giả kiểm thử');

  // The owner links their own account to the child's profile, then confirms it as that person.
  await go(page, '/administration/permissions');
  await page
    .getByRole('button', { name: /\(bạn\)/ })
    .first()
    .click();
  const picker = page.getByRole('combobox', { name: 'Chọn hồ sơ' });
  await picker.click();
  await picker.fill('Nguyễn Con');
  await page.getByRole('option', { name: /Nguyễn Con — hồ sơ thử/ }).click();
  await page.getByRole('button', { name: 'Gửi liên kết để xác nhận' }).click();
  await expect(page.getByText('Đang chờ người dùng xác nhận')).toBeVisible();
  await go(page, '/account');
  await page.getByRole('button', { name: 'Đúng là tôi' }).click();
  await expect(page.getByText(/Đã xác nhận liên kết/).first()).toBeVisible();
  const links = await read<{ content: { memberId: number; status: string }[] }>(
    `/family-trees/${tree.id}/account-links?page=0&size=20`,
  );
  expect(links.content).toContainEqual(
    expect.objectContaining({ memberId: child.id, status: 'CONFIRMED' }),
  );

  // Birth order between the two children, with its source.
  await go(page, `/family-records?member=${father.id}`);
  await page.getByRole('button', { name: 'Ghi thứ bậc' }).click();
  const order = page.getByRole('dialog', { name: /Ghi thứ bậc giữa các con/ });
  await order.getByLabel('Người sinh trước').selectOption({ label: child.fullName });
  await order.getByLabel('Người sinh sau').selectOption({ label: sibling.fullName });
  await order.getByLabel('Nguồn ghi nhận *').fill('Sổ giả kiểm thử ghi con trưởng trước con thứ');
  await order.getByRole('button', { name: 'Lưu thứ bậc' }).click();
  await expect(page.getByText('Đã ghi thứ bậc giữa các con.')).toBeVisible();
  const orders = await read<{ content: { olderMemberId: number; youngerMemberId: number }[] }>(
    `/family-trees/${tree.id}/sibling-orders?page=0&size=20`,
  );
  expect(orders.content).toContainEqual(
    expect.objectContaining({ olderMemberId: child.id, youngerMemberId: sibling.id }),
  );

  // The vocabulary editor must preserve the existing leap-month anniversary policy.
  const before = await read<{ version: number }>('/family-trees/' + tree.id);
  await call(
    request,
    '/family-trees/' + tree.id + '/settings',
    'PATCH',
    {
      expectedVersion: before.version,
      anniversaryLeapPolicy: 'LEAP_ONLY',
    },
    owner.accessToken,
  );
  await go(page, '/settings/privacy');
  await page
    .getByRole('radiogroup', { name: 'Từ ngữ theo vùng miền' })
    .getByRole('radio', { name: 'Miền Nam' })
    .click();
  await page.getByRole('button', { name: 'Lưu quy ước' }).click();
  await expect(page.getByText(/Đã lưu quy ước/)).toBeVisible();
  const rules = await read<{ kinshipVocabulary: string; anniversaryLeapPolicy: string }>(
    `/family-trees/${tree.id}`,
  );
  expect(rules).toMatchObject({
    kinshipVocabulary: 'SOUTHERN',
    anniversaryLeapPolicy: 'LEAP_ONLY',
  });

  // An erasure request, then the owner carries it out after typing the name.
  await go(page, `/family-records?member=${sibling.id}&tab=privacy`);
  await page.getByRole('button', { name: 'Yêu cầu xóa thông tin' }).click();
  const ask = page.getByRole('dialog', { name: /Yêu cầu xóa thông tin định danh/ });
  await ask.getByLabel('Lý do *').fill('Hồ sơ hoàn toàn giả để kiểm thử quy trình gỡ định danh.');
  await ask.getByRole('checkbox').check();
  await ask.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(page.getByText(/Đã gửi yêu cầu/)).toBeVisible();
  await page.getByRole('button', { name: 'Xử lý yêu cầu' }).click();
  const erase = page.getByRole('dialog', { name: /Xóa thông tin định danh/ });
  await erase.getByRole('checkbox').check();
  await erase.getByLabel(/Gõ đúng họ tên/).fill(sibling.fullName);
  await erase.getByRole('button', { name: 'Xóa thông tin' }).click();
  await expect(page.getByText('Đã xóa thông tin định danh của hồ sơ.')).toBeVisible();
  const requests = await read<{ content: { memberId: number; status: string }[] }>(
    `/family-trees/${tree.id}/privacy-requests?page=0&size=20`,
  );
  expect(requests.content).toContainEqual(
    expect.objectContaining({ memberId: sibling.id, status: 'COMPLETED' }),
  );
});
