import { describe, expect, it } from 'vitest';
import { readableKinship } from './kinship-text';

describe('specific kinship labels', () => {
  it.each([
    ['cậu họ (em họ của mẹ)', 'cậu'],
    ['bác họ hoặc cậu họ (người nam cùng thế hệ (chưa rõ thứ bậc) họ của mẹ)', 'bác hoặc cậu'],
    ['ông bác họ hoặc ông chú họ (anh họ của ông nội)', 'ông bác hoặc ông chú'],
    ['dì họ (chị họ của mẹ)', 'dì'],
    ['cháu họ', 'cháu'],
    ['anh họ của chồng', 'anh của chồng'],
    ['họ hàng cùng thế hệ (chưa rõ thứ bậc)', 'họ hàng cùng thế hệ (chưa rõ thứ bậc)'],
    ['cậu họ (em họ của mẹ) (quan hệ lịch sử)', 'cậu (theo quan hệ trước đây)'],
    [
      'bác (anh của cha) (tuyến gia đình được ghi nhận: nuôi)',
      'bác (tuyến gia đình được ghi nhận: nuôi)',
    ],
  ])(
    'shortens the address %s without changing its alternatives or family context',
    (input, expected) => {
      expect(readableKinship(input)).toBe(expected);
    },
  );

  it('preserves the server grandchild and opposite-direction spouse labels', () => {
    expect(readableKinship('cháu dâu')).toBe('cháu dâu');
    expect(readableKinship('ông ngoại của chồng')).toBe('ông ngoại của chồng');
    expect(readableKinship('vợ của anh')).toBe('vợ của anh');
    expect(readableKinship('em của chồng')).toBe('em của chồng');
  });

  it('does not invent a gender when an intermediate spouse is unknown', () => {
    expect(readableKinship('con của phối ngẫu (chưa rõ giới tính)')).toBe(
      'con của phối ngẫu (chưa rõ giới tính)',
    );
    expect(readableKinship('phối ngẫu (chưa rõ giới tính) của cháu')).toBe(
      'người kết hôn (chưa rõ giới tính) của cháu',
    );
  });
});
