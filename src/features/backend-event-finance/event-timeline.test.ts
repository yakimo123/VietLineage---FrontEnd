import { describe, expect, it } from 'vitest';
import type { Campaign } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import type { Plan } from './model';
import { buildEventTimeline } from './event-timeline';

function sampleEvent(patch: Partial<ServerEvent> = {}): ServerEvent {
  return {
    id: 1,
    clanId: 10,
    organizerId: 5,
    responsibleUserId: null,
    responsibleName: null,
    name: 'Giỗ cụ tổ',
    description: null,
    type: 'MEMORIAL',
    status: 'PUBLISHED',
    startTime: '2026-12-13T08:00:00',
    endTime: '2026-12-13T14:00:00',
    relatedMemberId: null,
    relatedTreeId: null,
    locationId: null,
    version: 1,
    timeZone: 'Asia/Ho_Chi_Minh',
    createdAt: '2026-11-26T09:00:00Z',
    updatedAt: null,
    ...patch,
  };
}

function samplePlan(patch: Partial<Plan> = {}): Plan {
  return {
    id: 2,
    clanId: 10,
    eventId: 1,
    version: 1,
    name: 'Dự toán giỗ tổ',
    purpose: 'Chuẩn bị lễ giỗ',
    environment: 'LIVE',
    state: 'FUNDRAISING',
    budgetRevision: 1,
    budgetTotal: 1_500_000,
    createdById: 5,
    approvedById: 5,
    approvedAt: '2026-11-27T08:30:00',
    settledById: null,
    settledAt: null,
    items: [
      {
        id: 11,
        version: 0,
        position: 0,
        name: 'Mâm cỗ',
        description: null,
        quantity: 2,
        unitCost: 500_000,
        plannedAmount: 1_000_000,
        assigneeId: null,
        assigneeName: null,
        workState: 'DONE',
      },
      {
        id: 12,
        version: 0,
        position: 1,
        name: 'Hương hoa',
        description: null,
        quantity: 1,
        unitCost: 500_000,
        plannedAmount: 500_000,
        assigneeId: null,
        assigneeName: null,
        workState: 'IN_PROGRESS',
      },
    ],
    ...patch,
  };
}

function sampleCampaign(patch: Partial<Campaign> = {}): Campaign {
  return {
    id: 30,
    clanId: 10,
    version: 1,
    status: 'OPEN',
    name: 'Quyên góp giỗ tổ',
    purpose: 'Ủng hộ tổ chức giỗ',
    cancellationRules: null,
    supportContact: null,
    currency: 'VND',
    targetAmount: 1_500_000,
    eventId: 1,
    fundAccountVersionId: null,
    fundAccountVersion: null,
    opensAt: '2026-11-28T08:00:00',
    closesAt: '2026-12-10T18:00:00',
    openedAt: '2026-11-28T08:00:00',
    closedAt: null,
    cancelledAt: null,
    cancelReason: null,
    ...patch,
  };
}

describe('buildEventTimeline', () => {
  it('shows active fundraising window, item progress, and upcoming event date', () => {
    const model = buildEventTimeline(
      sampleEvent(),
      samplePlan(),
      [sampleCampaign()],
      '2026-12-01T10:00:00',
    );
    expect(model.steps.map((s) => [s.id, s.state])).toEqual([
      ['plan', 'done'],
      ['fundraising', 'current'],
      ['preparation', 'current'],
      ['event', 'upcoming'],
      ['settlement', 'upcoming'],
    ]);
    expect(model.steps[1]?.windowLabel).toBe('28/11 – 10/12/2026');
    expect(model.steps[2]?.windowLabel).toBe('Xong 1/2');
    expect(model.steps[3]?.windowLabel).toBe('13/12/2026 · 08:00–14:00');
    expect(model.fundraisingOverdue).toBe(false);
    expect(model.missingAutoCloseDate).toBe(false);
  });

  it('flags overdue fundraising when campaign closesAt has passed while still open', () => {
    const model = buildEventTimeline(
      sampleEvent(),
      samplePlan(),
      [sampleCampaign()],
      '2026-12-11T09:00:00',
    );
    expect(model.fundraisingOverdue).toBe(true);
    expect(model.steps[1]?.detail).toBe('Đã quá hạn đóng góp');
  });

  it('marks missingAutoCloseDate when fundraising is active without campaign closesAt', () => {
    const model = buildEventTimeline(
      sampleEvent(),
      samplePlan(),
      [sampleCampaign({ closesAt: null })],
      '2026-12-01T10:00:00',
    );
    expect(model.missingAutoCloseDate).toBe(true);
  });

  it('marks all 5 steps done once settled after event completion', () => {
    const settled = samplePlan({
      state: 'SETTLED',
      settledAt: '2026-12-14T16:00:00',
      items: samplePlan().items.map((item) => ({ ...item, workState: 'DONE' })),
    });
    const model = buildEventTimeline(sampleEvent(), settled, [], '2026-12-15T09:00:00');
    expect(model.steps.every((s) => s.state === 'done')).toBe(true);
    expect(model.steps[4]?.windowLabel).toBe('14/12/2026');
  });

  it('marks cancelled events clearly without pretending progress', () => {
    const model = buildEventTimeline(
      sampleEvent({ status: 'CANCELLED' }),
      null,
      [],
      '2026-12-01T10:00:00',
    );
    expect(model.steps.every((s) => s.state === 'cancelled')).toBe(true);
  });
});
