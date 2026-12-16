import { expect, it } from 'vitest';
import { biographyText } from './biography-text';

it('keeps imported biography title and numbered chapters on separate lines', () => {
  expect(
    biographyText('Tiêu đề: Một chặng đường 1. Tuổi thơ (1995 – 2010) Ký ức\\nđầu tiên.'),
  ).toBe('Tiêu đề: Một chặng đường\n\n1. Tuổi thơ (1995 – 2010)\nKý ức\nđầu tiên.');
});
