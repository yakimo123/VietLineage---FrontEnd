import { expect, test } from '@playwright/test';
import {
  answer,
  expectNoSideScroll,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted biological-parent proposal contracts; no live backend writes.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

for (const hidden of [false, true]) {
  test(`both proposal screens show the second parent${hidden ? ' with a private fallback' : ''}`, async ({
    page,
  }, testInfo) => {
    const rec = recording('owner');
    const errors = watchConsole(page);
    const proposal = {
      id: 91,
      version: 0,
      treeId: 3,
      proposerId: rec.meta.user.id,
      action: 'CREATE_RELATIONSHIP',
      title: 'Bổ sung cha mẹ ruột theo sổ gia đình',
      description: 'Đối chiếu bản chép gia đình thử nghiệm.',
      status: 'PENDING',
      payloadJson: JSON.stringify({
        fromMemberId: 9,
        toMemberId: 18,
        otherParentId: hidden ? 999 : 12,
        relationshipType: 'PARENT_CHILD',
        parentageKind: 'BIOLOGICAL',
        parentRole: 'FATHER',
        visibility: 'MEMBERS_ONLY',
        sourceNote: 'Sổ gia đình thử nghiệm, trang 12.',
      }),
    };
    const traffic = await serve(page, rec, {
      'GET /family-trees/3/proposals': answer(200, paged([proposal], 100)),
    });
    await signIn(page, rec);
    const otherParent = hidden ? 'Người trong cây' : 'Nguyễn Thị Mai';
    const sentence = `Lê Đình Hòa và ${otherParent} là cha mẹ ruột của Lê Đình Khang`;

    await go(page, '/requests?tab=proposals');
    const sent = page.locator('.requests-report').filter({ hasText: proposal.title });
    await expect(sent.getByRole('heading', { name: sentence })).toBeVisible();
    await sent.getByText(/Nội dung đã đề xuất/).click();
    await expect(sent.getByRole('row', { name: `Cha/mẹ còn lại ${otherParent}` })).toBeVisible();
    await expectNoSideScroll(page);
    if (!hidden) await sent.screenshot({ path: testInfo.outputPath('sent-parentage.png') });

    await go(page, '/administration/approvals');
    const review = page.locator('.admin-proposal').filter({ hasText: proposal.title });
    await expect(review.locator('.api-relation-proposal')).toContainText(
      hidden ? sentence.replace('Người trong cây', 'Hồ sơ trong cây') : sentence,
    );
    await expect(review.getByRole('button', { name: 'Phê duyệt', exact: true })).toBeVisible();
    await expectNoSideScroll(page);
    if (!hidden) await review.screenshot({ path: testInfo.outputPath('review-parentage.png') });
    if (hidden) await expect(review).not.toContainText('999');
    expect(traffic.writes).toEqual([]);
    expect(traffic.misses).toEqual([]);
    expect(traffic.unauthorized).toEqual([]);
    expect(errors).toEqual([]);
  });
}
