function luminance(color: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

export function clanColorContrast(foreground: string, background: string) {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Preserve the requested ink when readable; never alter the user's configured fill. */
export function readableClanHeading(preferred: string, backgrounds: readonly string[]) {
  const candidates = [preferred, '#012d1d', '#ffffff', '#000000'];
  return (
    candidates.find((candidate) =>
      backgrounds.every((background) => clanColorContrast(candidate, background) >= 4.5),
    ) ?? '#000000'
  );
}

export function clanHeadingColors(primary: string, paper: string) {
  return {
    paper: readableClanHeading(primary, [paper]),
    // These modules deliberately keep their Stitch paper surfaces even with a dark page theme.
    surface: readableClanHeading(primary, ['#fbf8f1', '#fff9e9', '#ebe8db', '#eef3ec']),
  };
}

export function clanBodyColors(paper: string) {
  const gold = '#885b25';
  return {
    body: readableClanHeading('#24231f', [paper]),
    muted: readableClanHeading('#667067', [paper]),
    gold:
      clanColorContrast(gold, paper) >= 4.5
        ? gold
        : clanColorContrast('#f4d58d', paper) >= 4.5
          ? '#f4d58d'
          : readableClanHeading(gold, [paper]),
  };
}
