import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CalendarDays,
  FileText,
  Info,
  ListPlus,
  MapPin,
  Plus,
  Save,
  Trash2,
  Upload,
  Users,
  Eye,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useMembers } from '@/features/members';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useEvents, useSaveEvent, keepLocalMaterial, releaseLocalMaterial } from './repository';
import { eventFormSchema } from './schema';
import type { EventFormValues } from './schema';
import { eventCategories } from './types';
import type { FamilyEvent } from './types';
import { clearEventFieldErrors, eventFieldErrorId } from './form-errors';
import { createEventSaveBaseline } from './event-save-conflict';
import './event-form.css';

function defaults(event?: FamilyEvent): EventFormValues {
  const next = new Date();
  next.setDate(next.getDate() + 7);
  const date = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
  return {
    title: event?.title ?? '',
    category: event?.category ?? 'Ngày giỗ',
    date: event?.date ?? date,
    endDate: event?.endDate ?? event?.date ?? date,
    startTime: event?.startTime ?? '08:00',
    endTime: event?.endTime ?? '13:00',
    allDay: event?.allDay ?? false,
    location: event?.location ?? '',
    address: event?.address ?? '',
    description: event?.description ?? '',
    organizer: event?.organizer ?? 'Ban liên lạc dòng họ Nguyễn Đình',
    visibility: event?.visibility ?? 'members',
    invitedMemberIds: event?.invitedMemberIds ?? [],
    agenda: event?.agenda ?? [],
    materials: event?.materials ?? [],
  };
}

