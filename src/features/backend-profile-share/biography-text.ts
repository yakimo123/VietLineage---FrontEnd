/** Preserve authored paragraphs, including escaped line breaks from imported records. */
export function biographyText(value: string): string {
  return value
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\s+([1-9]\.\s+[^\n]{8,90}\(\d{4}\s*[–-][^)]{2,20}\))\s*/g, '\n\n$1\n')
    .trim();
}

export type BiographyStory = {
  title?: string;
  opening: string[];
  chapters: Array<{ years: string; title: string; paragraphs: string[] }>;
};

/** The same words, split where the author wrote a "Tiêu đề:" line or a dated chapter line. */
export function biographyStory(value: string): BiographyStory {
  const lines = biographyText(value)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const title = /^Tiêu đề:\s*(.+)$/i.exec(lines[0] ?? '')?.[1];
  const story: BiographyStory = { title, opening: [], chapters: [] };
  for (const line of title ? lines.slice(1) : lines) {
    const chapter = /^[1-9]\.\s+(.+?)\s*\((\d{4}\s*[–-][^)]{2,20})\)$/.exec(line);
    if (chapter) story.chapters.push({ title: chapter[1]!, years: chapter[2]!, paragraphs: [] });
    else (story.chapters.at(-1)?.paragraphs ?? story.opening).push(line);
  }
  return story;
}
