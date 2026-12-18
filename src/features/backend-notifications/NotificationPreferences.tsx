import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { SavedMark } from '@/shared/ui';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendEventsRepository as repository } from '../backend-events/repository';
import type { EventType } from '../backend-events/model';
import { eventTypeLabels } from '../backend-events/pages/event-facts';
const typeOrder: EventType[] = ['MEMORIAL', 'CLAN_MEETING', 'CLAN_ACTIVITY', 'OTHER'];
const preferenceTexts: Record<EventType, string> = {
  MEMORIAL: 'Nhắc trước các ngày giỗ',
  CLAN_MEETING: 'Lịch họp của dòng họ',
  CLAN_ACTIVITY: 'Khuyến học, sinh hoạt, lễ hội',
  OTHER: 'Các dịp khác của dòng họ',
};

export function NotificationPreferences() {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const preferences = useQuery({
    queryKey: ['api', userId, 'notification-preferences'],
    queryFn: ({ signal }) => repository.preferences(signal),
    retry: false,
  });
  const initial = useMemo(
    () =>
      Object.fromEntries(
        typeOrder.map((type) => [
          type,
          preferences.data?.find((item) => item.eventType === type)?.enabled ?? true,
        ]),
      ) as Record<EventType, boolean>,
    [preferences.data],
  );
  const [values, setValues] = useState<Record<EventType, boolean> | null>(null);
  const current = values ?? initial;
  const dirty = typeOrder.some((type) => current[type] !== initial[type]);
  const save = useMutation({
    mutationFn: async () => {
      const epoch = tokenSessionEpoch();
      for (const type of typeOrder) {
        if (epoch !== tokenSessionEpoch()) throw new Error('Phiên đăng nhập đã thay đổi.');
        if (current[type] !== initial[type]) await repository.preference(type, current[type]);
      }
      return epoch;
    },
    onSuccess: async (epoch) => {
      if (epoch !== tokenSessionEpoch()) return;
      guard.markClean();
      await client.invalidateQueries({ queryKey: ['api', userId, 'notification-preferences'] });
      setValues(null);
    },
  });
  const guard = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Bạn đang chỉnh cài đặt thông báo.',
  });
  return (
    <section className="card notification-side-card">
      <h2>Cài đặt thông báo</h2>
      {preferences.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải cài đặt…" />
      ) : preferences.isError ? (
        <WorkspaceProblem
          error={preferences.error}
          scope="cài đặt thông báo"
          compact
          retry={() => void preferences.refetch()}
        />
      ) : (
        <>
          {typeOrder.map((type) => (
            <label className="notification-preference" key={type}>
              <span>
                <strong>{eventTypeLabels[type]}</strong>
                <small>{preferenceTexts[type]}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={current[type]}
                disabled={save.isPending}
                onChange={(event) => {
                  save.reset();
                  setValues({ ...current, [type]: event.target.checked });
                }}
              />
            </label>
          ))}
          <button
            className="button button-primary full-width"
            type="button"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
          </button>
          {save.isSuccess && !dirty && (
            <p className="notification-feedback" role="status">
              <SavedMark size={17} /> Đã lưu cài đặt thông báo.
            </p>
          )}
          {save.isError && (
            <WorkspaceProblem error={save.error} scope="cài đặt thông báo" compact />
          )}
        </>
      )}
      <p className="notification-local-note">
        Thông báo sự kiện hiện được gửi trực tiếp trong ứng dụng theo lịch ban tổ chức đặt.
      </p>
      <Link className="button button-secondary full-width" to="/settings/privacy">
        <Settings size={16} />
        Cài đặt dòng họ
      </Link>
    </section>
  );
}
