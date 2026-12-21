import { CARD_HEIGHT, CARD_WIDTH, PADDING, type FamilyLayout } from '../family-layout';
import { lifeYears } from '../lineage';
import { cardCaption, referenceWhere } from '../tree-text';
import { TREE_FONTS, treeBackgroundInk, type TreeAppearance } from '../tree-editor/tree-appearance';

export type ExportBounds = { x: number; y: number; width: number; height: number };
export type PrintDecoration = {
  leftVerse: string;
  rightVerse: string;
  hideDates: boolean;
  hidePortraits: boolean;
};
export type TreeSceneInput = {
  layout: FamilyLayout;
  appearance: TreeAppearance;
  title: string;
  scopeLabel: string;
  partial: boolean;
  generations?: ReadonlyMap<number, number> | null;
  bounds?: ExportBounds;
  exportedAt?: Date;
  imageDataUrl?: string;
  artImages?: { id: string; url: string; ratio: number }[];
  fontCss?: string;
  pageLabel?: string;
  print?: PrintDecoration;
};
export const EXPORT_PADDING = 32;
export const EXPORT_HEADER = 94;
export const EXPORT_FOOTER = 80;

export function escapeXml(value: string) {
  return value
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 || code === 9 || code === 10 || code === 13;
    })
    .join('')
    .replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
    );
}
export function exportBounds(
  layout: Pick<FamilyLayout, 'width' | 'height'>,
  requested?: ExportBounds,
): ExportBounds {
  if (
    !Number.isFinite(layout.width) ||
    !Number.isFinite(layout.height) ||
    layout.width <= 0 ||
    layout.height <= 0 ||
    layout.width > 2_000_000 ||
    layout.height > 2_000_000
  )
    throw new Error('Kích thước sơ đồ không hợp lệ để xuất.');
  if (!requested) return { x: 0, y: 0, width: layout.width, height: layout.height };
  if (
    Object.values(requested).some((n) => !Number.isFinite(n)) ||
    requested.width <= 0 ||
    requested.height <= 0
  )
    throw new Error('Phạm vi xuất không hợp lệ.');
  const x = Math.max(0, Math.min(layout.width - 1, requested.x));
  const y = Math.max(0, Math.min(layout.height - 1, requested.y));
  return {
    x,
    y,
    width: Math.min(layout.width - x, requested.width),
    height: Math.min(layout.height - y, requested.height),
  };
}

/** Conservative line breaking, keeping full words wherever possible and Unicode intact. */
export function wrapTreeText(
  text: string,
  maxWidth: number,
  fontSize: number,
  maxLines = 3,
): string[] {
  const capacity = Math.max(3, Math.floor(maxWidth / (fontSize * 0.57)));
  const words = text.normalize('NFC').trim().split(/\s+/u).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    for (const part of Array.from(word).length > capacity
      ? Array.from(word).reduce<string[]>((chunks, char, index) => {
          const chunk = Math.floor(index / capacity);
          chunks[chunk] = (chunks[chunk] ?? '') + char;
          return chunks;
        }, [])
      : [word]) {
      if (Array.from(`${line} ${part}`.trim()).length > capacity && line) {
        lines.push(line);
        line = part;
      } else line = `${line} ${part}`.trim();
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  return [
    ...lines.slice(0, maxLines - 1),
    `${Array.from(lines[maxLines - 1]!)
      .slice(0, Math.max(1, capacity - 1))
      .join('')}…`,
  ];
}
function textLines(
  lines: string[],
  x: number,
  y: number,
  size: number,
  weight = 400,
  fill = '#012d1d',
  anchor = 'start',
) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${lines.map((line, index) => `<tspan x="${x}" dy="${index ? size * 1.3 : 0}">${escapeXml(line)}</tspan>`).join('')}</text>`;
}
function initials(name: string) {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter((part) => /^\p{L}/u.test(part))
    .slice(-2)
    .map((part) => part[0]!.toLocaleUpperCase('vi'))
    .join('');
}
function safePath(path: string) {
  if (!/^[MmLlHhVvCcSsQqTtAaZz\d.,+\-\sEe]*$/.test(path))
    throw new Error('Đường nối không hợp lệ để xuất.');
  return escapeXml(path);
}
function connector(path: string, color: string, halo: string, width: number, dash?: string) {
  const shape = `d="${safePath(path)}"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  return `<path ${shape} fill="none" stroke="${halo}" stroke-width="${Math.round((width + 2.2) * 100) / 100}" stroke-linejoin="round"/><path ${shape} fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"/>`;
}

