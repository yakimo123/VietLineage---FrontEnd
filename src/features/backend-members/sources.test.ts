import { describe, expect, it } from 'vitest';
import { sourceTypeLabel } from './sources';

describe('source kind labels', () => {
  it('names the kinds offered in forms', () => {
    expect(sourceTypeLabel('GIA_PHA')).toBe('Gia phả, tộc phả');
    expect(sourceTypeLabel('LOI_KE')).toBe('Lời kể của người thân');
  });

  it('keeps a kind typed in words and hides bare codes from other tools', () => {
    expect(sourceTypeLabel('Sổ hộ khẩu cũ')).toBe('Sổ hộ khẩu cũ');
    expect(sourceTypeLabel('DEMO')).toBe('Nguồn khác');
    expect(sourceTypeLabel('BIRTH_CERT_2')).toBe('Nguồn khác');
  });
});
