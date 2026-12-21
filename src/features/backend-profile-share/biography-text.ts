/** Preserve authored paragraphs, including escaped line breaks from imported records. */
export function biographyText(value: string): string {
  return value
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\s+([1-9]\.\s+[^\n]{8,90}\(\d{4}\s*[–-][^)]{2,20}\))\s*/g, '\n\n$1\n')
    .trim();
}
