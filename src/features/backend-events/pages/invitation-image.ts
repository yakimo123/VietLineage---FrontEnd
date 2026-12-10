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
    for (const character of Array.from(paragraph)) {
      if (line && measure(line + character) > maxWidth) {
        const space = line.lastIndexOf(' ');
        if (space > 0) {
          lines.push(line.slice(0, space));
          line = line.slice(space + 1);
        } else {
          lines.push(line);
          line = '';
        }
      }
      if (line || character !== ' ') line += character;
    }
    lines.push(line);
    return lines;
  });
}

const palettes = {
  traditional: { background: '#F5F0E6', ink: '#012D1D', accent: '#885B25', border: '#C6922E' },
  formal: { background: '#012D1D', ink: '#FBF8F1', accent: '#F5D795', border: '#C6922E' },
  modern: { background: '#FBF8F1', ink: '#012D1D', accent: '#885B25', border: '#D8CEBC' },
};

export function drawInvitation(
  canvas: HTMLCanvasElement,
  content: InvitationContent,
  template: InvitationTemplate,
) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.');
  const colors = palettes[template];
  const width = 1080;
  const blocks = [
    { value: content.clan, size: 30, weight: 600, accent: true },
    { value: 'THƯ MỜI', size: 66, weight: 700, accent: true },
    { value: content.event, size: 44, weight: 700, accent: false },
    { value: 'Kính mời: ' + content.recipient, size: 32, weight: 600, accent: false },
    { value: 'Thời gian: ' + content.time, size: 30, weight: 400, accent: false },
    { value: 'Địa điểm: ' + content.location, size: 30, weight: 400, accent: false },
    { value: 'Phụ trách: ' + content.organizer, size: 30, weight: 400, accent: false },
    { value: content.message, size: 30, weight: 400, accent: false },
  ].map((block) => {
    const font = `${block.weight} ${block.size}px "Be Vietnam Pro", Arial, sans-serif`;
    context.font = font;
    const lines = wrapInvitationText(
      block.value,
      width - 200,
      (text) => context.measureText(text).width,
    );
    return { ...block, font, lines, lineHeight: block.size * 1.5 };
  });
  const height = Math.max(
    1080,
    Math.ceil(
      200 + blocks.reduce((sum, block) => sum + block.lines.length * block.lineHeight + 28, 0),
    ),
  );
  canvas.width = width;
  canvas.height = height;
  context.fillStyle = colors.background;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = colors.border;
  context.lineWidth = template === 'traditional' ? 8 : 3;
  context.strokeRect(30, 30, width - 60, height - 60);
  if (template !== 'modern') context.strokeRect(48, 48, width - 96, height - 96);
  context.textAlign = 'center';
  context.textBaseline = 'top';
  let y = 105;
  for (const block of blocks) {
    context.font = block.font;
    context.fillStyle = block.accent ? colors.accent : colors.ink;
    for (const line of block.lines) {
      context.fillText(line, width / 2, y);
      y += block.lineHeight;
    }
    y += 28;
  }
}

export function invitationPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Không tạo được ảnh PNG.'))),
      'image/png',
    ),
  );
}
