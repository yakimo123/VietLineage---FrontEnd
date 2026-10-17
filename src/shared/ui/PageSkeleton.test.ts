import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PageSkeleton } from './PageSkeleton';

describe('layout skeleton accessibility', () => {
  it.each(['dashboard', 'tree', 'public'] as const)(
    'announces %s loading without fake data or interactive controls',
    (variant) => {
      const output = renderToStaticMarkup(
        createElement(PageSkeleton, { variant, label: 'Đang tải dữ liệu…' }),
      );
      expect(output).toContain('role="status"');
      expect(output).toContain('aria-busy="true"');
      expect(output).toContain('aria-hidden="true"');
      expect(output).toContain('Đang tải dữ liệu…');
      expect(output).not.toMatch(/<(button|input|a|svg)\b/);
      expect(output).not.toContain('animation');
    },
  );
  it('omits a duplicate heading when the tree page heading is already visible', () => {
    const output = renderToStaticMarkup(
      createElement(PageSkeleton, { variant: 'tree', label: 'Đang tải cây…', heading: false }),
    );
    expect(output).not.toContain('skeleton-heading');
    expect(output).toContain('skeleton-toolbar');
  });
});
