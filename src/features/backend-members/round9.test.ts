import { it, expect } from 'vitest';
import { memberPatchSchema } from '../backend-genealogy/model';
import { rankMemberName } from './MemberPicker';
import { apiNavigation } from '@/app/layouts/ApiAppLayout';
it('rejects names with no letters on profile patches', () => {
  expect(memberPatchSchema.safeParse({ fullName: '---123', expectedVersion: 1 }).success).toBe(
    false,
  );
});
it('ranks exact Vietnamese matches before cutting the list', () => {
  expect(
    ['Trần An Nhi', 'An Hà', 'An', 'Loan'].sort(
      (a, b) => rankMemberName(a, 'an') - rankMemberName(b, 'an'),
    ),
  ).toEqual(['An', 'An Hà', 'Trần An Nhi', 'Loan']);
});
it('omits the branch directory until an assignment is known', () => {
  expect(apiNavigation(false).some((item) => item.to === '/branches')).toBe(false);
});
