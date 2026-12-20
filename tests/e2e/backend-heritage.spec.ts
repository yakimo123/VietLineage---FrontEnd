import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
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
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode library contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

// The dev server allows the loopback storage of the local stack (vite.config.ts).
const storage = 'http://127.0.0.1:19000';
const picture = readFileSync(new URL('../../public/assets/ceremony-01.jpg', import.meta.url));
const stamp = '2026-10-29T08:15:00';

type Asset = Record<string, unknown> & { id: number; albumId: number; uploaderId: number };
type Album = {
  id: number;
  clanId: number;
  branchId?: number | null;
  treeId?: number | null;
  name: string;
  description: string | null;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
};
function asset(id: number, uploaderId: number, caption: string | null, albumId = 71): Asset {
  return {
    id,
    albumId,
    albumName: 'Giỗ tổ năm 2026',
    uploaderId,
    uploaderName: uploaderId === 1 ? 'Lê Đình Quang' : 'Lê Thị Ngọc',
    fileUrl: `${storage}/vietlineage-media/media/${uploaderId}/2026-10/${id}.jpg`,
    viewUrl: `${storage}/vietlineage-media/media/${uploaderId}/2026-10/${id}.jpg?X-Amz-Signature=fixture`,
    thumbnailUrl: null,
    mediaType: 'IMAGE',
    mimeType: 'image/jpeg',
    fileSize: 204800,
    caption,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/** A small in-memory library answering like BE 9faa078 for clan 3. */
function library(seed: { albums?: boolean } = {}) {
  const state = {
    albums: (seed.albums === false
      ? []
      : [
          {
            id: 71,
            clanId: 3,
            name: 'Giỗ tổ năm 2026',
            description: 'Rằm tháng Giêng tại nhà thờ họ.',
            coverUrl: null,
            createdAt: stamp,
            updatedAt: stamp,
          },
        ]) as Album[],
    assets:
      seed.albums === false ? [] : [asset(81, 1, 'Dâng hương ban thờ tổ'), asset(82, 2, null)],
    linked: new Set<number>([81]),
    storagePuts: [] as { url: string; headers: Record<string, string> }[],
    storageGets: [] as string[],
  };
  const albumOf = (id: number) => state.albums.find((item) => item.id === id);
  const counted = (album: (typeof state.albums)[number]) => ({
    ...album,
    assetCount: state.assets.filter((item) => item.albumId === album.id).length,
  });
  const branch = {
    id: 14,
    treeId: 3,
    version: 0,
    name: 'Chi cả',
    rootMemberId: 9,
    parentBranchId: null,
    status: 'ACTIVE',
    headUserId: null,
    leadershipVersion: 0,
  };
  const handlers: Record<string, Handler> = {
    'GET /family-trees/3/branches': answer(200, paged([branch], 100)),
    'GET /family-trees/3/branches/14': answer(200, branch),
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /clans/3/media-albums': (route, call) => {
      const word = call.query.get('keyword')?.toLowerCase() ?? '';
      const found = state.albums.filter(
        (item) =>
          item.name.toLowerCase().includes(word) &&
          (!call.query.has('branchId') || item.branchId === Number(call.query.get('branchId'))) &&
          (call.query.get('unassigned') !== 'true' || item.branchId == null),
      );
      return route.fulfill({ status: 200, json: envelope(200, paged(found.map(counted), 12)) });
    },
    'POST /clans/3/media-albums': (route, call) => {
      const body = call.body as { name: string; description: string | null; coverUrl: null };
      if (state.albums.some((item) => item.name === body.name))
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'DUPLICATE_ALBUM_NAME'),
        });
      const created = { id: 72, clanId: 3, treeId: 3, ...body, createdAt: stamp, updatedAt: stamp };
      state.albums.unshift(created);
      return route.fulfill({ status: 201, json: envelope(201, counted(created)) });
    },
    'POST /storage/presigned-upload-url': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          uploadUrl: `${storage}/vietlineage-media/media/1/2026-11/new.jpg?X-Amz-Signature=fixture`,
          publicUrl: `${storage}/vietlineage-media/media/1/2026-11/new.jpg`,
          objectKey: 'media/1/2026-11/new.jpg',
          httpMethod: 'PUT',
          expiresAt: '2099-01-01T00:00:00Z',
          requiredHeaders: { 'Content-Type': 'image/jpeg' },
        }),
      }),
    'POST /clans/3/media-assets': (route, call) => {
      const body = call.body as Asset;
      const created = { ...asset(90, 1, null, body.albumId), ...body, id: 90, uploaderId: 1 };
      state.assets.unshift(created);
      return route.fulfill({ status: 201, json: envelope(201, created) });
    },
    'GET /clans/3/members/9/media': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged(
            state.assets.filter((item) => state.linked.has(item.id)),
            12,
          ),
        ),
      }),
  };
  for (const id of [71, 72]) {
    handlers[`PUT /clans/3/media-albums/${id}/branch`] = (route, call) => {
      Object.assign(albumOf(id)!, call.body, {
        treeId: (call.body as { branchId: number | null }).branchId ? 3 : null,
      });
      return route.fulfill({ status: 200, json: envelope(200, counted(albumOf(id)!)) });
    };
    handlers[`GET /clans/3/media-albums/${id}`] = (route) => {
      const album = albumOf(id);
      if (!album)
        return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
      const files = state.assets.filter((item) => item.albumId === id);
      return route.fulfill({
        status: 200,
        json: envelope(200, { ...counted(album), assets: paged(files, 24) }),
      });
    };
    handlers[`PUT /clans/3/media-albums/${id}`] = (route, call) => {
      Object.assign(albumOf(id)!, call.body as object);
      return route.fulfill({ status: 200, json: envelope(200, counted(albumOf(id)!)) });
    };
  }
  for (const id of [81, 82, 90]) {
    handlers[`GET /clans/3/media-assets/${id}`] = (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          state.assets.find((item) => item.id === id),
        ),
      });
    handlers[`PATCH /clans/3/media-assets/${id}`] = (route, call) => {
      const file = state.assets.find((item) => item.id === id)!;
      Object.assign(file, call.body as object);
      return route.fulfill({ status: 200, json: envelope(200, file) });
    };
    handlers[`DELETE /clans/3/media-assets/${id}`] = (route) => {
      if (state.linked.has(id))
        return route.fulfill({ status: 409, json: envelope(409, null, 'MEDIA_ASSET_IN_USE') });
      state.assets = state.assets.filter((item) => item.id !== id);
      return route.fulfill({ status: 204 });
    };
    handlers[`POST /clans/3/media-assets/${id}/members/9`] = (route) => {
      state.linked.add(id);
      return route.fulfill({ status: 204 });
    };
    handlers[`DELETE /clans/3/media-assets/${id}/members/9`] = (route) => {
      state.linked.delete(id);
      return route.fulfill({ status: 204 });
    };
  }
  return { state, handlers };
}

