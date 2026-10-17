import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { appConfig } from '@/shared/config/env';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { canViewEvent } from './access';
import { saveLocalFile, readLocalFile, removeLocalFile } from '@/shared/lib/file-store';
import { readImageFile } from '@/shared/lib/image-file';
import { localEventRepository } from './api/mock-adapter';
import type { EventFormValues } from './schema';
import type { FamilyEvent } from './types';
import type { EventSaveBaseline } from './event-save-conflict';

export interface EventRepository {
  list(): Promise<FamilyEvent[]>;
  save(
    input: EventFormValues,
    publication: 'draft' | 'published',
    id?: string,
    baseline?: EventSaveBaseline,
  ): Promise<FamilyEvent>;
}
/** Development adapter. Replace with the team's API adapter after agreeing its contract. */
const disconnectedRepository: EventRepository = {
  async list() {
    throw new Error(
      'API sự kiện chưa được cấu hình. Nhóm FE cần hợp đồng endpoint của BE để bật dữ liệu thật.',
    );
  },
  async save() {
    throw new Error('Chưa có kết nối BE để tạo hoặc sửa sự kiện. Không có dữ liệu nào được gửi.');
  },
};
export const eventRepository: EventRepository =
  appConfig.dataMode === 'mock' ? localEventRepository : disconnectedRepository;
const queryKey = ['events', appConfig.dataMode] as const;
export function useEvents() {
  const { session } = useSession();
  return useQuery({
    queryKey: [...queryKey, session?.user.id, session?.user.role, session?.user.clanId],
    queryFn: eventRepository.list,
    select: (records) => records.filter((event) => canViewEvent(event, session?.user)),
  });
}
export function useSaveEvent() {
  const { session } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      publication,
      id,
      baseline,
    }: {
      input: EventFormValues;
      publication: 'draft' | 'published';
      id?: string;
      baseline?: EventSaveBaseline;
    }) => {
      if (!canManageContent(session?.user)) throw new Error('Bạn không có quyền quản lý sự kiện.');
      return eventRepository.save(input, publication, id, baseline);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey });
    },
  });
}

// Binaries remain on this browser and are restored from IndexedDB after reload.
const materialUrls = new Map<string, string>();
export async function keepLocalMaterial(id: string, file: File) {
  if (file.type.startsWith('image/')) await readImageFile(file);
  await saveLocalFile('event-materials', id, file, null);
  materialUrls.set(id, URL.createObjectURL(file));
}
export async function restoreLocalMaterial(id: string) {
  if (materialUrls.has(id)) return materialUrls.get(id);
  const file = await readLocalFile('event-materials', id);
  if (file) materialUrls.set(id, URL.createObjectURL(file.blob));
  return materialUrls.get(id);
}
export function getLocalMaterialUrl(id: string) {
  return materialUrls.get(id);
}
export function releaseLocalMaterial(id: string) {
  const url = materialUrls.get(id);
  if (url) URL.revokeObjectURL(url);
  materialUrls.delete(id);
  void removeLocalFile('event-materials', id).catch(() => {
    /* Unreferenced local file cleanup can be retried later. */
  });
}
