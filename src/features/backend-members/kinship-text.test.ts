import { describe, expect, it } from 'vitest';
import { readableKinship } from './kinship-text';

describe('specific kinship labels', () => {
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
