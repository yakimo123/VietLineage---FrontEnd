import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/client';

const posts = vi.fn();
const publishPost = vi.fn();
vi.mock('./repository', () => ({ backendWebsiteRepository: { posts, publishPost } }));
const { postsWithStatus, republishPosts } = await import('./republish-posts');

type Status = 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
const post = (id: number, status: Status, version: number) => ({
  id,
  slug: `bai-${id}`,
  title: `Bài ${id}`,
  status,
  version,
  publishedAt: null,
});
const page = (content: ReturnType<typeof post>[], pageNumber = 0, last = true) => ({
  content,
  pageNumber,
  pageSize: 10,
  totalElements: content.length,
  totalPages: pageNumber + 1,
  last,
});

beforeEach(() => {
  posts.mockReset();
  publishPost.mockReset();
});

describe('putting posts back on show after the readers changed', () => {
  it('reads every page of a status', async () => {
    posts
      .mockResolvedValueOnce(page([post(1, 'PUBLISHED', 1)], 0, false))
      .mockResolvedValueOnce(page([post(7, 'PUBLISHED', 3)], 1, true));
    const found = await postsWithStatus(3, 'PUBLISHED');
    expect(found.map((item) => item.id)).toEqual([1, 7]);
    expect(posts.mock.calls).toEqual([
      [3, 0, 'PUBLISHED'],
      [3, 1, 'PUBLISHED'],
    ]);
  });

  it('shares again only the posts that were on show, with the version the server holds now', async () => {
    // Post 1 was hidden by the change of readers; post 3 had been hidden by the owner before.
    posts.mockResolvedValueOnce(page([post(1, 'HIDDEN', 2), post(3, 'HIDDEN', 4)]));
    publishPost.mockResolvedValue({});
    await expect(republishPosts(3, [1])).resolves.toEqual({ shared: 1, left: 0 });
    expect(posts).toHaveBeenCalledWith(3, 0, 'HIDDEN');
    expect(publishPost.mock.calls).toEqual([[3, 1, 2, true]]);
  });

  it('keeps going when the server refuses one post, and counts what stays hidden', async () => {
    posts.mockResolvedValueOnce(page([post(1, 'HIDDEN', 2), post(5, 'HIDDEN', 1)]));
    publishPost
      .mockRejectedValueOnce(new ApiError('refused', 409, 'WEBSITE_STATE_CONFLICT'))
      .mockResolvedValueOnce({});
    await expect(republishPosts(3, [1, 5, 9])).resolves.toEqual({ shared: 1, left: 1 });
    expect(publishPost.mock.calls).toEqual([
      [3, 1, 2, true],
      [3, 5, 1, true],
    ]);
  });

  it('publishes nothing and counts every post when the hidden posts cannot be read', async () => {
    posts.mockRejectedValueOnce(new ApiError('busy', 503, 'SERVICE_UNAVAILABLE'));
    await expect(republishPosts(3, [1, 5])).resolves.toEqual({ shared: 0, left: 2 });
    expect(publishPost).not.toHaveBeenCalled();
  });
});
