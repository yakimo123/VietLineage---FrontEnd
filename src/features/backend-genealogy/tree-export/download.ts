import { TREE_ART, TREE_FONTS } from '../tree-editor/tree-appearance';
import {
  buildTreeScene,
  exportBounds,
  pngDimensions,
  posterPages,
  type TreeSceneInput,
} from './scene';

export type TreeExportOptions = {
  format: 'png' | 'pdf';
  pngScale: 1 | 2;
  paper: 'a4' | 'a3';
  pagination: 'fit' | 'poster';
};
type FontBytes = { regular: string; bold: string };
const fontCache = new Map<string, FontBytes>();
const ensureActive = (signal: AbortSignal) => {
  if (signal.aborted) throw new DOMException('Đã dừng xuất sơ đồ.', 'AbortError');
};
const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
};

async function fontBytes(input: TreeSceneInput, signal: AbortSignal): Promise<FontBytes> {
  const id = input.appearance.font;
  const cached = fontCache.get(id);
  if (cached) return cached;
  const font = TREE_FONTS[id];
  const files = await Promise.all(
    [font.regular, font.bold].map(async (path) => {
      const response = await fetch(path, { signal, credentials: 'omit' });
      if (!response.ok)
        throw new Error('Chưa tải được phông chữ. Hãy thử lại khi kết nối ổn định.');
      const data = await response.arrayBuffer();
      if (data.byteLength < 1000 || data.byteLength > 3_000_000)
        throw new Error('Tệp phông chữ không hợp lệ.');
      // A SPA fallback can return index.html with 200 for a missing asset.
      if (new DataView(data).getUint32(0, false) !== 0x00010000)
        throw new Error('Chưa tải được đúng tệp phông chữ. Hãy thử lại sau.');
      return toBase64(new Uint8Array(data));
    }),
  );
  ensureActive(signal);
  const result = { regular: files[0]!, bold: files[1]! };
  fontCache.set(id, result);
  return result;
}

async function rasterDataUrl(url: string, signal: AbortSignal) {
  if (
    !url.startsWith('blob:') &&
    !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) &&
    !Object.values(TREE_ART).some((entry) => entry.url === url)
  )
    throw new Error('Nguồn ảnh nền không được hỗ trợ.');
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Không đọc được ảnh nền. Chọn lại ảnh hoặc bỏ ảnh nền.');
  const blob = await response.blob();
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type) || blob.size > 8 * 1024 * 1024)
    throw new Error('Ảnh nền không đúng định dạng hoặc quá lớn.');
  const data = toBase64(new Uint8Array(await blob.arrayBuffer()));
  ensureActive(signal);
  return `data:${blob.type};base64,${data}`;
}

export async function prepareTreeScene(input: TreeSceneInput, signal: AbortSignal) {
  ensureActive(signal);
  const fonts = await fontBytes(input, signal);
  const imageDataUrl = input.appearance.imageUrl
    ? await rasterDataUrl(input.appearance.imageUrl, signal)
    : undefined;
  ensureActive(signal);
  const family = TREE_FONTS[input.appearance.font].family;
  const fontCss = `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${fonts.regular}) format('truetype');font-weight:400}@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${fonts.bold}) format('truetype');font-weight:700}`;
  const artImages = await Promise.all(
    (input.appearance.decorations ?? []).map(async (item) => {
      const url = await rasterDataUrl(TREE_ART[item.art].url, signal);
      const image = new Image();
      image.src = url;
      await image.decode();
      ensureActive(signal);
      return { id: item.id, url, ratio: image.naturalHeight / image.naturalWidth };
    }),
  );
  return { ...input, imageDataUrl, fontCss, artImages };
}

async function scenePng(input: TreeSceneInput, scale: number, signal: AbortSignal) {
  const scene = buildTreeScene(input);
  const size = pngDimensions(scene.width, scene.height, scale);
  const url = URL.createObjectURL(new Blob([scene.svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    ensureActive(signal);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Trình duyệt chưa hỗ trợ xuất ảnh. Hãy thử trình duyệt khác.');
    context.drawImage(image, 0, 0, size.width, size.height);
    ensureActive(signal);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error('Không tạo được ảnh. Giảm độ phân giải rồi thử lại.')),
        'image/png',
      ),
    );
    canvas.width = 0;
    canvas.height = 0;
    ensureActive(signal);
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Returns a Blob only. The UI rechecks access immediately before initiating the download. */
export async function createTreeExport(
  input: TreeSceneInput,
  options: TreeExportOptions,
  signal: AbortSignal,
  onProgress: (text: string) => void = () => {},
) {
  ensureActive(signal);
  onProgress('Đang chuẩn bị phông chữ và ảnh nền…');
  const prepared = await prepareTreeScene(input, signal);
  if (options.format === 'png') {
    onProgress('Đang tạo ảnh sơ đồ…');
    return scenePng(prepared, options.pngScale, signal);
  }
  onProgress('Đang chuẩn bị bản PDF…');
  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  ensureActive(signal);
  const fonts = await fontBytes(input, signal);
  const font = TREE_FONTS[input.appearance.font];
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: options.paper,
    compress: true,
    putOnlyUsedFonts: true,
  });
  doc.addFileToVFS('TreeRegular.ttf', fonts.regular);
  doc.addFont('TreeRegular.ttf', font.family, 'normal');
  doc.addFileToVFS('TreeBold.ttf', fonts.bold);
  doc.addFont('TreeBold.ttf', font.family, 'bold');
  doc.setFont(font.family, 'normal');
  doc.setProperties({ title: input.title, subject: input.scopeLabel, creator: 'VietLineage' });
  const bounds = exportBounds(input.layout, input.bounds);
  const pages =
    options.pagination === 'poster'
      ? posterPages(bounds, options.paper, input.layout.cardWidth, input.layout.cardHeight)
      : [{ bounds, column: 1, row: 1 }];
  const maxWidth = Math.max(...pages.map((page) => page.bounds.width)) + 64;
  const maxHeight = Math.max(...pages.map((page) => page.bounds.height)) + 64 + 94 + 80;
  const margin = 22;
  const factor = Math.min(
    (doc.internal.pageSize.getWidth() - margin * 2) / maxWidth,
    (doc.internal.pageSize.getHeight() - margin * 2) / maxHeight,
  );
  for (let index = 0; index < pages.length; index++) {
    ensureActive(signal);
    if (index) doc.addPage(options.paper, 'landscape');
    onProgress(`Đang tạo PDF · trang ${index + 1}/${pages.length}…`);
    const page = pages[index]!;
    const scene = buildTreeScene({
      ...prepared,
      fontCss: '',
      bounds: page.bounds,
      pageLabel:
        pages.length > 1
          ? `Trang ${index + 1}/${pages.length} · cột ${page.column}, hàng ${page.row}`
          : undefined,
    });
    const parsed = new DOMParser().parseFromString(scene.svg, 'image/svg+xml');
    if (parsed.querySelector('parsererror'))
      throw new Error('Không tạo được bản vẽ PDF. Hãy thử lại.');
    const element = parsed.documentElement as unknown as SVGSVGElement;
    await doc.svg(element, {
      x: margin,
      y: margin,
      width: scene.width * factor,
      height: scene.height * factor,
    });
    ensureActive(signal);
    // Let cancellation and navigation run between pages of a large vector document.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }
  ensureActive(signal);
  return doc.output('blob');
}

export function saveTreeBlob(blob: Blob, format: 'png' | 'pdf') {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `VietLineage-gia-pha.${format}`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
