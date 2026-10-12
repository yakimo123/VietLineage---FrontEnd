import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
function color(name: string) {
  const value = tokens.match(new RegExp(`--${name}:\\s*(#[\\da-f]{6})`, 'i'))?.[1];
  if (!value) throw new Error(`Missing design token: ${name}`);
  return value;
}
function luminance(hex: string) {
  const channels = hex
    .slice(1)
    .match(/../g)!
    .map((channel) => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}
function contrast(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

describe('shared text color tokens', () => {
  it('keeps Stitch brand colors separate from the small-text gold variant', () => {
    expect(color('green')).toBe('#012d1d');
    expect(color('gold')).toBe('#9a6a2f');
    for (const background of [color('paper'), color('surface'), '#f4ead7']) {
      expect(contrast(color('gold-text'), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps primary and muted shared text readable on the base surfaces', () => {
    for (const foreground of [color('ink'), color('green'), color('muted')]) {
      for (const background of [color('paper'), color('surface')]) {
        expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
