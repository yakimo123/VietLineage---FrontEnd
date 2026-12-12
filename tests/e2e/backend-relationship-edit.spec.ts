import { expect, test, type Page } from '@playwright/test';
import {
  envelope,
  expectPlainWords,
  expectNoSideScroll,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Call,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode relationship editing contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

type Edge = Record<string, unknown> & { id: number; version: number; type: string };
const graphKey = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
const source = 'Gia phả chi Hai, bản chép năm 1998, trang 12.';

/** The relationship endpoints of BE 9faa078 for tree 3, kept in memory over the recorded graph. */
function family(role: 'owner' | 'member') {
  const rec = recording(role);
  const recorded = rec.reads[graphKey]!.body as { data: { edges: Edge[] } };
  const graph = structuredClone(recorded);
  const removed = new Map<number, Edge>();
  const versions = new Map<number, number>();
  const states = new Map<number, Record<string, unknown>>();
  const edgeOf = (id: number) => graph.data.edges.find((edge) => edge.id === id) ?? removed.get(id);
  const detail = (id: number) => {
    const edge = edgeOf(id)!;
    const year = (value: unknown) =>
      value && typeof value === 'object' && 'earliest' in value
        ? {
            calendar: 'SOLAR',
            precision: 'YEAR',
            qualifier: 'EXACT',
            year: Number(String((value as { earliest: string }).earliest).slice(0, 4)),
          }
        : null;
    return {
      id,
      familyTreeId: 3,
      version: versions.get(id) ?? edge.version,
      fromMemberId: edge.fromMemberId,
      toMemberId: edge.toMemberId,
      relationshipType: edge.type,
      parentageKind: edge.kind ?? null,
      parentRole: edge.role ?? null,
      visibility: 'MEMBERS_ONLY',
      status: removed.has(id) ? 'REJECTED' : 'ACCEPTED',
      partnershipState: edge.partnershipState ?? null,
      validFrom: year(edge.validFrom),
      validUntil: year(edge.validUntil),
      episode: edge.episode ?? null,
      sourceNote: source,
      description: null,
      assertedGenerations: null,
      warnings: [],
      ...states.get(id),
    };
  };
  const handlers: Record<string, Handler> = {
    'GET /family-trees/3/graph': (route) =>
      route.fulfill({ status: 200, json: graph as unknown as Record<string, unknown> }),
    'GET /family-trees/3/relationships?page=0&size=100': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged(
            [...graph.data.edges, ...removed.values()].map((edge) => detail(edge.id)),
            100,
          ),
        ),
      }),
  };
  for (const edge of graph.data.edges) {
    handlers[`GET /family-trees/3/relationships/${edge.id}`] = (route) =>
      route.fulfill({ status: 200, json: envelope(200, detail(edge.id)) });
    handlers[`PATCH /family-trees/3/relationships/${edge.id}`] = (route, call) => {
      const body = call.body as Record<string, unknown> & { expectedVersion: number };
      const current = detail(edge.id);
      if (body.expectedVersion !== current.version)
        return route.fulfill({ status: 409, json: envelope(409, null, 'VERSION_CONFLICT') });
      if (edge.id === 9 && body.parentRole === 'FATHER')
        return route.fulfill({ status: 409, json: envelope(409, null, 'PARENT_CONFLICT') });
      versions.set(edge.id, current.version + 1);
      const rest: Record<string, unknown> = { ...body };
      const status = rest.status;
      delete rest.expectedVersion;
      delete rest.status;
      states.set(edge.id, { ...states.get(edge.id), ...rest });
      if (status === 'REJECTED') {
        const index = graph.data.edges.findIndex((item) => item.id === edge.id);
        removed.set(edge.id, graph.data.edges.splice(index, 1)[0]!);
      } else if (status === 'ACCEPTED' && removed.has(edge.id)) {
        graph.data.edges.push(removed.get(edge.id)!);
        removed.delete(edge.id);
      }
      const live = graph.data.edges.find((item) => item.id === edge.id);
      if (live && rest.partnershipState) live.partnershipState = rest.partnershipState;
      if (live && rest.validUntil)
        live.validUntil = {
          calendar: 'SOLAR',
          precision: 'YEAR',
          qualifier: 'EXACT',
          earliest: '1995-01-01',
          latest: '1995-12-31',
        };
      return route.fulfill({ status: 200, json: envelope(200, detail(edge.id)) });
    };
  }
  handlers['POST /family-trees/3/proposals'] = (route, call) =>
    route.fulfill({
      status: 201,
      json: envelope(201, {
        id: 61,
        version: 0,
        treeId: 3,
        proposerId: 2,
        action: 'PATCH_RELATIONSHIP',
        targetId: (call.body as { targetId: number }).targetId,
        title: (call.body as { title: string }).title,
        description: (call.body as { description: string }).description,
        status: 'PENDING',
        payloadJson: JSON.stringify((call.body as { payload: unknown }).payload),
      }),
    });
  return { rec, handlers, removed, detail };
}

