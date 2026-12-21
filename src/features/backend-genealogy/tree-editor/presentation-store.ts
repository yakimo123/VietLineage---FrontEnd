import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, apiDataRequest } from '@/shared/api/client';

// Accounts may see different subsets of the same tree. Only the cache key includes the viewer.
export function presentationKey(userId: string | number, treeId: number, view: string) {
  return ['api', userId, 'tree-presentation', treeId, view] as const;
}

export function branchLayoutScope(
  readingKey: string,
  overviewDepth: number,
  expandDepth: number,
  ids: readonly number[],
) {
  const open = [...ids].sort((a, b) => a - b).join(',');
  return ['branches', readingKey, overviewDepth, expandDepth, open].join(':');
}

export function useSharedPresentation<T>(
  userId: string | number,
  treeId: number,
  view: string,
  schema: z.ZodType<T>,
  enabled: boolean,
) {
  const client = useQueryClient();
  const queryKey = presentationKey(userId, treeId, view);
  const path = '/family-trees/' + treeId + '/presentation?view=' + encodeURIComponent(view);
  const response = z.object({
    treeId: z.literal(treeId),
    version: z.number().int().nonnegative(),
    value: schema,
  });
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiDataRequest(path, response, { signal }),
    enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  async function save(value: T, expectedVersion: number) {
    try {
      const saved = await apiDataRequest(path, response, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value, expectedVersion }),
      });
      await client.cancelQueries({ queryKey, exact: true });
      if (client.getQueryState(queryKey)) client.setQueryData(queryKey, saved);
    } catch (error) {
      if (error instanceof ApiError && error.errorCode === 'PRESENTATION_LIMIT')
        throw new Error('Đã đạt giới hạn số bố cục của cây. Hãy chỉnh sửa một bố cục đã lưu.', {
          cause: error,
        });
      if (error instanceof ApiError && error.status === 409) {
        void query.refetch();
        throw new Error(
          'Chưa lưu được vì đã có bản mới. Hãy hủy chỉnh sửa và mở lại để xem bản mới nhất.',
          { cause: error },
        );
      }
      throw new Error(
        'Chưa lưu được thay đổi. Hãy kiểm tra kết nối và quyền chỉnh sửa rồi thử lại.',
        { cause: error },
      );
    }
  }
  return {
    data: query.data,
    ready: enabled && query.isSuccess && !query.isFetching,
    failed: enabled && query.isError,
    retry: query.refetch,
    save,
  };
}
