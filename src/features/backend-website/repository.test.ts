import { beforeEach, describe, expect, it, vi } from 'vitest';
const { apiDataRequest, apiVoidRequest } = vi.hoisted(() => ({
  apiDataRequest: vi.fn(),
  apiVoidRequest: vi.fn(),
}));
vi.mock('@/shared/api/client', () => ({ apiDataRequest, apiVoidRequest }));
import { backendWebsiteRepository as repo } from './repository';
import {
  postInputSchema,
  slugAlternatives,
  slugSuggestionSchema,
  websiteInputSchema,
} from './model';
describe('native website/post/sharing contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiDataRequest.mockResolvedValue({ id: 12, clanId: 8 });
    apiVoidRequest.mockResolvedValue(undefined);
  });
  const call = (index = 0) => apiDataRequest.mock.calls[index];
  const body = (index = 0) => JSON.parse(call(index)[2].body);
  it('refuses foreign website management data', async () => {
    apiDataRequest.mockResolvedValueOnce({ clanId: 7 });
    await expect(repo.detail(8)).rejects.toThrow('không thuộc');
  });
  it('creates private default-theme website via only native fields', async () => {
    await repo.create(8, { slug: 'dong-ho-nguyen', title: 'Dòng họ', description: 'Lưu giữ' });
    expect(call()[0]).toBe('/clans/8/website');
    expect(body()).toEqual({ slug: 'dong-ho-nguyen', title: 'Dòng họ', description: 'Lưu giữ' });
  });
  it('preserves current version and selected audience on update', async () => {
    await repo.update(8, 3, { title: 'Tên mới', description: 'Nội dung', visibility: 'PROTECTED' });
    expect(call()[2].method).toBe('PATCH');
    expect(body()).toEqual({
      version: 3,
      title: 'Tên mới',
      description: 'Nội dung',
      visibility: 'PROTECTED',
    });
  });
  it('blocks publication before explicit audience acknowledgement', () => {
    expect(() => repo.publish(8, 3, false)).toThrow('chủ động xác nhận');
    expect(() => repo.publishPost(8, 12, 2, false)).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('publish/unpublish use distinct allowlisted command bodies', async () => {
    await repo.publish(8, 3, true);
    await repo.unpublish(8, 4);
    expect(call()[0]).toBe('/clans/8/website/publish');
    expect(body()).toEqual({ version: 3, acknowledgeAudienceDisclosure: true });
    expect(call(1)[0]).toBe('/clans/8/website/unpublish');
    expect(body(1)).toEqual({ version: 4 });
  });
  it('lists paginated native post summaries and loads detail', async () => {
    await repo.posts(8, 2, 'HIDDEN');
    await repo.post(8, 12);
    expect(call()[0]).toBe('/clans/8/website/posts?page=2&size=10&status=HIDDEN');
    expect(call(1)[0]).toBe('/clans/8/website/posts/12');
  });
  it('sends selected tree, event, and album IDs as numbers', async () => {
    await repo.saveSelection(8, 3, [21], [34], [55], [34], [55], [21]);
    expect(call()[0]).toBe('/clans/8/website/selection');
    expect(call()[2].method).toBe('PUT');
    expect(body()).toEqual({
      version: 3,
      treeIds: [21],
      eventIds: [34],
      albumIds: [55],
      guestEventIds: [34],
      guestAlbumIds: [55],
      guestTreeIds: [21],
    });
  });
  it('reads guest resources without an account and keeps access code in the header', async () => {
    await repo.publicEvents('ho-le', 'grant-secret');
    await repo.publicAlbums('ho-le', 'grant-secret');
    await repo.publicAlbum('ho-le', 55, 1, 'grant-secret');
    await repo.publicTrees('ho-le', 'grant-secret');
    await repo.publicTreeGraph('ho-le', 21, 'grant-secret');
    await repo.publicTreeMember('ho-le', 21, 7, 'grant-secret');
    expect(apiDataRequest.mock.calls.map((request) => request[0])).toEqual([
      '/public/clan-websites/ho-le/events',
      '/public/clan-websites/ho-le/albums',
      '/public/clan-websites/ho-le/albums/55?page=1',
      '/public/clan-websites/ho-le/trees',
      '/public/clan-websites/ho-le/trees/21/graph',
      '/public/clan-websites/ho-le/trees/21/members/7',
    ]);
    for (const request of apiDataRequest.mock.calls) {
      expect(request[2]).toMatchObject({
        auth: 'none',
        headers: { 'X-Website-Access-Token': 'grant-secret' },
      });
    }
  });
  it('post create uses null excerpt, not unsupported media/theme fields', async () => {
    await repo.createPost(8, {
      slug: 'bai-viet-moi',
      title: 'Bài mới',
      content: 'Nội dung',
      excerpt: '',
    });
    expect(body()).toEqual({
      slug: 'bai-viet-moi',
      title: 'Bài mới',
      content: 'Nội dung',
      excerpt: null,
    });
  });
  it('post edit cannot change immutable slug/author/status and sends native version', async () => {
    await repo.updatePost(8, 12, 4, {
      title: 'Bài mới',
      content: 'Nội dung',
      excerpt: 'Giới thiệu',
    });
    expect(call()[2].method).toBe('PATCH');
    expect(body()).toEqual({
      version: 4,
      title: 'Bài mới',
      content: 'Nội dung',
      excerpt: 'Giới thiệu',
    });
  });
  it('post publish/hide preserve version and acknowledgement boundary', async () => {
    await repo.publishPost(8, 12, 4, true);
    await repo.hidePost(8, 12, 5);
    expect(call()[0]).toBe('/clans/8/website/posts/12/publish');
    expect(body()).toEqual({ version: 4, acknowledgeAudienceDisclosure: true });
    expect(call(1)[0]).toBe('/clans/8/website/posts/12/hide');
    expect(body(1)).toEqual({ version: 5 });
  });
  it('post delete requires version query and no request body', async () => {
    await repo.deletePost(8, 12, 6);
    expect(apiVoidRequest).toHaveBeenCalledWith('/clans/8/website/posts/12?version=6', {
      method: 'DELETE',
    });
  });
  it('authenticated readers use content projections, not owner management', async () => {
    await repo.content(8);
    await repo.contentPosts(8, 2);
    await repo.contentPost(8, 'bai-moi');
    expect(call()[0]).toBe('/clans/8/website/content');
    expect(call(1)[0]).toBe('/clans/8/website/content/posts?page=2&size=10');
    expect(call(2)[0]).toBe('/clans/8/website/content/posts/bai-moi');
  });
  it('access code issue omits optional expiry and includes only allowed maxUses', async () => {
    await repo.issueCode(8, 4);
    expect(call()[0]).toBe('/clans/8/website/access-codes');
    expect(body()).toEqual({ maxUses: 4 });
  });
  it('access code list/revoke use metadata/version and do not invent a recoverable code string', async () => {
    await repo.codes(8, 1);
    await repo.revokeCode(8, 9, 2);
    expect(call()[0]).toBe('/clans/8/website/access-codes?page=1&size=10');
    expect(call(1)[0]).toBe('/clans/8/website/access-codes/9/revoke');
    expect(body(1)).toEqual({ version: 2 });
  });
  it('rejects unsafe versions, invalid slug/reserved paths and bad excerpt before request', () => {
    expect(() => repo.publish(8, -1, true)).toThrow();
    expect(() => repo.issueCode(8, 1001)).toThrow();
    expect(
      websiteInputSchema.safeParse({ slug: 'admin', title: 'T', description: 'D' }).success,
    ).toBe(false);
    expect(
      postInputSchema.safeParse({
        slug: 'bai-moi',
        title: 'T',
        content: 'D',
        excerpt: 'x'.repeat(256),
      }).success,
    ).toBe(false);
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('public reader is anonymous and website grant goes in one dedicated header, never URL', async () => {
    await repo.publicSite('dong-ho-nguyen', 'grant-secret');
    await repo.publicPosts('dong-ho-nguyen', 0, 'grant-secret');
    await repo.publicPost('dong-ho-nguyen', 'bai-moi', 'grant-secret');
    expect(call()[0]).toBe('/public/clan-websites/dong-ho-nguyen');
    for (const request of apiDataRequest.mock.calls) {
      expect(request[0]).not.toContain('grant-secret');
      expect(request[2].auth).toBe('none');
      expect(request[2].headers).toEqual({ 'X-Website-Access-Token': 'grant-secret' });
    }
  });
  it('code exchange only posts code, no user/clan/role privilege fields', async () => {
    const code = 'A'.repeat(43);
    await repo.exchange('dong-ho-nguyen', code);
    expect(call()[0]).toBe('/public/clan-websites/dong-ho-nguyen/access');
    expect(body()).toEqual({ code });
    expect(call()[2].auth).toBe('none');
  });
  it('refuses foreign mutation responses and mismatched post IDs', async () => {
    apiDataRequest.mockResolvedValueOnce({ clanId: 9 });
    await expect(
      repo.create(8, { slug: 'dong-ho-nguyen', title: 'Dòng họ', description: 'Lưu giữ' }),
    ).rejects.toThrow('không thuộc');
    apiDataRequest.mockResolvedValueOnce({ id: 99 });
    await expect(
      repo.updatePost(8, 12, 0, { title: 'Tiêu đề', content: 'Nội dung', excerpt: '' }),
    ).rejects.toThrow('không khớp');
  });
  it('rejects malformed access secrets, deleted filters and unsafe pages before HTTP', () => {
    expect(() => repo.exchange('dong-ho-nguyen', 'not-a-issued-code')).toThrow();
    expect(() => repo.posts(8, 0, 'DELETED')).toThrow();
    expect(() => repo.contentPosts(8, -1)).toThrow();
    expect(() => repo.codes(8, Number.MAX_SAFE_INTEGER)).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('policy 503 is never swallowed or changed to fake public success', async () => {
    const closed = new Error('WEBSITE_SHARING_UNAVAILABLE');
    apiDataRequest.mockRejectedValueOnce(closed);
    await expect(repo.publicSite('dong-ho-nguyen')).rejects.toBe(closed);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
});

describe('address check for a new clan page (suggest-slug)', () => {
  beforeEach(() => vi.clearAllMocks());
  const taken = (suggestions: string[]) => ({ baseSlug: 'ho-tran', available: false, suggestions });
  it('asks about the typed address only, in the one query field the server accepts', async () => {
    const free = { baseSlug: 'ho-tran', available: true, suggestions: ['ho-tran', 'ho-tran-1'] };
    apiDataRequest.mockResolvedValueOnce(free);
    const signal = new AbortController().signal;
    await expect(repo.suggestSlug(8, 'ho-tran', signal)).resolves.toEqual(free);
    expect(apiDataRequest).toHaveBeenCalledWith(
      '/clans/8/website/suggest-slug?desiredSlug=ho-tran',
      slugSuggestionSchema,
      { signal },
    );
  });
  it('never sends an address the page itself refuses', async () => {
    for (const slug of ['ab', 'Ho Tran', 'ho--tran', 'ho-tran-', 'admin', 'a'.repeat(64)])
      await expect(repo.suggestSlug(8, slug)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('refuses an answer about another address', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...taken([]), baseSlug: 'clan-ho-tran' });
    await expect(repo.suggestSlug(8, 'ho-tran')).rejects.toThrow('không khớp');
  });
  it('reads only the documented answer shape', () => {
    expect(slugSuggestionSchema.safeParse(taken(['ho-tran-1'])).success).toBe(true);
    expect(slugSuggestionSchema.safeParse({ ...taken([]), available: 'false' }).success).toBe(
      false,
    );
    expect(slugSuggestionSchema.safeParse({ baseSlug: 'ho-tran', available: false }).success).toBe(
      false,
    );
  });
  it('offers up to three valid free addresses, each once and never the taken one', () => {
    expect(
      slugAlternatives(
        taken(['ho-tran', 'ho-tran-ht01', 'ho-tran-ht01', 'Ho Tran 2', 'posts', 'ho-tran-1']),
      ),
    ).toEqual(['ho-tran-ht01', 'ho-tran-1']);
    expect(slugAlternatives(taken(['ho-tran-1', 'ho-tran-2', 'ho-tran-3', 'ho-tran-4']))).toEqual([
      'ho-tran-1',
      'ho-tran-2',
      'ho-tran-3',
    ]);
    expect(slugAlternatives(taken([]))).toEqual([]);
  });
});

describe('website post media & blocks contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiDataRequest.mockResolvedValue({ id: 12, clanId: 8 });
  });
  const call = (index = 0) => apiDataRequest.mock.calls[index];
  const body = (index = 0) => JSON.parse(call(index)[2].body);

  it('requests upload ticket, finalizes with empty POST body, and resolves signed downloads', async () => {
    await repo.createMediaUpload(8, {
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      fileSize: 2048,
    });
    await repo.finalizeMediaUpload(8, 91);
    await repo.ownerMediaDownload(8, 55, 'inline');
    await repo.ownerPostMediaDownload(8, 12, 55, 'attachment');
    await repo.memberPostMediaDownload(8, 'bai-da-phuong-tien', 55, 'inline');
    await repo.publicPostMediaDownload(
      'ho-le',
      'bai-da-phuong-tien',
      55,
      'grant-token',
      'attachment',
    );

    expect(call(0)[0]).toBe('/clans/8/website/media/uploads');
    expect(body(0)).toEqual({
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      fileSize: 2048,
    });
    expect(call(1)[0]).toBe('/clans/8/website/media/uploads/91/finalize');
    expect(call(1)[2]).toEqual({ method: 'POST' });
    expect(call(2)[0]).toBe('/clans/8/website/media/55/download?disposition=inline');
    expect(call(3)[0]).toBe('/clans/8/website/posts/12/media/55/download?disposition=attachment');
    expect(call(4)[0]).toBe(
      '/clans/8/website/content/posts/bai-da-phuong-tien/media/55/download?disposition=inline',
    );
    expect(call(5)[0]).toBe(
      '/public/clan-websites/ho-le/posts/bai-da-phuong-tien/media/55/download?disposition=attachment',
    );
    expect(call(5)[2]).toMatchObject({
      auth: 'none',
      headers: { 'X-Website-Access-Token': 'grant-token' },
    });
  });

  it('creates and updates posts with coverAssetId and ordered blocks while keeping empty clearable', async () => {
    await repo.createPost(8, {
      slug: 'bai-co-anh',
      title: 'Bài có ảnh',
      excerpt: '',
      coverAssetId: 101,
      blocks: [
        { type: 'TEXT', text: 'Mở đầu' },
        { type: 'IMAGE', assetId: 102, caption: 'Nhà thờ họ' },
      ],
    });
    expect(body(0)).toEqual({
      slug: 'bai-co-anh',
      title: 'Bài có ảnh',
      excerpt: null,
      coverAssetId: 101,
      blocks: [
        { type: 'TEXT', text: 'Mở đầu' },
        { type: 'IMAGE', assetId: 102, caption: 'Nhà thờ họ' },
      ],
    });

    await repo.updatePost(8, 12, 2, {
      title: 'Bài sửa',
      excerpt: 'Tóm tắt',
      coverAssetId: null,
      blocks: [{ type: 'FILE', assetId: 103, caption: 'Văn khấn' }],
    });
    expect(call(1)[2].method).toBe('PATCH');
    expect(body(1)).toEqual({
      version: 2,
      title: 'Bài sửa',
      excerpt: 'Tóm tắt',
      coverAssetId: null,
      blocks: [{ type: 'FILE', assetId: 103, caption: 'Văn khấn' }],
    });
  });

  it('rejects post inputs with neither content nor blocks', () => {
    expect(() =>
      postInputSchema.parse({
        slug: 'bai-rong',
        title: 'Trống',
        excerpt: '',
      }),
    ).toThrow();
  });
});
