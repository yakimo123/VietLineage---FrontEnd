import type { CSSProperties } from 'react';
import { z } from 'zod';
import { readPresentation, usePresentation, writePresentation } from './presentation-store';

export const treeAppearanceSchema = z.object({
  backgroundColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  pattern: z.enum(['dots', 'plain']),
  font: z.enum(['be-vietnam', 'noto-serif']),
  fontSize: z.union([z.literal(14), z.literal(16), z.literal(18)]),
  imageUrl: z.string().startsWith('blob:').optional(),
  imageOpacity: z.number().min(0.05).max(0.5),
});
export type TreeAppearance = z.infer<typeof treeAppearanceSchema>;
export const DEFAULT_TREE_APPEARANCE: TreeAppearance = Object.freeze({
  backgroundColor: '#f5f0e6',
  pattern: 'dots',
  font: 'be-vietnam',
  fontSize: 14,
  imageOpacity: 0.15,
});
export const TREE_FONTS = {
  'be-vietnam': {
    family: 'Be Vietnam Pro',
    label: 'Be Vietnam Pro',
    regular: '/assets/be-vietnam-pro-400.ttf',
    bold: '/assets/be-vietnam-pro-700.ttf',
  },
  'noto-serif': {
    family: 'Noto Serif',
    label: 'Noto Serif · cổ điển',
    regular: '/assets/tree-fonts/noto-serif-400.ttf',
    bold: '/assets/tree-fonts/noto-serif-700.ttf',
  },
} as const;

export function treeFontFamily(value: TreeAppearance) {
  return `'${TREE_FONTS[value.font].family}', ${value.font === 'noto-serif' ? 'serif' : 'sans-serif'}`;
}
export function treeBackgroundInk(color: string) {
  const pick = (candidates: string[], minimum: number) =>
    candidates.find((candidate) => treeColorContrast(candidate, color) >= minimum)!;
  const opposite = (ink: string) =>
    treeColorContrast(ink, '#ffffff') >= treeColorContrast(ink, '#000000') ? '#ffffff' : '#000000';
  const lineage = pick(['#567360', '#315b46', '#b8d8be', '#e5f4dc', '#000000', '#ffffff'], 3);
  const marriage = pick(
    ['#9a6a2f', '#8b6229', '#f0cc7a', '#ffe7a8', '#3b2400', '#000000', '#ffffff'],
    3,
  );
  const coparent = pick(['#8f8673', '#d5cbb8', '#514a3e', '#000000', '#ffffff'], 3);
  const ended = pick(['#a59f90', '#726c5c', '#d5cbb8', '#000000', '#ffffff'], 3);
  return {
    text: pick(['#012d1d', '#fff9eb', '#000000', '#ffffff'], 4.5),
    muted: pick(['#576953', '#e2e9db', '#000000', '#ffffff'], 4.5),
    warning: pick(['#835a20', '#f5d38d', '#2f1c00', '#000000', '#ffffff'], 4.5),
    lineage,
    selected: pick(['#012d1d', '#d5edcf', '#000000', '#ffffff'], 3),
    marriage,
    coparent,
    ended,
    halo: opposite(lineage),
    marriageHalo: opposite(marriage),
    coparentHalo: opposite(coparent),
    endedHalo: opposite(ended),
  };
}
/** WCAG relative luminance, including sRGB gamma correction. */
export function treeColorContrast(first: string, second: string) {
  const luminance = (color: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Màu cây không hợp lệ.');
    return [1, 3, 5].reduce((sum, start, index) => {
      const value = parseInt(color.slice(start, start + 2), 16) / 255;
      const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      return sum + linear * [0.2126, 0.7152, 0.0722][index]!;
    }, 0);
  };
  const a = luminance(first),
    b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export function treeAppearanceStyle(value: TreeAppearance): CSSProperties {
  const ink = treeBackgroundInk(value.backgroundColor);
  const [r, g, b] = [1, 3, 5].map((start) =>
    parseInt(value.backgroundColor.slice(start, start + 2), 16),
  );
  return {
    ...{
      '--tree-lineage-ink': ink.lineage,
      '--tree-lineage-selected-ink': ink.selected,
      '--tree-marriage-ink': ink.marriage,
      '--tree-coparent-ink': ink.coparent,
      '--tree-ended-ink': ink.ended,
      '--tree-connector-halo': ink.halo,
      '--tree-marriage-halo': ink.marriageHalo,
      '--tree-coparent-halo': ink.coparentHalo,
      '--tree-ended-halo': ink.endedHalo,
      '--tree-bg-color': value.backgroundColor,
    },
    fontFamily: treeFontFamily(value),
    fontSize: value.fontSize,
    backgroundColor: value.backgroundColor,
    backgroundImage: value.imageUrl
      ? `linear-gradient(rgba(${r},${g},${b},${1 - value.imageOpacity}),rgba(${r},${g},${b},${1 - value.imageOpacity})),url("${value.imageUrl}")`
      : value.pattern === 'dots'
        ? 'radial-gradient(#72877638 0.8px, transparent 0.8px)'
        : 'none',
    backgroundSize: value.imageUrl ? 'cover' : '20px 20px',
    backgroundPosition: 'center',
  };
}

/** Kept in memory for this account session and tree, across screens; never stored or uploaded. */
export function useTreeAppearance(scopeKey: string) {
  const key = `appearance:${scopeKey}`;
  const appearance = usePresentation<TreeAppearance>(key, DEFAULT_TREE_APPEARANCE);
  const save = (next: TreeAppearance) => {
    const previous = readPresentation<TreeAppearance>(key)?.imageUrl;
    if (previous && previous !== next.imageUrl) URL.revokeObjectURL(previous);
    writePresentation(key, next, (value) => {
      if (value.imageUrl) URL.revokeObjectURL(value.imageUrl);
    });
  };
  return {
    appearance,
    applyAppearance: (next: TreeAppearance) => save(treeAppearanceSchema.parse(next)),
    resetAppearance: () => save({ ...DEFAULT_TREE_APPEARANCE }),
  };
}

/** Sniff bytes as well as MIME: user-provided SVG/HTML is never a background. */
export async function backgroundImageUrl(file: File): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size < 1 ||
    file.size > 8 * 1024 * 1024
  )
    throw new Error('Chọn ảnh PNG, JPEG hoặc WebP không quá 8 MB.');
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp =
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!(
    (file.type === 'image/png' && png) ||
    (file.type === 'image/jpeg' && jpeg) ||
    (file.type === 'image/webp' && webp)
  ))
    throw new Error('Nội dung tệp không đúng định dạng ảnh đã chọn.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth > 8192 ||
      image.naturalHeight > 8192 ||
      image.naturalWidth * image.naturalHeight > 24_000_000
    )
      throw new Error(
        'Ảnh quá lớn. Hãy chọn ảnh dưới 24 triệu điểm ảnh và mỗi chiều không quá 8.192 px.',
      );
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error instanceof Error ? error : new Error('Không đọc được ảnh. Hãy chọn ảnh khác.');
  }
}