async function open(page: Page, role: 'owner' | 'member', seed?: { albums?: boolean }) {
  const rec = recording(role);
  const errors = watchConsole(page);
  const { state, handlers } = library(seed);
  await page.route(`${storage}/**`, async (route) => {
    const request = route.request();
    if (request.method() === 'PUT') {
      state.storagePuts.push({ url: request.url(), headers: request.headers() });
      return route.fulfill({ status: 200, body: '' });
    }
    state.storageGets.push(request.url());
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body: picture });
  });
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  return { state, traffic, errors };
}

test('an expired session is renewed over an open dialog, which keeps its text', async ({
  page,
}) => {
  await open(page, 'owner', { albums: false });
  let saves = 0;
  const refuse = (route: Route) => route.fulfill({ status: 401, json: envelope(401, null) });
  await page.route('**/api/v1/auth/refresh', refuse);
  await page.route('**/api/v1/clans/3/media-albums', (route) =>
    route.request().method() === 'POST' && ++saves === 1 ? refuse(route) : route.fallback(),
  );
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await page.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo album' }).first().click();
  const album = page.getByRole('dialog', { name: 'Tạo album' });
  await album.getByLabel('Tên album').fill('Ảnh nhà thờ họ');
  await album.getByRole('button', { name: 'Tạo album' }).click();

  const prompt = page.getByRole('dialog', { name: 'Phiên đăng nhập đã hết hạn' });
  const password = prompt.getByLabel('Mật khẩu', { exact: true });
  await expect(password).toBeFocused();
  // Chrome closes a modal on the second Escape without asking: the prompt must come back.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(password).toBeFocused();
  let wrong = true;
  await page.route('**/api/v1/auth/login', (route) =>
    wrong
      ? route.fulfill({ status: 401, json: envelope(401, null, 'UNAUTHORIZED') })
      : route.fallback(),
  );
  const renew = prompt.getByRole('button', { name: 'Đăng nhập lại', exact: true });
  await page.keyboard.type('wrong-password');
  await renew.click();
  await expect(prompt.getByRole('alert')).toContainText('Mật khẩu chưa đúng');
  wrong = false;
  await password.fill('test-password');
  await renew.click();
  await expect(prompt).toHaveCount(0);

  await expect(album).toBeFocused();
  await expect(album.getByLabel('Tên album')).toHaveValue('Ảnh nhà thờ họ');
  expect(saves).toBe(1);
  await album.getByRole('button', { name: 'Tạo album' }).click();
  await expect(page).toHaveURL(/\/heritage\/albums\/72$/);
  expect(saves).toBe(2);
});

