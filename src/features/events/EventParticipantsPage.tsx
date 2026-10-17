import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Plus, RefreshCw, Save, Users } from 'lucide-react';
import { useMembers } from '@/features/members';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { EventPermissionNotice } from './EventFormPage';
import { EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useEvents } from './repository';
import {
  participantRepository,
  ParticipantConflictError,
  summarizeParticipants,
  csvCell,
} from './participants-repository';
import type { EventParticipant } from './participants-repository';
import type { FamilyEvent } from './types';
import './event-form.css';

const responseLabels = {
  pending: 'Chưa phản hồi',
  attending: 'Đã xác nhận',
  declining: 'Không tham dự',
};
function ParticipantManager({ event }: { event: FamilyEvent }) {
  const queryClient = useQueryClient();
  const members = useMembers();
  const [participants, setParticipants] = useState(() =>
    participantRepository.list(event.id, event.invitedMemberIds ?? []),
  );
  const [baseline, setBaseline] = useState(participants);
  const [conflict, setConflict] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [addMember, setAddMember] = useState('');
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    description: 'Danh sách người tham dự có thay đổi chưa lưu.',
  });
  const addMemberRef = useRef<HTMLSelectElement>(null);
  const memberMap = new Map((members.data ?? []).map((member) => [member.id, member]));
  const availableMembers = (members.data ?? []).filter(
    (member) => !participants.some((item) => item.memberId === member.id),
  );
  const visible = participants.filter(
    (item) =>
      (filter === 'all' || item.response === filter) &&
      (memberMap.get(item.memberId)?.fullName ?? item.displayName ?? item.memberId)
        .toLocaleLowerCase('vi')
        .includes(search.toLocaleLowerCase('vi')),
  );
  const summary = summarizeParticipants(participants);
  function update(memberId: string, fields: Partial<EventParticipant>) {
    setParticipants((current) =>
      current.map((item) =>
        item.memberId === memberId
          ? { ...item, ...fields, updatedAt: new Date().toISOString() }
          : item,
      ),
    );
    setDirty(true);
    setFeedback('');
    setError('');
  }
  function save() {
    try {
      participantRepository.save(event.id, participants, baseline);
      markClean();
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      setDirty(false);
      setBaseline(participants);
      setConflict(false);
      setFeedback('Đã lưu danh sách tham dự.');
      setError('');
    } catch (failure) {
      setConflict(failure instanceof ParticipantConflictError);
      setError(failure instanceof Error ? failure.message : 'Chưa lưu được danh sách.');
    }
  }
  function refreshParticipants() {
    confirmDiscard(() => {
      const latest = participantRepository.list(event.id, event.invitedMemberIds ?? []);
      setParticipants(latest);
      setBaseline(latest);
      setDirty(false);
      markClean();
      setConflict(false);
      setError('');
      setFeedback('Đã tải danh sách mới. Các thay đổi chưa lưu trong biểu mẫu đã được bỏ.');
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    });
  }
  function exportList() {
    const rows = [
      ['Họ và tên', 'Trạng thái', 'Người đi cùng', 'Cập nhật'],
      ...visible.map((item) => [
        memberMap.get(item.memberId)?.fullName ?? item.displayName ?? item.memberId,
        responseLabels[item.response],
        String(item.companions),
        item.updatedAt ?? '',
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(['\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `nguoi-tham-du-${event.id}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="event-participants-page">
      <PageHeading
        title="Quản lý người tham dự"
        description={event.title}
        actions={
          <Link className="button button-secondary" to={`/events/${event.id}`}>
            <ArrowLeft size={17} />
            Về chi tiết sự kiện
          </Link>
        }
      />
      <div className="event-participants-summary">
        {(
          [
            [summary.invited, 'Thành viên được mời', 'total'],
            [summary.attending, 'Đã xác nhận', 'attending'],
            [summary.pending, 'Chưa phản hồi', 'pending'],
            [summary.people, 'Tổng số người dự kiến', 'total'],
          ] as const
        ).map(([count, label, tone]) => (
          <div className="card" key={label} data-stat-tone={tone}>
            <strong>{count}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <section className="card event-form-section">
        <h2>
          <Users size={22} />
          Danh sách tham dự
        </h2>
        <p className="event-participants-note">
          Danh sách được lưu trên trình duyệt này. Thêm người được mời không gửi thông báo hay lời
          mời ra ngoài.
        </p>
        <div className="event-participants-filters">
          <input
            className="input"
            placeholder="Tìm theo tên thành viên…"
            aria-label="Tìm người tham dự"
            value={search}
            onChange={(input) => setSearch(input.target.value)}
          />
          <select
            className="select"
            aria-label="Lọc phản hồi tham dự"
            value={filter}
            onChange={(input) => setFilter(input.target.value)}
          >
            <option value="all">Tất cả phản hồi</option>
            <option value="pending">Chưa phản hồi</option>
            <option value="attending">Đã xác nhận</option>
            <option value="declining">Không tham dự</option>
          </select>
          <button
            className="button button-secondary"
            type="button"
            disabled={!visible.length || members.isPending || members.isError}
            onClick={exportList}
          >
            <Download size={16} />
            Xuất CSV
          </button>
        </div>
        {!members.isPending && !members.isError && participants.length > 0 && (
          <p className="event-participants-count" aria-live="polite">
            Hiển thị {visible.length} / {participants.length} người trong danh sách
            {dirty ? ' · Có thay đổi chưa lưu' : ''}
          </p>
        )}
        {members.isPending ? (
          <p role="status">Đang tải thành viên…</p>
        ) : members.isError ? (
          <p className="field-error" role="alert">
            Không tải được thành viên.{' '}
            <button type="button" onClick={() => void members.refetch()}>
              Thử lại
            </button>
          </p>
        ) : visible.length ? (
          <div className="table-wrap">
            <table className="data-table event-participants-table">
              <thead>
                <tr>
                  <th>HỌ VÀ TÊN</th>
                  <th>PHẢN HỒI</th>
                  <th>ĐI CÙNG</th>
                  <th>CẬP NHẬT</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.memberId}>
                    <td>
                      <strong>
                        {memberMap.get(item.memberId)?.fullName ??
                          item.displayName ??
                          'Thành viên không còn trong danh sách'}
                      </strong>
                      <small>Đời thứ {memberMap.get(item.memberId)?.generation ?? '—'}</small>
                    </td>
                    <td>
                      <select
                        className="select"
                        aria-label={`Phản hồi của ${memberMap.get(item.memberId)?.fullName ?? item.displayName ?? item.memberId}`}
                        value={item.response}
                        onChange={(input) =>
                          update(item.memberId, {
                            response: input.target.value as EventParticipant['response'],
                            ...(input.target.value !== 'attending' ? { companions: 0 } : {}),
                          })
                        }
                      >
                        {Object.entries(responseLabels).map(([value, label]) => (
                          <option value={value} key={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        className="input"
                        style={{ width: 76 }}
                        type="number"
                        min="0"
                        max="10"
                        step="1"
                        aria-label={`Người đi cùng ${memberMap.get(item.memberId)?.fullName ?? item.memberId}`}
                        disabled={item.response !== 'attending'}
                        value={item.companions}
                        onChange={(input) => {
                          const number = Number(input.target.value);
                          if (Number.isInteger(number) && number >= 0 && number <= 10)
                            update(item.memberId, { companions: number });
                        }}
                      />
                    </td>
                    <td>
                      <small>
                        {item.updatedAt
                          ? new Date(item.updatedAt).toLocaleString('vi-VN')
                          : 'Chưa phản hồi'}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Chưa có người tham dự phù hợp"
            description={
              participants.length
                ? 'Đổi bộ lọc hoặc tìm theo tên khác.'
                : 'Chọn thành viên bên dưới để lập danh sách mời.'
            }
            action={
              <button
                className="button button-secondary"
                type="button"
                disabled={!participants.length && !availableMembers.length}
                onClick={() => {
                  if (participants.length) {
                    setSearch('');
                    setFilter('all');
                  } else addMemberRef.current?.focus();
                }}
              >
                {participants.length ? 'Xóa bộ lọc' : 'Chọn thành viên để mời'}
              </button>
            }
          />
        )}
        <div className="event-participants-filters">
          <select
            className="select"
            ref={addMemberRef}
            style={{ flex: 1, width: 'auto' }}
            value={addMember}
            aria-label="Thành viên cần mời"
            disabled={members.isPending || members.isError || !availableMembers.length}
            onChange={(input) => setAddMember(input.target.value)}
          >
            <option value="">Chọn thành viên để thêm vào danh sách</option>
            {availableMembers.map((member) => (
              <option value={member.id} key={member.id}>
                {member.fullName}
              </option>
            ))}
          </select>
          <button
            className="button button-secondary"
            type="button"
            disabled={!addMember || members.isPending || members.isError}
            onClick={() => {
              setParticipants((current) => [
                ...current,
                { memberId: addMember, response: 'pending', companions: 0, updatedAt: null },
              ]);
              setAddMember('');
              setDirty(true);
              setFeedback('');
            }}
          >
            <Plus size={17} />
            Thêm người được mời
          </button>
        </div>
        <div className="event-participants-footer">
          <p className="muted small">
            {dirty ? 'Có thay đổi chưa lưu.' : 'Danh sách đã được lưu.'}
          </p>
          <button className="button button-primary" type="button" disabled={!dirty} onClick={save}>
            <Save size={17} />
            Lưu danh sách
          </button>
        </div>
        {feedback && (
          <p className="event-feedback event-feedback-success" role="status">
            {feedback}
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {conflict && (
          <button className="button button-secondary" type="button" onClick={refreshParticipants}>
            <RefreshCw size={16} aria-hidden="true" />
            Tải danh sách mới và bỏ thay đổi chưa lưu
          </button>
        )}
      </section>
    </div>
  );
}
export function EventParticipantsPage() {
  const { session } = useSession();
  const { eventId } = useParams<{ eventId: string }>();
  const query = useEvents();
  if (!canManageContent(session?.user)) return <EventPermissionNotice />;
  if (query.isPending) return <PageLoading />;
  if (query.isError)
    return (
      <EmptyState
        title="Chưa tải được sự kiện"
        action={
          <button className="button button-primary" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        }
      />
    );
  const event = query.data.find((item) => item.id === eventId);
  if (!event)
    return (
      <EmptyState
        title="Không tìm thấy sự kiện"
        action={
          <Link className="button button-primary" to="/events">
            Về lịch sự kiện
          </Link>
        }
      />
    );
  return <ParticipantManager event={event} key={event.id} />;
}
