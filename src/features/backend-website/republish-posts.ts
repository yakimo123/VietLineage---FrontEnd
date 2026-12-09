import type { z } from 'zod';
import type { postSummarySchema } from './model';
import { backendWebsiteRepository as repository } from './repository';

type PostSummary = z.infer<typeof postSummarySchema>;

/** The server lists ten posts at a time; no clan page comes near this many pages. */
const MAX_PAGES = 100;

/** Every post of the clan page with this status, page after page. */
export async function postsWithStatus(clanId: number, status: 'PUBLISHED' | 'HIDDEN') {
  const found: PostSummary[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const slice = await repository.posts(clanId, page, status);
    found.push(...slice.content);
    if (slice.last || !slice.content.length) break;
  }
  return found;
}

/**
 * Changing who reads the page hides every published post on the server, because each
 * publication names the readers it was made for. At the owner's word, this puts the posts that
 * were on show back on show for the new readers, one at a time with the version the server holds
 * now. A post the server refuses stays hidden and is counted in `left`. Never throws: the change
 * of readers has already happened when this runs.
 */
export async function republishPosts(clanId: number, ids: readonly number[]) {
  let hidden: Map<number, PostSummary>;
  try {
    hidden = new Map((await postsWithStatus(clanId, 'HIDDEN')).map((post) => [post.id, post]));
  } catch {
    return { shared: 0, left: ids.length };
  }
  let shared = 0;
  let left = 0;
  for (const id of ids) {
    const post = hidden.get(id);
    // Deleted or shared again in the meantime: nothing to put back.
    if (!post) continue;
    try {
      await repository.publishPost(clanId, id, post.version, true);
      shared += 1;
    } catch {
      left += 1;
    }
  }
  return { shared, left };
}