async function open(
  page: Page,
  role: 'owner' | 'member',
  configure?: (scenario: ReturnType<typeof family>) => void,
) {
  const errors = watchConsole(page);
  const scenario = family(role);
  configure?.(scenario);
  const { rec, handlers, removed } = scenario;
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/family-records?member=9');
  await expect(page.getByRole('heading', { name: 'Hôn phối & liên kết con' })).toBeVisible();
  return { traffic, errors, removed };
}
const relationshipWrites = (calls: Call[]) =>
  calls
    .filter((call) => call.path.includes('/relationships') || call.path.includes('/proposals'))
    .map((call) => [call.method, call.path, call.body]);

test('the owner corrects a marriage: only what changed is sent, at the version on screen', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await open(page, 'owner');
  await page.getByRole('button', { name: 'Sửa quan hệ hôn phối 1 của Lê Đình Hòa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
  await expect(dialog.getByRole('combobox', { name: 'Vợ/chồng hoặc bạn đời' })).toHaveValue(
    'Nguyễn Thị Mai',
  );
  await expect(dialog.getByLabel('Nguồn hoặc căn cứ *')).toHaveValue(source);
  await expect(dialog.getByLabel('Bắt đầu: năm')).toHaveValue('1970');
  await dialog.getByLabel('Tình trạng').selectOption('DIVORCED');
  await dialog.getByLabel('Kết thúc: năm').fill('1960');
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Ngày kết thúc phải sau ngày bắt đầu.');
  expect(relationshipWrites(traffic.writes)).toEqual([]);
  await dialog.getByLabel('Kết thúc: năm').fill('1995');
  await page.screenshot({ path: testInfo.outputPath('relationship-edit.png') });
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText('Đã lưu quan hệ hôn phối giữa Lê Đình Hòa và Nguyễn Thị Mai.'),
  ).toBeVisible();
  const [write] = traffic.writes.filter((call) => call.method === 'PATCH');
  expect(write!.path).toBe('/family-trees/3/relationships/14');
  expect(Object.keys(write!.body as object).sort()).toEqual([
    'expectedVersion',
    'partnershipState',
    'validUntil',
  ]);
  expect(write!.body).toMatchObject({
    expectedVersion: 0,
    partnershipState: 'DIVORCED',
    validUntil: { calendar: 'SOLAR', year: 1995 },
  });
  await expect(page.locator('.fr-union').first()).toContainText('Đã ly hôn');
  await expectPlainWords(page, 'relationship edit');
  expect(traffic.unauthorized).toEqual([]);
  expect(errors).toEqual([]);
});

