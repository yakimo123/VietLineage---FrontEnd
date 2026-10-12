import { describe, expect, it } from 'vitest';
import { administrationFixture, defaultPublicPage } from './data';
import { createAdministrationRepository, publicPageSchema } from './repository';
import { csvValue } from './components';
import type { AdministrationState } from './types';

function makeRepository(initial: unknown = null, writable = true) {
  let stored: unknown = structuredClone(initial);
  const repository = createAdministrationRepository({
    load: () => structuredClone(stored),
    save: (state) => {
      if (!writable) return false;
      stored = structuredClone(state);
      return true;
    },
  });
  return { repository, readStored: () => stored as AdministrationState | null };
}

describe('administration development repository', () => {
  it('records the actual acting account rather than a fixed demo identity', async () => {
    let saved: unknown = null;
    const repository = createAdministrationRepository(
      {
        load: () => saved,
        save: (value) => {
          saved = value;
          return true;
        },
      },
      true,
      'Tài khoản quản trị mới',
    );
    const state = await repository.review(
      'YC-2026-001',
      'rejected',
      'Cần bổ sung nguồn đối chiếu.',
      true,
    );
    expect(state.proposals[0].reviewer).toBe('Tài khoản quản trị mới');
    expect(state.activity[0].actor).toBe('Tài khoản quản trị mới');
  });
  it('loads isolated fictional fixtures and recovers invalid storage', async () => {
    const { repository } = makeRepository({ version: 'invalid' });
    const state = await repository.read();
    expect(state.committee).toHaveLength(7);
    state.committee[0].name = 'Không được sửa bản fixture';
    expect((await repository.read()).committee[0].name).toBe('Trần Thị Lan');
  });
  it('requires explicit review confirmation', async () => {
    const { repository, readStored } = makeRepository();
    await expect(repository.review('YC-2026-001', 'approved', '', false)).rejects.toThrow(
      'Cần xác nhận',
    );
    expect(readStored()).toBeNull();
  });
  it('does not save a decision or activity when the reviewer submitted the proposal', async () => {
    const initial = structuredClone(administrationFixture);
    initial.proposals[0].senderId = 'same-account';
    initial.proposals[0].sender = 'Tên trước đây';
    let writes = 0;
    const repository = createAdministrationRepository(
      {
        load: () => initial,
        save: () => {
          writes += 1;
          return true;
        },
      },
      true,
      'Tên mới của quản trị viên',
      'same-account',
    );
    await expect(repository.review(initial.proposals[0].id, 'approved', '', true)).rejects.toThrow(
      'Không thể tự xử lý',
    );
    expect(writes).toBe(0);
    expect(initial.proposals[0].status).toBe('pending');
  });
  it('requires an actionable rejection reason', async () => {
    const { repository } = makeRepository();
    await expect(repository.review('YC-2026-001', 'rejected', '  sai ', true)).rejects.toThrow(
      'ít nhất 10 ký tự',
    );
  });
  it('records a review once with a matching audit entry', async () => {
    const { repository } = makeRepository();
    const state = await repository.review('YC-2026-001', 'approved', 'Đã xem thông tin mẫu.', true);
    expect(state.proposals[0].status).toBe('approved');
    expect(state.proposals[0].reviewedAt).toBeDefined();
    expect(state.activity[0].proposalId).toBe('YC-2026-001');
    expect(state.activity).toHaveLength(administrationFixture.activity.length + 1);
    await expect(
      repository.review('YC-2026-001', 'rejected', 'Thông tin cần kiểm tra thêm.', true),
    ).rejects.toThrow('Không thể ghi đè');
  });
  it('retains the reason and rejected result in audit history', async () => {
    const { repository } = makeRepository();
    const state = await repository.review(
      'YC-2026-002',
      'rejected',
      '  Thiếu nguồn minh chứng hợp lệ.  ',
      true,
    );
    expect(state.proposals.find((proposal) => proposal.id === 'YC-2026-002')?.reason).toBe(
      'Thiếu nguồn minh chứng hợp lệ.',
    );
    expect(state.activity[0].result).toBe('rejected');
  });
  it('deduplicates supported direct permissions and audits role changes', async () => {
    const { repository } = makeRepository();
    const state = await repository.updatePerson('staff-ha', {
      role: 'deputy',
      permissions: ['tree.read', 'tree.read', 'members.read'],
    });
    expect(state.committee.find((person) => person.id === 'staff-ha')?.permissions).toEqual([
      'tree.read',
      'members.read',
    ]);
    expect(state.activity[0].importance).toBe('security');
  });
  it('does not change inactive committee records', async () => {
    const initial = structuredClone(administrationFixture);
    initial.committee[0].status = 'ended';
    const { repository } = makeRepository(initial);
    await expect(
      repository.updatePerson(initial.committee[0].id, { role: 'elder', permissions: [] }),
    ).rejects.toThrow('không còn trong nhiệm kỳ');
  });
  it('does not duplicate an existing active committee member', async () => {
    const { repository } = makeRepository();
    await expect(
      repository.addPerson({
        memberId: 'an',
        name: 'Nguyễn Đình An',
        generation: 3,
        role: 'deputy',
      }),
    ).rejects.toThrow('đã có trong ban liên lạc');
  });
  it('adds a candidate and assigns only baseline direct permissions', async () => {
    const { repository } = makeRepository();
    const state = await repository.addPerson({
      memberId: 'nam',
      name: 'Phạm Hoài Nam',
      generation: 3,
      role: 'ceremony',
    });
    expect(state.committee.at(-1)?.permissions).toEqual(['tree.read', 'members.read']);
    expect(state.committee.at(-1)?.term).toBe('2025–2030');
  });
  it('saves a draft without publishing it', async () => {
    const { repository } = makeRepository();
    const draft = { ...structuredClone(defaultPublicPage), slogan: 'Câu đối bản nháp' };
    const state = await repository.savePublicPage(draft, false);
    expect(state.draft.slogan).toBe('Câu đối bản nháp');
    expect(state.published.slogan).toBe(defaultPublicPage.slogan);
    expect(state.publishedAt).toBeNull();
  });
  it('publishes a separate immutable local copy and preserves it when resetting the draft', async () => {
    const { repository } = makeRepository();
    const config = {
      ...structuredClone(defaultPublicPage),
      slug: 'nguyen-dinh-moi',
      slogan: 'Nội dung đã áp dụng',
    };
    const state = await repository.savePublicPage(config, true);
    config.sections[0].content = 'Thay đổi ngoài repository';
    expect(state.published.sections[0].content).toBe(defaultPublicPage.sections[0].content);
    const reset = await repository.resetPublicDraft();
    expect(reset.draft.slug).toBe(defaultPublicPage.slug);
    expect(reset.published.slug).toBe('nguyen-dinh-moi');
    expect(reset.publishedAt).not.toBeNull();
  });
  it('does not report success if browser storage fails', async () => {
    const { repository, readStored } = makeRepository(null, false);
    await expect(repository.review('YC-2026-001', 'approved', '', true)).rejects.toThrow(
      'Không lưu được',
    );
    expect(readStored()).toBeNull();
  });
  it('records a review from the member adapter without fabricating a new proposal', async () => {
    const { repository } = makeRepository();
    const state = await repository.recordMemberReview({
      proposalId: 'edit-001',
      target: 'Nguyễn Đình An',
      decision: 'approved',
      reason: 'Đã đối chiếu',
      fields: [{ label: 'Nghề nghiệp', before: 'Kỹ sư', after: 'Giáo viên' }],
    });
    expect(state.proposals).toHaveLength(3);
    expect(state.activity[0].proposalId).toBe('edit-001');
  });
});

