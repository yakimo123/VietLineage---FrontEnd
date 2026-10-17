import type { EventPhoto, FamilyEvent } from './types';

/** Record photos are authoritative; old records may use their own cover as a fallback. */
export function resolveEventPhotos(
  event: Pick<FamilyEvent, 'title' | 'image' | 'photos'>,
): EventPhoto[] {
  const photos =
    event.photos ??
    (event.image
      ? [{ src: event.image, title: `Ảnh bìa ${event.title}`, caption: 'Ảnh bìa sự kiện' }]
      : []);
  const seen = new Set<string>();
  return photos.filter((photo) => {
    if (!photo.src.trim() || seen.has(photo.src)) return false;
    seen.add(photo.src);
    return true;
  });
}
