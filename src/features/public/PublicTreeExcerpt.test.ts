import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PublicTreeExcerpt } from './PublicTreeExcerpt';
import { publicMemberFixtures } from './public-repository';

describe('selected public tree excerpt', () => {
  const render = () =>
    renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PublicTreeExcerpt)));

  it('only links five selected public profiles and never a private member route', () => {
    const html = render();
    expect(html.match(/data-public-member=/g)).toHaveLength(5);
    publicMemberFixtures.forEach((member) => {
      expect(html).toContain(`href="/public/members/${member.publicId}"`);
    });
    expect(html).not.toContain('href="/members/');
    expect(html).not.toContain('birthDate');
    expect(html).not.toContain('phone');
    expect(html).not.toContain('email');
  });

  it('draws only parent and spouse relationships explicitly present in public fixtures', () => {
    const html = render();
    const connections = [
      ...html.matchAll(/data-public-relationship="([^"]+)" data-from="([^"]+)" data-to="([^"]+)"/g),
    ];
    expect(connections).toHaveLength(4);
    connections.forEach(([, relation, from, to]) => {
      const source = publicMemberFixtures.find((member) => member.publicId === from)!;
      expect(source.relatives).toContainEqual(
        expect.objectContaining({
          publicId: to,
          relation: relation === 'marriage' ? 'Hôn phối' : 'Con',
        }),
      );
    });
    expect(html).not.toContain('data-from="vl-ha" data-to="vl-an"');
    expect(html).not.toContain('data-from="vl-lan" data-to="vl-ha"');
  });

  it('retains the selected stored đời instead of computing it from age or marriage', () => {
    const html = render();
    expect(html.match(/Đời thứ 1/g)).toHaveLength(2);
    expect(html.match(/Đời thứ 2/g)).toHaveLength(2);
    expect(html.match(/Đời thứ 3/g)).toHaveLength(1);
    expect(html).toContain('1937 – 2021');
    expect(html).not.toContain('Thế hệ +');
  });
});
