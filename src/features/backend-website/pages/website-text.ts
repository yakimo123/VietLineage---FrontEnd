import { foldVietnamese } from '@/features/backend-members/MemberPicker';

const reserved = new Set(['admin', 'api', 'access', 'content', 'me', 'posts']);

/** “Lễ giỗ Tổ năm 2026” → “le-gio-to-nam-2026” (lowercase ASCII words joined by “-”). */
export function slugify(text: string, max = 63) {
  return foldVietnamese(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** Why an address part cannot be used, in plain words; null when it is fine. */
export function slugProblem(slug: string, max = 63): string | null {
  if (slug.length < 3) return 'Địa chỉ cần ít nhất 3 ký tự.';
  if (slug.length > max) return `Địa chỉ tối đa ${max} ký tự.`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    return 'Chỉ dùng chữ thường không dấu, chữ số và dấu gạch ngang, ví dụ: dong-ho-le-dinh.';
  if (reserved.has(slug)) return 'Địa chỉ này đã được hệ thống dành riêng. Hãy chọn tên khác.';
  return null;
}

/** A post address from its title; a short suffix keeps two posts with the same title apart. */
export function postSlug(title: string, suffix?: string) {
  const base = slugify(title, suffix ? 90 : 100) || 'bai-viet';
  const padded = base.length < 3 ? `${base}-bai-viet` : base;
  return suffix ? `${padded}-${suffix}` : padded;
}

/** Plain text written with blank lines between paragraphs. */
export function paragraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function readingMinutes(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

/** The first sentences of a post when the author wrote no summary. */
export function summaryOf(excerpt: string | null | undefined, content?: string) {
  if (excerpt?.trim()) return excerpt.trim();
  if (!content) return '';
  const first = paragraphs(content)[0] ?? '';
  return first.length > 180 ? `${first.slice(0, 180).trimEnd()}…` : first;
}
