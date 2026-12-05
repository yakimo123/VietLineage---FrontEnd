import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { z } from 'zod';
import { ApiError } from '@/shared/api/client';
import { WorkspaceProblem } from './WorkspaceStates';

const render = (error: unknown, retry?: () => void) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(WorkspaceProblem, { error, scope: 'lời mời', compact: true, retry }),
    ),
  );

describe('WorkspaceProblem', () => {
  it('names input the app refused before sending in Vietnamese, never as validator JSON (round 7, P0-2)', () => {
    const html = render(z.email().safeParse('a@b.c').error);
    expect(html).toContain('Thông tin chưa hợp lệ');
    expect(html).toContain('Hãy kiểm tra lại thông tin vừa nhập rồi thử lại.');
    expect(html).not.toMatch(/[{}[\]]|invalid_format|pattern/);
  });
  it.each([
    ['the generic code', 'SERVICE_UNAVAILABLE'],
    ['no code', undefined],
  ])(
    'a 503 with %s is a server outage with a retry, never “đang được hoàn thiện” (round 7, P1-10)',
    (_, code) => {
      const html = render(new ApiError('…', 503, code), () => {});
      expect(html).toContain('Máy chủ đang tạm gián đoạn');
      expect(html).toContain('Chưa có dữ liệu nào được lưu. Vui lòng thử lại sau ít phút.');
      expect(html).toContain('Thử lại');
      expect(html).not.toContain('hoàn thiện');
    },
  );
  it('a feature the team keeps closed still says so (round 7, P1-10)', () => {
    const html = render(new ApiError('…', 503, 'DONATION_PROOF_UNAVAILABLE'));
    expect(html).toContain('Tính năng đang được hoàn thiện');
    expect(html).not.toContain('tạm gián đoạn');
  });
});
