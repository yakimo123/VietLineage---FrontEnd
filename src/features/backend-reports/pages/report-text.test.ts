import { describe, expect, it } from 'vitest';
import {
  availabilityNote,
  descriptionProblem,
  isOpen,
  reasonTexts,
  reasonsFor,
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

  it('checks the description length the server requires', () => {
    expect(descriptionProblem('ngắn')).toMatch(/10/);
    expect(descriptionProblem('Ngày sinh ghi sai năm, đúng là 1948.')).toBeNull();
    expect(descriptionProblem('x'.repeat(4001))).toMatch(/4.000/);
  });
});