describe('public page config boundary', () => {
  it('accepts the complete default public design', () => {
    expect(publicPageSchema.safeParse(defaultPublicPage).success).toBe(true);
  });
  it('rejects executable/remote asset URLs and invalid slugs', () => {
    expect(
      publicPageSchema.safeParse({ ...defaultPublicPage, cover: 'javascript:alert(1)' }).success,
    ).toBe(false);
    expect(
      publicPageSchema.safeParse({ ...defaultPublicPage, logo: 'https://example.com/private.png' })
        .success,
    ).toBe(false);
    expect(publicPageSchema.safeParse({ ...defaultPublicPage, slug: '../quan-tri' }).success).toBe(
      false,
    );
  });
  it('rejects future establishment years and duplicate content sections', () => {
    expect(
      publicPageSchema.safeParse({
        ...defaultPublicPage,
        foundedYear: new Date().getFullYear() + 1,
      }).success,
    ).toBe(false);
    const sections = structuredClone(defaultPublicPage.sections);
    sections[1].id = sections[0].id;
    expect(publicPageSchema.safeParse({ ...defaultPublicPage, sections }).success).toBe(false);
  });
  it('escapes CSV quoting and spreadsheet formula prefixes', () => {
    expect(csvValue('=SUM(A1)')).toBe('"\'=SUM(A1)"');
    expect(csvValue('Nội dung "trích dẫn"')).toBe('"Nội dung ""trích dẫn"""');
  });
  it.each([' =SUM(A1)', '\t+cmd', '\r\n@SUM(A1)', '\uFEFF-CMD', '\u00a0=HYPERLINK("x")'])(
    'neutralizes formula prefixes hidden after leading whitespace: %s',
    (value) => expect(csvValue(value)).toBe(`"'${value.replace(/"/g, '""')}"`),
  );
  it('preserves benign whitespace, multiline text and internal operators', () => {
    expect(csvValue('  Nguyễn Đình An')).toBe('"  Nguyễn Đình An"');
    expect(csvValue('Đời 2 + 3\nGhi chú')).toBe('"Đời 2 + 3\nGhi chú"');
  });
});
