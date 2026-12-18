import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  answer,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
test.use({ viewport: { width: 1280, height: 720 } });

const owner = recording('owner');
const path = '/clans/3/events/1';
const recorded = (owner.reads[path]!.body as { data: Record<string, unknown> }).data;
const eventName = 'Giỗ cụ Lê Đình Thuận';
const templates = ['Truyền thống Việt Nam', 'Trang trọng', 'Tối giản hiện đại'] as const;

async function openEvent(
  page: Page,
  role: 'owner' | 'member' = 'owner',
  overrides: Record<string, unknown> = {},
  memberOverrides: Record<string, unknown> = {},
) {
  const rec = recording(role);
  const memberPath = '/family-members/' + recorded.relatedMemberId;
  const traffic = await serve(page, rec, {
    [`GET ${path}`]: answer(200, { ...recorded, ...overrides }),
    [`GET ${path}/media`]: answer(200, paged([], 12)),
    [`GET ${path}/notification-rules`]: answer(200, []),
    ...(rec.reads[memberPath]
      ? {
          [`GET ${memberPath}`]: answer(200, {
            ...(rec.reads[memberPath].body as { data: Record<string, unknown> }).data,
            ...memberOverrides,
          }),
        }
      : {}),
  });
  await signIn(page, rec);
  await go(page, '/events/1');
  await expect(page.getByRole('heading', { name: eventName, exact: true })).toBeVisible();
  return traffic;
}

