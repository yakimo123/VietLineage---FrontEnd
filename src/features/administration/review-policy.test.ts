import { describe, expect, it } from 'vitest';
import { isOwnChangeProposal } from './review-policy';

describe('change proposal review identity', () => {
  it('recognizes the same account even after a display-name change', () => {
    expect(
      isOwnChangeProposal(
        { senderId: 'account-a', sender: 'Tên trước đây' },
        { id: 'account-a', fullName: 'Tên mới' },
      ),
    ).toBe(true);
  });

  it('does not confuse different accounts with the same display name', () => {
    expect(
      isOwnChangeProposal(
        { senderId: 'account-a', sender: 'Nguyễn Văn An' },
        { id: 'account-b', fullName: 'Nguyễn Văn An' },
      ),
    ).toBe(false);
  });

  it('conservatively recognizes old fixtures with normalized names', () => {
    expect(
      isOwnChangeProposal(
        { sender: '  NGUYỄN   VĂN AN  ' },
        { fullName: 'Nguyễn Văn An'.normalize('NFD') },
      ),
    ).toBe(true);
    expect(isOwnChangeProposal({ sender: '' }, { fullName: '' })).toBe(false);
  });
});
