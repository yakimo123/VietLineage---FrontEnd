import { describe, expect, it } from 'vitest';
import {
  MAX_MONEY,
  checkPlanDraft,
  draftOf,
  draftTotal,
  itemAmount,
  newItem,
  planSchema,
  type ItemDraft,
  type PlanDraft,
} from './model';

/** The plan answer of BE 858aeb0 (docs/frontend/15-event-finance-integration.md §4/§12). */
const plan = {
  id: 501,
  clanId: 3,
  eventId: 88,
  version: 2,
  name: 'Kế hoạch giỗ cụ A',
  purpose: 'Tổ chức giỗ dòng họ',
  environment: 'SANDBOX',
  state: 'DRAFT',
  budgetRevision: 1,
  budgetTotal: 1200000,
  createdById: 9,
  approvedById: null,
  approvedAt: null,
  items: [
    {
      id: 602,
      version: 0,
      position: 1,
      name: 'Hương hoa',
      quantity: 1,
      unitCost: 200000,
      plannedAmount: 200000,
      workState: 'TODO',
    },
    {
      id: 601,
      version: 3,
      position: 0,
      name: 'Mâm cỗ',
      description: 'Chuẩn bị bữa ăn',
      quantity: 2,
      unitCost: 500000,
      plannedAmount: 1000000,
      assigneeId: 702,
      assigneeName: 'Người phụ trách',
      workState: 'IN_PROGRESS',
    },
  ],
};
const row = (patch: Partial<ItemDraft>): ItemDraft => ({ ...newItem(), ...patch });
const draft = (patch: Partial<PlanDraft> = {}): PlanDraft => ({
  name: 'Kế hoạch giỗ cụ A',
  purpose: 'Tổ chức giỗ dòng họ',
  environment: 'LIVE',
  items: [row({ name: 'Mâm cỗ', quantity: '2', unitCost: '500000' })],
  ...patch,
});

describe('event finance plan schema', () => {
  it('reads the documented plan, with optional fields left out or null', () => {
    const parsed = planSchema.parse(plan);
    expect(parsed.items.map((item) => item.assigneeId ?? null)).toEqual([null, 702]);
    expect(parsed.approvedAt).toBeNull();
  });
  it.each([
    ['money as text', { budgetTotal: '1200000' }],
    ['money with a fraction', { budgetTotal: 1200000.5 }],
    ['money beyond the server limit', { budgetTotal: MAX_MONEY + 1 }],
    ['a negative version', { version: -1 }],
    ['an unknown state', { state: 'SUBMITTED' }],
    ['an unknown kind of money', { environment: 'TEST' }],
    ['an unsafe id', { id: Number.MAX_SAFE_INTEGER + 2 }],
  ])('refuses %s', (_, patch) => {
    expect(planSchema.safeParse({ ...plan, ...patch }).success).toBe(false);
  });
  it('refuses an item with an unknown progress or a zero quantity', () => {
    const [first] = plan.items;
    for (const item of [
      { ...first, workState: 'BLOCKED' },
      { ...first, quantity: 0 },
    ])
      expect(planSchema.safeParse({ ...plan, items: [item] }).success).toBe(false);
  });
  it('opens an existing draft in its saved order, keeping each assignee', () => {
    const opened = draftOf(planSchema.parse(plan));
    expect(opened.items.map((item) => [item.name, item.quantity, item.assigneeId])).toEqual([
      ['Mâm cỗ', '2', 702],
      ['Hương hoa', '1', null],
    ]);
    expect(new Set(opened.items.map((item) => item.key)).size).toBe(2);
  });
});

describe('plan total', () => {
  it('adds quantity × unit cost like the server (documented example: 1.200.000 đ)', () => {
    const items = [
      { quantity: '2', unitCost: '500000' },
      { quantity: '1', unitCost: '200000' },
    ];
    expect(draftTotal(items)).toBe(1_200_000n);
  });
  it('stays exact beyond JavaScript safe integers', () => {
    expect(itemAmount({ quantity: '1000000', unitCost: String(MAX_MONEY) })).toBe(
      999_999_999_999_000_000n,
    );
  });
  it('leaves out rows that are not valid yet', () => {
    expect(itemAmount({ quantity: '', unitCost: '5' })).toBeNull();
    expect(itemAmount({ quantity: '1000001', unitCost: '5' })).toBeNull();
    expect(itemAmount({ quantity: '2', unitCost: '1000000000000' })).toBeNull();
    expect(
      draftTotal([
        { quantity: '3', unitCost: '' },
        { quantity: '3', unitCost: '7' },
      ]),
    ).toBe(21n);
  });
});