async function openInvitation(page: Page) {
  const traffic = await openEvent(page);
  await page.getByRole('button', { name: 'Tạo thư mời', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo thư mời sự kiện' });
  const canvas = dialog.getByRole('img', { name: 'Bản xem trước thư mời' });
  await expect(canvas).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG' })).toBeEnabled();
  return { dialog, canvas, traffic };
}

function imageOf(canvas: Locator) {
  return canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
}

test('shows three distinct live previews and downloads a PNG with the edited Vietnamese title', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      source: CanvasImageSource,
      ...coordinates: number[]
    ) {
      if (this.canvas.getAttribute('aria-label') === 'Bản xem trước thư mời') {
        const canvas = this.canvas;
        if (source instanceof HTMLCanvasElement) {
          const [x, y, width, height] = coordinates;
          canvas.dataset.projectLogo = JSON.stringify({ x, y, width, height });
        }
        if (source instanceof HTMLImageElement) {
          const file = new URL(source.src).pathname.split('/').at(-1);
          if (file === 'luong-long.webp' && coordinates.length === 8) {
            const [sx, sy, sw, sh, dx, dy, dw, dh] = coordinates as [
              number,
              number,
              number,
              number,
              number,
              number,
              number,
              number,
            ];
            const matrix = this.getTransform();
            const box = {
              sx,
              sy,
              sw,
              sh,
              x: matrix.e + dx * matrix.a,
              y: matrix.f + dy * matrix.d,
              width: dw * matrix.a,
              height: dh * matrix.d,
            };
            const pieces = JSON.parse(canvas.dataset.themePieces ?? '[]') as (typeof box)[];
            canvas.dataset.themePieces = JSON.stringify([...pieces, box]);
          }
        }
      }
      Reflect.apply(original, this, [source, ...coordinates]);
    };
  });
  const { dialog, canvas, traffic } = await openInvitation(page);
  await expect(dialog.getByRole('textbox')).toHaveCount(7);
  await expect(dialog.getByRole('radio', { name: templates[0] })).toBeChecked();
  await expect(dialog.getByRole('textbox', { name: 'Tên dòng họ' })).toBeInViewport({ ratio: 1 });
  await expect(canvas).toBeInViewport({ ratio: 1 });
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Thư mời sự kiện');

  const previews = new Set<string>();
  for (const [index, name] of templates.entries()) {
    if (index > 0) {
      await canvas.evaluate((node) => {
        delete node.dataset.projectLogo;
        delete node.dataset.themePieces;
      });
    }
    await dialog.getByRole('radio', { name }).check();
    await expect.poll(async () => previews.has(await imageOf(canvas))).toBe(false);
    const preview = await imageOf(canvas);
    previews.add(preview);
    await expect(canvas).toHaveAttribute('data-project-logo');
    if (index === 0) {
      type Bounds = { x: number; y: number; width: number; height: number };
      const pieces = JSON.parse((await canvas.getAttribute('data-theme-pieces'))!) as (Bounds & {
        sx: number;
      })[];
      const logo = JSON.parse((await canvas.getAttribute('data-project-logo'))!) as Bounds;
      expect(pieces).toHaveLength(4);
      const [left, right, sun, clouds] = pieces as [
        (typeof pieces)[number],
        (typeof pieces)[number],
        Bounds,
        Bounds,
      ];
      expect(left.sx).toBe(0);
      expect(right.sx).toBeGreaterThan(320);
      expect({ y: left.y, width: left.width, height: left.height }).toEqual({
        y: right.y,
        width: right.width,
        height: right.height,
      });
      expect(left.x).toBeCloseTo(1080 - right.x - right.width);
      expect(left.x + left.width).toBeLessThan(logo.x);
      expect(right.x).toBeGreaterThan(logo.x + logo.width);
      for (const piece of [sun, clouds, logo]) expect(piece.x + piece.width / 2).toBeCloseTo(540);
      expect(clouds.y).toBeGreaterThan(sun.y);
      expect(clouds.y + clouds.height).toBeLessThan(logo.y);
    } else {
      await expect(canvas).not.toHaveAttribute('data-theme-pieces');
    }
    await expect(canvas).toHaveJSProperty('width', 1080);
    const frame = (await canvas.boundingBox())!;
    const intrinsicHeight = await canvas.evaluate((node: HTMLCanvasElement) => node.height);
    expect(frame.width / frame.height).toBeCloseTo(1080 / intrinsicHeight, 2);
    expect(frame.height).toBeGreaterThan(350);
    const download = dialog.getByRole('button', { name: 'Tải ảnh PNG' });
    await expect(download).toBeInViewport({ ratio: 1 });
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    expect(file.suggestedFilename()).toBe('thu-moi-gio-cu-le-dinh-thuan.png');
    const filePath = testInfo.outputPath(`mau-thu-moi-${index + 1}.png`);
    await file.saveAs(filePath);
    const bytes = await readFile(filePath);
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.readUInt32BE(16)).toBe(1080);
    expect(bytes.readUInt32BE(20)).toBe(intrinsicHeight);
    expect(bytes.equals(Buffer.from(preview.split(',')[1]!, 'base64'))).toBe(true);
  }

  const previous = await imageOf(canvas);
  await dialog
    .getByRole('textbox', { name: 'Lời mời', exact: true })
    .fill('Kính mời cô bác và con cháu cùng về dâng hương.');
  await expect.poll(() => imageOf(canvas)).not.toBe(previous);
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill('Đón xuân & họp mặt');
  const download = dialog.getByRole('button', { name: 'Tải ảnh PNG' });
  const [renamed] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(renamed.suggestedFilename()).toBe('thu-moi-don-xuan-hop-mat.png');
  await expect(dialog.getByText('Đã tạo ảnh PNG.')).toBeVisible();
  expect(traffic.writes).toEqual([]);
});