function EventForm({ event }: { event?: FamilyEvent }) {
  const navigate = useNavigate();
  const save = useSaveEvent();
  const members = useMembers();
  const [values, setValues] = useState<EventFormValues>(() => defaults(event));
  const [baseline, setBaseline] = useState(() => JSON.stringify(values));
  // Query invalidation can change the event prop without replacing this form's draft.
  const saveBaseline = useRef(event ? createEventSaveBaseline(event) : undefined);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [uploading, setUploading] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const temporaryMaterials = useRef(new Set<string>());
  const submitting = useRef(false);
  const active = useRef(true);
  const dirty = JSON.stringify(values) !== baseline;
  const { markClean } = useUnsavedChanges({
    dirty,
    pending: save.isPending || uploading,
    description: 'Thông tin, chương trình và tư liệu sự kiện chưa được lưu.',
  });
  useEffect(() => {
    active.current = true;
    const pending = temporaryMaterials.current;
    return () => {
      active.current = false;
      pending.forEach(releaseLocalMaterial);
    };
  }, []);
  const date = new Date(`${values.date}T12:00:00`);
  const candidateMembers = (members.data ?? []).filter((member) =>
    member.fullName.toLocaleLowerCase('vi').includes(memberSearch.toLocaleLowerCase('vi')),
  );

  function change<K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) {
    if (submitting.current || save.isPending) return;
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => clearEventFieldErrors(current, key));
    setFeedback('');
  }
  function appendMaterials(additions: EventFormValues['materials']) {
    // Keep edits made while IndexedDB/image decoding is pending; do not restore a removed file.
    setValues((current) => ({ ...current, materials: [...current.materials, ...additions] }));
    setErrors((current) => clearEventFieldErrors(current, 'materials'));
    setFeedback('');
  }
  async function acceptFiles(files: File[]) {
    if (uploading || submitting.current || save.isPending) return;
    setUploading(true);
    const additions: EventFormValues['materials'] = [];
    let skipped = 0;
    for (const file of files) {
      if (
        !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type) ||
        file.size < 1 ||
        file.size > 20 * 1024 * 1024 ||
        values.materials.length + additions.length >= 5
      ) {
        skipped++;
        continue;
      }
      const id = `material-${crypto.randomUUID()}`;
      try {
        await keepLocalMaterial(id, file);
        if (!active.current) {
          releaseLocalMaterial(id);
          return;
        }
      } catch (error) {
        if (!active.current) return;
        if (additions.length) appendMaterials(additions);
        setErrors((current) => ({
          ...current,
          materials: error instanceof Error ? error.message : 'Không lưu được tệp.',
        }));
        setUploading(false);
        return;
      }
      temporaryMaterials.current.add(id);
      additions.push({ id, name: file.name, type: file.type, size: file.size });
    }
    appendMaterials(additions);
    setUploading(false);
    if (skipped)
      setErrors((current) => ({
        ...current,
        materials: `Bỏ qua ${skipped} tệp. Tối đa 5 tệp JPG, PNG, WebP hoặc PDF, mỗi tệp không quá 20 MB.`,
      }));
  }
  function filesChanged(inputEvent: ChangeEvent<HTMLInputElement>) {
    void acceptFiles(Array.from(inputEvent.currentTarget.files ?? []));
    inputEvent.currentTarget.value = '';
  }
  async function submit(publication: 'draft' | 'published') {
    if (uploading || submitting.current || save.isPending) return;
    setErrors({});
    setFeedback('');
    const result = eventFormSchema.safeParse(values);
    if (!result.success) {
      const next: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        next[issue.path.join('.')] = issue.message;
      });
      setErrors(next);
      window.requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    // Protect the immutable validated snapshot before React renders the pending state.
    submitting.current = true;
    try {
      const record = await save.mutateAsync({
        input: result.data,
        publication,
        id: event?.id,
        baseline: saveBaseline.current,
      });
      saveBaseline.current = createEventSaveBaseline(record);
      result.data.materials.forEach((material) => temporaryMaterials.current.delete(material.id));
      event?.materials
        ?.filter((material) => !result.data.materials.some((item) => item.id === material.id))
        .forEach((material) => releaseLocalMaterial(material.id));
      setValues(result.data);
      setBaseline(JSON.stringify(result.data));
      markClean();
      if (publication === 'draft') {
        setFeedback('Đã lưu bản nháp trên trình duyệt. Chưa công bố hoặc gửi lời mời.');
        if (!event) navigate(`/events/${record.id}/edit`, { replace: true });
      } else navigate(`/events/${record.id}`, { state: { eventSaved: true } });
    } catch (error) {
      setErrors({
        submit: error instanceof Error ? error.message : 'Chưa lưu được sự kiện. Vui lòng thử lại.',
      });
    } finally {
      submitting.current = false;
    }
  }
  function formSubmit(formEvent: FormEvent) {
    formEvent.preventDefault();
    void submit('published');
  }
  const fieldError = (name: string) =>
    errors[name] ? (
      <span className="field-error" id={eventFieldErrorId(name)} role="alert">
        {errors[name]}
      </span>
    ) : null;

  return (
    <div className="event-form-page">
      <PageHeading
        title={event ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện'}
        description="Ghi lại lịch sum họp, ngày giỗ và những dịp quan trọng của dòng họ."
        actions={
          <Link className="button button-secondary" to={event ? `/events/${event.id}` : '/events'}>
            <ArrowLeft size={17} />
            Quay lại {event ? 'chi tiết' : 'lịch sự kiện'}
          </Link>
        }
      />
      {event?.publication === 'draft' && (
        <p className="notice" role="status">
          Bản nháp đã lưu trên trình duyệt. Chọn Lưu thay đổi để hoàn tất sự kiện; chưa có lời mời
          nào được gửi.
        </p>
      )}
      <form onSubmit={formSubmit} noValidate aria-busy={save.isPending || uploading}>
        <fieldset disabled={save.isPending} style={{ display: 'contents' }}>
          <div className="event-form-layout">
            <div className="event-form-sections">
              <section className="card event-form-section">
                <h2>
                  <Info size={21} />
                  Thông tin cơ bản
                </h2>
                <div className="form-grid">
                  <label className="field">
                    Tên sự kiện *
                    <input
                      className="input"
                      value={values.title}
                      onChange={(input) => change('title', input.target.value)}
                      maxLength={120}
                      aria-invalid={Boolean(errors.title)}
                      aria-describedby={errors.title ? eventFieldErrorId('title') : undefined}
                      placeholder="Ví dụ: Lễ giỗ Tổ năm 2026"
                    />
                    {fieldError('title')}
                  </label>
                  <label className="field">
                    Loại sự kiện *
                    <select
                      className="select"
                      value={values.category}
                      onChange={(input) =>
                        change('category', input.target.value as EventFormValues['category'])
                      }
                    >
                      {eventCategories.map((category) => (
                        <option key={category}>{category}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field event-form-wide">
                    Đơn vị tổ chức *
                    <input
                      className="input"
                      value={values.organizer}
                      onChange={(input) => change('organizer', input.target.value)}
                      maxLength={150}
                      aria-invalid={Boolean(errors.organizer)}
                      aria-describedby={
                        errors.organizer ? eventFieldErrorId('organizer') : undefined
                      }
                    />
                    {fieldError('organizer')}
                  </label>
                </div>
              </section>
              <section className="card event-form-section">
                <h2>
                  <CalendarDays size={21} />
                  Thời gian và địa điểm
                </h2>
                <div className="form-grid event-time-grid">
                  <label className="field">
                    Ngày bắt đầu *
                    <input
                      className="input"
                      type="date"
                      value={values.date}
                      onChange={(input) => change('date', input.target.value)}
                      aria-invalid={Boolean(errors.date)}
                      aria-describedby={errors.date ? eventFieldErrorId('date') : undefined}
                    />
                    {fieldError('date')}
                  </label>
                  <label className="field">
                    Giờ bắt đầu *
                    <input
                      className="input"
                      type="time"
                      disabled={values.allDay}
                      value={values.startTime}
                      onChange={(input) => change('startTime', input.target.value)}
                      aria-invalid={Boolean(errors.startTime)}
                      aria-describedby={
                        errors.startTime ? eventFieldErrorId('startTime') : undefined
                      }
                    />
                    {fieldError('startTime')}
                  </label>
                  <label className="field">
                    Ngày kết thúc *
                    <input
                      className="input"
                      type="date"
                      min={values.date}
                      value={values.endDate}
                      onChange={(input) => change('endDate', input.target.value)}
                      aria-invalid={Boolean(errors.endDate)}
                      aria-describedby={errors.endDate ? eventFieldErrorId('endDate') : undefined}
                    />
                    {fieldError('endDate')}
                  </label>
                  <label className="field">
                    Giờ kết thúc *
                    <input
                      className="input"
                      type="time"
                      disabled={values.allDay}
                      value={values.endTime}
                      onChange={(input) => change('endTime', input.target.value)}
                      aria-invalid={Boolean(errors.endTime)}
                      aria-describedby={errors.endTime ? eventFieldErrorId('endTime') : undefined}
                    />
                    {fieldError('endTime')}
                  </label>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={values.allDay}
                    onChange={(input) => change('allDay', input.target.checked)}
                  />
                  Cả ngày
                </label>
                <div className="form-grid">
                  <label className="field">
                    Tên địa điểm *
                    <input
                      className="input"
                      value={values.location}
                      onChange={(input) => change('location', input.target.value)}
                      placeholder="Ví dụ: Nhà thờ họ"
                      maxLength={200}
                      aria-invalid={Boolean(errors.location)}
                      aria-describedby={errors.location ? eventFieldErrorId('location') : undefined}
                    />
                    {fieldError('location')}
                  </label>
                  <label className="field">
                    Địa chỉ chi tiết
                    <input
                      className="input"
                      value={values.address}
                      onChange={(input) => change('address', input.target.value)}
                      placeholder="Thôn, xã/phường, tỉnh/thành phố…"
                      maxLength={300}
                    />
                  </label>
                </div>
              </section>
              <section className="card event-form-section">
                <h2>
                  <FileText size={21} />
                  Nội dung và tư liệu
                </h2>
                <label className="field">
                  Mô tả sự kiện
                  <textarea
                    className="textarea"
                    rows={5}
                    value={values.description}
                    onChange={(input) => change('description', input.target.value)}
                    maxLength={5000}
                    placeholder="Mục đích, nội dung và những điều cần chuẩn bị…"
                  />
                </label>
                <label
                  className="event-upload-area"
                  onDragOver={(drag) => drag.preventDefault()}
                  onDrop={(drop) => {
                    drop.preventDefault();
                    acceptFiles(Array.from(drop.dataTransfer.files));
                  }}
                >
                  <Upload size={27} />
                  <strong>Chọn tệp hoặc kéo thả vào đây</strong>
                  <span>JPG, PNG, WebP hoặc PDF · Tối đa 5 tệp, mỗi tệp 20 MB</span>
                  <input
                    ref={fileInput}
                    type="file"
                    aria-label="Chọn tư liệu sự kiện từ thiết bị"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    multiple
                    disabled={uploading || save.isPending}
                    aria-invalid={Boolean(errors.materials)}
                    aria-describedby={errors.materials ? eventFieldErrorId('materials') : undefined}
                    onChange={filesChanged}
                  />
                </label>
                {fieldError('materials')}
                <ul className="event-upload-list">
                  {values.materials.map((material) => (
                    <li key={material.id}>
                      <FileText size={18} />
                      <span>
                        {material.name}
                        <small>
                          {(material.size / 1024 / 1024).toFixed(2)} MB · Bản xem trên thiết bị
                        </small>
                      </span>
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={`Bỏ tệp ${material.name}`}
                        onClick={() => {
                          if (submitting.current || save.isPending) return;
                          if (temporaryMaterials.current.has(material.id)) {
                            releaseLocalMaterial(material.id);
                            temporaryMaterials.current.delete(material.id);
                          }
                          change(
                            'materials',
                            values.materials.filter((item) => item.id !== material.id),
                          );
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="event-local-note">
                  Tệp được lưu trên thiết bị và có thể mở lại sau khi tải lại trang. Chưa tải lên
                  máy chủ hoặc đồng bộ sang thiết bị khác.
                </p>
              </section>
              <section className="card event-form-section">
                <div className="event-form-section-head">
                  <h2>
                    <ListPlus size={21} />
                    Chương trình
                  </h2>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={values.agenda.length >= 30}
                    onClick={() =>
                      change('agenda', [
                        ...values.agenda,
                        { time: values.startTime, title: '', description: '' },
                      ])
                    }
                  >
                    <Plus size={16} />
                    Thêm hoạt động
                  </button>
                </div>
                {!values.agenda.length && (
                  <p className="muted">Chưa có chương trình. Bạn có thể bổ sung sau.</p>
                )}
                {values.agenda.map((item, index) => (
                  <div className="event-agenda-editor" key={index}>
                    <label className="field">
                      Giờ
                      <input
                        className="input"
                        type="time"
                        value={item.time}
                        aria-invalid={Boolean(errors[`agenda.${index}.time`])}
                        aria-describedby={
                          errors[`agenda.${index}.time`]
                            ? eventFieldErrorId(`agenda.${index}.time`)
                            : undefined
                        }
                        onChange={(input) =>
                          change(
                            'agenda',
                            values.agenda.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, time: input.target.value } : entry,
                            ),
                          )
                        }
                      />
                      {fieldError(`agenda.${index}.time`)}
                    </label>
                    <label className="field">
                      Hoạt động
                      <input
                        className="input"
                        value={item.title}
                        maxLength={150}
                        aria-invalid={Boolean(errors[`agenda.${index}.title`])}
                        aria-describedby={
                          errors[`agenda.${index}.title`]
                            ? eventFieldErrorId(`agenda.${index}.title`)
                            : undefined
                        }
                        onChange={(input) =>
                          change(
                            'agenda',
                            values.agenda.map((entry, entryIndex) =>
                              entryIndex === index
                                ? { ...entry, title: input.target.value }
                                : entry,
                            ),
                          )
                        }
                        placeholder="Tên hoạt động"
                      />
                      {fieldError(`agenda.${index}.title`)}
                    </label>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={`Xóa hoạt động ${index + 1}`}
                      onClick={() =>
                        change(
                          'agenda',
                          values.agenda.filter((_, entryIndex) => entryIndex !== index),
                        )
                      }
                    >
                      <Trash2 size={17} />
                    </button>
                    <label className="field event-form-wide">
                      Ghi chú
                      <input
                        className="input"
                        value={item.description}
                        maxLength={300}
                        onChange={(input) =>
                          change(
                            'agenda',
                            values.agenda.map((entry, entryIndex) =>
                              entryIndex === index
                                ? { ...entry, description: input.target.value }
                                : entry,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                ))}
                {fieldError('agenda')}
              </section>
              <section className="card event-form-section">
                <h2>
                  <Eye size={21} />
                  Phạm vi hiển thị
                </h2>
                <label className="field">
                  Ai có thể xem sự kiện này?
                  <select
                    className="select"
                    value={values.visibility}
                    onChange={(input) =>
                      change('visibility', input.target.value as EventFormValues['visibility'])
                    }
                  >
                    <option value="members">Thành viên dòng họ</option>
                    <option value="public">Công khai trên trang dòng họ</option>
                    <option value="private">Chỉ người được mời</option>
                  </select>
                </label>
                <p className="event-local-note">
                  Giao diện local chỉ hiển thị sự kiện riêng cho người được mời và người quản lý.
                  Phân quyền bảo mật và công bố ra trang dòng họ cần máy chủ BE thực thi.
                </p>
              </section>
              <section className="card event-form-section">
                <h2>
                  <Users size={21} />
                  Mời thành viên
                </h2>
                <p className="muted">
                  Chọn thành viên nhận lời mời. Chưa có email hoặc thông báo nào được gửi.
                </p>
                <input
                  className="input"
                  placeholder="Tìm thành viên theo tên"
                  aria-label="Tìm thành viên để mời"
                  value={memberSearch}
                  onChange={(input) => setMemberSearch(input.target.value)}
                />
                {members.isPending && <p role="status">Đang tải danh sách thành viên…</p>}
                {members.isError && (
                  <p className="field-error" role="alert">
                    Không tải được thành viên.{' '}
                    <button type="button" onClick={() => void members.refetch()}>
                      Thử lại
                    </button>
                  </p>
                )}
                <div
                  className="event-invite-list"
                  tabIndex={-1}
                  aria-invalid={Boolean(errors.invitedMemberIds)}
                  aria-describedby={
                    errors.invitedMemberIds ? eventFieldErrorId('invitedMemberIds') : undefined
                  }
                >
                  {candidateMembers.map((member) => (
                    <label key={member.id}>
                      <input
                        type="checkbox"
                        checked={values.invitedMemberIds.includes(member.id)}
                        onChange={(input) =>
                          change(
                            'invitedMemberIds',
                            input.target.checked
                              ? [...values.invitedMemberIds, member.id]
                              : values.invitedMemberIds.filter((id) => id !== member.id),
                          )
                        }
                      />
                      <span>
                        {member.fullName}
                        <small>Đời thứ {member.generation}</small>
                      </span>
                    </label>
                  ))}
                  {members.isSuccess && !candidateMembers.length && (
                    <p className="muted">Không có thành viên phù hợp.</p>
                  )}
                </div>
                <small className="muted">Đã chọn {values.invitedMemberIds.length} thành viên</small>
                {fieldError('invitedMemberIds')}
              </section>
            </div>
            <aside className="event-form-preview">
              <section className="card">
                <h2>Xem trước thẻ sự kiện</h2>
                <div className="event-preview-card">
                  <div className="event-preview-date">
                    <span>THG {Number.isNaN(date.getTime()) ? '—' : date.getMonth() + 1}</span>
                    <strong>{Number.isNaN(date.getTime()) ? '—' : date.getDate()}</strong>
                    <span>{Number.isNaN(date.getTime()) ? '—' : date.getFullYear()}</span>
                  </div>
                  <div>
                    <Badge tone="gold">{values.category}</Badge>
                    <h3>{values.title || 'Tên sự kiện'}</h3>
                    <p>
                      <CalendarDays size={15} />
                      {values.allDay ? 'Cả ngày' : `${values.startTime} – ${values.endTime}`}
                    </p>
                    <p>
                      <MapPin size={15} />
                      {values.location || 'Chưa nhập địa điểm'}
                    </p>
                  </div>
                </div>
                <p className="muted">
                  {values.visibility === 'public'
                    ? 'Công khai trên trang dòng họ'
                    : values.visibility === 'private'
                      ? 'Chỉ người được mời'
                      : 'Thành viên dòng họ'}
                </p>
              </section>
            </aside>
          </div>
          {feedback && (
            <p className="event-feedback event-feedback-success" role="status">
              <CheckCircle2 size={17} />
              {feedback}
            </p>
          )}
          {fieldError('submit')}
          <div className="event-form-actions">
            <Link className="button button-ghost" to={event ? `/events/${event.id}` : '/events'}>
              Hủy
            </Link>
            <button
              className="button button-secondary"
              type="button"
              disabled={save.isPending || uploading}
              onClick={() => void submit('draft')}
            >
              <Save size={17} />
              Lưu nháp
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={save.isPending || uploading}
            >
              {uploading
                ? 'Đang lưu tệp…'
                : save.isPending
                  ? 'Đang lưu…'
                  : event
                    ? 'Lưu thay đổi'
                    : 'Tạo sự kiện'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

export function EventCreatePage() {
  const { session } = useSession();
  if (!canManageContent(session?.user)) return <EventPermissionNotice />;
  return <EventForm />;
}
export function EventPermissionNotice() {
  return (
    <EmptyState
      title="Bạn không có quyền quản lý sự kiện"
      description="Chức năng này dành cho người được giao quản lý hoạt động dòng họ."
      action={
        <Link className="button button-primary" to="/events">
          Về lịch sự kiện
        </Link>
      }
    />
  );
}
export function EventEditPage() {
  const { session } = useSession();
  const { eventId } = useParams<{ eventId: string }>();
  const query = useEvents();
  if (!canManageContent(session?.user)) return <EventPermissionNotice />;
  if (query.isPending) return <PageLoading />;
  if (query.isError)
    return (
      <EmptyState
        title="Không tải được sự kiện"
        description={query.error.message}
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
  return <EventForm event={event} key={event.id} />;
}
