/** Remove stale errors when an array field (agenda) changes, including removed rows. */
export function clearEventFieldErrors(errors: Record<string, string>, field: string) {
  return Object.fromEntries(
    Object.entries(errors).filter(([name]) => name !== field && !name.startsWith(`${field}.`)),
  );
}

export function eventFieldErrorId(field: string) {
  return `event-error-${field.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}
