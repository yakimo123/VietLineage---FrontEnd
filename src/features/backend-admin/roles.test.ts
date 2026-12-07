import { describe, expect, it } from 'vitest';
import { roleHint, roleText } from './roles';

describe('a clan title says what it lets a person do in this version (round 7, P0-4)', () => {
  it('describes the owner role and manager permissions', () => {
    expect(roleHint('CLAN_MANAGER')).toMatch(/xem và xử lý phản ánh/);
    expect(roleHint('CLAN_ADMINISTRATOR')).toMatch(/Chủ dòng họ duy nhất/);
    expect(roleHint('CLAN_ADMINISTRATOR')).toMatch(/Chuyển quyền sở hữu/);
  });

  it('keeps genealogy approval and finance with the owner', () => {
    expect(roleHint('CLAN_MANAGER')).toContain('Được thêm, sửa hồ sơ thành viên');
    expect(roleHint('CLAN_MANAGER')).toContain('tài chính vẫn do chủ dòng họ làm');
  });

  it('keeps a plain member to reading and sending, under the same names', () => {
    expect(roleHint('CLAN_MEMBER')).toMatch(/gửi đề xuất chỉnh sửa và phản ánh/);
    expect(roleText('CLAN_MANAGER')).toBe('Quản lý dòng họ');
    expect(roleText('CLAN_ADMINISTRATOR')).toBe('Quản trị dòng họ');
    expect(roleHint('UNKNOWN_TITLE')).toBe('');
  });
});
