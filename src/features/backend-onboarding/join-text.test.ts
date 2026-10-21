import { describe, expect, it } from 'vitest';
import {
  clanCodeProblem,
  clanMatches,
  inviteCodeProblem,
  normaliseInviteCode,
  suggestClanCode,
} from './join-text';

describe('join helpers', () => {
  it('normalises pasted invitation codes', () => {
    expect(normaliseInviteCode(' 7a0b 1202-76d3 ')).toBe('7A0B120276D3');
    expect(inviteCodeProblem('7A0B120276D3')).toBeNull();
    expect(inviteCodeProblem('')).toMatch(/nhập mã/);
    expect(inviteCodeProblem('ABC')).toMatch(/12 chữ và số/);
  });

  it('suggests a readable clan code', () => {
    expect(suggestClanCode('Dòng họ Lê Đình Hà Tĩnh')).toBe('LE-DINH-HA-TINH');
    expect(suggestClanCode('Họ Nguyễn Văn')).toBe('NGUYEN-VAN');
    expect(suggestClanCode('Trần (chi 2)')).toBe('TRAN-CHI-2');
    expect(clanCodeProblem('LE-DINH')).toBeNull();
    expect(clanCodeProblem('le dinh')).toMatch(/chữ in hoa/);
    expect(clanCodeProblem('L')).toMatch(/ít nhất 2/);
  });

  it('finds clans by name, code or place without accents', () => {
    const clan = { name: 'Dòng họ Lê Đình', code: 'LE-DINH', description: 'Quê gốc Hà Tĩnh' };
    expect(clanMatches(clan, 'le dinh', '')).toBe(true);
    expect(clanMatches(clan, 'Lê', 'ha tinh')).toBe(true);
    expect(clanMatches(clan, 'nguyen', '')).toBe(false);
  });
});
