import { expect, it } from 'vitest';
import { biographyStory, biographyText } from './biography-text';

it('keeps imported biography title and numbered chapters on separate lines', () => {
  expect(
    biographyText('Tiêu đề: Một chặng đường 1. Tuổi thơ (1995 – 2010) Ký ức\\nđầu tiên.'),
  ).toBe('Tiêu đề: Một chặng đường\n\n1. Tuổi thơ (1995 – 2010)\nKý ức\nđầu tiên.');
});

it('reads a dated biography as a title, an opening and its chapters', () => {
  expect(
    biographyStory(
      'Tiêu đề: Một chặng đường\n\nLời mở đầu.\n\n1. Tuổi thơ (1995 – 2010)\nKý ức\nđầu tiên.\n\n2. Đi làm (2010 – nay)\nViệc mới.',
    ),
  ).toEqual({
    title: 'Một chặng đường',
    opening: ['Lời mở đầu.'],
    chapters: [
      { years: '1995 – 2010', title: 'Tuổi thơ', paragraphs: ['Ký ức', 'đầu tiên.'] },
      { years: '2010 – nay', title: 'Đi làm', paragraphs: ['Việc mới.'] },
    ],
  });
});

it('leaves a plain biography, and lines that only look like chapters, as paragraphs', () => {
  expect(biographyStory('Giữ gia phả của họ.\r\n1. Lo việc giỗ tổ')).toEqual({
    title: undefined,
    opening: ['Giữ gia phả của họ.', '1. Lo việc giỗ tổ'],
    chapters: [],
  });
});
