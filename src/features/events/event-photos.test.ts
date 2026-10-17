import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { events } from './data';
import { resolveEventPhotos } from './event-photos';
import { localEventRepository, readLocalEvents } from './api/mock-adapter';
import { storedEventSchema, type EventFormValues } from './schema';

describe('event-owned photos', () => {
  it('uses a generic cover for old records without assigning unrelated ritual photos', () => {
    expect(resolveEventPhotos({ title: 'Cuộc họp', image: '/assets/stitch-logo.png' })).toEqual([
      { src: '/assets/stitch-logo.png', title: 'Ảnh bìa Cuộc họp', caption: 'Ảnh bìa sự kiện' },
    ]);
    expect(resolveEventPhotos({ title: 'Không có ảnh' })).toEqual([]);
  });

  it('uses an explicit gallery without needing a cover or borrowing the cover', () => {
    const photos = [
      { src: '/meeting.png', title: 'Không gian cuộc họp', caption: 'Do gia đình cung cấp' },
    ];
    expect(resolveEventPhotos({ title: 'Cuộc họp', image: '/other.png', photos })).toEqual(photos);
    expect(resolveEventPhotos({ title: 'Cuộc họp', photos })).toEqual(photos);
    expect(resolveEventPhotos({ title: 'Đã bỏ gallery', image: '/other.png', photos: [] })).toEqual(
      [],
    );
  });

  it('only the ceremony fixture declares the three ritual images', () => {
    expect(resolveEventPhotos(events.find((event) => event.id === 'gio-to-2026')!)).toHaveLength(3);
    for (const event of events.filter((item) => item.id !== 'gio-to-2026')) {
      expect(resolveEventPhotos(event)).toEqual([]);
    }
  });

  it('keeps distinct image metadata and avoids duplicate tiles for the same source', () => {
    expect(
      resolveEventPhotos({
        title: 'Cuộc họp',
        photos: [
          { src: '/meeting.png', title: 'Bản gốc' },
          { src: '/meeting.png', title: 'Bản trùng' },
          { src: ' ', title: 'Ảnh trống' },
          { src: '/document.png', title: 'Sơ đồ' },
        ],
      }),
    ).toEqual([
      { src: '/meeting.png', title: 'Bản gốc' },
      { src: '/document.png', title: 'Sơ đồ' },
    ]);
  });

  it('the stored event schema preserves declared photo metadata and supports legacy records', () => {
    const ceremony = events.find((event) => event.id === 'gio-to-2026')!;
    expect(storedEventSchema.parse(ceremony).photos).toEqual(ceremony.photos);
    expect(storedEventSchema.safeParse(events[0]).success).toBe(true);
    expect(
      storedEventSchema.safeParse({ ...ceremony, photos: [{ src: '', title: 'Ảnh lỗi' }] }).success,
    ).toBe(false);
  });
});

describe('photo metadata in local event commits', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('event edits retain the existing gallery and local material metadata', async () => {
    const ceremony = events.find((event) => event.id === 'gio-to-2026')!;
    const material = { id: 'local-image', name: 'Ảnh bổ sung.png', type: 'image/png', size: 1200 };
    const input: EventFormValues = {
      title: 'Lễ giỗ Tổ đã cập nhật',
      category: ceremony.category,
      date: ceremony.date,
      endDate: ceremony.date,
      startTime: ceremony.startTime,
      endTime: ceremony.endTime,
      allDay: false,
      location: ceremony.location,
      address: ceremony.address,
      organizer: 'Ban liên lạc',
      description: ceremony.description,
      visibility: 'members',
      invitedMemberIds: [],
      agenda: ceremony.agenda,
      materials: [material],
    };
    await localEventRepository.save(input, 'published', ceremony.id);
    const stored = readLocalEvents().find((event) => event.id === ceremony.id)!;
    expect(stored.photos).toEqual(ceremony.photos);
    expect(stored.materials).toEqual([material]);
    expect(stored.image).toBe(ceremony.image);
    expect(resolveEventPhotos(stored)).toHaveLength(3);
  });
});