test('the owner takes a wrong parent link off the tree and puts it back', async ({ page }) => {
  const { traffic, errors } = await open(page, 'owner');
  const parents = page.locator('.api-records-parents');
  await expect(parents).toContainText('Lê Đình Thuận');
  await page
    .getByRole('button', { name: 'Sửa liên kết cha của Lê Đình Hòa là Lê Đình Thuận' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ cha mẹ – con' });
  await expect(dialog.getByLabel('Vai trò')).toHaveValue('FATHER');
  await dialog.getByRole('button', { name: 'Gỡ khỏi cây' }).click();
  const confirm = page.getByRole('dialog', { name: 'Gỡ quan hệ cha mẹ – con khỏi cây?' });
  await expect(confirm).toContainText('bản ghi, nguồn và lịch sử vẫn được giữ');
  await confirm.getByRole('button', { name: 'Gỡ khỏi cây' }).click();
  await expect(
    page.getByText(/Đã gỡ quan hệ cha mẹ – con giữa Lê Đình Hòa và Lê Đình Thuận/),
  ).toBeVisible();
  await expect(parents).not.toContainText('Lê Đình Thuận');

  await page.getByText('Quan hệ đã gỡ khỏi cây').click();
  const item = page.locator('.api-records-offtree li').filter({ hasText: 'Cha là Lê Đình Thuận' });
  await expect(item).toContainText('Đã gỡ vì ghi sai');
  await item.getByRole('button', { name: 'Đưa lại vào cây' }).click();
  await expect(page.getByText('Đã đưa quan hệ cha là Lê Đình Thuận trở lại cây.')).toBeVisible();
  await expect(parents).toContainText('Lê Đình Thuận');
  expect(relationshipWrites(traffic.writes)).toEqual([
    ['PATCH', '/family-trees/3/relationships/8', { status: 'REJECTED', expectedVersion: 0 }],
    ['PATCH', '/family-trees/3/relationships/8', { status: 'ACCEPTED', expectedVersion: 1 }],
  ]);
  expect(errors).toEqual([]);
});

test('a capped relationship read explains that the empty result is incomplete', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'owner', ({ handlers, detail }) => {
    delete handlers['GET /family-trees/3/relationships?page=0&size=100'];
    handlers['GET /family-trees/3/relationships'] = (route, call) => {
      const page = Number(call.query.get('page'));
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          content: Array.from({ length: 100 }, (_, index) => ({
            ...detail(14),
            id: 1000 + page * 100 + index,
          })),
          pageNumber: page,
          pageSize: 100,
          totalElements: 2001,
          totalPages: 21,
          last: false,
        }),
      });
    };
  });
  await page.getByText('Quan hệ đã gỡ khỏi cây').click();
  const section = page.locator('.api-records-offtree');
  await expect(section).toContainText('Chưa đọc hết quan hệ của cây');
  await expect(section).toContainText('Chưa tìm thấy quan hệ ngoài cây trong phần dữ liệu đã đọc.');
  await expect(section).not.toContainText('không có quan hệ nào đang nằm ngoài cây');
  expect(
    traffic.calls.filter(
      (call) => call.method === 'GET' && call.path === '/family-trees/3/relationships',
    ),
  ).toHaveLength(20);
  expect(relationshipWrites(traffic.writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test('an untouched partial end date does not prevent correcting a relationship note', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'owner', ({ handlers, detail }) => {
    handlers['GET /family-trees/3/relationships/14'] = (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          ...detail(14),
          validFrom: {
            calendar: 'SOLAR',
            precision: 'DAY',
            qualifier: 'EXACT',
            year: 2000,
            month: 6,
            day: 15,
          },
          validUntil: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 2000 },
        }),
      });
  });
  await page.getByRole('button', { name: 'Sửa quan hệ hôn phối 1 của Lê Đình Hòa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
  await dialog.getByLabel('Ghi chú (không bắt buộc)').fill('Đã đối chiếu lại gia phả.');
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog).toHaveCount(0);
  expect(relationshipWrites(traffic.writes)).toEqual([
    [
      'PATCH',
      '/family-trees/3/relationships/14',
      { description: 'Đã đối chiếu lại gia phả.', expectedVersion: 0 },
    ],
  ]);
  expect(errors).toEqual([]);
});

test('removing after an unsaved partner change confirms the persisted relationship', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'owner');
  await page.getByRole('button', { name: 'Sửa quan hệ hôn phối 1 của Lê Đình Hòa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
  const picker = dialog.getByRole('combobox', { name: 'Vợ/chồng hoặc bạn đời' });
  await picker.fill('Trần Văn Bình');
  await dialog.getByRole('option', { name: 'Trần Văn Bình' }).click();
  await dialog.getByRole('button', { name: 'Gỡ khỏi cây' }).click();
  const confirm = page.getByRole('dialog', { name: 'Gỡ quan hệ hôn phối khỏi cây?' });
  await expect(confirm).toContainText('Lê Đình Hòa và Nguyễn Thị Mai');
  await expect(confirm).not.toContainText('Trần Văn Bình');
  await confirm.getByRole('button', { name: 'Gỡ khỏi cây' }).click();
  await expect(confirm).toHaveCount(0);
  expect(relationshipWrites(traffic.writes)).toEqual([
    ['PATCH', '/family-trees/3/relationships/14', { status: 'REJECTED', expectedVersion: 0 }],
  ]);
  expect(errors).toEqual([]);
});

