import { expect, test } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixture');
test.use({ viewport: { width: 1280, height: 720 } });

for (const role of ['owner', 'member'] as const) {
  test(`${role} reads the cross-tree link from a later page with the correct write controls`, async ({
    page,
  }) => {
    const rec = recording(role);
    const trees = (
      rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
        data: { content: Record<string, unknown>[] };
      }
    ).data.content;
    const otherTree = { ...trees[0], id: 4, name: 'Cây bên ngoại' };
    const current = (
      recording('owner').reads['/family-members/9']!.body as { data: Record<string, unknown> }
    ).data;
    const other = { ...current, id: 80, familyTreeId: 4, fullName: 'Lê Thị Xuân' };
    let link = {
      id: 71,
      familyTreeId: 3,
      version: 0,
      fromMemberId: 9,
      toMemberId: 80,
      relationshipType: 'SPOUSE',
      status: 'ACCEPTED',
      partnershipState: 'ACTIVE',
      visibility: 'MEMBERS_ONLY',
      sourceNote: 'Tư liệu gia đình',
      warnings: [],
    };
    // The clan list also holds each tree's own ties: this wife is on the drawn tree, not a link.
    const onThisTree = { ...link, id: 14, toMemberId: 12 };
    let changedElsewhere = role === 'owner';
    const traffic = await serve(page, rec, {
      'GET /family-trees?clanId=3&page=0&size=50': answer(200, paged([...trees, otherTree], 50)),
      'GET /family-members/80': answer(200, other),
      'GET /clans/3/relationships': (route, { query }) => {
        const first = query.get('page') === '0';
        return route.fulfill({
          json: envelope(200, {
            ...paged(first ? [onThisTree] : [link], 100),
            pageNumber: first ? 0 : 1,
            totalPages: 2,
            last: !first,
          }),
        });
      },
      'PATCH /clans/3/relationships/71': (route, call) => {
        const { expectedVersion, ...change } = call.body as { expectedVersion: number };
        expect(expectedVersion).toBe(link.version);
        if (changedElsewhere) {
          changedElsewhere = false;
          link = { ...link, version: link.version + 1 };
          return route.fulfill({ status: 409, json: envelope(409, null, 'VERSION_CONFLICT') });
        }
        link = { ...link, ...change, version: link.version + 1 };
        return route.fulfill({ json: envelope(200, link) });
      },
    });
    await signIn(page, rec);
    await go(page, '/members/9');
    const section = page.getByRole('region', { name: 'Liên kết với cây khác' });
    await expect(section.getByRole('link', { name: other.fullName })).toHaveAttribute(
      'href',
      '/members/80',
    );
    await expect(section).toContainText('Cây bên ngoại');
    await expect(section.getByRole('listitem')).toHaveCount(1);
    expect(traffic.calls.some((call) => call.path === '/family-members/12')).toBe(false);
    if (role === 'owner') {
      const marriageState = section.getByLabel('Tình trạng hôn nhân');
      await marriageState.selectOption('DIVORCED');
      await expect(section.getByRole('alert')).toBeVisible();
      await expect(marriageState).toBeEnabled();
      await expect(marriageState).toHaveValue('ACTIVE');
      await marriageState.selectOption('DIVORCED');
      await expect(section).toContainText('Đã ly hôn');
      await section.getByRole('button', { name: 'Gỡ liên kết', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Gỡ liên kết giữa hai cây?' })
        .getByRole('button', { name: 'Gỡ liên kết', exact: true })
        .click();
      await expect(section.getByRole('link', { name: other.fullName })).toHaveCount(0);
      expect(traffic.writes.map((call) => call.body)).toEqual([
        { expectedVersion: 0, partnershipState: 'DIVORCED' },
        { expectedVersion: 1, partnershipState: 'DIVORCED' },
        { expectedVersion: 2, status: 'REJECTED' },
      ]);
    } else {
      await expect(section.getByLabel('Tình trạng hôn nhân')).toHaveCount(0);
      await expect(section.getByRole('button', { name: 'Gỡ liên kết' })).toHaveCount(0);
      expect(traffic.writes).toHaveLength(0);
    }
  });
}

test('the cross-tree form reports prohibited marriage and retains the draft', async ({ page }) => {
  const rec = recording('owner');
  const trees = (
    rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
      data: { content: Record<string, unknown>[] };
    }
  ).data.content;
  const otherTree = { ...trees[0], id: 4, name: 'Cây bên ngoại' };
  const other = { id: 80, fullName: 'Lê Thị Xuân', gender: 'FEMALE', archived: false };
  await serve(page, rec, {
    'GET /family-trees?clanId=3&page=0&size=50': answer(200, paged([...trees, otherTree], 50)),
    'GET /clans/3/family-members': answer(
      200,
      paged([{ member: other, treeId: 4, treeName: otherTree.name }]),
    ),
    'GET /clans/3/relationships': answer(200, paged([], 100)),
    'POST /clans/3/relationships': (route) =>
      route.fulfill({ status: 409, json: { status: 409, errorCode: 'CONSANGUINITY_PROHIBITED' } }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('button', { name: 'Nối quan hệ giữa hai cây' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nối quan hệ giữa hai cây' });
  await dialog.getByLabel('Cây của điểm nối ở cây kia').selectOption('4');
  await dialog
    .getByRole('combobox', { name: 'Điểm nối ở cây kia', exact: true })
    .selectOption('80');
  const note = dialog.getByLabel('Căn cứ xác nhận quan hệ');
  await note.fill('Đã đối chiếu gia phả.');
  await dialog.getByRole('button', { name: 'Lưu quan hệ', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('hai người thuộc trường hợp bị cấm');
  await expect(note).toHaveValue('Đã đối chiếu gia phả.');
});
