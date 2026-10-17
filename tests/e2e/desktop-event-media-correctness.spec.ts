import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.skip(({ isMobile }) => isMobile, 'Desktop event-specific gallery and local material safety.');

const meeting = {
  id: 'meeting-own-cover',
  title: 'Cuộc họp chuẩn bị tư liệu gia phả',
  category: 'Cuộc họp',
  date: '2026-11-21',
  endDate: '2026-11-21',
  startTime: '09:00',
  endTime: '11:00',
  location: 'Nhà sinh hoạt gia đình',
  address: 'Địa điểm mẫu',
  description: 'Trao đổi về tư liệu của cuộc họp này.',
  attendeeCount: 0,
  image: '/assets/stitch-logo.png',
  agenda: [],
  organizer: 'Ban liên lạc',
  visibility: 'members',
  publication: 'published',
  invitedMemberIds: [],
  materials: [],
};

test('custom meeting shows its own cover without unrelated ritual photos or labels', async ({
  page,
}) => {
  await signInAccount(page);
  await page.evaluate((record) => {
    localStorage.setItem('vietlineage.demo.v1.events.records', JSON.stringify([record]));
  }, meeting);
  await page.goto(`/events/${meeting.id}`);
  const materials = page.locator('.event-materials-section');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(meeting.title);
  await materials.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: test.info().outputPath('meeting-gallery-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await expect(materials.locator('.event-material-photo img')).toHaveCount(1);
  await expect(materials.locator('.event-material-photo img')).toHaveAttribute(
    'src',
    meeting.image,
  );
  await expect(materials).not.toContainText('Nghi thức dâng lễ');
  await expect(materials).not.toContainText('Không gian thờ tự');
  await expect(materials).not.toContainText('Trang phục tế lễ truyền thống');
  await expect(materials.locator('img[src*="ceremony-"]')).toHaveCount(0);
  const openPhoto = materials.getByRole('button', {
    name: `Xem ảnh Ảnh bìa ${meeting.title}`,
    exact: true,
  });
  await openPhoto.click();
  const viewer = page.getByRole('dialog', { name: `Ảnh bìa ${meeting.title}`, exact: true });
  await expect(viewer.locator('img')).toHaveAttribute('src', meeting.image);
  await page.keyboard.press('Escape');
  await expect(viewer).not.toBeVisible();
  await expect(openPhoto).toBeFocused();
});

test('record-specific photo titles and captions survive event edit and reload', async ({
  page,
}) => {
  const photos = [
    {
      src: '/assets/stitch-logo.png',
      title: 'Sơ đồ bàn họp',
      caption: 'Tư liệu cuộc họp tháng 11',
    },
    {
      src: '/assets/ceremony-01.jpg',
      title: 'Tư liệu cần thảo luận',
      caption: 'Do gia đình cung cấp',
    },
  ];
  await signInAccount(page);
  await page.evaluate(
    (record) => {
      localStorage.setItem('vietlineage.demo.v1.events.records', JSON.stringify([record]));
    },
    { ...meeting, photos },
  );
  await page.goto(`/events/${meeting.id}`);
  const materials = page.locator('.event-materials-section');
  await expect(materials.locator('.event-material-photo img')).toHaveCount(2);
  await expect(
    materials.getByRole('heading', { name: photos[0]!.title, exact: true }),
  ).toBeVisible();
  await expect(materials).toContainText(photos[0]!.caption);
  await page.getByRole('link', { name: 'Chỉnh sửa sự kiện', exact: true }).click();
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(`${meeting.title} đã cập nhật`);
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${meeting.id}$`));
  await page.reload();
  await expect(materials.locator('.event-material-photo img')).toHaveCount(2);
  await expect(materials).toContainText(photos[1]!.title);
  await expect(materials).toContainText(photos[1]!.caption);
  expect(
    await page.evaluate((id) => {
      const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? 'null');
      return state.records.find((record: { id: string }) => record.id === id)?.photos;
    }, meeting.id),
  ).toEqual(photos);
});

test('ceremony fixture retains three declared photos and a meeting upload remains local', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026');
  const materials = page.locator('.event-materials-section');
  await expect(materials.locator('.event-material-photo img')).toHaveCount(3);
  await expect(
    materials.getByRole('heading', { name: 'Nghi thức dâng lễ', exact: true }),
  ).toBeVisible();
  await page.goto('/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Cuộc họp có tài liệu riêng');
  await page
    .getByRole('combobox', { name: 'Loại sự kiện *', exact: true })
    .selectOption('Cuộc họp');
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà sinh hoạt gia đình');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await page.reload();
  await expect(materials.locator('.event-materials-grid')).toHaveCount(0);
  await expect(materials.locator('.event-upload-list li')).toHaveCount(1);
  const attachment = materials.getByRole('button', {
    name: 'Xem ảnh stitch-logo.png',
    exact: true,
  });
  await expect(attachment).toBeVisible();
  await expect(materials).toContainText('Đã lưu trên thiết bị');
  await expect(materials.getByRole('link', { name: 'Tải xuống', exact: true })).toHaveAttribute(
    'href',
    /^blob:/,
  );
  await attachment.click();
  await expect(
    page.getByRole('dialog', { name: 'stitch-logo.png', exact: true }).locator('img'),
  ).toHaveAttribute('src', /^blob:/);
});

test('uninvited member cannot see or restore a private event gallery and its materials', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.evaluate(
    (record) => {
      localStorage.setItem('vietlineage.demo.v1.events.records', JSON.stringify([record]));
    },
    {
      ...meeting,
      id: 'private-meeting-gallery',
      visibility: 'private',
      invitedMemberIds: ['ha'],
      photos: [{ src: '/assets/stitch-logo.png', title: 'Ảnh riêng của cuộc họp' }],
      materials: [
        {
          id: 'private-meeting-material',
          name: 'tài-liệu-riêng.png',
          type: 'image/png',
          size: 1024,
        },
      ],
    },
  );
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (key === 'event-materials:private-meeting-material') {
        document.documentElement.dataset.privateMaterialRead = 'attempted';
      }
      return original.call(this, key);
    };
  });
  await page.goto('/events/private-meeting-gallery');
  await expect(
    page.getByRole('heading', { name: 'Không tìm thấy sự kiện', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.event-materials-section')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Xem ảnh Ảnh riêng của cuộc họp', exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.dataset.privateMaterialRead),
  ).toBeUndefined();
});
