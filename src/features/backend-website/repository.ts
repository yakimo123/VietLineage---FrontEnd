import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { resourceId, serverId } from '@/features/backend-clan/model';
import { graphSchema, pageSchema } from '@/features/backend-workspace/model';
import {
  accessSecretSchema,
  codeCreatedSchema,
  codeSchema,
  grantSchema,
  postBlockInputSchema,
  postContentSchema,
  postContentSummarySchema,
  postInputSchema,
  postSchema,
  postSlugSchema,
  postSummarySchema,
  signedTransferSchema,
  siteContentSchema,
  slugSchema,
  slugSuggestionSchema,
  websiteInputSchema,
  websiteMediaAssetSchema,
  websiteMediaUploadSchema,
  websiteSchema,
  websiteThemeSchema,
  websiteSelectionSchema,
  guestEventSchema,
  guestAlbumSchema,
  guestAlbumDetailSchema,
  guestTreeSchema,
  guestTreeMemberSchema,
} from './model';
const base = (clanId: number) => `/clans/${resourceId(clanId)}/website`;
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });
const checkedVersion = (version: number) =>
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).parse(version);
const checkedPage = (page: number) => z.number().int().min(0).max(214748364).parse(page);
async function websiteResponse(clanId: number, request: Promise<z.infer<typeof websiteSchema>>) {
  const result = await request;
  if (result.clanId !== clanId) throw new Error('Website không thuộc dòng họ đang chọn.');
  return result;
}
async function postResponse(postId: number, request: Promise<z.infer<typeof postSchema>>) {
  const result = await request;
  if (result.id !== postId) throw new Error('Phản hồi không khớp bài viết đang chọn.');
  return result;
}
const command = (version: number, publish: boolean, acknowledged?: boolean) => {
  if (publish && acknowledged !== true)
    throw new Error('Bạn cần chủ động xác nhận phạm vi công bố trước khi xuất bản.');
  return {
    version: checkedVersion(version),
    ...(publish ? { acknowledgeAudienceDisclosure: true } : {}),
  };
};
function guestBase(slug: string) {
  return `/public/clan-websites/${encodeURIComponent(slugSchema.parse(slug))}`;
}
function headers(token?: string) {
  return token ? { 'X-Website-Access-Token': token } : undefined;
}
export const backendWebsiteRepository = {
  async detail(clanId: number, signal?: AbortSignal) {
    const site = await apiDataRequest(base(clanId), websiteSchema, { signal });
    if (site.clanId !== clanId) throw new Error('Website không thuộc dòng họ đang chọn.');
    return site;
  },
  /** Owner only: whether an address is free for the clan's new page, with free alternatives. */
  async suggestSlug(clanId: number, slug: string, signal?: AbortSignal) {
    const desiredSlug = slugSchema.parse(slug);
    const answer = await apiDataRequest(
      `${base(clanId)}/suggest-slug?${new URLSearchParams({ desiredSlug })}`,
      slugSuggestionSchema,
      { signal },
    );
    if (answer.baseSlug !== desiredSlug)
      throw new Error('Phản hồi không khớp đường dẫn đang kiểm tra.');
    return answer;
  },
  create: (clanId: number, input: z.infer<typeof websiteInputSchema>) =>
    websiteResponse(
      clanId,
      apiDataRequest(base(clanId), websiteSchema, json(websiteInputSchema.parse(input))),
    ),
  update(
    clanId: number,
    version: number,
    input: { title: string; description: string; visibility: string },
  ) {
    return websiteResponse(
      clanId,
      apiDataRequest(
        base(clanId),
        websiteSchema,
        json(
          {
            version: checkedVersion(version),
            title: z.string().trim().min(1).max(255).parse(input.title),
            description: z.string().trim().min(1).max(5000).parse(input.description),
            visibility: z.enum(['PRIVATE', 'PUBLIC', 'PROTECTED']).parse(input.visibility),
          },
          'PATCH',
        ),
      ),
    );
  },
  /** Themes an owner may choose (BE 72f2062), in the server's order. */
  async themes(signal?: AbortSignal) {
    const page = await apiDataRequest(
      '/website-themes?page=0&size=50',
      pageSchema(websiteThemeSchema),
      { signal },
    );
    return page.content.filter((theme) => theme.active);
  },
  /** A theme alone may change on a published page; the server checks it is still offered. */
  setTheme(clanId: number, version: number, theme: string) {
    return websiteResponse(
      clanId,
      apiDataRequest(
        base(clanId),
        websiteSchema,
        json(
          {
            version: checkedVersion(version),
            theme: websiteThemeSchema.shape.code.parse(theme),
          },
          'PATCH',
        ),
      ),
    );
  },
  publish: (clanId: number, version: number, acknowledged: boolean) =>
    websiteResponse(
      clanId,
      apiDataRequest(
        `${base(clanId)}/publish`,
        websiteSchema,
        json(command(version, true, acknowledged)),
      ),
    ),
  unpublish: (clanId: number, version: number) =>
    websiteResponse(
      clanId,
      apiDataRequest(`${base(clanId)}/unpublish`, websiteSchema, json(command(version, false))),
    ),
  content: (clanId: number, signal?: AbortSignal) =>
    apiDataRequest(`${base(clanId)}/content`, siteContentSchema, { signal }),
  selection: (clanId: number, signal?: AbortSignal) =>
    apiDataRequest(`${base(clanId)}/selection`, websiteSelectionSchema, { signal }),
  contentSelection: (clanId: number, signal?: AbortSignal) =>
    apiDataRequest(`${base(clanId)}/content/selection`, websiteSelectionSchema, { signal }),
  saveSelection: (
    clanId: number,
    version: number,
    treeIds: number[],
    eventIds: number[],
    albumIds: number[],
    guestEventIds: number[] = [],
    guestAlbumIds: number[] = [],
    guestTreeIds: number[] = [],
  ) =>
    apiDataRequest(
      `${base(clanId)}/selection`,
      websiteSelectionSchema,
      json(
        {
          version: checkedVersion(version),
          treeIds: treeIds.map((id) => serverId.parse(id)),
          eventIds: eventIds.map((id) => serverId.parse(id)),
          albumIds: albumIds.map((id) => serverId.parse(id)),
          guestEventIds: guestEventIds.map((id) => serverId.parse(id)),
          guestAlbumIds: guestAlbumIds.map((id) => serverId.parse(id)),
          guestTreeIds: guestTreeIds.map((id) => serverId.parse(id)),
        },
        'PUT',
      ),
    ),
  posts: (clanId: number, page: number, status: string, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/posts?${new URLSearchParams({ page: String(checkedPage(page)), size: '10', ...(status ? { status: z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN']).parse(status) } : {}) })}`,
      pageSchema(postSummarySchema),
      { signal },
    ),
  post: (clanId: number, postId: number, signal?: AbortSignal) =>
    postResponse(
      postId,
      apiDataRequest(`${base(clanId)}/posts/${resourceId(postId)}`, postSchema, { signal }),
    ),
  createPost(clanId: number, input: z.infer<typeof postInputSchema>) {
    const parsed = postInputSchema.parse(input);
    return apiDataRequest(
      `${base(clanId)}/posts`,
      postSchema,
      json({
        slug: parsed.slug,
        title: parsed.title,
        excerpt: parsed.excerpt || null,
        ...(parsed.coverAssetId !== undefined ? { coverAssetId: parsed.coverAssetId } : {}),
        ...(parsed.blocks?.length
          ? { blocks: parsed.blocks }
          : { content: z.string().trim().min(1).max(50000).parse(parsed.content) }),
      }),
    );
  },
  updatePost: (
    clanId: number,
    postId: number,
    version: number,
    input: {
      title: string;
      content?: string;
      excerpt: string;
      coverAssetId?: number | null;
      blocks?: z.infer<typeof postBlockInputSchema>[];
    },
  ) =>
    postResponse(
      postId,
      apiDataRequest(
        `${base(clanId)}/posts/${resourceId(postId)}`,
        postSchema,
        json(
          {
            version: checkedVersion(version),
            title: z.string().trim().min(1).max(255).parse(input.title),
            excerpt: z.string().trim().max(255).parse(input.excerpt) || null,
            ...(input.coverAssetId !== undefined
              ? {
                  coverAssetId: input.coverAssetId === null ? null : resourceId(input.coverAssetId),
                }
              : {}),
            ...(input.blocks?.length
              ? { blocks: z.array(postBlockInputSchema).max(30).parse(input.blocks) }
              : {
                  content: z.string().trim().min(1).max(50000).parse(input.content),
                }),
          },
          'PATCH',
        ),
      ),
    ),
  createMediaUpload: (
    clanId: number,
    input: { fileName: string; contentType: string; fileSize: number },
  ) =>
    apiDataRequest(
      `${base(clanId)}/media/uploads`,
      websiteMediaUploadSchema,
      json({
        fileName: z.string().trim().min(1).max(255).parse(input.fileName),
        contentType: z.string().trim().min(1).max(100).parse(input.contentType),
        fileSize: z.number().int().positive().parse(input.fileSize),
      }),
    ),
  finalizeMediaUpload: (clanId: number, uploadId: number) =>
    apiDataRequest(
      `${base(clanId)}/media/uploads/${resourceId(uploadId)}/finalize`,
      websiteMediaAssetSchema,
      { method: 'POST' },
    ),
  ownerMediaDownload: (
    clanId: number,
    assetId: number,
    disposition: 'inline' | 'attachment' = 'inline',
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${base(clanId)}/media/${resourceId(assetId)}/download?disposition=${disposition}`,
      signedTransferSchema,
      { signal },
    ),
  ownerPostMediaDownload: (
    clanId: number,
    postId: number,
    assetId: number,
    disposition: 'inline' | 'attachment' = 'inline',
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${base(clanId)}/posts/${resourceId(postId)}/media/${resourceId(assetId)}/download?disposition=${disposition}`,
      signedTransferSchema,
      { signal },
    ),
  memberPostMediaDownload: (
    clanId: number,
    postSlug: string,
    assetId: number,
    disposition: 'inline' | 'attachment' = 'inline',
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${base(clanId)}/content/posts/${encodeURIComponent(postSlugSchema.parse(postSlug))}/media/${resourceId(assetId)}/download?disposition=${disposition}`,
      signedTransferSchema,
      { signal },
    ),
  publishPost: (clanId: number, postId: number, version: number, acknowledged: boolean) =>
    postResponse(
      postId,
      apiDataRequest(
        `${base(clanId)}/posts/${resourceId(postId)}/publish`,
        postSchema,
        json(command(version, true, acknowledged)),
      ),
    ),
  hidePost: (clanId: number, postId: number, version: number) =>
    postResponse(
      postId,
      apiDataRequest(
        `${base(clanId)}/posts/${resourceId(postId)}/hide`,
        postSchema,
        json(command(version, false)),
      ),
    ),
  deletePost: (clanId: number, postId: number, version: number) =>
    apiVoidRequest(
      `${base(clanId)}/posts/${resourceId(postId)}?version=${checkedVersion(version)}`,
      { method: 'DELETE' },
    ),
  contentPosts: (clanId: number, page: number, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/content/posts?page=${checkedPage(page)}&size=10`,
      pageSchema(postContentSummarySchema),
      { signal },
    ),
  contentPost: (clanId: number, slug: string, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/content/posts/${encodeURIComponent(postSlugSchema.parse(slug))}`,
      postContentSchema,
      { signal },
    ),
  codes: (clanId: number, page: number, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/access-codes?page=${checkedPage(page)}&size=10`,
      pageSchema(codeSchema),
      {
        signal,
      },
    ),
  issueCode(clanId: number, maxUses: number, expiresAt?: string) {
    return apiDataRequest(
      `${base(clanId)}/access-codes`,
      codeCreatedSchema,
      json({
        maxUses: z.number().int().min(1).max(1000).parse(maxUses),
        ...(expiresAt ? { expiresAt: z.iso.datetime().parse(expiresAt) } : {}),
      }),
    );
  },
  revokeCode: (clanId: number, codeId: number, version: number) =>
    apiDataRequest(
      `${base(clanId)}/access-codes/${resourceId(codeId)}/revoke`,
      codeSchema,
      json(command(version, false)),
    ),
  publicSite: (slug: string, token?: string, signal?: AbortSignal) =>
    apiDataRequest(guestBase(slug), siteContentSchema, {
      auth: 'none',
      headers: headers(token),
      signal,
    }),
  publicEvents: (slug: string, token?: string, signal?: AbortSignal) =>
    apiDataRequest(`${guestBase(slug)}/events`, z.array(guestEventSchema), {
      auth: 'none',
      headers: headers(token),
      signal,
    }),
  publicTrees: (slug: string, token?: string, signal?: AbortSignal) =>
    apiDataRequest(`${guestBase(slug)}/trees`, z.array(guestTreeSchema), {
      auth: 'none',
      headers: headers(token),
      signal,
    }),
  publicTreeGraph: (slug: string, treeId: number, token?: string, signal?: AbortSignal) =>
    apiDataRequest(`${guestBase(slug)}/trees/${resourceId(treeId)}/graph`, graphSchema, {
      auth: 'none',
      headers: headers(token),
      signal,
    }),
  publicTreeMember: (
    slug: string,
    treeId: number,
    memberId: number,
    token?: string,
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${guestBase(slug)}/trees/${resourceId(treeId)}/members/${resourceId(memberId)}`,
      guestTreeMemberSchema,
      {
        auth: 'none',
        headers: headers(token),
        signal,
      },
    ),
  publicAlbums: (slug: string, token?: string, signal?: AbortSignal) =>
    apiDataRequest(`${guestBase(slug)}/albums`, z.array(guestAlbumSchema), {
      auth: 'none',
      headers: headers(token),
      signal,
    }),
  publicAlbum: (
    slug: string,
    albumId: number,
    page: number,
    token?: string,
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${guestBase(slug)}/albums/${resourceId(albumId)}?page=${checkedPage(page)}`,
      guestAlbumDetailSchema,
      { auth: 'none', headers: headers(token), signal },
    ),
  publicPosts: (slug: string, page: number, token?: string, signal?: AbortSignal) =>
    apiDataRequest(
      `${guestBase(slug)}/posts?page=${checkedPage(page)}&size=10`,
      pageSchema(postContentSummarySchema),
      { auth: 'none', headers: headers(token), signal },
    ),
  publicPost: (slug: string, postSlug: string, token?: string, signal?: AbortSignal) =>
    apiDataRequest(
      `${guestBase(slug)}/posts/${encodeURIComponent(postSlugSchema.parse(postSlug))}`,
      postContentSchema,
      { auth: 'none', headers: headers(token), signal },
    ),
  publicPostMediaDownload: (
    slug: string,
    postSlug: string,
    assetId: number,
    token?: string,
    disposition: 'inline' | 'attachment' = 'inline',
    signal?: AbortSignal,
  ) =>
    apiDataRequest(
      `${guestBase(slug)}/posts/${encodeURIComponent(postSlugSchema.parse(postSlug))}/media/${resourceId(assetId)}/download?disposition=${disposition}`,
      signedTransferSchema,
      { auth: 'none', headers: headers(token), signal },
    ),
  exchange: (slug: string, code: string) =>
    apiDataRequest(`${guestBase(slug)}/access`, grantSchema, {
      ...json({ code: accessSecretSchema.parse(code) }),
      auth: 'none',
    }),
};
