import { describe, expect, it } from 'vitest';
import {
  historyFields,
  emptyHistory,
  relationshipReviewText,
  consanguinitySchema,
} from './relationship-review';
import { relationshipInputSchema, type RelationshipInput } from './model';
import {
  initialSpouseTerms,
  resetSpouseConfirmation,
  spousePlan,
} from '../backend-members/relation-terms';

const input: RelationshipInput = {
  fromMemberId: 1,
  toMemberId: 2,
  relationshipType: 'SPOUSE',
  partnershipState: 'ACTIVE',
  status: 'ACCEPTED',
  visibility: 'MEMBERS_ONLY',
  sourceNote: 'Gia phả gốc',
};
const choice = { enabled: true, reason: 'Đã đối chiếu sự kiện lịch sử', confirmed: false };
describe('historical relationship attestation', () => {
  it('never infers history from a past or ended marriage', () => {
    expect(historyFields(emptyHistory(), { ...input, partnershipState: 'DIVORCED' })).toEqual({});
    expect(() => historyFields(choice, input)).toThrow('Chủ dòng họ cần xác nhận');
    expect(historyFields({ ...choice, confirmed: true }, input)).toEqual({
      historicalRecordReason: choice.reason,
    });
  });
  it('keeps metadata-only edits without silently resending the attestation', () => {
    const original = { ...input, historicalRecordReason: choice.reason };
    expect(historyFields(choice, { ...original, description: 'Ghi chú mới' }, original)).toEqual(
      {},
    );
  });
  it.each([
    { toMemberId: 3 },
    { relationshipType: 'PARTNER' },
    { episode: '2' },
    { status: 'DISPUTED' },
    { sourceNote: 'Nguồn khác' },
  ] as Partial<RelationshipInput>[])('requires reattestation after material change %j', (patch) => {
    const original = { ...input, historicalRecordReason: choice.reason };
    expect(() => historyFields(choice, { ...original, ...patch }, original)).toThrow(
      'Chủ dòng họ cần xác nhận',
    );
  });
  it('requires reattestation when reopening an ended marriage', () => {
    expect(() =>
      historyFields(choice, input, {
        ...input,
        partnershipState: 'ENDED',
        historicalRecordReason: choice.reason,
      }),
    ).toThrow();
  });
  it('sends explicit null to clear history and never grants nonowner attestation', () => {
    expect(
      historyFields(emptyHistory(), input, { ...input, historicalRecordReason: choice.reason }),
    ).toEqual({ historicalRecordReason: null });
    expect(historyFields({ ...choice, confirmed: true }, input, undefined, false)).toEqual({});
  });
  it('bounds reasons and excludes response-only fields from writes', () => {
    expect(() =>
      historyFields({ ...choice, reason: 'x'.repeat(2001), confirmed: true }, input),
    ).toThrow();
    expect(() =>
      relationshipInputSchema.parse({
        ...input,
        affectedPartnerships: [{ relationshipId: 9, status: 'PROHIBITED_DIRECT_BLOOD' }],
        affectedPartnershipsTruncated: true,
      }),
    ).toThrow();
  });
  it('shared quick-add and member forms reset the confirmation when source changes', () => {
    const terms = {
      ...initialSpouseTerms(),
      relationSource: 'Sổ cũ',
      spouseHistory: { ...choice, confirmed: true },
    };
    const next = resetSpouseConfirmation(terms, { relationSource: 'Sổ mới' });
    expect(next.spouseHistory?.confirmed).toBe(false);
    expect(() =>
      spousePlan({
        fromId: 1,
        toId: 2,
        terms: next,
        sourceNote: next.relationSource,
        title: 'Hôn phối',
      }),
    ).toThrow();
  });
  it('keeps incomplete/undetermined lookup distinct and safely labels unknown warnings', () => {
    const lookup = {
      treeId: 1,
      graphVersion: 2,
      fromMemberId: 1,
      toMemberId: 2,
      status: 'UNDETERMINED',
      commonAncestorId: null,
      fromPath: [1],
      toPath: [2],
      limitReached: true,
    };
    expect(consanguinitySchema.parse(lookup)).toEqual(lookup);
    expect(relationshipReviewText('PARTNERSHIP_REVIEW:99:PROHIBITED_DIRECT_BLOOD')).toContain(
      'trực hệ',
    );
    expect(relationshipReviewText('SECRET_RAW_CODE')).not.toContain('SECRET_RAW_CODE');
  });
});
