import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in only, writes fictional fixtures to the separately owned loopback H2 BE.',
);
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(120_000);
const origin = 'http://127.0.0.1:18081';
const email = 'fe-preview-owner@example.test';
const password = 'TestVietLineage2026!';
type Tokens = { accessToken: string; user: { id: number } };
type Member = {
  id: number;
  version: number;
  hometown?: string;
  birthDate?: { precision: string; year: number; day?: number };
  names: { value: string }[];
};
async function call<T>(
  request: APIRequestContext,
  path: string,
  token: string,
  method = 'GET',
  data?: unknown,
  expected = method === 'POST' ? 201 : 200,
): Promise<T> {
  const response = await request.fetch(`${origin}/api/v1${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(data === undefined ? {} : { data }),
    maxRedirects: 0,
  });
  expect(response.status(), `${method} ${path} real HTTP status`).toBe(expected);
  return ((await response.json()) as { data: T }).data;
}
async function setup(request: APIRequestContext) {
  const tokens = await call<Tokens>(request, '/auth/login', '', 'POST', { email, password }, 200);
  const label = `FE genealogy ${randomUUID().slice(0, 8)}`;
  const clan = await call<{ id: number }>(request, '/clans', tokens.accessToken, 'POST', {
    name: label,
    code: `FE-${randomUUID().slice(0, 8).toUpperCase()}`,
    description: 'Dữ liệu giả kiểm thử native genealogy, không gia phả thật.',
  });
  const tree = await call<{ id: number }>(request, '/family-trees', tokens.accessToken, 'POST', {
    clanId: clan.id,
    name: `${label} tree`,
  });
  async function person(fullName: string, year: number, gender = 'UNKNOWN') {
    return call<Member>(request, '/family-members', tokens.accessToken, 'POST', {
      familyTreeId: tree.id,
      fullName,
      gender,
      lifeStatus: 'ALIVE',
      visibility: 'MEMBERS_ONLY',
      birthDate: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year },
      names: [],
    });
  }
  const father = await person('Nguyễn Cha — hồ sơ thử', 1940, 'MALE');
  const mother = await person('Trần Mẹ — hồ sơ thử', 1945, 'FEMALE');
  const child = await person('Nguyễn Con — hồ sơ thử', 1970);
  return { tokens, label, clan, tree, father, mother, child };
}
async function open(page: Page, label: string) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  const clan = page.getByRole('button').filter({ has: page.getByText(label, { exact: true }) });
  await clan.click();
  await page
    .getByRole('button')
    .filter({ has: page.getByText(`${label} tree`, { exact: true }) })
    .click();
  await page.getByRole('button', { name: 'Hồ sơ, quan hệ & duyệt thay đổi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gìn giữ từng mối liên hệ' })).toBeVisible();
}
async function personCard(page: Page, fullName: string) {
  await page
    .locator('.bg-record')
    .filter({ has: page.getByText(fullName, { exact: true }) })
    .click();
}
test.beforeAll(async ({ baseURL }) => {
  if (
    !baseURL ||
    !['http://127.0.0.1:5210', 'http://127.0.0.1:5211'].includes(new URL(baseURL).origin)
  )
    throw new Error('Genealogy live tests require explicit owned loopback FE ports and H2 only.');
});
test('native UI writes structured profiles, owner parentage and real proposal approval/history', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  await open(page, fixture.label);
  await page.getByRole('button', { name: 'Thêm hồ sơ — chủ sở hữu', exact: true }).click();
  const form = page.getByRole('form', { name: 'Tạo hồ sơ gia phả' });
  await form.getByLabel('Họ tên', { exact: true }).fill('Nguyễn Mới — kiểm thử UI');
  await form.getByLabel('Tình trạng cuộc đời').selectOption('ALIVE');
  const birth = form
    .locator('fieldset.bg-date')
    .filter({ has: page.getByText('Ngày sinh', { exact: true }) });
  await birth.getByRole('checkbox', { name: 'Có dữ kiện ngày' }).check();
  await birth.getByLabel('Năm', { exact: true }).fill('2000');
  await form.getByRole('button', { name: 'Thêm tên khác' }).click();
  await form.getByLabel('Tên khác 1', { exact: true }).fill('Bí danh thử');
  await form.getByLabel('Ghi nguồn tên').fill('Sổ giả trong test');
  const creating = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/v1/family-members' && r.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Lưu hồ sơ lên máy chủ' }).click();
  const createdResponse = await creating;
  expect(createdResponse.status()).toBe(201);
  const created = ((await createdResponse.json()) as { data: Member }).data;
  expect(created.birthDate).toMatchObject({ precision: 'YEAR', year: 2000 });
  expect(created.birthDate?.day).toBeFalsy();
  expect(created.names.map((n) => n.value)).toContain('Bí danh thử');
  await personCard(page, 'Nguyễn Mới — kiểm thử UI');
  await page.getByRole('button', { name: 'Chỉnh sửa / đề xuất', exact: true }).click();
  const edit = page.getByRole('form', { name: 'Chỉnh sửa hồ sơ từ máy chủ' });
  await edit.getByLabel('Quê quán', { exact: true }).fill('Quảng Nam — qua đề xuất UI');
  await edit.getByLabel('Tiêu đề đề xuất').fill('Đối chiếu quê quán kiểm thử');
  await edit
    .getByLabel('Lý do / nguồn đối chiếu')
    .fill('Nguồn hoàn toàn giả để kiểm thử workflow.');
  const sending = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/v1/family-trees/${fixture.tree.id}/proposals` &&
      r.request().method() === 'POST',
  );
  await edit.getByRole('button', { name: 'Gửi đề xuất', exact: true }).click();
  expect((await sending).status()).toBe(201);
  await page.getByRole('button', { name: 'Đề xuất & duyệt', exact: true }).click();
  await page.locator('.bg-record').filter({ hasText: 'Đối chiếu quê quán kiểm thử' }).click();
  await page.getByLabel('Lý do quyết định').fill('Đã đối chiếu nguồn thử, đồng ý.');
  const review = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/review') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Duyệt & áp dụng lên cây' }).click();
  expect((await review).status()).toBe(200);
  const updated = await call<Member>(
    request,
    `/family-members/${created.id}`,
    fixture.tokens.accessToken,
  );
  expect(updated.hometown).toBe('Quảng Nam — qua đề xuất UI');
  expect(updated.birthDate).toMatchObject({ precision: 'YEAR', year: 2000 });
  await page.getByRole('button', { name: 'Quan hệ', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm quan hệ', exact: true }).click();
  const relationship = page.getByRole('form', { name: 'Biên tập quan hệ gia phả' });
  await relationship.getByLabel('Mã người đầu / cha mẹ').fill(String(fixture.mother.id));
  await relationship.getByLabel('Mã người sau / con').fill(String(fixture.child.id));
  await relationship.getByLabel('Vai trò cha mẹ').selectOption('MOTHER');
  await relationship
    .getByLabel('Nguồn xác nhận quan hệ')
    .fill('Gia phả giả kiểm thử đúng mẹ của con.');
  await relationship.getByLabel('Cách gửi').selectOption('direct');
  const edgeSave = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/relationships') && r.request().method() === 'POST',
  );
  await relationship.getByRole('button', { name: 'Lưu quan hệ lên máy chủ' }).click();
  expect((await edgeSave).status()).toBe(201);
  await expect(page.getByRole('cell').filter({ hasText: 'MOTHER · BIOLOGICAL' })).toBeVisible();
  await page.getByRole('button', { name: 'Lịch sử', exact: true }).click();
  await expect(page.getByText(/REVIEW|APPROV/).first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
  );
  expect(overflow).toBe(false);
});
test('native UI retains a version-conflict draft and blocks accidental local navigation', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  await open(page, fixture.label);
  await personCard(page, 'Nguyễn Cha — hồ sơ thử');
  await page.getByRole('button', { name: 'Chỉnh sửa / đề xuất', exact: true }).click();
  const edit = page.getByRole('form', { name: 'Chỉnh sửa hồ sơ từ máy chủ' });
  await edit.getByLabel('Cách gửi').selectOption('direct');
  await edit.getByLabel('Quê quán', { exact: true }).fill('Bản nhập phải được giữ');
  await call(request, `/family-members/${fixture.father.id}`, fixture.tokens.accessToken, 'PATCH', {
    expectedVersion: fixture.father.version,
    hometown: 'Bản cập nhật khác trên server',
  });
  const save = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/v1/family-members/${fixture.father.id}` &&
      r.request().method() === 'PATCH',
  );
  await edit.getByRole('button', { name: 'Lưu hồ sơ lên máy chủ' }).click();
  expect((await save).status()).toBe(409);
  await expect(edit.getByLabel('Quê quán', { exact: true })).toHaveValue('Bản nhập phải được giữ');
  await expect(page.getByRole('alert')).toContainText('không tự ghi đè');
  await page.getByRole('button', { name: 'Quan hệ', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(edit.getByLabel('Quê quán', { exact: true })).toHaveValue('Bản nhập phải được giữ');
  const server = await call<Member>(
    request,
    `/family-members/${fixture.father.id}`,
    fixture.tokens.accessToken,
  );
  expect(server.hometown).toBe('Bản cập nhật khác trên server');
});

test('native advanced UI persists evidence, self-confirmed account link, sibling order and explicit privacy workflow', async ({
  page,
  request,
}) => {
  const fixture = await setup(request);
  const sibling = await call<Member>(
    request,
    '/family-members',
    fixture.tokens.accessToken,
    'POST',
    {
      familyTreeId: fixture.tree.id,
      fullName: 'Nguyễn Em — hồ sơ thử',
      lifeStatus: 'ALIVE',
      names: [],
    },
  );
  for (const child of [fixture.child, sibling])
    await call(
      request,
      `/family-trees/${fixture.tree.id}/relationships`,
      fixture.tokens.accessToken,
      'POST',
      {
        fromMemberId: fixture.father.id,
        toMemberId: child.id,
        relationshipType: 'PARENT_CHILD',
        parentageKind: 'BIOLOGICAL',
        parentRole: 'FATHER',
        sourceNote: 'Dữ liệu giả thử thứ bậc',
        status: 'ACCEPTED',
      },
    );
  await open(page, fixture.label);
  await page.getByRole('button', { name: 'Nguồn tư liệu', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm nguồn', exact: true }).click();
  const evidenceForm = page
    .locator('form')
    .filter({ has: page.getByRole('heading', { name: 'Thêm nguồn tư liệu', exact: true }) });
  await evidenceForm.getByLabel('Mã hồ sơ', { exact: true }).fill(String(fixture.father.id));
  await evidenceForm.getByLabel('Tiêu đề nguồn').fill('Sổ gia phả giả kiểm thử');
  await evidenceForm.getByLabel('Loại nguồn').fill('Sổ gia phả giả');
  const createEvidence = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/v1/family-trees/${fixture.tree.id}/evidence` &&
      r.request().method() === 'POST',
  );
  await evidenceForm.getByRole('button', { name: 'Lưu nguồn — chủ sở hữu' }).click();
  expect((await createEvidence).status()).toBe(201);
  await expect(page.getByRole('heading', { name: 'Sổ gia phả giả kiểm thử' })).toBeVisible();
  await page.getByRole('button', { name: 'Liên kết tài khoản', exact: true }).click();
  await page.getByLabel('Mã hồ sơ gia phả', { exact: true }).fill(String(fixture.child.id));
  await page.getByLabel('Mã tài khoản đích đang active').fill(String(fixture.tokens.user.id));
  const link = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/account-links') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Gửi đề nghị liên kết', exact: true }).click();
  expect((await link).status()).toBe(201);
  const confirm = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/confirm') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Tài khoản đích xác nhận', exact: true }).click();
  expect((await confirm).status()).toBe(200);
  await expect(page.getByRole('cell', { name: /^CONFIRMED/ })).toBeVisible();
  await page.getByRole('button', { name: 'Thứ bậc', exact: true }).click();
  await page.getByLabel('Mã cha/mẹ chung').fill(String(fixture.father.id));
  await page.getByLabel('Mã người lớn hơn').fill(String(fixture.child.id));
  await page.getByLabel('Mã người nhỏ hơn').fill(String(sibling.id));
  await page.getByLabel('Nguồn thứ bậc').fill('Sổ giả kiểm thử ghi con trưởng trước con thứ');
  const order = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/sibling-orders') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Lưu ghi nhận thứ bậc', exact: true }).click();
  expect((await order).status()).toBe(201);
  await expect(
    page.getByText(`#${fixture.child.id} lớn hơn #${sibling.id}`, { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Quy tắc cây', exact: true }).click();
  await page.getByLabel('Bộ từ xưng hô').selectOption('SOUTHERN');
  await page.getByLabel('Giỗ tháng nhuận').selectOption('LEAP_ONLY');
  const settings = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/settings') && r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Lưu quy tắc lên máy chủ' }).click();
  expect((await settings).status()).toBe(200);
  const tree = await call<{ kinshipVocabulary: string; anniversaryLeapPolicy: string }>(
    request,
    `/family-trees/${fixture.tree.id}`,
    fixture.tokens.accessToken,
  );
  expect(tree.kinshipVocabulary).toBe('SOUTHERN');
  expect(tree.anniversaryLeapPolicy).toBe('LEAP_ONLY');
  await page.getByRole('button', { name: 'Riêng tư', exact: true }).click();
  await page.getByLabel('Mã hồ sơ', { exact: true }).fill(String(sibling.id));
  await page
    .getByLabel('Lý do yêu cầu')
    .fill('Hồ sơ hoàn toàn giả để kiểm thử quy trình gỡ định danh.');
  const privacy = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.endsWith('/privacy-requests') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Gửi yêu cầu riêng tư', exact: true }).click();
  expect((await privacy).status()).toBe(201);
  await page
    .locator('.bg-record')
    .filter({ hasText: `hồ sơ #${sibling.id}` })
    .click();
  await page
    .getByRole('checkbox', {
      name: 'Tôi đã xử lý các bản sao bên ngoài theo trách nhiệm của mình.',
    })
    .check();
  await page
    .getByLabel('Nhập REMOVE_DIRECT_IDENTIFIERS để xác nhận')
    .fill('REMOVE_DIRECT_IDENTIFIERS');
  const process = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/process') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Yêu cầu server gỡ định danh trực tiếp' }).click();
  expect((await process).status()).toBe(200);
  await expect(page.getByRole('status')).toContainText('COMPLETED');
});
