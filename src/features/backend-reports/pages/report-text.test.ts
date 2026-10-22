import { describe, expect, it } from 'vitest';
import type { ReportDetail } from '../model';
import {
  availabilityNote,
  descriptionProblem,
  isOpen,
  reasonTexts,
  reasonsFor,
  reviewBlocker,
  statusTexts,
} from './report-text';

describe('report wording', () => {
  it('offers only the reasons the server accepts for each subject', () => {
    expect(reasonsFor('FAMILY_MEMBER')).toContain('DUPLICATE_PROFILE');
    expect(reasonsFor('FAMILY_RELATIONSHIP')).toContain('INVALID_RELATIONSHIP');
    expect(reasonsFor('POST')).toEqual(reasonsFor('CLAN_WEBSITE'));
    for (const type of ['FAMILY_MEMBER', 'FAMILY_RELATIONSHIP', 'POST'] as const)
      for (const reason of reasonsFor(type)) expect(reasonTexts[reason]).toBeTruthy();
  });

  it('explains why a report is waiting without technical words', () => {
    expect(availabilityNote('AVAILABLE', 'owner')).toBeNull();
    expect(availabilityNote('INDEPENDENT_REVIEW_REQUIRED', 'owner')).toMatch(/giữ kín/);
    expect(availabilityNote('INDEPENDENT_REVIEW_REQUIRED', 'reporter')).toMatch(/hoàn thiện/);
    expect(availabilityNote('TARGET_UNAVAILABLE', 'reporter')).toMatch(/không còn/);
    expect(statusTexts.REJECTED).toBe('Không điều chỉnh');
    expect(isOpen('REVIEWING')).toBe(true);
    expect(isOpen('RESOLVED')).toBe(false);
  });

  it('says when a re-read report can no longer take the review step', () => {
    const report: ReportDetail = {
      id: 30,
      version: 3,
      status: 'REVIEWING',
      submittedAt: '2026-10-20T08:00:00Z',
      updatedAt: '2026-10-20T09:00:00Z',
      reviewAvailability: 'AVAILABLE',
      review: { reviewerId: 1, currentTargetVersion: 7, reviewedTargetVersion: 7 },
    };
    expect(reviewBlocker(report, 'conclude', '1')).toBeNull();
    // The content moved on after review started: only a verified adjustment could close it.
    expect(
      reviewBlocker(
        { ...report, review: { ...report.review!, currentTargetVersion: 8 } },
        'conclude',
        '1',
      ),
    ).toMatch(/không thể ghi kết luận “không điều chỉnh”.*đang hoàn thiện/);
    expect(reviewBlocker(report, 'conclude', '2')).toMatch(/không còn do bạn xem xét/);
    expect(reviewBlocker({ ...report, status: 'REJECTED' }, 'conclude', '1')).toMatch(
      /đã được kết luận/,
    );
    expect(reviewBlocker(report, 'start', '1')).toMatch(/đã có người nhận/);
    expect(reviewBlocker({ ...report, status: 'PENDING' }, 'start', '1')).toBeNull();
    expect(
      reviewBlocker(
        { ...report, reviewAvailability: 'INDEPENDENT_REVIEW_REQUIRED' },
        'conclude',
        '1',
      ),
    ).toMatch(/giữ kín/);
  });

  it('checks the description length the server requires', () => {
    expect(descriptionProblem('ngắn')).toMatch(/10/);
    expect(descriptionProblem('Ngày sinh ghi sai năm, đúng là 1948.')).toBeNull();
    expect(descriptionProblem('x'.repeat(4001))).toMatch(/4.000/);
  });
});