describe('plan draft check', () => {
  it('builds exactly the fields the server accepts, trimmed', () => {
    const result = checkPlanDraft(
      draft({
        name: '  Kế hoạch giỗ cụ A ',
        items: [
          row({
            name: ' Mâm cỗ ',
            description: ' Chuẩn bị bữa ăn ',
            quantity: '2',
            unitCost: '500000',
            assigneeId: 702,
          }),
          row({ name: 'Hương hoa', description: '   ', quantity: '1', unitCost: '200000' }),
        ],
      }),
    );
    expect(result).toEqual({
      ok: true,
      total: 1_200_000,
      input: {
        name: 'Kế hoạch giỗ cụ A',
        purpose: 'Tổ chức giỗ dòng họ',
        environment: 'LIVE',
        items: [
          {
            name: 'Mâm cỗ',
            description: 'Chuẩn bị bữa ăn',
            quantity: 2,
            unitCost: 500000,
            assigneeId: 702,
          },
          { name: 'Hương hoa', quantity: 1, unitCost: 200000 },
        ],
      },
    });
  });
  it('allows a free task (unit cost 0) while the total is above 0', () => {
    const result = checkPlanDraft(
      draft({
        items: [
          row({ name: 'Mâm cỗ', quantity: '2', unitCost: '500000' }),
          row({ name: 'Dọn nhà thờ', quantity: '1', unitCost: '0' }),
        ],
      }),
    );
    expect(result.ok && result.input.items[1]).toEqual({
      name: 'Dọn nhà thờ',
      quantity: 1,
      unitCost: 0,
    });
  });
  it('refuses a plan whose total is 0 or above the server limit', () => {
    const zero = checkPlanDraft(draft({ items: [row({ name: 'Dọn', unitCost: '0' })] }));
    expect(!zero.ok && zero.problems.total).toBe('Tổng dự toán phải lớn hơn 0 đồng.');
    const above = checkPlanDraft(
      draft({
        items: [
          row({ name: 'A', quantity: '1', unitCost: String(MAX_MONEY) }),
          row({ name: 'B', quantity: '1', unitCost: '1' }),
        ],
      }),
    );
    expect(!above.ok && above.problems.total).toBe('Tổng dự toán tối đa 999.999.999.999 đồng.');
  });
  it('marks each wrong field of each row', () => {
    const bad = row({ name: ' ', quantity: '0', unitCost: '', description: 'a\u0007b' });
    const result = checkPlanDraft(draft({ items: [row({ name: 'Mâm cỗ', unitCost: '1' }), bad] }));
    expect(!result.ok && result.problems.item).toEqual({
      [bad.key]: {
        name: 'Nhập tên hạng mục.',
        description: 'Viết liền một dòng, không dùng ký tự đặc biệt.',
        quantity: 'Từ 1 đến 1.000.000.',
        unitCost: 'Số nguyên đồng, tối đa 999.999.999.999.',
      },
    });
  });
  it.each([
    ['no name', { name: '' }, 'name', 'Nhập tên kế hoạch.'],
    ['a name over 255 characters', { name: 'a'.repeat(256) }, 'name', 'Tối đa 255 ký tự.'],
    [
      'a line break in the purpose',
      { purpose: 'Giỗ\ncụ' },
      'purpose',
      'Viết liền một dòng, không dùng ký tự đặc biệt.',
    ],
    [
      'no kind of money',
      { environment: null },
      'environment',
      'Chọn chế độ ghi nhận cho kế hoạch.',
    ],
    ['no items', { items: [] }, 'items', 'Thêm ít nhất một hạng mục.'],
    [
      'more than 100 items',
      { items: Array.from({ length: 101 }, () => row({ name: 'A', unitCost: '1' })) },
      'items',
      'Tối đa 100 hạng mục.',
    ],
  ] as const)('refuses %s', (_, patch, field, message) => {
    const result = checkPlanDraft(draft(patch as Partial<PlanDraft>));
    expect(!result.ok && result.problems[field]).toBe(message);
  });
});
