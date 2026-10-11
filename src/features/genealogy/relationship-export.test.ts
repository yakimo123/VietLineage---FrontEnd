import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import { findRelationship } from './relationship';
import { relationshipSvg } from './relationship-export';

describe('relationship diagram export', () => {
  it('exports graph path with a finite canvas and no remote assets', () => {
    const svg = relationshipSvg(findRelationship(membersFixture, 'an', 'nam')!);
    expect(svg).toContain('Nguyễn Đình Minh');
    expect(svg).toContain('Anh/chị/em họ');
    expect(svg).toContain('viewBox="0 0 1265 290"');
    expect(svg).not.toContain('<image');
  });
  it('escapes member names to prevent SVG/HTML markup injection', () => {
    const person = { ...membersFixture[0], fullName: '<script>alert("x")</script> & Một' };
    const svg = relationshipSvg({ people: [person], steps: [], label: 'Cùng một người' });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).toContain('&amp; Một');
  });
});