test('keeps long content in the illustration and fits form, preview and actions on desktop and phone', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (
      this: CanvasRenderingContext2D,
      text,
      x,
      y,
      maxWidth,
    ) {
      const canvas = this.canvas;
      if (canvas.getAttribute('aria-label') === 'Bản xem trước thư mời') {
        const m = this.measureText(text);
        const outside =
          x - m.actualBoundingBoxLeft < 102 ||
          x + m.actualBoundingBoxRight > canvas.width - 102 ||
          y - m.actualBoundingBoxAscent < 100 ||
          y + m.actualBoundingBoxDescent > canvas.height - 100;
        if (outside) canvas.dataset.clippedText = text;
        const font = this.font.split(',')[0]!;
        if (!document.fonts.check(font, text)) canvas.dataset.unloadedFont = font;
      }
      original.call(this, text, x, y, maxWidth);
    };
  });
  const { dialog, canvas } = await openInvitation(page);
  await dialog.screenshot({ path: testInfo.outputPath('thu-moi-1280.png') });
  const title = 'Đại lễ tưởng niệm cụ tổ và gặp mặt con cháu các chi '.repeat(4).slice(0, 180);
  const address = 'Số 12, đường Nguyễn Đình Chiểu, phường Phú Nhuận, thành phố Hồ Chí Minh. '
    .repeat(4)
    .slice(0, 240);
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill(title);
  await dialog.getByRole('textbox', { name: 'Địa điểm' }).fill(address);
  await expect(dialog.getByText('180/180')).toBeVisible();
  await expect(dialog.getByText('240/240')).toBeVisible();
  for (const name of templates) {
    await dialog.getByRole('radio', { name }).check();
    await expect(canvas).not.toHaveAttribute('data-clipped-text');
    await expect(canvas).not.toHaveAttribute('data-unloaded-font');
  }
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((face) => face.family === 'Be Vietnam Pro' && face.status === 'loaded')
          .map((face) => face.weight),
      ),
    )
    .toEqual(expect.arrayContaining(['400', '600', '700']));
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Tải ảnh PNG' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^thu-moi-[a-z0-9-]{1,60}\.png$/);
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill('   ');
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Sao chép lời mời' })).toBeDisabled();
  await expect(dialog.getByText('Điền đủ nội dung để xuất thư mời.')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill(title);

  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('radio', { name: templates[0] }).check();
  await expect(canvas).toBeInViewport({ ratio: 1 });
  expect(
    await dialog
      .locator('.api-panel-dialog-body')
      .evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG' })).toBeInViewport({ ratio: 1 });
  await expectNoSideScroll(page);
  await dialog.screenshot({ path: testInfo.outputPath('thu-moi-390.png') });
});

test('copies the real text and offers selected text if clipboard permissions are denied', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { dialog, traffic } = await openInvitation(page);
  const copy = dialog.getByRole('button', { name: 'Sao chép lời mời' });
  await copy.click();
  await expect(dialog.getByRole('status')).toHaveText('Đã sao chép.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(eventName);

  await page.evaluate(() => {
    navigator.clipboard.writeText = () =>
      Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
  });
  await copy.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Trình duyệt không cho sao chép tự động. Hãy chọn nội dung và sao chép tay.',
  );
  const manual = dialog.getByRole('textbox', { name: 'Nội dung để sao chép thủ công' });
  await expect(manual).toBeFocused();
  expect(
    await manual.evaluate((node: HTMLTextAreaElement) =>
      node.value.slice(node.selectionStart, node.selectionEnd),
    ),
  ).toContain(eventName);
  await expect(copy).toBeInViewport({ ratio: 1 });
  expect(traffic.writes).toEqual([]);
});

test('shares only invitation text when supported and handles cancellation', async ({ page }) => {
  await page.addInitScript(() => {
    let shared = false;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (payload: ShareData) => {
        if (shared) return Promise.reject(new DOMException('Cancelled', 'AbortError'));
        shared = true;
        document.body.dataset.invitationShare = JSON.stringify(payload);
        return Promise.resolve();
      },
    });
  });
  const { dialog, traffic } = await openInvitation(page);
  const share = dialog.getByRole('button', { name: 'Chia sẻ', exact: true });
  await share.click();
  await expect(dialog.getByRole('status')).toHaveText('Đã mở thao tác chia sẻ trên thiết bị.');
  const payload = await page.locator('body').getAttribute('data-invitation-share');
  expect(JSON.parse(payload!)).toEqual({
    title: eventName,
    text: expect.stringContaining(eventName),
  });
  await share.click();
  await expect(dialog.getByRole('status')).toBeEmpty();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
});

