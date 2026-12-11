export type InvitationTemplate = 'traditional' | 'formal' | 'modern';

export type InvitationContent = {
  clan: string;
  event: string;
  recipient: string;
  time: string;
  location: string;
  organizer: string;
  message: string;
};

type InvitationArtwork = {
  logo: HTMLCanvasElement;
  dragonFrieze: HTMLImageElement;
};

async function loadArtwork(path: string) {
  const image = new Image();
  image.src = path;
  await image.decode();
  return image;
}

export async function loadInvitationArtwork(): Promise<InvitationArtwork> {
  const [brand, dragonFrieze] = await Promise.all([
    loadArtwork('/assets/stitch-logo.png'),
    loadArtwork('/assets/website-themes/co-trang/luong-long.webp'),
  ]);
  const logo = document.createElement('canvas');
  logo.width = 318;
  logo.height = 330;
  const context = logo.getContext('2d');
  if (!context) throw new Error('Không thể chuẩn bị logo VietLineage.');

  // The shipped header logo has an opaque gray checkerboard. Crop to the mark
  // and remove the neutral matte once, before drawing any previews or downloads.
  context.drawImage(brand, 97, 91, logo.width, logo.height, 0, 0, logo.width, logo.height);
  const mark = context.getImageData(0, 0, logo.width, logo.height);
  for (let index = 0; index < mark.data.length; index += 4) {
    const red = mark.data[index]!;
    const green = mark.data[index + 1]!;
    const blue = mark.data[index + 2]!;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    mark.data[index + 3] = Math.min(255, Math.max(0, (chroma - 12) * 12));
  }
  context.putImageData(mark, 0, 0);
  return { logo, dragonFrieze };
}

export function invitationText(content: InvitationContent) {
  return [
    content.clan,
    'THƯ MỜI',
    content.event,
    'Kính mời: ' + content.recipient,
    'Thời gian: ' + content.time,
    'Địa điểm: ' + content.location,
    'Phụ trách: ' + content.organizer,
    content.message,
  ].join('\n\n');
}

