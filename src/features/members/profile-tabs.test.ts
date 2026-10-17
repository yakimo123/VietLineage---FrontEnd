import { describe, expect, it } from 'vitest';
import { resolveProfileTab } from './profile-tabs';

describe('profile tab URL state', () => {
  it.each(['overview', 'story', 'photos', 'timeline'])('accepts only the known tab %s', (tab) => {
    expect(resolveProfileTab(tab, false)).toBe(tab);
  });
  it('defaults to a living overview or deceased story without keeping another member local state', () => {
    expect(resolveProfileTab(null, false)).toBe('overview');
    expect(resolveProfileTab(null, true)).toBe('story');
    expect(resolveProfileTab('invalid', false)).toBe('overview');
    expect(resolveProfileTab('https://external.test', true)).toBe('story');
  });
});
