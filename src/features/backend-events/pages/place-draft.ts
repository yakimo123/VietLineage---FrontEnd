import type { LocationInput, PlaceDetail, ServerLocation } from '../model';

/** A place being typed: the clan's own record of where gatherings happen. */
export type PlaceDraft = {
  name: string;
  locationType: LocationInput['locationType'];
  visibility: LocationInput['visibility'];
  address: string;
  commune: string;
  district: string;
  province: string;
  description: string;
  /** Filled only from the map lookup, never typed: both or neither. */
  latitude: number | null;
  longitude: number | null;
};

export const emptyPlace: PlaceDraft = {
  name: '',
  locationType: 'CLAN_TEMPLE',
  visibility: 'MEMBERS_ONLY',
  address: '',
  commune: '',
  district: '',
  province: '',
  description: '',
  latitude: null,
  longitude: null,
};

export function placeDraftOf(location: ServerLocation): PlaceDraft {
  const pinned = location.latitude != null && location.longitude != null;
  return {
    name: location.name,
    locationType: location.locationType,
    visibility: location.visibility,
    address: location.address ?? '',
    commune: location.commune ?? '',
    district: location.district ?? '',
    province: location.province ?? '',
    description: location.description ?? '',
    latitude: pinned ? location.latitude! : null,
    longitude: pinned ? location.longitude! : null,
  };
}

/** Why the place cannot be saved yet, in words for the form; empty when it can. */
export function placeProblem(place: PlaceDraft) {
  const name = place.name.trim();
  if (name.length < 2) return 'Tên địa điểm cần ít nhất 2 ký tự.';
  if (name.length > 255) return 'Tên địa điểm tối đa 255 ký tự.';
  if (place.description.trim().length > 255) return 'Ghi chú tối đa 255 ký tự.';
  return '';
}

/** The full record the server stores; blank text becomes "not recorded". */
export function placeInput(place: PlaceDraft): LocationInput {
  const text = (value: string) => value.trim() || null;
  const pinned = place.latitude !== null && place.longitude !== null;
  return {
    name: place.name.trim(),
    locationType: place.locationType,
    visibility: place.visibility,
    address: text(place.address),
    commune: text(place.commune),
    district: text(place.district),
    province: text(place.province),
    description: text(place.description),
    latitude: pinned ? place.latitude : null,
    longitude: pinned ? place.longitude : null,
  };
}

/**
 * Fill the form from a map pick. A name the owner already typed is kept; the address parts
 * and the pin come from the map, and a pick without coordinates removes an older pin.
 */
export function withPicked(place: PlaceDraft, picked: PlaceDetail): PlaceDraft {
  const pinned = picked.latitude != null && picked.longitude != null;
  return {
    ...place,
    name: place.name.trim() ? place.name : (picked.name ?? ''),
    address: picked.formattedAddress ?? place.address,
    commune: picked.commune ?? '',
    district: picked.district ?? '',
    province: picked.province ?? place.province,
    latitude: pinned ? picked.latitude! : null,
    longitude: pinned ? picked.longitude! : null,
  };
}

/** Did the owner change anything compared with the stored place? */
export function placeChanged(place: PlaceDraft, stored: ServerLocation) {
  return JSON.stringify(placeInput(place)) !== JSON.stringify(placeInput(placeDraftOf(stored)));
}
