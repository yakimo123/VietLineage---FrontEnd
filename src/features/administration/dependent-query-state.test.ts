import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { administrationFixture } from './data';
import { membersFixture } from '@/features/members/data';
import { AdministrationPage } from './AdministrationPage';
import { ActivityPage } from './ActivityPage';
import type { Member, MemberProposal } from '@/features/members/types';
import type { AdministrationState } from './types';

type QueryState<T> = {
  data: T | undefined;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  fetchStatus: 'idle' | 'fetching' | 'paused';
  error: Error | null;
  refetch: () => Promise<unknown>;
};

const queries = vi.hoisted(() => ({
  administration: {} as QueryState<AdministrationState>,
  members: {} as QueryState<Member[]>,
  proposals: {} as QueryState<MemberProposal[]>,
}));
vi.mock('./repository', () => ({ useAdministration: () => queries.administration }));
vi.mock('@/features/members/repository', () => ({
  useMembers: () => queries.members,
  useMemberProposals: () => queries.proposals,
}));
vi.mock('@/features/auth/session', () => ({
  useSession: () => ({ session: { user: { id: 'account-admin', role: 'clan-admin' } } }),
}));

function ready<T>(data: T): QueryState<T> {
  return {
    data,
    isPending: false,
    isError: false,
    isFetching: false,
    isSuccess: true,
    fetchStatus: 'idle',
    error: null,
    refetch: vi.fn(async () => {}),
  };
}
function pending<T>(): QueryState<T> {
  return {
    ...ready<T | undefined>(undefined),
    isPending: true,
    isSuccess: false,
    fetchStatus: 'paused',
  };
}
function failed<T>(data?: T): QueryState<T> {
  return {
    ...ready<T | undefined>(data),
    isError: true,
    isSuccess: false,
    error: new Error('Test dependency unavailable'),
  };
}
function render(Page: typeof AdministrationPage) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Page)));
}
function statistic(html: string, label: string) {
  const offset = html.indexOf(label);
  expect(offset).toBeGreaterThan(-1);
  return html.slice(offset, html.indexOf('</article>', offset));
}

beforeEach(() => {
  queries.administration = ready(structuredClone(administrationFixture));
  queries.members = ready(membersFixture);
  queries.proposals = ready([]);
});

describe('administration dependent query truthfulness', () => {
  it('labels cached primary data after revalidation failure instead of implying fresh statistics', () => {
    queries.administration = failed(structuredClone(administrationFixture));
    for (const Page of [AdministrationPage, ActivityPage]) {
      const html = render(Page);
      expect(html).toContain('Chưa cập nhật được dữ liệu quản trị');
      expect(html).toContain('dữ liệu đã tải trước');
      expect(html).toContain('Thử tải lại dữ liệu quản trị');
    }
  });

  it('labels primary background refresh and paused cached data without hiding usable content', () => {
    for (const fetchStatus of ['fetching', 'paused'] as const) {
      queries.administration = {
        ...ready(structuredClone(administrationFixture)),
        fetchStatus,
        isFetching: fetchStatus === 'fetching',
      };
      const html = render(ActivityPage);
      expect(html).toContain('dữ liệu đã tải trước');
      expect(html).toContain(fetchStatus === 'paused' ? 'Đang chờ kết nối' : 'Đang cập nhật');
      expect(html).toContain('admin-activity-table');
    }
  });
  it('does not display zero members or enable GEDCOM export while members are paused', () => {
    queries.members = pending();
    const html = render(AdministrationPage);
    const stat = statistic(html, 'Tổng thành viên');
    expect(stat).not.toContain('<strong>0</strong>');
    expect(stat).toContain('Đang chờ kết nối');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Xuất dữ liệu gia phả/);
    expect(html).toContain('Thao tác quản trị nhanh');
  });

  it('does not label a partial empty request queue complete while proposals are unresolved', () => {
    queries.administration.data!.proposals = [];
    queries.proposals = pending();
    const html = render(AdministrationPage);
    expect(statistic(html, 'Yêu cầu chờ duyệt')).not.toContain('<strong>0</strong>');
    expect(html).not.toContain('Đã xử lý tất cả yêu cầu');
    expect(html).toContain('Chưa tải đủ tổng yêu cầu');
  });

  it('shows unavailable/retry instead of an activity pending count of zero when proposals fail', () => {
    queries.administration.data!.proposals = [];
    queries.proposals = failed();
    const html = render(ActivityPage);
    const stat = statistic(html, 'Yêu cầu đang chờ');
    expect(stat).not.toContain('<strong>0</strong>');
    expect(stat).toContain('Chưa tải được đề xuất hồ sơ');
    expect(stat).toContain('Thử tải lại');
    expect(html).toContain('Xuất nhật ký');
    expect(html).toContain('admin-activity-table');
  });

  it('does not allow export of cached members after a failed revalidation', () => {
    queries.members = failed(membersFixture);
    const html = render(AdministrationPage);
    expect(statistic(html, 'Tổng thành viên')).toContain('Chưa tải được thành viên');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Tải tệp .ged/);
  });

  it('uses real zero counts only after all relevant queries succeed', () => {
    queries.administration.data!.proposals = [];
    queries.members = ready([]);
    const html = render(AdministrationPage);
    expect(statistic(html, 'Tổng thành viên')).toContain('<strong>0</strong>');
    expect(statistic(html, 'Yêu cầu chờ duyệt')).toContain('<strong>0</strong>');
    expect(html).toContain('Đã xử lý tất cả yêu cầu');
  });

  it('labels cached numbers while a background refresh is in progress', () => {
    queries.members = { ...ready(membersFixture), isFetching: true, fetchStatus: 'fetching' };
    const html = render(AdministrationPage);
    const stat = statistic(html, 'Tổng thành viên');
    expect(stat).toContain(`<strong>${membersFixture.length}</strong>`);
    expect(stat).toContain('Đang cập nhật');
    expect(stat).toContain('dữ liệu đã tải trước');
  });
});
