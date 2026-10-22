import { describe, expect, it } from 'vitest';
import type { ServerLocation } from '../model';
import {
  emptyPlace,
  placeChanged,
  placeDraftOf,
  placeInput,
  placeProblem,
  withPicked,
} from './place-draft';

const temple: ServerLocation = {
  id: 1,
  clanId: 3,
  name: 'Nhà thờ họ Lê Đình',
  locationType: 'CLAN_TEMPLE',
  visibility: 'MEMBERS_ONLY',
  address: 'Xóm Đông',
  commune: 'Xã Tiên Điền',
  district: 'Huyện Nghi Xuân',
  province: 'Hà Tĩnh',
  description: null,
  latitude: null,
  longitude: null,
};

describe('clan place drafts', () => {
  it('sends the whole record, blanks as not recorded and the pin only as a pair', () => {
    expect(placeInput({ ...emptyPlace, name: '  Khu mộ tổ ', province: ' ' })).toEqual({
      name: 'Khu mộ tổ',
      locationType: 'CLAN_TEMPLE',
      visibility: 'MEMBERS_ONLY',
      address: null,
      commune: null,
      district: null,
      province: null,
      description: null,
      latitude: null,
      longitude: null,
    });
    expect(
      placeInput({ ...emptyPlace, name: 'Nhà tổ', latitude: 18.6, longitude: null }),
    ).toMatchObject({ latitude: null, longitude: null });
  });

  it('reads a stored place back without inventing changes', () => {
    const draft = placeDraftOf(temple);
    expect(draft.address).toBe('Xóm Đông');
    expect(placeChanged(draft, temple)).toBe(false);
    expect(placeChanged({ ...draft, name: 'Nhà thờ họ Lê Đình (chi trưởng)' }, temple)).toBe(true);
    // Trailing spaces alone are not a change the server would store.
    expect(placeChanged({ ...draft, address: 'Xóm Đông  ' }, temple)).toBe(false);
  });

  it('fills the address from a map pick but keeps a name already typed', () => {
    const typed = { ...emptyPlace, name: 'Nhà thờ chi hai', province: 'Nghệ An' };
    const picked = withPicked(typed, {
      placeId: 'demo',
      name: 'Nhà thờ họ Lê Đình',
      formattedAddress: 'Thôn Đông, xã Tiên Điền',
      commune: 'Xã Tiên Điền',
      district: null,
      province: 'Hà Tĩnh',
      latitude: 18.6537,
      longitude: 105.7612,
    });
    expect(picked).toMatchObject({
      name: 'Nhà thờ chi hai',
      address: 'Thôn Đông, xã Tiên Điền',
      commune: 'Xã Tiên Điền',
      district: '',
      province: 'Hà Tĩnh',
      latitude: 18.6537,
      longitude: 105.7612,
    });
    // A pick without coordinates removes an older pin instead of keeping a wrong one.
    expect(withPicked(picked, { placeId: 'x', latitude: null, longitude: null })).toMatchObject({
      latitude: null,
      longitude: null,
    });
  });

  it('explains what blocks saving in plain words', () => {
    expect(placeProblem({ ...emptyPlace, name: 'A' })).toMatch(/ít nhất 2 ký tự/);
    expect(placeProblem({ ...emptyPlace, name: 'Nhà tổ', description: 'x'.repeat(256) })).toMatch(
      /255/,
    );
    expect(placeProblem({ ...emptyPlace, name: 'Nhà tổ' })).toBe('');
  });
});