function printBorder(width: number, height: number) {
  const gold = '#a67736';
  const corner =
    '<path d="M 0 38 V 0 H 38 M 7 28 V 7 H 28 M 7 20 Q 20 20 20 7" fill="none" stroke-width="2"/><path d="M 28 8 L 32 12 L 28 16 L 24 12 Z" fill="#c19954"/>';
  return `<g stroke="${gold}"><rect x="11" y="11" width="${width - 22}" height="${height - 22}" fill="none" stroke-width="2"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" fill="none" opacity=".55"/><g transform="translate(18 18)">${corner}</g><g transform="translate(${width - 18} 18) scale(-1 1)">${corner}</g><g transform="translate(18 ${height - 18}) scale(1 -1)">${corner}</g><g transform="translate(${width - 18} ${height - 18}) scale(-1 -1)">${corner}</g></g>`;
}

function printHeading(title: string, subtitle: string, width: number, padding: number) {
  const center = width / 2;
  const half = Math.min(250, center - 52);
  const left = center - half;
  const right = center + half;
  const red = '#73332a';
  const gold = '#b28743';
  return `<path d="M ${left} 63 Q ${center} 24 ${right} 63 L ${right} 136 Q ${center} 97 ${left} 136 Z" fill="${red}" stroke="${gold}" stroke-width="3"/><path d="M ${left + 12} 70 Q ${center} 36 ${right - 12} 70 M ${left + 12} 123 Q ${center} 89 ${right - 12} 123" fill="none" stroke="#e6bf74"/><rect x="${left - 7}" y="62" width="13" height="76" rx="5" fill="${gold}"/><rect x="${right - 6}" y="62" width="13" height="76" rx="5" fill="${gold}"/>${textLines(wrapTreeText(title, half * 2 - 34, 21, 2), center, 78, 21, 700, '#fff1c9', 'middle')}${textLines(wrapTreeText(subtitle, width - padding * 2, 12, 1), center, 155, 12, 400, red, 'middle')}`;
}

function printVerses(print: PrintDecoration, width: number, height: number) {
  return [print.leftVerse, print.rightVerse]
    .map((verse, index) => {
      const lines = wrapTreeText(verse, 84, 16, 8);
      if (!lines.length) return '';
      const x = index ? width - 76 : 76;
      const y = Math.max(176, (height - (lines.length - 1) * 20.8) / 2);
      return `<rect x="${x - 48}" y="${y - 27}" width="96" height="${lines.length * 20.8 + 19}" rx="8" fill="#fff4d9" stroke="#b28743"/>${textLines(lines, x, y, 16, 700, '#73332a', 'middle')}`;
    })
    .join('');
}