test('the owner creates an album and adds a picture through signed storage only', async ({
  page,
}, testInfo) => {
  const { state, traffic, errors } = await open(page, 'owner', { albums: false });
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await page.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thư viện di sản', exact: true })).toBeVisible();
  await expect(page.getByText('Thư viện chưa có album nào')).toBeVisible();
  await page.getByRole('button', { name: 'Tạo album' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Tạo album' });
  await dialog.getByRole('button', { name: 'Tạo album' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Nhập tên album.');
  await dialog.getByLabel('Tên album').fill('  Ảnh nhà thờ họ ');
  await dialog.getByLabel('Mô tả (không bắt buộc)').fill('Trùng tu và khánh thành.');
  await dialog.getByRole('button', { name: 'Tạo album' }).click();
  await expect(page).toHaveURL(/\/heritage\/albums\/72$/);
  await expect(page.getByRole('heading', { name: 'Ảnh nhà thờ họ', exact: true })).toBeVisible();
  expect(traffic.writes[0]!.body).toEqual({
    name: 'Ảnh nhà thờ họ',
    description: 'Trùng tu và khánh thành.',
    coverUrl: null,
  });

  await page.getByRole('button', { name: 'Tải ảnh lên' }).first().click();
  const upload = page.getByRole('dialog', { name: 'Tải ảnh lên' });
  await upload.locator('input[type=file]').setInputFiles([
    { name: 'Ông bà nội.jpg', mimeType: 'image/jpeg', buffer: picture },
    { name: 'trang-web.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<html>Ảnh giả</html>') },
    { name: 'anh-rong.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) },
    { name: 'gia-pha.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
  ]);
  await expect(upload.getByRole('list', { name: 'Ảnh đã chọn' })).toContainText(
    'Chọn ảnh JPG, PNG hoặc WebP.',
  );
  await expect(upload.getByRole('list', { name: 'Ảnh đã chọn' })).toContainText('Tệp ảnh rỗng');
  await expect(upload.getByRole('list', { name: 'Ảnh đã chọn' })).toContainText(
    'Tệp không phải ảnh hợp lệ',
  );
  await upload.getByLabel('Chú thích chung (không bắt buộc)').fill('Ông bà nội ngày cưới');
  await upload.getByRole('button', { name: 'Tải ảnh lên', exact: true }).click();
  await expect(upload.getByRole('list', { name: 'Ảnh đã chọn' })).toContainText(
    'Đã thêm vào album',
  );
  await upload.getByRole('button', { name: 'Đóng' }).last().click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thêm 1 ảnh vào album.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Tư liệu trong album Ảnh nhà thờ họ' }),
  ).toContainText('Ông bà nội ngày cưới');
  await page.screenshot({ path: testInfo.outputPath('album-after-upload.png') });

  const ticket = traffic.writes.find((call) => call.path === '/storage/presigned-upload-url')!;
  // The original file name may hold personal details; only a neutral label is sent.
  expect(ticket.body).toEqual({
    targetType: 'MEDIA_ASSET',
    fileName: 'anh.jpg',
    contentType: 'image/jpeg',
    fileSize: picture.length,
  });
  expect(state.storagePuts).toHaveLength(1);
  expect(state.storagePuts[0]!.headers.authorization).toBeUndefined();
  expect(state.storagePuts[0]!.headers.cookie).toBeUndefined();
  const created = traffic.writes.find((call) => call.path === '/clans/3/media-assets')!;
  expect(created.body).toEqual({
    albumId: 72,
    fileUrl: `${storage}/vietlineage-media/media/1/2026-11/new.jpg`,
    mediaType: 'IMAGE',
    mimeType: 'image/jpeg',
    fileSize: picture.length,
    caption: 'Ông bà nội ngày cưới',
  });
  // The PDF was refused in the browser: one ticket, one stored file, one record.
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/media-albums',
    'POST /storage/presigned-upload-url',
    'POST /clans/3/media-assets',
  ]);
  expect(traffic.unauthorized).toEqual([]);
  await expectPlainWords(page, 'album');
  expect(errors).toEqual([]);
});

test('the owner edits a picture, sets the cover, links a person and reads refusals plainly', async ({
  page,
}, testInfo) => {
  const { state, traffic, errors } = await open(page, 'owner');
  await go(page, '/heritage/albums/71');
  await expect(page.getByRole('heading', { name: 'Giỗ tổ năm 2026', exact: true })).toBeVisible();
  await expect(page.getByText('2 tư liệu được xem · Tạo ngày 29/10/2026')).toBeVisible();
  await page.getByRole('button', { name: 'Xem Dâng hương ban thờ tổ' }).click();
  const viewer = page.getByRole('dialog', { name: 'Dâng hương ban thờ tổ' });
  await expect(viewer.locator('.api-heritage-stage img')).toBeVisible();
  await expect
    .poll(() => state.storageGets.some((url) => url.includes('/81.jpg?X-Amz-Signature=fixture')))
    .toBe(true);

  await viewer.getByLabel('Chú thích').fill('Dâng hương ban thờ tổ, chi Hai');
  await viewer.getByRole('button', { name: 'Lưu chú thích' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu chú thích.' })).toBeVisible();
  const caption = traffic.writes.find((call) => call.method === 'PATCH')!;
  expect([caption.path, caption.body]).toEqual([
    '/clans/3/media-assets/81',
    { caption: 'Dâng hương ban thờ tổ, chi Hai' },
  ]);

  const shown = page.getByRole('dialog', { name: 'Dâng hương ban thờ tổ, chi Hai' });
  await shown.getByRole('button', { name: 'Đặt làm ảnh bìa album' }).click();
  await expect(shown.getByRole('button', { name: 'Đang là ảnh bìa album' })).toBeDisabled();
  const cover = traffic.writes.find((call) => call.method === 'PUT')!;
  // PUT replaces all three fields: name and description are sent back unchanged.
  expect([cover.path, cover.body]).toEqual([
    '/clans/3/media-albums/71',
    {
      name: 'Giỗ tổ năm 2026',
      description: 'Rằm tháng Giêng tại nhà thờ họ.',
      coverUrl: state.albums[0]!.coverUrl,
    },
  ]);
  expect(state.albums[0]!.coverUrl).toContain('/81.jpg');

  await shown.getByRole('button', { name: 'Tư liệu sau' }).click();
  const second = page.getByRole('dialog', { name: 'Ảnh trong album' });
  const picker = second.getByRole('combobox', { name: 'Gắn vào hồ sơ thành viên' });
  await picker.fill('Lê Đình Hòa');
  await page
    .getByRole('option', { name: /Lê Đình Hòa/ })
    .first()
    .click();
  await second.getByRole('button', { name: 'Gắn vào hồ sơ' }).click();
  await expect(second.getByRole('status')).toContainText('Đã gắn vào hồ sơ Lê Đình Hòa.');
  await expect(second.getByRole('link', { name: 'Xem hồ sơ' })).toHaveAttribute(
    'href',
    '/members/9?tab=photos',
  );
  expect(traffic.writes.at(-1)!.path).toBe('/clans/3/media-assets/82/members/9');

  // A linked picture cannot be deleted: the reason is shown, not "data changed".
  await second.getByRole('button', { name: 'Xóa tư liệu' }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa tư liệu này?' });
  await confirm.getByRole('button', { name: 'Xóa tư liệu' }).click();
  await expect(confirm.getByRole('alert')).toContainText('Chưa thực hiện được');
  await expect(confirm.getByRole('alert')).toContainText('Hãy gỡ ra trước rồi thử lại.');
  await expect(confirm).not.toContainText('Dữ liệu vừa thay đổi');
  await page.screenshot({ path: testInfo.outputPath('delete-refused.png') });
  await expectPlainWords(page, 'delete refused');
  await confirm.getByRole('button', { name: 'Giữ lại' }).click();
  await expect(confirm).toBeHidden();
  expect(traffic.unauthorized).toEqual([]);
  expect(errors).toEqual([]);
});

test('a member reads and adds pictures but cannot manage the album or others’ files', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'member');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await page.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tạo album' })).toHaveCount(0);
  await page.getByRole('link', { name: /Giỗ tổ năm 2026/ }).click();
  await expect(page.getByRole('heading', { name: 'Giỗ tổ năm 2026', exact: true })).toBeVisible();
  await expect(page.locator('main .page-heading').getByRole('button')).toHaveText(['Tải ảnh lên']);
  // Picture 81 was uploaded by the owner: a member only looks at it.
  await page.getByRole('button', { name: 'Xem Dâng hương ban thờ tổ' }).click();
  const viewer = page.getByRole('dialog', { name: 'Dâng hương ban thờ tổ' });
  await expect(viewer).toContainText('Chỉ người tải lên hoặc chủ dòng họ sửa');
  await expect(viewer.getByRole('button', { name: 'Xóa tư liệu' })).toHaveCount(0);
  await expect(viewer.getByRole('combobox', { name: 'Gắn vào hồ sơ thành viên' })).toHaveCount(0);
  // Picture 82 is the member's own: they may caption or remove it.
  await viewer.getByRole('button', { name: 'Tư liệu sau' }).click();
  const own = page.getByRole('dialog', { name: 'Ảnh trong album' });
  await expect(own.getByRole('button', { name: 'Xóa tư liệu' })).toBeVisible();
  await expect(own.getByRole('button', { name: 'Đặt làm ảnh bìa album' })).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a profile lists the linked files and the owner can unlink one', async ({ page }) => {
  const { traffic, errors } = await open(page, 'owner');
  await go(page, '/members/9?tab=photos');
  const section = page.locator('.api-heritage-member');
  await expect(
    section.getByRole('heading', { name: 'Tư liệu trong Thư viện di sản' }),
  ).toBeVisible();
  await expect(section).toContainText('Dâng hương ban thờ tổ');
  await expect(section.getByRole('link', { name: 'Album “Giỗ tổ năm 2026”' })).toHaveAttribute(
    'href',
    '/heritage/albums/71',
  );
  await section.getByRole('button', { name: 'Gỡ khỏi hồ sơ' }).click();
  const confirm = page.getByRole('dialog', { name: 'Gỡ tư liệu khỏi hồ sơ?' });
  await confirm.getByRole('button', { name: 'Gỡ khỏi hồ sơ' }).click();
  await expect(section.getByRole('status')).toContainText('Tư liệu vẫn nằm trong album.');
  await expect(section).toContainText('Chưa có ảnh hay tư liệu nào gắn với hồ sơ');
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'DELETE /clans/3/media-assets/81/members/9',
  ]);
  expect(errors).toEqual([]);
});

test('missing albums, searches without results and the 1280 px layout read plainly', async ({
  page,
}) => {
  const { errors } = await open(page, 'owner');
  await go(page, '/heritage');
  await page.getByRole('searchbox', { name: 'Tìm album theo tên' }).fill('không có');
  await expect(page).toHaveURL(/q=kh%C3%B4ng\+c%C3%B3|q=kh%C3%B4ng%20c%C3%B3/);
  await expect(page.getByRole('heading', { name: 'Không có album nào khớp' })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa tìm kiếm' }).click();
  await expect(page.getByRole('link', { name: /Giỗ tổ năm 2026/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await go(page, '/heritage/albums/999');
  await expect(page.getByRole('heading', { name: 'Không tìm thấy album' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Thư viện di sản' }).last()).toHaveAttribute(
    'href',
    '/heritage',
  );
  await expectPlainWords(page, 'missing album');
  expect(errors).toEqual([]);
});

test('owner creates, filters, changes and clears album branch at desktop size', async ({
  page,
}) => {
  const { traffic } = await open(page, 'owner');
  await go(page, '/heritage');
  await page.getByRole('button', { name: 'Tạo album', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên album', { exact: true }).fill('Tư liệu chi cả');
  await dialog.getByRole('combobox', { name: 'Cây gia phả', exact: true }).selectOption('3');
  await dialog.getByRole('combobox', { name: 'Chi của album', exact: true }).selectOption('14');
  await dialog.getByRole('button', { name: 'Tạo album', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tư liệu chi cả', exact: true })).toBeVisible();
  await expect(page.getByText('Chi cả', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đổi chi', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Chi của album', exact: true }).selectOption('');
  await dialog.getByRole('button', { name: 'Lưu chi', exact: true }).click();
  await expect(page.getByText('Đã lưu chi của album.', { exact: true })).toBeVisible();
  await expect(page.getByText('Chưa phân chi', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Thư viện di sản', exact: true }).last().click();
  await page.getByText('Phân loại theo chi', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Cây gia phả', exact: true }).selectOption('3');
  await page.getByRole('combobox', { name: 'Lọc album theo chi', exact: true }).selectOption('14');
  await expect(page.getByText('Chưa có album trong nhóm này', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Lọc album theo chi', exact: true }).selectOption('');
  await expect(page.getByRole('link', { name: /Tư liệu chi cả/ })).toBeVisible();
  expect(
    traffic.writes.find((call) => call.method === 'POST' && call.path.endsWith('/media-albums'))
      ?.body,
  ).toMatchObject({ branchId: 14 });
  expect(traffic.writes.find((call) => call.path.endsWith('/branch'))?.body).toEqual({
    branchId: null,
  });
  expect(traffic.misses).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/album-branch-1280.png' });
});

test('member sees no branch management and denied media never opens a stale image', async ({
  page,
}) => {
  await open(page, 'member');
  await go(page, '/heritage/albums/71');
  await expect(page.getByRole('button', { name: 'Đổi chi', exact: true })).toHaveCount(0);
  await page.route('**/api/v1/clans/3/media-assets/81', (route) =>
    route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
  );
  await page.getByRole('button', { name: /Dâng hương ban thờ tổ/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Tư liệu trong album', exact: true }),
  ).toBeVisible();
  await expect(dialog.locator('img,video,audio')).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Mở tệp' })).toHaveCount(0);
});

test('branch picker loads further pages without using the tree canvas and keeps an unsaved album on refusal', async ({
  page,
}) => {
  const { traffic } = await open(page, 'owner');
  const reads: number[] = [];
  await page.route('**/api/v1/family-trees/3/branches?*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('status')).toBe('ACTIVE');
    const pageNumber = Number(query.get('page'));
    reads.push(pageNumber);
    const branch = {
      id: pageNumber ? 15 : 14,
      treeId: 3,
      name: pageNumber ? 'Chi thứ hai' : 'Chi cả',
      version: 0,
      status: 'ACTIVE',
      rootMemberId: 9,
      parentBranchId: null,
      headUserId: null,
      leadershipVersion: 0,
    };
    return route.fulfill({
      status: 200,
      json: envelope(200, {
        ...paged([branch], 100),
        pageNumber,
        totalPages: 2,
        totalElements: 101,
        last: pageNumber === 1,
      }),
    });
  });
  await page.route('**/api/v1/clans/3/media-albums', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
      : route.fallback(),
  );
  await go(page, '/heritage');
  const initialCalls = traffic.calls.length;
  await page.getByRole('button', { name: 'Tạo album', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên album', { exact: true }).fill('Bản nháp còn giữ');
  await dialog.getByRole('combobox', { name: 'Cây gia phả', exact: true }).selectOption('3');
  await dialog.getByRole('button', { name: 'Tải thêm chi', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Chi của album', exact: true }).selectOption('15');
  await dialog.getByRole('button', { name: 'Tạo album', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Tên album', { exact: true })).toHaveValue('Bản nháp còn giữ');
  await expect(dialog.getByRole('combobox', { name: 'Chi của album', exact: true })).toHaveValue(
    '15',
  );
  expect(reads).toEqual([0, 1]);
  expect(traffic.calls.slice(initialCalls).some((call) => call.path.endsWith('/graph'))).toBe(
    false,
  );
});
