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
    expect(color('gold-accent')).toBe('#c6922e');
    expect(color('gold-light')).toBe('#f4d58d');
    for (const background of [color('paper'), color('surface'), color('gold-soft')]) {
      expect(contrast(color('gold-text'), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps gold calls to action readable on both light and dark heritage sections', () => {
    for (const background of [color('gold-accent'), color('gold-hover'), color('gold-light')]) {
      expect(contrast(color('green'), background)).toBeGreaterThanOrEqual(4.5);
    }
    for (const background of [color('green'), color('heritage-red')]) {
      expect(contrast(color('gold-light'), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps primary and muted shared text readable on the base surfaces', () => {
    for (const foreground of [color('ink'), color('green'), color('muted')]) {
      for (const background of [color('paper'), color('surface')]) {
        expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('distinguishes form boundaries and keyboard focus from the base surfaces', () => {
    for (const foreground of [color('control-border'), color('focus-ring')]) {
      for (const background of [color('paper'), color('surface'), '#ffffff']) {
        expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('keeps semantic error text legible without relying only on a red border', () => {
    for (const background of [color('paper'), color('surface'), color('danger-soft')]) {
      expect(contrast(color('danger'), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