/** One immutable scene, from exactly the geometry/data that the reader is allowed to see. */
export function buildTreeScene(input: TreeSceneInput) {
  const { layout, appearance, print } = input;
  const bounds = exportBounds(layout, input.bounds);
  const cardWidth = layout.cardWidth ?? CARD_WIDTH;
  const cardHeight = layout.cardHeight ?? CARD_HEIGHT;
  const scale = appearance.fontSize / 14;
  if (print && !layout.customized && !input.bounds) {
    const right = Math.max(0, ...[...layout.people, ...layout.references].map(({ x }) => x));
    bounds.width = Math.min(bounds.width, right + cardWidth + PADDING * scale);
  }
  const padding = print ? 132 : EXPORT_PADDING;
  const header = print ? 176 : EXPORT_PADDING + EXPORT_HEADER;
  const footerInset = print ? 44 : 0;
  const width = Math.ceil(bounds.width + padding * 2);
  const height = Math.max(
    print ? 470 : 0,
    Math.ceil(bounds.height + header + EXPORT_PADDING + EXPORT_FOOTER + footerInset),
  );
  const footerEdge = height - footerInset;
  const family = TREE_FONTS[appearance.font].family;
  const ink = treeBackgroundInk(appearance.backgroundColor);
  const stamp = (input.exportedAt ?? new Date()).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const visible = (x: number, y: number) =>
    x + cardWidth >= bounds.x &&
    x <= bounds.x + bounds.width &&
    y + cardHeight >= bounds.y &&
    y <= bounds.y + bounds.height;
  const people = layout.people.filter((person) => visible(person.x, person.y));
  const references = layout.references.filter((person) => visible(person.x, person.y));
  const ids = new Set([...people.map((p) => p.node.id), ...references.map((p) => p.node.id)]);
  const personCard = (
    node: FamilyLayout['people'][number]['node'],
    x: number,
    y: number,
    reference?: FamilyLayout['references'][number],
  ) => {
    const padding = 12 * scale;
    const avatar = 30 * scale;
    const textX = x + padding + (print?.hidePortraits ? 0 : avatar + 9 * scale);
    const name = wrapTreeText(
      node.fullName,
      cardWidth - (textX - x) - padding,
      appearance.fontSize,
      3,
    );
    const years = reference
      ? wrapTreeText(referenceWhere(reference), cardWidth - padding * 2, 11 * scale, 2)
      : print?.hideDates
        ? []
        : [lifeYears(node)];
    const portrait = print?.hidePortraits
      ? ''
      : `<circle cx="${x + padding + avatar / 2}" cy="${y + 25 * scale}" r="${avatar / 2}" fill="#e5ebde"/>${textLines([initials(node.fullName)], x + padding + 4 * scale, y + 30 * scale, 11 * scale, 700)}`;
    const nameY = y + 22 * scale;
    return `<g><title>${escapeXml(node.fullName)}</title><rect x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="${10 * scale}" fill="${reference ? '#f6f4eb' : '#fffdf8'}" stroke="${reference ? '#b49d68' : '#8a9e89'}" stroke-width="1.4"${reference ? ' stroke-dasharray="5 4"' : ''}/><rect x="${x + 9 * scale}" y="${y}" width="${cardWidth - 18 * scale}" height="${3 * scale}" fill="${node.gender === 'FEMALE' ? '#b58b68' : '#315b46'}"/>${portrait}${textLines(name, textX, nameY, appearance.fontSize, 700)}${years.length ? textLines(years, x + padding, y + cardHeight - 30 * scale, 10.5 * scale, 400, '#576953') : ''}${!reference ? textLines([cardCaption(node, input.generations?.get(node.id))], x + padding, y + cardHeight - 12 * scale, 10 * scale, 400, '#63705e') : ''}</g>`;
  };
  const connectors =
    layout.families
      .map(
        (line) =>
          `<g>${connector(line.trunk, ink.lineage, ink.halo, 1.6)}${line.drops.map((drop) => connector(drop.path, ink.lineage, ink.halo, 1.6, drop.adoptive ? '6 4' : undefined)).join('')}</g>`,
      )
      .join('') +
    layout.partners
      .map((link) =>
        connector(
          link.path,
          link.ended ? ink.ended : ink.marriage,
          link.ended ? ink.endedHalo : ink.marriageHalo,
          1.8,
          link.ended ? '6 4' : undefined,
        ),
      )
      .join('') +
    layout.coParents
      .map((link) => connector(link.path, ink.coparent, ink.coparentHalo, 1.6, '2 4'))
      .join('');
  const hearts = layout.partners
    .filter((link) => link.heart)
    .map(
      (link) =>
        `<g transform="translate(${link.heart!.x},${link.heart!.y})"><circle r="11" fill="${appearance.backgroundColor}"/><path d="M 0 4 C -14 -3 -6 -12 0 -5 C 6 -12 14 -3 0 4 Z" fill="none" stroke="${link.ended ? ink.ended : ink.marriage}" stroke-width="1.5"/>${link.ended ? `<path d="M -5 -7 L 5 5" stroke="${ink.ended}"/>` : ''}</g>`,
    )
    .join('');
  const rings = layout.coParents
    .map(
      (link) =>
        `<circle cx="${link.ring.x}" cy="${link.ring.y}" r="6" fill="${appearance.backgroundColor}" stroke="${ink.coparent}" stroke-width="1.4"/>`,
    )
    .join('');
  const image =
    input.imageDataUrl &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.imageDataUrl)
      ? `<image x="0" y="0" width="${width}" height="${height}" href="${input.imageDataUrl}" preserveAspectRatio="xMidYMid slice" opacity="${appearance.imageOpacity}"/>`
      : '';
  const titleLines = wrapTreeText(input.title, width - EXPORT_PADDING * 2, 22, 2);
  const warning = input.partial
    ? 'Dữ liệu chưa đầy đủ · chỉ xuất phần đang được phép xem'
    : 'Theo dữ liệu gia phả đang được phép xem';
  const subtitle = [input.scopeLabel, input.pageLabel].filter(Boolean).join(' · ');
  const background = `<rect width="${width}" height="${height}" fill="${appearance.backgroundColor}"/>`;
  const dots =
    appearance.pattern === 'dots' && !image
      ? `<rect width="${width}" height="${height}" fill="url(#tree-dots)"/>`
      : '';
  // Paper headings/legend stay on an opaque chosen color even if the drawing uses a photo.
  const bands = image
    ? `<rect width="${width}" height="${EXPORT_PADDING + EXPORT_HEADER}" fill="${appearance.backgroundColor}"/><rect x="0" y="${height - EXPORT_FOOTER - EXPORT_PADDING}" width="${width}" height="${EXPORT_FOOTER + EXPORT_PADDING}" fill="${appearance.backgroundColor}"/>`
    : '';
  const heading = print
    ? printHeading(input.title, subtitle, width, padding - 48)
    : textLines(titleLines, padding, padding + 22, 22, 700, ink.text) +
      textLines(
        wrapTreeText(subtitle, width - EXPORT_PADDING * 2, 12, 1),
        padding,
        padding + 75,
        12,
        400,
        ink.muted,
      );
  const footer =
    textLines(
      wrapTreeText(
        `VietLineage · ${stamp} · ${ids.size} hồ sơ trong phạm vi này`,
        width - EXPORT_PADDING * 2,
        11,
        1,
      ),
      EXPORT_PADDING,
      footerEdge - 73,
      11,
      700,
      ink.text,
    ) +
    textLines(
      wrapTreeText(
        'Liền: cha mẹ–con; đứt cùng màu: nuôi/pháp lý. Vàng: hôn phối; xám đứt: đã kết thúc. Chấm: đồng cha mẹ. Thẻ đứt: tham chiếu.',
        width - EXPORT_PADDING * 2,
        9,
        3,
      ),
      EXPORT_PADDING,
      footerEdge - 53,
      9,
      400,
      ink.muted,
    ) +
    textLines(
      wrapTreeText(warning, width - EXPORT_PADDING * 2, 10, 1),
      EXPORT_PADDING,
      footerEdge - 13,
      10,
      400,
      input.partial ? ink.warning : ink.muted,
    );
  const artwork = (appearance.decorations ?? [])
    .map((item) => {
      const asset = input.artImages?.find((image) => image.id === item.id);
      if (!asset) return '';
      const w = (bounds.width * item.size) / 100;
      const h = w * asset.ratio;
      return `<image href="${escapeXml(asset.url)}" x="${padding + ((bounds.width - w) * item.x) / 100}" y="${header + ((bounds.height - h) * item.y) / 100}" width="${w}" height="${h}" clip-path="url(#tree-crop)"/>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(input.title)}</title><style>${input.fontCss ?? ''}</style><defs><pattern id="tree-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.7" fill="#879881" opacity="0.32"/></pattern><clipPath id="tree-crop"><rect x="${padding}" y="${header}" width="${bounds.width}" height="${bounds.height}"/></clipPath></defs>${background}${image}${dots}${artwork}${bands}${print ? printBorder(width, height) : ''}<g font-family="${escapeXml(family)}">${heading}${print ? printVerses(print, width, height) : ''}<g clip-path="url(#tree-crop)"><g transform="translate(${padding - bounds.x},${header - bounds.y})">${connectors}${hearts}${rings}${people.map((p) => personCard(p.node, p.x, p.y)).join('')}${references.map((p) => personCard(p.node, p.x, p.y, p)).join('')}</g></g>${footer}</g></svg>`;
  return { svg, width, height, bounds, peopleCount: ids.size };
}

export function pngDimensions(width: number, height: number, requestedScale: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    throw new Error('Kích thước ảnh không hợp lệ.');
  if (!Number.isFinite(requestedScale) || requestedScale <= 0 || requestedScale > 3)
    throw new Error('Độ phân giải xuất không hợp lệ.');
  const outputWidth = Math.ceil(width * requestedScale),
    outputHeight = Math.ceil(height * requestedScale);
  if (outputWidth > 16_384 || outputHeight > 16_384 || outputWidth * outputHeight > 32_000_000)
    throw new Error(
      'Sơ đồ quá lớn cho một ảnh. Hãy giảm độ phân giải, chọn nhánh nhỏ hơn hoặc xuất PDF nhiều trang.',
    );
  return { width: outputWidth, height: outputHeight };
}

export type PosterPage = { bounds: ExportBounds; column: number; row: number };
/** Overlap by a whole card, so a card cut at one tile appears intact on the adjacent tile. */
export function posterPages(
  bounds: ExportBounds,
  paper: 'a4' | 'a3',
  cardWidth = CARD_WIDTH,
  cardHeight = CARD_HEIGHT,
): PosterPage[] {
  const tileWidth = paper === 'a3' ? 1450 : 990,
    tileHeight = paper === 'a3' ? 820 : 490;
  const overlapX = Math.min(tileWidth / 2, cardWidth + 16),
    overlapY = Math.min(tileHeight / 2, cardHeight + 16);
  const columns = Math.max(
    1,
    Math.ceil(Math.max(0, bounds.width - overlapX) / (tileWidth - overlapX)),
  );
  const rows = Math.max(
    1,
    Math.ceil(Math.max(0, bounds.height - overlapY) / (tileHeight - overlapY)),
  );
  if (columns * rows > 48) throw new Error('Bản in vượt 48 trang. Chọn nhánh nhỏ hơn hoặc khổ A3.');
  return Array.from({ length: rows * columns }, (_, index) => {
    const column = index % columns,
      row = Math.floor(index / columns);
    const x = bounds.x + column * (tileWidth - overlapX),
      y = bounds.y + row * (tileHeight - overlapY);
    return {
      column: column + 1,
      row: row + 1,
      bounds: {
        x,
        y,
        width: Math.min(tileWidth, bounds.x + bounds.width - x),
        height: Math.min(tileHeight, bounds.y + bounds.height - y),
      },
    };
  });
}
