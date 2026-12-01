import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Crown,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, SavedMark } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { useTreeFacts } from '@/features/backend-members/queries';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { AdminDialog } from '@/features/administration/components';
import { committeeRepository, type CommitteeTerm } from './committee-repository';
import {
  committeeAppointmentTitle,
  committeePositionNames,
  committeePositionOrder,
  committeeStatusNames,
  committeeStatusOrder,
  committeeStatusTone,
  committeeToday,
  formatCommitteeDay,
  type CommitteeAppointment,
  type CommitteePosition,
} from './committee-text';
import { committeeTermsKey, useCommitteeTerms } from './queries';

type Appointment = CommitteeAppointment;
type Position = CommitteePosition;

type ConfirmState =
  | { kind: 'activate'; term: CommitteeTerm }
  | { kind: 'close'; term: CommitteeTerm }
  | { kind: 'end'; term: CommitteeTerm; appointment: Appointment }
  | { kind: 'remove'; term: CommitteeTerm; appointment: Appointment }
  | null;

export function CommitteeTermsPanel() {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const key = committeeTermsKey(userId, clanId);
  const terms = useCommitteeTerms(clanId);
  const [feedback, setFeedback] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [appointing, setAppointing] = useState<CommitteeTerm | null>(null);
  const [confirming, setConfirming] = useState<ConfirmState>(null);
  const refresh = () => void client.invalidateQueries({ queryKey: key });
  const transition = useMutation({
    mutationFn: (input: { termId: number; action: 'activate' | 'close' }) =>
      input.action === 'activate'
        ? committeeRepository.activate(clanId, input.termId)
        : committeeRepository.close(clanId, input.termId, committeeToday()),
    onSuccess: () => {
      setConfirming(null);
      setFeedback('Đã cập nhật trạng thái nhiệm kỳ.');
      refresh();
    },
  });
  const finish = useMutation({
    mutationFn: (input: { termId: number; appointmentId: number }) =>
      committeeRepository.endAppointment(
        clanId,
        input.termId,
        input.appointmentId,
        committeeToday(),
      ),
    onSuccess: () => {
      setConfirming(null);
      setFeedback('Đã kết thúc chức vụ.');
      refresh();
    },
  });
  const removeDraft = useMutation({
    mutationFn: (input: { termId: number; appointmentId: number }) =>
      committeeRepository.removeDraftAppointment(clanId, input.termId, input.appointmentId),
    onSuccess: () => {
      setConfirming(null);
      setFeedback('Đã bỏ người khỏi nhiệm kỳ nháp. Hồ sơ và tài khoản vẫn được giữ.');
      refresh();
    },
  });
  const sorted = useMemo(
    () =>
      [...(terms.data ?? [])].sort(
        (a, b) =>
          committeeStatusOrder[a.status] - committeeStatusOrder[b.status] ||
          b.termStartDate.localeCompare(a.termStartDate) ||
          a.termName.localeCompare(b.termName, 'vi'),
      ),
    [terms.data],
  );
  const current = sorted.find((term) => term.status === 'CURRENT');
  const pending = transition.isPending || finish.isPending || removeDraft.isPending;
  const openCreate = () => setCreateOpen(true);
  const askActivate = (term: CommitteeTerm) => {
    transition.reset();
    setConfirming({ kind: 'activate', term });
  };
  const askClose = (term: CommitteeTerm) => {
    transition.reset();
    setConfirming({ kind: 'close', term });
  };
  const askEnd = (term: CommitteeTerm, appointment: Appointment) => {
    finish.reset();
    setConfirming({ kind: 'end', term, appointment });
  };
  const askRemove = (term: CommitteeTerm, appointment: Appointment) => {
    removeDraft.reset();
    setConfirming({ kind: 'remove', term, appointment });
  };
  const closeConfirm = () => {
    if (pending) return;
    setConfirming(null);
    transition.reset();
    finish.reset();
    removeDraft.reset();
  };
  const runConfirm = () => {
    if (!confirming) return;
    if (confirming.kind === 'remove')
      removeDraft.mutate({ termId: confirming.term.id, appointmentId: confirming.appointment.id });
    else if (confirming.kind === 'end')
      finish.mutate({ termId: confirming.term.id, appointmentId: confirming.appointment.id });
    else transition.mutate({ termId: confirming.term.id, action: confirming.kind });
  };
  return (
    <section className="card admin-section api-term-section">
      <div className="admin-section-heading">
        <div>
          <h2>
            <Users size={20} aria-hidden="true" />
            Nhiệm kỳ & chức vụ
          </h2>
          <p>
            Mỗi nhiệm kỳ là một khoảng thời gian ghi người giữ chức trong dòng họ. Tạo bản nháp,
            thêm hoặc bỏ người, rồi kích hoạt khi đến ngày bắt đầu. Chức vụ không cấp quyền tài
            khoản.
          </p>
        </div>
        {sorted.length > 0 && (
          <button type="button" className="button button-primary" onClick={openCreate}>
            <Plus size={17} aria-hidden="true" />
            Tạo nhiệm kỳ
          </button>
        )}
      </div>
      {feedback && (
        <p key={feedback} role="status" className="admin-feedback">
          <SavedMark size={18} /> {feedback}
        </p>
      )}
      {terms.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải nhiệm kỳ…" />
      ) : terms.isError ? (
        <WorkspaceProblem error={terms.error} scope="nhiệm kỳ" retry={() => void terms.refetch()} />
      ) : sorted.length ? (
        <>
          <div className="api-term-summary">
            <span className="api-term-summary-current">
              <Crown size={16} aria-hidden="true" />
              {current ? `Đương nhiệm: ${current.termName}` : 'Chưa có nhiệm kỳ đương nhiệm'}
            </span>
            <span>{sorted.length} nhiệm kỳ đã ghi nhận</span>
          </div>
          <div className="api-term-list">
            {sorted.map((term) => (
              <TermBox
                key={term.id}
                term={term}
                pending={pending}
                onAppoint={setAppointing}
                onActivate={askActivate}
                onClose={askClose}
                onEndAppointment={(appointment) => askEnd(term, appointment)}
                onRemoveAppointment={(appointment) => askRemove(term, appointment)}
              />
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          title="Chưa có nhiệm kỳ nào được ghi nhận."
          description="Tạo nhiệm kỳ nháp, chọn người giữ chức, rồi kích hoạt khi đến ngày bắt đầu. Quyền tài khoản được quản lý riêng."
          action={
            <button type="button" className="button button-primary" onClick={openCreate}>
              <Plus size={17} aria-hidden="true" />
              Tạo nhiệm kỳ
            </button>
          }
        />
      )}
      {createOpen && (
        <CreateTermDialog
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            setFeedback('Đã lưu nhiệm kỳ.');
            refresh();
          }}
        />
      )}
      {appointing && (
        <AppointmentDialog
          key={appointing.id}
          term={appointing}
          onClose={() => setAppointing(null)}
          onSaved={() => {
            setAppointing(null);
            setFeedback('Đã ghi nhận chức vụ.');
            refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={confirming !== null}
        title={
          confirming?.kind === 'activate'
            ? 'Kích hoạt nhiệm kỳ?'
            : confirming?.kind === 'close'
              ? 'Kết thúc nhiệm kỳ?'
              : confirming?.kind === 'remove'
                ? 'Bỏ người khỏi nhiệm kỳ nháp?'
                : 'Kết thúc chức vụ?'
        }
        confirmLabel={
          confirming?.kind === 'activate'
            ? 'Kích hoạt nhiệm kỳ'
            : confirming?.kind === 'close'
              ? 'Kết thúc nhiệm kỳ'
              : confirming?.kind === 'remove'
                ? 'Bỏ khỏi nhiệm kỳ'
                : 'Kết thúc chức vụ'
        }
        danger={
          confirming?.kind === 'close' ||
          confirming?.kind === 'end' ||
          confirming?.kind === 'remove'
        }
        pending={pending}
        error={
          confirming?.kind === 'end'
            ? finish.error
            : confirming?.kind === 'remove'
              ? removeDraft.error
              : transition.error
        }
        onConfirm={runConfirm}
        onClose={closeConfirm}
      >
        {confirming?.kind === 'activate' && (
          <p>
            Nhiệm kỳ “{confirming.term.termName}” (
            {formatCommitteeDay(confirming.term.termStartDate)} –{' '}
            {formatCommitteeDay(confirming.term.termEndDate)}) sẽ chuyển sang Đương nhiệm. Chức vụ
            đã ghi vẫn được giữ nguyên. Cần đúng một Trưởng ban đang đảm nhiệm và ngày hiện tại nằm
            trong nhiệm kỳ.
          </p>
        )}
        {confirming?.kind === 'close' && (
          <p>
            Nhiệm kỳ “{confirming.term.termName}” sẽ kết thúc từ hôm nay. Hồ sơ và chức vụ đã ghi
            vẫn được lưu; không thể mở lại nhiệm kỳ này.
          </p>
        )}
        {confirming?.kind === 'end' && (
          <p>
            {confirming.appointment.fullName} sẽ thôi giữ chức{' '}
            {committeeAppointmentTitle(confirming.appointment)} từ hôm nay. Lịch sử chức vụ vẫn được
            giữ trong nhiệm kỳ “{confirming.term.termName}”.
          </p>
        )}
        {confirming?.kind === 'remove' && (
          <p>
            Bỏ {confirming.appointment.fullName} khỏi nhiệm kỳ nháp “{confirming.term.termName}”. Hồ
            sơ gia phả và tài khoản của người này vẫn được giữ nguyên.
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}

function TermBox({
  term,
  pending,
  onAppoint,
  onActivate,
  onClose,
  onEndAppointment,
  onRemoveAppointment,
}: {
  term: CommitteeTerm;
  pending: boolean;
  onAppoint: (term: CommitteeTerm) => void;
  onActivate: (term: CommitteeTerm) => void;
  onClose: (term: CommitteeTerm) => void;
  onEndAppointment: (appointment: Appointment) => void;
  onRemoveAppointment: (appointment: Appointment) => void;
}) {
  const appointments = useMemo(
    () =>
      [...term.appointments].sort(
        (a, b) =>
          committeePositionOrder[a.position] - committeePositionOrder[b.position] ||
          a.fullName.localeCompare(b.fullName, 'vi'),
      ),
    [term.appointments],
  );
  const [expanded, setExpanded] = useState(term.status !== 'PAST');
  const canEnd = (appointment: Appointment) =>
    term.status === 'CURRENT' && !appointment.endDate && appointment.startDate <= committeeToday();
  return (
    <article className={`api-term-box is-${term.status.toLowerCase()}`}>
      <header className="api-term-head">
        <div>
          <h3>{term.termName}</h3>
          <p className="api-term-dates">
            <CalendarDays size={14} aria-hidden="true" />
            <span>
              {formatCommitteeDay(term.termStartDate)} – {formatCommitteeDay(term.termEndDate)}
            </span>
          </p>
        </div>
        <div className="api-term-head-meta">
          <Badge tone={committeeStatusTone[term.status]}>{committeeStatusNames[term.status]}</Badge>
          <span className="api-term-count">{appointments.length} chức vụ</span>
          {term.status === 'PAST' && (
            <button
              type="button"
              className="button button-ghost api-term-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
              {expanded ? 'Thu gọn' : 'Xem chi tiết'}
            </button>
          )}
        </div>
      </header>
      {term.description && <p className="api-term-description">{term.description}</p>}
      {expanded && (
        <>
          <div className="api-term-body">
            <div className="api-term-body-head">
              <span>Chức vụ trong nhiệm kỳ</span>
            </div>
            {appointments.length ? (
              <ul className="api-term-appointments">
                {appointments.map((appointment) => (
                  <li key={appointment.id}>
                    <Avatar name={appointment.fullName} size="sm" />
                    <div>
                      <strong>{appointment.fullName}</strong>
                      <small>
                        {committeeAppointmentTitle(appointment)} ·{' '}
                        {formatCommitteeDay(appointment.startDate)} –{' '}
                        {appointment.endDate ? formatCommitteeDay(appointment.endDate) : 'đến nay'}
                      </small>
                    </div>
                    {canEnd(appointment) && (
                      <button
                        type="button"
                        className="button button-ghost api-term-end"
                        disabled={pending}
                        onClick={() => onEndAppointment(appointment)}
                      >
                        Kết thúc
                      </button>
                    )}
                    {term.status === 'DRAFT' && (
                      <button
                        type="button"
                        className="button button-ghost api-term-end"
                        disabled={pending}
                        onClick={() => onRemoveAppointment(appointment)}
                      >
                        Bỏ khỏi nhiệm kỳ
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="api-term-empty-line">Chưa ghi nhận chức vụ.</p>
            )}
          </div>
          <footer className="api-term-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => onAppoint(term)}
            >
              <UserPlus size={15} aria-hidden="true" />
              Thêm người giữ chức
            </button>
            {term.status === 'DRAFT' && (
              <button
                type="button"
                className="button button-primary"
                disabled={pending}
                onClick={() => onActivate(term)}
              >
                <CircleCheck size={15} aria-hidden="true" />
                Bắt đầu nhiệm kỳ
              </button>
            )}
            {term.status === 'CURRENT' && (
              <button
                type="button"
                className="button button-ghost"
                disabled={pending}
                onClick={() => onClose(term)}
              >
                Kết thúc nhiệm kỳ
              </button>
            )}
          </footer>
        </>
      )}
    </article>
  );
}

function CreateTermDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { clanId } = useActiveClan();
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [historical, setHistorical] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      committeeRepository.create(clanId, {
        termName: name.trim(),
        termStartDate: start,
        termEndDate: end,
        historical,
      }),
    onSuccess: onCreated,
  });
  const dateOrderInvalid = Boolean(start && end && end < start);
  const historicalInvalid = historical && Boolean(end) && end > committeeToday();
  const valid =
    Boolean(name.trim()) &&
    Boolean(start) &&
    Boolean(end) &&
    !dateOrderInvalid &&
    !historicalInvalid;
  return (
    <AdminDialog title="Tạo nhiệm kỳ" onClose={onClose} busy={create.isPending}>
      <p className="muted">
        Nhiệm kỳ lưu tên và khoảng thời gian đảm nhiệm. Sau khi tạo bản nháp, chọn hồ sơ gia phả của
        người giữ chức; bạn có thể bỏ họ trước khi kích hoạt. Việc này không thay đổi quyền tài
        khoản.
      </p>
      <form
        className="admin-form"
        aria-busy={create.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) create.mutate();
        }}
      >
        <label className="field">
          Tên nhiệm kỳ
          <input
            className="input"
            required
            maxLength={255}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="api-term-date-fields">
          <label className="field">
            Ngày bắt đầu
            <input
              className="input"
              type="date"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="field">
            Ngày kết thúc
            <input
              className="input"
              type="date"
              required
              min={start || undefined}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
        </div>
        <label className="admin-check-setting">
          <input
            type="checkbox"
            checked={historical}
            onChange={(event) => setHistorical(event.target.checked)}
          />
          <span>
            <strong>Ghi nhận nhiệm kỳ đã qua</strong>
            <small>
              Dùng khi nhập lại nhiệm kỳ đã kết thúc; ngày kết thúc không được sau hôm nay.
            </small>
          </span>
        </label>
        {dateOrderInvalid && (
          <p className="admin-feedback admin-feedback-error" role="alert">
            Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.
          </p>
        )}
        {historicalInvalid && (
          <p className="admin-feedback admin-feedback-error" role="alert">
            Nhiệm kỳ đã qua không thể kết thúc sau hôm nay.
          </p>
        )}
        {create.isError && <WorkspaceProblem error={create.error} scope="tạo nhiệm kỳ" compact />}
        <div className="admin-footer-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={create.isPending}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={!valid || create.isPending}
          >
            {create.isPending ? 'Đang lưu…' : 'Lưu nhiệm kỳ'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

function AppointmentDialog({
  term,
  onClose,
  onSaved,
}: {
  term: CommitteeTerm;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { clanId, tree } = useActiveClan();
  const facts = useTreeFacts(tree?.id);
  const [personId, setPersonId] = useState<number | null>(null);
  const [position, setPosition] = useState<Position>('MEMBER');
  const [customTitle, setCustomTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const appoint = useMutation({
    mutationFn: () =>
      committeeRepository.appoint(clanId, term.id, {
        familyMemberId: personId!,
        position,
        startDate: start,
        ...(end ? { endDate: end } : {}),
        ...(position === 'OTHER' ? { customPositionTitle: customTitle.trim() } : {}),
      }),
    onSuccess: onSaved,
  });
  const dateOrderInvalid = Boolean(start && end && end < start);
  const valid =
    Boolean(personId) &&
    Boolean(start) &&
    !dateOrderInvalid &&
    (term.status !== 'PAST' || Boolean(end)) &&
    (position !== 'OTHER' || Boolean(customTitle.trim()));
  return (
    <AdminDialog title="Thêm người giữ chức" onClose={onClose} busy={appoint.isPending}>
      <div className="api-term-dialog-summary">
        <strong>{term.termName}</strong>
        <span>
          {formatCommitteeDay(term.termStartDate)} – {formatCommitteeDay(term.termEndDate)} ·{' '}
          {committeeStatusNames[term.status]}
        </span>
      </div>
      <form
        className="admin-form"
        aria-busy={appoint.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) appoint.mutate();
        }}
      >
        {facts.facts ? (
          <MemberPicker
            label="Hồ sơ gia phả của người giữ chức"
            value={personId}
            onChange={setPersonId}
            people={facts.facts.graph.nodes}
            generations={facts.facts.generations.of}
          />
        ) : !tree ? (
          <p className="muted">Cần có cây gia phả để ghi chức vụ.</p>
        ) : facts.isError ? (
          <WorkspaceProblem
            error={facts.error}
            scope="hồ sơ cây gia phả"
            compact
            retry={() => void facts.refetch()}
          />
        ) : (
          <WorkspaceSkeleton rows={1} label="Đang tải hồ sơ cây gia phả…" />
        )}
        <label className="field">
          Chức vụ
          <select
            className="select"
            value={position}
            onChange={(event) => setPosition(event.target.value as Position)}
          >
            {Object.entries(committeePositionNames).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {position === 'OTHER' && (
          <label className="field">
            Tên chức vụ
            <input
              className="input"
              required
              maxLength={255}
              value={customTitle}
              onChange={(event) => setCustomTitle(event.target.value)}
            />
          </label>
        )}
        <div className="api-term-date-fields">
          <label className="field">
            Bắt đầu đảm nhiệm
            <input
              className="input"
              type="date"
              required
              min={term.termStartDate}
              max={term.termEndDate}
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="field">
            Kết thúc đảm nhiệm{term.status === 'PAST' ? '' : ' (nếu đã biết)'}
            <input
              className="input"
              type="date"
              required={term.status === 'PAST'}
              min={start || term.termStartDate}
              max={term.termEndDate}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
        </div>
        {dateOrderInvalid && (
          <p className="admin-feedback admin-feedback-error" role="alert">
            Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.
          </p>
        )}
        {appoint.isError && <WorkspaceProblem error={appoint.error} scope="ghi chức vụ" compact />}
        <div className="admin-footer-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={appoint.isPending}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={!valid || appoint.isPending}
          >
            {appoint.isPending ? 'Đang lưu…' : 'Lưu chức vụ'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