test('hides share on unsupported browsers and lets an owner retry the preview after a font error', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    const original = FontFaceSet.prototype.load;
    FontFaceSet.prototype.load = function (this: FontFaceSet, font, text) {
      if (!document.body.dataset.allowInvitationFonts && font.includes('48px "Be Vietnam Pro"')) {
        return Promise.reject(new Error('Font unavailable'));
      }
      return original.call(this, font, text);
    };
  });
  await openEvent(page);
  await page.getByRole('button', { name: 'Tạo thư mời', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo thư mời sự kiện' });
  await expect(dialog.getByRole('alert')).toHaveText('Chưa tải được phông chữ của thư mời.');
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Chia sẻ', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Sao chép lời mời' })).toBeEnabled();
  await page.evaluate(() => {
    document.body.dataset.allowInvitationFonts = 'true';
  });
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(dialog.getByRole('img', { name: 'Bản xem trước thư mời' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tải ảnh PNG' })).toBeEnabled();
});

test('retries a missing ornament before allowing a PNG download', async ({ page }) => {
  const asset = '**/assets/website-themes/co-trang/luong-long.webp';
  await page.route(asset, (route) => route.abort());
  await openEvent(page);
  await page.getByRole('button', { name: 'Tạo thư mời', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo thư mời sự kiện' });
  await expect(dialog.getByRole('alert')).toHaveText('Chưa tải được logo hoặc họa tiết thư mời.');
  const download = dialog.getByRole('button', { name: 'Tải ảnh PNG' });
  await expect(download).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Sao chép lời mời' })).toBeEnabled();
  await page.unroute(asset);
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(download).toBeEnabled();
  await expect(dialog.getByRole('img', { name: 'Bản xem trước thư mời' })).toBeVisible();
});

for (const status of ['DRAFT', 'CANCELLED'] as const) {
  test(`the invitation action stays hidden for an owner when the event is ${status}`, async ({
    page,
  }) => {
    await openEvent(page, 'owner', { status });
    await expect(page.getByRole('button', { name: 'Tạo thư mời', exact: true })).toHaveCount(0);
  });
}

test('ordinary members cannot access the invitation action on a published event', async ({
  page,
}) => {
  await openEvent(page, 'member');
  await expect(page.getByRole('button', { name: 'Tạo thư mời', exact: true })).toHaveCount(0);
});

test('an owner sees why the invitation is unavailable when linked data cannot be verified', async ({
  page,
}) => {
  await openEvent(page, 'owner', { locationId: 999_999 });
  const trigger = page.getByRole('button', { name: 'Tạo thư mời', exact: true });
  await expect(trigger).toBeDisabled();
  await expect(trigger).toHaveAccessibleDescription(
    'Chưa xác minh được thông tin sự kiện có thể chia sẻ.',
  );
  await expect(
    page.getByText('Chưa xác minh được thông tin sự kiện có thể chia sẻ.'),
  ).toBeVisible();
  // The reason sits under the row, so the header buttons stay on one line at 1280 × 720.
  const edit = page.getByRole('link', { name: 'Chỉnh sửa sự kiện' });
  const [editBox, triggerBox] = await Promise.all([edit.boundingBox(), trigger.boundingBox()]);
  expect(Math.abs(editBox!.y - triggerBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(editBox!.height - triggerBox!.height)).toBeLessThanOrEqual(1);
  await expect(page.getByRole('dialog', { name: 'Tạo thư mời sự kiện' })).toHaveCount(0);
});

for (const scenario of [
  { label: 'ordinary archive', importedToTreeId: null, visibility: 'MEMBERS_ONLY', allowed: false },
  {
    label: 'retained import history',
    importedToTreeId: 18,
    visibility: 'MEMBERS_ONLY',
    allowed: true,
  },
  {
    label: 'restricted import history',
    importedToTreeId: 18,
    visibility: 'RESTRICTED',
    allowed: false,
  },
]) {
  test(`an existing event invitation respects ${scenario.label}`, async ({ page }) => {
    await openEvent(
      page,
      'owner',
      {},
      {
        archived: true,
        importedToTreeId: scenario.importedToTreeId,
        visibility: scenario.visibility,
      },
    );
    const button = page.getByRole('button', { name: 'Tạo thư mời', exact: true });
    if (scenario.allowed) await expect(button).toBeEnabled();
    else await expect(button).toBeDisabled();
  });
}