export function wrapInvitationText(
  value: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  return value.split(/\r?\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      line = '';
      for (const character of word) {
        if (line && measure(line + character) > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    lines.push(line);
    return lines;
  });
}

// Canvas needs literal colors. These match the palette in shared/styles/tokens.css.
const palettes = {
  traditional: {
    paper: '#f5f0e6',
    ink: '#012d1d',
    title: '#741417',
    accent: '#885b25',
    border: '#c6922e',
    panel: '#f7eedc',
  },
  formal: {
    paper: '#012d1d',
    ink: '#fbf8f1',
    title: '#f4d58d',
    accent: '#f4d58d',
    border: '#d9b879',
    panel: '#f4d58d',
  },
  modern: {
    paper: '#fbf8f1',
    ink: '#012d1d',
    title: '#012d1d',
    accent: '#885b25',
    border: '#d8cebc',
    panel: '#edf2e9',
  },
};

function drawCorner(context: CanvasRenderingContext2D, template: InvitationTemplate) {
  context.beginPath();
  context.moveTo(0, 66);
  context.lineTo(0, 0);
  context.lineTo(66, 0);
  context.moveTo(12, 49);
  context.lineTo(12, 12);
  context.lineTo(49, 12);
  if (template === 'traditional') {
    context.moveTo(12, 38);
    context.quadraticCurveTo(36, 36, 38, 12);
    context.quadraticCurveTo(17, 15, 12, 38);
  }
  if (template === 'formal') context.rect(20, 20, 13, 13);
  context.stroke();
}

function drawBrand(
  context: CanvasRenderingContext2D,
  logo: HTMLCanvasElement,
  x: number,
  y: number,
  radius: number,
  border: string,
) {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fillStyle = palettes.modern.paper;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = border;
  context.stroke();
  const markHeight = radius * 1.4;
  const markWidth = (markHeight * logo.width) / logo.height;
  context.drawImage(logo, x - markWidth / 2, y - markHeight / 2, markWidth, markHeight);
}

function drawTraditionalFrame(context: CanvasRenderingContext2D, width: number, height: number) {
  const { paper, title, border, panel } = palettes.traditional;
  context.fillStyle = title;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = border;
  context.lineWidth = 2;
  context.strokeRect(17, 17, width - 34, height - 34);
  context.strokeRect(28, 28, width - 56, height - 56);

  const parchment = context.createLinearGradient(0, 0, width, height);
  parchment.addColorStop(0, panel);
  parchment.addColorStop(0.5, palettes.modern.paper);
  parchment.addColorStop(1, paper);
  context.fillStyle = parchment;
  context.fillRect(40, 40, width - 80, height - 80);
  context.lineWidth = 3;
  context.strokeRect(40, 40, width - 80, height - 80);
  context.lineWidth = 1.5;
  context.strokeRect(55, 55, width - 110, height - 110);
}

function drawTraditionalCrest(
  context: CanvasRenderingContext2D,
  frieze: HTMLImageElement,
  width: number,
  offset: number,
) {
  // Coordinates follow the transparent gaps in the 640 × 221 artwork.
  // Each crop keeps its original dragon, while excluding the shared sun and clouds.
  const dragonCropWidth = 312;
  const dragonCropHeight = 221;
  const innerEdge = [
    [252, 0],
    [252, 101],
    [312, 101],
    [312, 151],
    [288, 151],
    [281, 173],
    [269, 189],
    [257, 212],
    [257, 221],
  ] as const;
  const dragonWidth = 350;
  const dragonHeight = (dragonWidth * dragonCropHeight) / dragonCropWidth;
  for (const right of [false, true]) {
    const cropX = right ? frieze.naturalWidth - dragonCropWidth : 0;
    const destinationX = right ? width - 86 - dragonWidth : 86;
    context.save();
    context.translate(destinationX, offset + 75);
    context.scale(dragonWidth / dragonCropWidth, dragonHeight / dragonCropHeight);
    context.beginPath();
    const outerX = right ? dragonCropWidth : 0;
    context.moveTo(outerX, 0);
    for (const [x, y] of innerEdge) {
      context.lineTo(right ? dragonCropWidth - x : x, y);
    }
    context.lineTo(outerX, dragonCropHeight);
    context.closePath();
    context.clip();
    context.drawImage(
      frieze,
      cropX,
      0,
      dragonCropWidth,
      dragonCropHeight,
      0,
      0,
      dragonCropWidth,
      dragonCropHeight,
    );
    context.restore();
  }

  const center = width / 2;
  context.save();
  context.translate(center - 62, offset + 60);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(124, 0);
  context.lineTo(124, 94);
  context.lineTo(111, 110);
  context.lineTo(13, 110);
  context.lineTo(0, 94);
  context.closePath();
  context.clip();
  context.drawImage(frieze, 257, 0, 114, 101, 0, 0, 124, 110);
  context.restore();
  context.save();
  context.translate(center - 54, offset + 156);
  context.beginPath();
  context.moveTo(32, 0);
  context.lineTo(74, 0);
  context.lineTo(85, 23);
  context.lineTo(108, 57);
  context.lineTo(0, 57);
  context.lineTo(23, 23);
  context.closePath();
  context.clip();
  context.drawImage(frieze, 261, 157, 108, 64, 0, 0, 108, 58);
  context.restore();
}

export function drawInvitation(
  canvas: HTMLCanvasElement,
  content: InvitationContent,
  template: InvitationTemplate,
  artwork: InvitationArtwork,
) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.');
  const colors = palettes[template];
  const width = 1080;
  const inset = 108;
  const contentWidth = width - inset * 2;
  const modern = template === 'modern';
  const traditional = template === 'traditional';

  const layout = (value: string, size: number, weight: number, targetLines: number, pad = 0) => {
    const paragraph = value
      .normalize()
      .trim()
      .replace(/\n(?:[^\S\n]*\n)+/g, '\n\n');
    let font: string;
    let lines: string[];
    const minimum = Math.round(size * 0.75);
    while (true) {
      font = `${weight} ${size}px "Be Vietnam Pro", Arial, sans-serif`;
      context.font = font;
      lines = wrapInvitationText(paragraph, contentWidth - 2 * pad, (text) => {
        const metrics = context.measureText(text);
        return Math.max(
          metrics.width,
          metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight,
        );
      });
      if (lines.length <= targetLines || size <= minimum) break;
      size = Math.max(minimum, size - 2);
    }
    const lineHeight = Math.ceil(size * 1.42);
    return { font, lines, lineHeight, height: lines.length * lineHeight };
  };

  const title = layout('THƯ MỜI', modern ? 72 : 82, 700, 1);
  const clan = layout(content.clan, 32, 600, 2);
  const recipient = layout('Kính mời: ' + content.recipient, 31, 400, 2);
  const event = layout(content.event, 55, 700, 3);
  const panelPad = 32;
  const time = layout('Thời gian: ' + content.time, 31, 600, 2, panelPad);
  const location = layout('Địa điểm: ' + content.location, 31, 400, 3, panelPad);
  const message = layout(content.message, 32, 400, 5);
  const organizer = layout('Phụ trách: ' + content.organizer, 28, 600, 2);
  const copyHeight =
    title.height +
    clan.height +
    recipient.height +
    event.height +
    message.height +
    organizer.height;
  const panelHeight = 2 * panelPad + time.height + 10 + location.height;
  const sectionGaps = { rule: 54, event: 12, details: 36, message: 32, organizer: 28 };
  const leading = traditional ? 335 : 188;
  const bottom = 108;
  const naturalHeight =
    leading +
    copyHeight +
    panelHeight +
    bottom +
    Object.values(sectionGaps).reduce((a, b) => a + b);
  const height = Math.max(1200, naturalHeight);
  const centerOffset = Math.floor((height - naturalHeight) / 2);
  canvas.width = width;
  canvas.height = height;
  if (traditional) {
    drawTraditionalFrame(context, width, height);
  } else {
    context.fillStyle = colors.paper;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = colors.border;
    context.lineWidth = 2;
    context.strokeRect(33, 33, width - 66, height - 66);
    context.lineWidth = 1.5;
    context.strokeRect(48, 48, width - 96, height - 96);
  }
  context.strokeStyle = traditional ? colors.border : colors.accent;
  context.lineWidth = modern ? 2 : 3;
  for (const xDirection of [1, -1]) {
    for (const yDirection of [1, -1]) {
      context.save();
      const cornerInset = traditional ? 68 : 62;
      context.translate(
        xDirection === 1 ? cornerInset : width - cornerInset,
        yDirection === 1 ? cornerInset : height - cornerInset,
      );
      context.scale(xDirection, yDirection);
      drawCorner(context, template);
      context.restore();
    }
  }

  const anchor = modern ? inset : width / 2;
  const brandY = (traditional ? 266 : 129) + centerOffset;
  context.imageSmoothingQuality = 'high';
  if (traditional) {
    drawTraditionalCrest(context, artwork.dragonFrieze, width, centerOffset);
  }
  const brandRadius = traditional ? 46 : 38;
  drawBrand(
    context,
    artwork.logo,
    modern ? inset + brandRadius : anchor,
    brandY,
    brandRadius,
    colors.border,
  );
  context.textBaseline = 'top';
  let y = leading + centerOffset;
  const write = (
    block: ReturnType<typeof layout>,
    color = colors.ink,
    alignment: CanvasTextAlign = modern ? 'left' : 'center',
    x = anchor,
  ) => {
    context.textAlign = alignment;
    context.font = block.font;
    context.fillStyle = color;
    for (const line of block.lines) {
      context.fillText(line, x, y);
      y += block.lineHeight;
    }
  };
  write(title, colors.title);
  write(clan, colors.accent);
  context.strokeStyle = colors.border;
  context.lineWidth = 2;
  context.beginPath();
  if (traditional) {
    context.moveTo(anchor - 176, y + 20);
    context.lineTo(anchor - 16, y + 20);
    context.moveTo(anchor + 16, y + 20);
    context.lineTo(anchor + 176, y + 20);
    context.moveTo(anchor, y + 12);
    context.lineTo(anchor + 8, y + 20);
    context.lineTo(anchor, y + 28);
    context.lineTo(anchor - 8, y + 20);
    context.closePath();
  } else {
    context.moveTo(modern ? inset : anchor - 68, y + 20);
    context.lineTo(modern ? inset + 136 : anchor + 68, y + 20);
  }
  context.stroke();
  y += sectionGaps.rule;
  write(recipient, colors.accent);
  y += sectionGaps.event;
  write(event);
  y += sectionGaps.details;
  context.save();
  if (template === 'formal') context.globalAlpha = 0.11;
  context.fillStyle = colors.panel;
  context.fillRect(inset, y, contentWidth, panelHeight);
  context.restore();
  context.strokeStyle = colors.border;
  context.strokeRect(inset, y, contentWidth, panelHeight);
  if (traditional) {
    context.fillStyle = colors.title;
    context.fillRect(inset, y, contentWidth, 5);
  }
  y += panelPad;
  write(time, colors.ink, 'left', inset + panelPad);
  y += 10;
  write(location, colors.ink, 'left', inset + panelPad);
  y += panelPad + sectionGaps.message;
  write(message);
  y += sectionGaps.organizer;
  write(organizer, colors.accent);
}

export function invitationPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Không tạo được ảnh PNG.'))),
      'image/png',
    ),
  );
}
