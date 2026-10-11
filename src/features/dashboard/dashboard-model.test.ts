import { describe, expect, it } from 'vitest';
import { events } from '@/features/events/data';
import { upcomingPublishedEvents } from './dashboard-model';

describe('dashboard event summary', () => {
  const event = events.find((item) => item.id === 'gio-to-2026')!;
  it('does not count unpublished drafts as upcoming for managers', () => {
    const draft = { ...event, id: 'draft', publication: 'draft' as const };
    expect(upcomingPublishedEvents([draft, event], new Date(2026, 9, 1))).toEqual([event]);
  });
  it('removes an event at its start and does not mutate repository data', () => {
    const items = [event];
    expect(upcomingPublishedEvents(items, new Date(2026, 9, 18, 8))).toEqual([]);
    expect(items).toEqual([event]);
  });
});
