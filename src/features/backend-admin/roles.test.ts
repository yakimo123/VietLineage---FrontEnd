import { describe, expect, it } from 'vitest';
import { roleHint, roleText } from './roles';

describe('a clan title says what it lets a person do in this version (round 7, P0-4)', () => {
  it('names the one extra task of a manager and says an administrator title is a title only', () => {
    expect(roleHint('CLAN_MANAGER')).toMatch(/xem và xử lý phản ánh/);
    expect(roleHint('CLAN_ADMINISTRATOR')).toMatch(/chỉ là danh xưng, chưa có quyền ghi riêng/);
    expect(roleHint('CLAN_ADMINISTRATOR')).not.toMatch(/phản ánh/);
  });

  it('says that profiles, proposals and events stay with the clan owner', () => {
    for (const code of ['CLAN_MANAGER', 'CLAN_ADMINISTRATOR'])
      expect(roleHint(code), code).toMatch(
        /Thêm, sửa hồ sơ, duyệt đề xuất và sự kiện vẫn do chủ dòng họ làm/,
      );
  });

  it('keeps a plain member to reading and sending, under the same names', () => {
    expect(roleHint('CLAN_MEMBER')).toMatch(/gửi đề xuất chỉnh sửa và phản ánh/);
    expect(roleText('CLAN_MANAGER')).toBe('Quản lý dòng họ');
    expect(roleText('CLAN_ADMINISTRATOR')).toBe('Quản trị dòng họ');
    expect(roleHint('UNKNOWN_TITLE')).toBe('');
  });
});
