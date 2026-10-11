import type { RelationshipResult } from './relationship';

const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (value) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[value]!,
  );

/** Standalone SVG with text escaped; no HTML, images, external requests, or private contact data. */
export function relationshipSvg(result: RelationshipResult): string {
  const width = Math.max(580, result.people.length * 245 + 40);
  const people = result.people
    .map((person, index) => {
      const x = 30 + index * 245;
      return `<g transform="translate(${x} 110)"><rect width="180" height="110" rx="10" fill="#FBF8F1" stroke="#012D1D"/><text x="90" y="34" text-anchor="middle" font-size="14" font-weight="600">${escapeXml(person.fullName)}</text><text x="90" y="61" text-anchor="middle" font-size="11">${escapeXml(`VL-${person.id.toUpperCase()}`)}</text><text x="90" y="86" text-anchor="middle" font-size="12">Đời thứ ${person.generation}</text></g>`;
    })
    .join('');
  const steps = result.steps
    .map(
      (step, index) =>
        `<g><path d="M ${210 + index * 245} 164 h 65" stroke="#012D1D" stroke-width="2" marker-end="url(#arrow)"/><text x="${242 + index * 245}" y="148" font-size="10" text-anchor="middle">${escapeXml(step.label)}</text></g>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 290" width="${width}" height="290"><title>${escapeXml(`VietLineage — ${result.label}`)}</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#012D1D"/></marker></defs><rect width="100%" height="100%" fill="#F5F0E6"/><g fill="#012D1D" font-family="Arial, sans-serif"><text x="30" y="40" font-size="20" font-weight="700">VietLineage · Đường dẫn quan hệ</text><text x="30" y="70" font-size="14">${escapeXml(result.label)}</text>${people}${steps}<text x="30" y="266" font-size="11">Từ các liên kết gia phả đã ghi nhận · Không bao gồm thông tin liên hệ cá nhân</text></g></svg>`;
}

export function downloadRelationship(result: RelationshipResult) {
  const url = URL.createObjectURL(
    new Blob([relationshipSvg(result)], { type: 'image/svg+xml;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'VietLineage-so-do-quan-he.svg';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
