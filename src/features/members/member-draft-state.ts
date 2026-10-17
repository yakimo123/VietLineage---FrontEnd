import type { MemberFormValues } from './schema';

type MemberDraftExtras = {
  portraitDataUrl?: string;
  familyVisibility?: 'family' | 'private';
  reason?: string;
  evidenceName?: string;
};

/** Compare every editable value, including controls outside react-hook-form. */
export function memberDraftSnapshot(
  values: Partial<MemberFormValues>,
  extras: MemberDraftExtras = {},
) {
  return {
    fullName: values.fullName ?? '',
    gender: values.gender ?? 'male',
    birthDate: values.birthDate ?? '',
    deathDate: values.deathDate ?? '',
    generation: values.generation ?? '',
    hometown: values.hometown ?? '',
    occupation: values.occupation ?? '',
    biography: values.biography ?? '',
    fatherId: values.fatherId ?? '',
    motherId: values.motherId ?? '',
    spouseId: values.spouseId ?? '',
    portraitDataUrl: extras.portraitDataUrl ?? '',
    familyVisibility: extras.familyVisibility ?? 'family',
    reason: extras.reason ?? '',
    evidenceName: extras.evidenceName ?? '',
  };
}

export function memberDraftChanged(
  current: ReturnType<typeof memberDraftSnapshot>,
  saved: ReturnType<typeof memberDraftSnapshot>,
) {
  // Do not stringify a potentially 1 MB portrait on each text-field change.
  return (Object.keys(saved) as (keyof typeof saved)[]).some(
    (field) => current[field] !== saved[field],
  );
}
