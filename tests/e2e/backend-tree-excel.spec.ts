import { expect, test, type Page, type Request } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Fictional intercepted API only.');
test.use({ viewport: { width: 1280, height: 720 } });

const tree = '/family-trees/3';
const graphRead = `GET ${tree}/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20`;
const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** A few bytes that start like a real workbook (a zip file begins with “PK”). */
const workbook = Buffer.from('PK\u0003\u0004 fictional workbook').toString('base64');
const hash = 'a'.repeat(64);
/** The server's three fixed notes, in English as it sends them. */
const serverNotes = [
  'Append only: every row creates a new member or relationship.',
  'Only relationships between workbook members are accepted.',
];
const checked = (members = 12, relationships = 11) => ({
  treeId: 3,
  treeVersion: 7,
  previewHash: hash,
  members,
  relationships,
  warnings: serverNotes,
});
const file = (name = 'cay.xlsx', text = 'test') => ({
  name,
  mimeType: xlsxType,
  buffer: Buffer.from(text),
});

type ExcelCall = { kind: string; contentType: string; body: string };
/** The Excel requests carry a file, so they are answered here, before the replay server. */
async function serveExcel(
  page: Page,
  answers: Partial<Record<'preview' | 'confirm', (call: ExcelCall) => unknown>> = {},
) {
  const calls: ExcelCall[] = [];
  await page.route(`**/api/v1${tree}/excel/**`, async (route) => {
    const request: Request = route.request();
    const kind = new URL(request.url()).pathname.split('/').pop()!;
    const call = {
      kind,
      contentType: request.headers()['content-type'] ?? '',
      body: request.postDataBuffer()?.toString('latin1') ?? '',
    };
    calls.push(call);
    if (kind === 'export' || kind === 'template')
      return route.fulfill({
        json: envelope(200, {
          filename: kind === 'template' ? 'vietlineage-template.xlsx' : 'vietlineage-tree-3.xlsx',
          base64: workbook,
        }),
      });
    const reply = answers[kind as 'preview' | 'confirm']?.(call);
    if (reply && typeof reply === 'object' && 'status' in reply)
      return route.fulfill(reply as { status: number; json: unknown });
    return route.fulfill({
      json: envelope(
        200,
        kind === 'preview'
          ? checked()
          : { importId: 5, treeId: 3, treeVersion: 8, members: 12, relationships: 11 },
      ),
    });
  });
  return calls;
}

async function openTree(
  page: Page,
  role: 'owner' | 'member' = 'owner',
  extra: Record<string, Handler> = {},
  people = true,
) {
  const rec = recording(role);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    ...extra,
  });
  await signIn(page, rec);
  await go(page, '/tree');
  if (people) await expect(page.locator('.api-tree-person').first()).toBeVisible();
  return traffic;
}

