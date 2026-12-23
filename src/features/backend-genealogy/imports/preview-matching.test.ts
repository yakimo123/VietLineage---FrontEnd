import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PreviewMatching } from './PreviewMatching';
import type { ImportRequest } from './repository';

function markup(reason: string, conflict: string[] = []) {
  const item = {
    manifest: {
      sourcePeople: [{ id: 1, fullName: 'Phạm Thị Hương' }],
      targetPeople: [
        { id: 2, fullName: reason === 'NAME_MATCH' ? 'Phạm Thị Hương' : 'Phạm Thị Hường' },
      ],
    },
    plan: {
      branch: { rootSourceMemberId: 1, name: 'Chi nhập' },
      review: {
        decisions: [{ sourceId: 1, targetId: null, reviewed: false }],
        suggestions: [
          { sourceId: 1, targetId: 2, reasons: [reason], conflicts: conflict, suggested: false },
        ],
      },
    },
  } as unknown as ImportRequest;
  return renderToStaticMarkup(
    createElement(PreviewMatching, {
      item,
      clanId: 1,
      selected: 1,
      onSelect: () => {},
      busy: false,
      send: () => {},
    }),
  );
}

describe('import name review', () => {
  it('labels tone variants as similar without a merge suggestion', () => {
    const html = markup('NAME_SIMILAR', ['BIRTH_CONFLICT']);
    expect(html).toContain('Tên gần giống khi bỏ dấu');
    expect(html).toContain('Ngày/năm sinh khác nhau');
    expect(html).not.toContain('Gộp với');
    expect(html).not.toContain('<option value="2"');
  });

  it('keeps exact name candidates available when dates do not conflict', () => {
    const html = markup('NAME_MATCH');
    expect(html).toContain('Gộp với Phạm Thị Hương');
  });
});
