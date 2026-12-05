import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { HomeFaq, HomeOwnershipMatrix, showcaseTabs } from './HomeShowcase';

/** The home page copy a visitor can read: the FAQ, the ownership list and every showcase tab. */
const homeCopy = [
  renderToStaticMarkup(createElement(HomeFaq)),
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(HomeOwnershipMatrix))),
  ...showcaseTabs.flatMap((tab) => [tab.summary, ...tab.bullets]),
].join(' ');

describe('the home page promises only what this version does (round 7)', () => {
  it('says only the clan owner approves changes to the tree (P0-4)', () => {
    expect(homeCopy).not.toMatch(/Quản lý được ủy quyền/);
    expect(homeCopy).toMatch(/Chỉ Chủ dòng họ mới có quyền phê duyệt cập nhật vào cây chính thức/);
  });

  it('does not call the activity log complete (P0-8)', () => {
    expect(homeCopy).not.toMatch(/ghi nhận đầy đủ/i);
    expect(homeCopy).toMatch(/Nhật ký hoạt động ghi lại ai sửa, ai duyệt và thời điểm thực hiện/);
    expect(homeCopy).toMatch(/Nhật ký hoạt động ghi lại ai thay đổi gia phả và vào lúc nào/);
  });
});