async function openExcel(page: Page) {
  await page.getByRole('button', { name: 'Công cụ' }).click();
  await page.getByRole('button', { name: 'Nhập / xuất Excel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nhập / xuất Excel' });
  await expect(dialog).toBeVisible();
  return dialog;
}
const field = (body: string, name: string) =>
  new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)\\r\\n`).exec(body)?.[1];

test('the owner finds Excel under “Công cụ” and the header buttons stay on one line', async ({
  page,
}) => {
  await openTree(page);
  // The header lost one button: on Duy's laptop its row wrapped and pushed the drawing down.
  await expect(
    page.locator('main header').getByRole('button', { name: 'Nhập / xuất Excel' }),
  ).toHaveCount(0);
  const tops = await page
    .locator('main header')
    .locator('button, .api-tree-switch')
    .evaluateAll((items) =>
      items
        .filter((item) => item.getBoundingClientRect().height > 0)
        .map((item) => {
          const box = item.getBoundingClientRect();
          return Math.round(box.top + box.height / 2);
        }),
    );
  // Same middle line, within a pixel or two: one row.
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(3);
  const dialog = await openExcel(page);
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Excel dialog');
  await expect(dialog.getByText('Tệp gồm 3 trang: Hướng dẫn, Thành viên, Quan hệ.')).toBeVisible();
});

test('“Tải cả cây” and “Tải file mẫu” give .xlsx files with the server names', async ({ page }) => {
  await openTree(page);
  const calls = await serveExcel(page);
  const dialog = await openExcel(page);
  for (const [button, name] of [
    ['Tải cả cây', 'vietlineage-tree-3.xlsx'],
    ['Tải file mẫu', 'vietlineage-template.xlsx'],
  ] as const) {
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: button }).click();
    expect((await download).suggestedFilename()).toBe(name);
  }
  expect(calls.map((call) => call.kind)).toEqual(['export', 'template']);
});

test('checking a file shows what will be added in plain words, and importing sends the checked file', async ({
  page,
}) => {
  const traffic = await openTree(page);
  const calls = await serveExcel(page);
  const dialog = await openExcel(page);
  const steps = dialog.getByRole('list', { name: 'Các bước nhập từ Excel' });
  await expect(steps.locator('[aria-current="step"]')).toHaveText(/Chọn tệp/);
  const check = dialog.getByRole('button', { name: 'Kiểm tra tệp' });
  await expect(check).toBeDisabled();
  await dialog.getByLabel('Chọn tệp .xlsx').setInputFiles(file());
  await expect(dialog.getByText('cay.xlsx')).toBeVisible();
  await expect(steps.locator('[aria-current="step"]')).toHaveText(/Kiểm tra/);
  await check.click();

  await expect(dialog.getByText('Sẽ thêm 12 thành viên')).toBeVisible();
  await expect(dialog.getByText('Sẽ thêm 11 quan hệ')).toBeVisible();
  // The server's English notes are told in Vietnamese, never shown as sent.
  await expect(
    dialog.getByText('Chỉ thêm mới: mỗi dòng trong tệp tạo một thành viên hoặc một quan hệ mới.'),
  ).toBeVisible();
  await expect(dialog.getByText('Chỉ nhận quan hệ giữa những người có trong tệp.')).toBeVisible();
  await expect(dialog).not.toContainText('Append only');
  await expect(steps.locator('[aria-current="step"]')).toHaveText(/Xác nhận nhập/);
  const importButton = dialog.getByRole('button', { name: 'Nhập vào cây' });
  await expect(importButton).toBeInViewport();
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Excel check result');

  await dialog.getByRole('checkbox').check();
  const graphReads = () =>
    traffic.calls.filter((call) => `GET ${call.path}?${call.query}` === graphRead).length;
  const before = graphReads();
  await importButton.click();
  await expect(
    dialog.getByText('Đã thêm 12 thành viên và 11 quan hệ vào cây Gia phả họ Lê Đình'),
  ).toBeVisible();
  const confirm = calls.find((call) => call.kind === 'confirm')!;
  expect(confirm.contentType).toMatch(/^multipart\/form-data; boundary=/);
  expect(field(confirm.body, 'expectedTreeVersion')).toBe('7');
  expect(field(confirm.body, 'previewHash')).toBe(hash);
  expect(field(confirm.body, 'idempotencyKey')).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  expect(confirm.body).toContain('filename="cay.xlsx"');
  // The tree is read again so the new people show up.
  await expect.poll(graphReads).toBeGreaterThan(before);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
});

test('choosing another file drops the old check result', async ({ page }) => {
  await openTree(page);
  await serveExcel(page);
  const dialog = await openExcel(page);
  await dialog.getByLabel('Chọn tệp .xlsx').setInputFiles(file());
  await dialog.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  await expect(dialog.getByText('Sẽ thêm 12 thành viên')).toBeVisible();
  await dialog.getByLabel('Chọn tệp .xlsx').setInputFiles(file('cay-moi.xlsx', 'other'));
  await expect(dialog.getByText('cay-moi.xlsx')).toBeVisible();
  await expect(dialog.getByText('Sẽ thêm 12 thành viên')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Nhập vào cây' })).toHaveCount(0);
});

test('a refused import says why in plain words and keeps the same key when sent again', async ({
  page,
}) => {
  await openTree(page);
  await serveExcel(page);
  const keys: (string | undefined)[] = [];
  // The first answer is lost on the way back; later ones are refusals.
  await page.route(`**/api/v1${tree}/excel/confirm`, async (route) => {
    keys.push(field(route.request().postDataBuffer()?.toString('latin1') ?? '', 'idempotencyKey'));
    if (keys.length === 1) return route.abort('connectionreset');
    return route.fulfill({ status: 409, json: envelope(409, null, 'EXCEL_IMPORT_CONFLICT') });
  });
  const dialog = await openExcel(page);
  await dialog.getByLabel('Chọn tệp .xlsx').setInputFiles(file());
  await dialog.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  await dialog.getByRole('checkbox').check();
  const importButton = dialog.getByRole('button', { name: 'Nhập vào cây' });
  await importButton.click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa kết nối được');
  await expect(dialog.getByText('tệp sẽ không bị nhập hai lần')).toBeVisible();
  await importButton.click();
  const alert = dialog.getByRole('alert');
  await expect(alert).toContainText('Chưa nhập được tệp này');
  await expect(alert).toContainText('có người trùng tên và năm sinh với người đã có trong dòng họ');
  await expect(alert).not.toContainText('tải lại');
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Excel refusal');
  // Sending again after a lost answer reuses the key, so the server cannot add the file twice.
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  expect(keys[1]).toBe(keys[0]);
  // A new check makes a new key and clears the old refusal.
  await dialog.getByRole('button', { name: 'Kiểm tra lại' }).click();
  await expect(alert).toHaveCount(0);
  await dialog.getByRole('checkbox').check();
  await importButton.click();
  await expect(alert).toContainText('Chưa nhập được tệp này');
  expect(keys).toHaveLength(3);
  expect(keys[2]).not.toBe(keys[1]);
});

test('a file the server cannot read asks to compare it with the template', async ({ page }) => {
  await openTree(page);
  await serveExcel(page, {
    preview: () => ({ status: 400, json: envelope(400, null, 'BAD_REQUEST') }),
  });
  const dialog = await openExcel(page);
  await dialog.getByLabel('Chọn tệp .xlsx').setInputFiles(file());
  await dialog.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Tệp chưa đúng mẫu hoặc có dòng chưa hợp lệ. Hãy tải file mẫu, đối chiếu rồi thử lại.',
  );
  await expect(dialog.getByRole('button', { name: 'Nhập vào cây' })).toHaveCount(0);
  await expectPlainWords(page, 'Excel unreadable file');
});

test('the file picker is reachable from the keyboard', async ({ page }) => {
  await openTree(page);
  const dialog = await openExcel(page);
  const picker = dialog.getByLabel('Chọn tệp .xlsx');
  await dialog.getByRole('button', { name: 'Tải file mẫu' }).focus();
  await page.keyboard.press('Tab');
  await expect(picker).toBeFocused();
  // The visible “Chọn tệp .xlsx” area shows where the keyboard is.
  const ring = await dialog
    .locator('.tree-excel-drop')
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(ring).not.toBe('none');
});

test('a member who is not the owner sees no Excel entry', async ({ page }) => {
  await openTree(page, 'member');
  await page.getByRole('button', { name: 'Công cụ' }).click();
  await expect(page.getByRole('button', { name: 'Xuất sơ đồ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhập / xuất Excel' })).toHaveCount(0);
});

test('an empty tree still offers Excel to its owner', async ({ page }) => {
  const graph = (
    recording('owner').reads[graphRead.slice(4)]!.body as { data: Record<string, unknown> }
  ).data;
  await openTree(
    page,
    'owner',
    { [graphRead]: answer(200, { ...graph, nodes: [], edges: [] }) },
    false,
  );
  await expect(page.getByText('Chưa có thành viên')).toBeVisible();
  await page.getByRole('button', { name: 'Nhập / xuất Excel' }).click();
  await expect(page.getByRole('dialog', { name: 'Nhập / xuất Excel' })).toBeVisible();
});

test('Excel requires an explicit historical attestation for the exact reviewed file', async ({
  page,
}) => {
  await openTree(page);
  const calls = await serveExcel(page, {
    preview: () => ({
      status: 200,
      json: envelope(200, {
        ...checked(),
        warnings: [...serverNotes, 'HISTORICAL_PARTNERSHIP_ATTESTATION_REQUIRED:A:B'],
      }),
    }),
  });
  const dialog = await openExcel(page);
  await dialog.locator('input[type=file]').setInputFiles(file());
  await dialog.getByRole('button', { name: 'Kiểm tra tệp', exact: true }).click();
  await expect(
    dialog.getByText('Cần xác nhận hôn phối lịch sử giữa các mã trong tệp: A – B.'),
  ).toBeVisible();
  const accept = dialog.getByRole('checkbox', { name: /Đây là dữ liệu cũ, tôi đã kiểm lại/ });
  await expect(accept).not.toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Nhập vào cây', exact: true })).toBeDisabled();
  await accept.check();
  await dialog.locator('input[type=file]').setInputFiles(file('cay-moi.xlsx', 'changed'));
  await expect(accept).toHaveCount(0);
  expect(calls.filter((c) => c.kind === 'confirm')).toHaveLength(0);
});
