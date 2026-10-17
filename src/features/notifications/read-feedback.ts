import type { ReadNotificationVariables } from './repository';

export type ReadFeedbackRecord = {
  id: number;
  submittedAt: number;
  status: 'idle' | 'pending' | 'success' | 'error';
  paused: boolean;
  variables: ReadNotificationVariables | undefined;
  error: unknown;
};

/** A later write only supersedes feedback for the IDs it actually includes. */
export function unresolvedReadFeedback(records: ReadFeedbackRecord[]) {
  const newest = new Map<string, number>();
  const ordered = [...records].sort((a, b) => a.submittedAt - b.submittedAt || a.id - b.id);
  for (const record of ordered) {
    for (const id of record.variables?.ids ?? []) newest.set(id, record.id);
  }
  return ordered.flatMap((record) => {
    if (!record.variables?.opening || (record.status !== 'pending' && record.status !== 'error'))
      return [];
    const ids = record.variables.ids.filter((id) => newest.get(id) === record.id);
    return ids.length ? [{ ...record, variables: { ...record.variables, ids } }] : [];
  });
}
