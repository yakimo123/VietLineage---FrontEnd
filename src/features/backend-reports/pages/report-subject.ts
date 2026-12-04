import { useQueries } from '@tanstack/react-query';
import { BookOpenText, Flag, Globe2, Network } from 'lucide-react';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { treeGraphQuery } from '@/features/backend-genealogy/queries';
import { relationSentence } from '@/features/backend-admin/proposal-view';
import type { ReportTarget } from './report-text';

type Target = ReportTarget | null | undefined;
export type SubjectOf = ReturnType<typeof useReportSubjects>;

/**
 * Says who or what each of these reports is about, with a link when the page exists. A report may
 * concern any tree, not only the one being viewed, so each is looked up in its own tree.
 */
export function useReportSubjects(targets: Target[], unnamed: string) {
  const { userId, trees } = useActiveClan();
  const treeIds = [
    ...new Set(targets.flatMap((target) => (target && 'treeId' in target ? [target.treeId] : []))),
  ];
  const graphs = useQueries({
    queries: treeIds.map((treeId) => treeGraphQuery(userId, treeId)),
  });
  return (target: Target) => {
    if (!target) return { title: unnamed, icon: Flag, href: undefined, person: undefined };
    if (target.type === 'CLAN_WEBSITE')
      return { title: 'Trang dòng họ', icon: Globe2, href: '/website', person: undefined };
    if (target.type === 'POST')
      return {
        title: 'Bài viết trên trang dòng họ',
        icon: BookOpenText,
        href: `/website?post=${encodeURIComponent(target.postSlug)}`,
        person: undefined,
      };
    const graph = graphs[treeIds.indexOf(target.treeId)]?.data;
    const personOf = (id: number) => graph?.nodes.find((node) => node.id === id);
    if (target.type === 'FAMILY_MEMBER') {
      const person = personOf(target.memberId)?.fullName;
      // A profile page opens any tree of the clan being viewed, but not those of other clans.
      const opens = person && trees.some((tree) => tree.id === target.treeId);
      return {
        title: person ?? 'Hồ sơ trong gia phả',
        icon: Flag,
        href: opens ? `/members/${target.memberId}` : undefined,
        person,
      };
    }
    const edge = graph?.edges.find((item) => item.id === target.relationshipId);
    const title = edge
      ? relationSentence(
          {
            fromMemberId: edge.fromMemberId,
            toMemberId: edge.toMemberId,
            relationshipType: edge.type,
            parentRole: edge.role,
            parentageKind: edge.kind,
            partnershipState: edge.partnershipState,
          },
          (id) => personOf(id)?.fullName ?? 'Người trong cây',
          (id) => personOf(id)?.gender,
        )
      : 'Một quan hệ trong gia phả';
    return { title, icon: Network, href: '/relationships', person: undefined };
  };
}