for (const role of ['owner', 'member'] as const) {
  test(`a ${role} cannot edit or remove a relationship moved away from the open profile`, async ({
    page,
  }) => {
    const { traffic, errors } = await open(page, role, ({ handlers, detail }) => {
      handlers['GET /family-trees/3/relationships/8'] = (route) =>
        route.fulfill({
          status: 200,
          json: envelope(200, { ...detail(8), toMemberId: 10, version: 1 }),
        });
    });
    await page
      .getByRole('button', {
        name: `${role === 'owner' ? 'Sửa' : 'Đề xuất sửa'} liên kết cha của Lê Đình Hòa là Lê Đình Thuận`,
      })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('không còn thuộc hồ sơ đang xem');
    await expect(dialog.getByRole('combobox')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Gỡ khỏi cây' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /Lưu quan hệ|Gửi đề xuất/ })).toHaveCount(0);
    expect(relationshipWrites(traffic.writes)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('a change the family rules refuse is explained and the dialog keeps what was typed', async ({
  page,
}) => {
  const { errors } = await open(page, 'owner');
  await page
    .getByRole('button', { name: 'Sửa liên kết mẹ của Lê Đình Hòa là Phạm Thị Hiền' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ cha mẹ – con' });
  // CN2: assigning a female member as FATHER is blocked client-side with a red alert.
  await dialog.getByLabel('Vai trò').selectOption('FATHER');
  await expect(dialog.getByRole('alert')).toContainText('không thể chọn làm Cha');
  await expect(dialog.getByRole('button', { name: 'Lưu quan hệ' })).toBeDisabled();
  // N6-3: a younger brother (born 1955) cannot be the father of Hòa (born 1945), checked here.
  const parentBox = dialog.getByRole('combobox', { name: 'Cha hoặc mẹ' });
  await parentBox.fill('Lê Đình Nghĩa');
  await dialog.getByRole('option', { name: /Lê Đình Nghĩa/ }).click();
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog.getByRole('alert')).toContainText('phải sinh trước Lê Đình Hòa');
  // An older man passes both checks, so the server's PARENT_CONFLICT rule runs.
  await parentBox.fill('Lê Đình Thuận');
  await dialog.getByRole('option', { name: /Lê Đình Thuận/ }).click();
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  const refusal = dialog.locator('.workspace-problem');
  await expect(refusal).toContainText('Chưa lưu được thay đổi');
  await expect(refusal).toContainText(
    'Người con đã có cha hoặc mẹ ruột với vai trò này. Hãy sửa hoặc gỡ liên kết cũ trước.',
  );
  await expect(dialog.getByLabel('Vai trò')).toHaveValue('FATHER');
  await expectPlainWords(page, 'relationship refused');
  expect(errors).toEqual([]);
});

test('a member proposes a correction instead of changing the link, and cannot take it off', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'member');
  await expect(page.getByText('Quan hệ đã gỡ khỏi cây')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Đề xuất sửa quan hệ hôn phối 1 của Lê Đình Hòa' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Đề xuất sửa quan hệ hôn phối' });
  await expect(dialog.getByRole('button', { name: 'Gỡ khỏi cây' })).toHaveCount(0);
  await dialog.getByLabel('Tình trạng').selectOption('SEPARATED');
  await dialog
    .getByLabel('Lý do đề xuất (không bắt buộc)')
    .fill('Bác Mai kể hai bác ly thân từ năm 1990.');
  await dialog.getByRole('button', { name: 'Gửi đề xuất' }).click();
  await expect(
    page.getByText('Đã gửi đề xuất sửa quan hệ hôn phối. Chủ dòng họ sẽ xem và duyệt.'),
  ).toBeVisible();
  expect(relationshipWrites(traffic.writes)).toEqual([
    [
      'POST',
      '/family-trees/3/proposals',
      {
        action: 'PATCH_RELATIONSHIP',
        targetId: 14,
        title: 'Sửa quan hệ hôn phối giữa Lê Đình Hòa và Nguyễn Thị Mai',
        description: 'Bác Mai kể hai bác ly thân từ năm 1990.',
        payload: { partnershipState: 'SEPARATED', expectedVersion: 0 },
      },
    ],
  ]);
  expect(errors).toEqual([]);
});

test('the profile form leads to the place where existing links are corrected', async ({ page }) => {
  const errors = watchConsole(page);
  const { rec, handlers } = family('owner');
  await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/members/9/edit');
  await page.getByRole('link', { name: 'Sửa hoặc gỡ quan hệ hiện có' }).click();
  await expect(page).toHaveURL(/\/family-records\?member=9$/);
  await expect(
    page.getByRole('button', { name: 'Sửa quan hệ hôn phối 1 của Lê Đình Hòa' }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [code, message] of [
  ['CONSANGUINITY_PROHIBITED', 'Chưa lưu hôn phối mới'],
  ['CONSANGUINITY_REVIEW_REQUIRED', 'cần đối chiếu'],
  ['CONSANGUINITY_CHECK_INCOMPLETE', 'Chưa kiểm tra hết'],
])
  test(`relationship validation: ${code}, explicit owner history and retained warning`, async ({
    page,
  }, testInfo) => {
    const { traffic, errors } = await open(page, 'owner', (scenario) => {
      scenario.handlers['GET /family-trees/3/consanguinity'] = (route) =>
        route.fulfill({
          json: envelope(200, {
            treeId: 3,
            graphVersion: 7,
            fromMemberId: 9,
            toMemberId: 12,
            status: 'UNDETERMINED',
            commonAncestorId: null,
            fromPath: [9],
            toPath: [12],
            limitReached: false,
          }),
        });
      scenario.handlers['PATCH /family-trees/3/relationships/14'] = (route, call) => {
        const body = call.body as Record<string, unknown>;
        return body.historicalRecordReason
          ? route.fulfill({
              json: envelope(200, {
                ...scenario.detail(14),
                ...body,
                version: 1,
                warnings: ['PROHIBITED_THREE_GENERATIONS'],
              }),
            })
          : route.fulfill({ status: 409, json: envelope(409, null, code) });
      };
    });
    await page.getByRole('button', { name: 'Sửa quan hệ hôn phối 1 của Lê Đình Hòa' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
    await dialog.getByRole('button', { name: 'Kiểm tra quan hệ trước khi lưu' }).click();
    await expect(dialog.getByText(/Đây không phải xác nhận đủ điều kiện kết hôn/)).toBeVisible();
    await dialog.getByRole('combobox', { name: /^Hình thức/ }).selectOption('PARTNER');
    await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
    await expect(dialog.getByRole('alert')).toContainText(message);
    await dialog.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true }).check();
    await dialog
      .getByLabel('Lý do ghi nhận lịch sử')
      .fill('Đã đối chiếu bản gốc, sự kiện đã xảy ra.');
    await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Chủ dòng họ cần xác nhận');
    expect(traffic.writes.filter((c) => c.method === 'PATCH')).toHaveLength(1);
    await dialog
      .getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true })
      .check();
    await dialog.getByLabel('Nguồn hoặc căn cứ *').fill('Nguồn vừa đối chiếu lại');
    await expect(
      dialog.getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true }),
    ).not.toBeChecked();
    await dialog
      .getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true })
      .check();
    await expectNoSideScroll(page);
    if (code === 'CONSANGUINITY_PROHIBITED')
      await page.screenshot({ path: testInfo.outputPath('history-confirmation-1280.png') });
    await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Đã lưu quan hệ hôn phối.*phạm vi ba đời/)).toBeVisible();
    expect(traffic.writes.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
      historicalRecordReason: 'Đã đối chiếu bản gốc, sự kiện đã xảy ra.',
      expectedVersion: 0,
    });
    expect(errors).toEqual([]);
  });

test('a member sees no historical attestation control in a relationship proposal', async ({
  page,
}) => {
  await open(page, 'member');
  await page
    .getByRole('button', { name: 'Đề xuất sửa quan hệ hôn phối 1 của Lê Đình Hòa' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Đề xuất sửa quan hệ hôn phối' });
  await expect(dialog.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true })).toHaveCount(0);
});
