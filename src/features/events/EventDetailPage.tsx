import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { useMembers } from '@/features/members';
import { eventParticipantId } from './access';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FolderOpen,
  Image,
  Info,
  List,
  MapPin,
  Users,
  X,
  Pencil,
  FileText,
  Download,
  Copy,
  Map as MapIcon,
} from 'lucide-react';
import { Badge, EmptyState, PageLoading } from '@/shared/ui';
import { getLocalMaterialUrl, restoreLocalMaterial, useEvents } from './repository';
import {
  participantRepository,
  readParticipantResponse,
  summarizeParticipants,
} from './participants-repository';
import './event-form.css';
import {
  canRsvp,
  eventStatusLabels,
  formatEventDate,
  formatEventTime,
  getEventStatus,
  rsvpFormSchema,
  type Rsvp,
  type RsvpFormValues,
} from './event-utils';
import type { FamilyEvent } from './types';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';

function EventPhotoDialog({
  image,
  onClose,
}: {
  image: { src: string; title: string };
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onKeyDown={cycleDialogFocus}
      className="event-photo-dialog"
      aria-label={image.title}
    >
      <div className="event-photo-heading">
        <h2>{image.title}</h2>
        <button
          className="icon-button"
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Đóng ảnh sự kiện"
        >
          <X size={22} />
        </button>
      </div>
      <img src={image.src} alt={image.title} />
      <p>Ảnh tư liệu sự kiện. Kiểm tra nguồn và quyền sử dụng trước khi chia sẻ.</p>
    </dialog>
  );
}

function AttendancePreview({ event }: { event: FamilyEvent }) {
  const members = useMembers();
  const records = participantRepository.list(event.id, event.invitedMemberIds ?? []);
  const summary = summarizeParticipants(records);
  const memberMap = new Map((members.data ?? []).map((member) => [member.id, member]));
  const labels = { attending: 'Đã xác nhận', declining: 'Không tham dự', pending: 'Chưa phản hồi' };
  return (
    <>
      <div className="event-participation-stats event-participation-stats-manager">
        {(
          [
            [summary.attending, 'Đã xác nhận'],
            [summary.pending, 'Chưa phản hồi'],
            [summary.declining, 'Không tham dự'],
            [summary.invited, 'Trong danh sách mời'],
          ] as const
        ).map(([count, label]) => (
          <div key={label}>
            <strong>{count}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p className="event-attendance-total">
        {summary.people} người đã xác nhận, gồm người đi cùng.
      </p>
      {records.length ? (
        <div className="table-wrap event-attendance-preview">
          <table className="data-table">
            <thead>
              <tr>
                <th>HỌ VÀ TÊN</th>
                <th>PHẢN HỒI</th>
                <th>ĐI CÙNG</th>
                <th>CẬP NHẬT</th>
              </tr>
            </thead>
            <tbody>
              {records.slice(0, 4).map((record) => (
                <tr key={record.memberId}>
                  <td>
                    <strong>
                      {memberMap.get(record.memberId)?.fullName ??
                        record.displayName ??
                        'Thành viên chưa liên kết'}
                    </strong>
                  </td>
                  <td>
                    <Badge
                      tone={
                        record.response === 'attending'
                          ? 'green'
                          : record.response === 'pending'
                            ? 'gold'
                            : 'neutral'
                      }
                    >
                      {labels[record.response]}
                    </Badge>
                  </td>
                  <td>{record.response === 'attending' ? record.companions : '—'}</td>
                  <td>
                    {record.updatedAt ? new Date(record.updatedAt).toLocaleString('vi-VN') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">
          Chưa có danh sách mời hoặc phản hồi. Bạn có thể thêm người được mời trong phần quản lý.
        </p>
      )}
    </>
  );
}

function EventDetail({ event }: { event: FamilyEvent }) {
  const { hash } = useLocation();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const memberId = eventParticipantId(session?.user);
  const manager = canManageContent(session?.user);
  const [saved, setSaved] = useState<Rsvp | null>(() =>
    readParticipantResponse(event.id, memberId),
  );
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [now, setNow] = useState(() => new Date());
  const [selectedPhoto, setSelectedPhoto] = useState<{ src: string; title: string } | null>(null);
  const [materialsReady, setMaterialsReady] = useState(false);
  const [materialError, setMaterialError] = useState('');
  const [locationFeedback, setLocationFeedback] = useState('');
  const {
    register,
    watch,
    handleSubmit,
    clearErrors,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RsvpFormValues>({
    defaultValues: {
      response: saved?.response ?? 'attending',
      companions: String(saved?.companions ?? 0),
    },
  });
  const response = watch('response');
  const status = getEventStatus(event, now);
  const registrationOpen = !!memberId && canRsvp(event, now);
  const timeLabel = formatEventTime(event);
  const scopeLabel =
    event.visibility === 'public'
      ? 'Công khai'
      : event.visibility === 'private'
        ? 'Chỉ người được mời'
        : 'Thành viên dòng họ';
  const organizer = event.organizer ?? 'Ban liên lạc dòng họ Nguyễn Đình';
  const endDateLabel =
    event.endDate && event.endDate !== event.date
      ? `Đến ${new Date(`${event.endDate}T12:00:00`).toLocaleDateString('vi-VN')}`
      : '';
  const eventDate = new Date(`${event.date}T12:00:00`);
  const photos = event.image
    ? [
        { src: event.image, title: 'Nghi thức dâng lễ' },
        { src: '/assets/ceremony-02.jpg', title: 'Không gian thờ tự' },
        { src: '/assets/ceremony-03.jpg', title: 'Trang phục tế lễ truyền thống' },
      ]
    : [];

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled(
      (event.materials ?? []).map((material) => restoreLocalMaterial(material.id)),
    ).then((results) => {
      if (cancelled) return;
      const failure = results.find((result) => result.status === 'rejected');
      setMaterialError(
        failure?.status === 'rejected'
          ? failure.reason instanceof Error
            ? failure.reason.message
            : 'Không đọc được tệp đã lưu.'
          : '',
      );
      setMaterialsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [event.materials]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (hash === '#event-rsvp')
      document.getElementById('event-rsvp')?.scrollIntoView({ block: 'start' });
  }, [hash]);

  function onSubmit(values: RsvpFormValues) {
    clearErrors();
    setFeedback(null);
    if (!memberId) {
      setFeedback({ tone: 'error', message: 'Vui lòng đăng nhập để phản hồi tham dự.' });
      return;
    }
    if (!canRsvp(event)) {
      setNow(new Date());
      setFeedback({
        tone: 'error',
        message: 'Sự kiện đã bắt đầu hoặc kết thúc. Đăng ký tham dự đã đóng.',
      });
      return;
    }
    const result = rsvpFormSchema.safeParse({
      ...values,
      companions: values.response === 'declining' ? '0' : values.companions,
    });
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (field === 'companions' || field === 'response')
          setError(field, { type: 'validate', message: issue.message }, { shouldFocus: true });
      }
      return;
    }
    const record: Rsvp = { ...result.data, updatedAt: new Date().toISOString() };
    if (memberId) {
      try {
        const participants = participantRepository.list(event.id, event.invitedMemberIds ?? []);
        const existing = participants.find((item) => item.memberId === memberId);
        const participant = { memberId, displayName: session?.user.fullName, ...record };
        participantRepository.save(
          event.id,
          existing
            ? participants.map((item) => (item.memberId === memberId ? participant : item))
            : [...participants, participant],
        );
        void queryClient.invalidateQueries({ queryKey: ['events'] });
      } catch (failure) {
        setFeedback({
          tone: 'error',
          message: failure instanceof Error ? failure.message : 'Chưa lưu được phản hồi.',
        });
        return;
      }
    }
    setSaved(record);
    setFeedback({
      tone: 'success',
      message:
        record.response === 'attending'
          ? `Đã xác nhận: bạn${record.companions ? ` và ${record.companions} người đi cùng` : ''} sẽ tham dự.`
          : 'Đã lưu phản hồi: bạn không tham dự sự kiện này.',
    });
  }

  async function copyAddress() {
    try {
      if (!navigator.clipboard)
        throw new Error(
          'Trình duyệt chưa hỗ trợ sao chép. Bạn có thể chọn địa chỉ phía trên để sao chép thủ công.',
        );
      await navigator.clipboard.writeText(
        [event.location, event.address].filter(Boolean).join(', '),
      );
      setLocationFeedback('Đã sao chép địa điểm và địa chỉ.');
    } catch (failure) {
      setLocationFeedback(
        failure instanceof Error
          ? failure.message
          : 'Không sao chép được địa chỉ. Vui lòng thử lại.',
      );
    }
  }

  return (
    <div className="event-detail-page">
      <div className="event-detail-topline">
        <span className="event-scope-pill">
          <Users size={14} aria-hidden="true" />
          Phạm vi: Dòng họ Nguyễn Đình
        </span>
        <div className="inline-actions">
          <Link className="button button-secondary event-back-link" to="/events">
            <ArrowLeft size={17} aria-hidden="true" />
            Quay lại lịch sự kiện
          </Link>
          {manager && (
            <Link className="button button-secondary" to={`/events/${event.id}/edit`}>
              <Pencil size={16} />
              Chỉnh sửa sự kiện
            </Link>
          )}
          {manager && (
            <Link className="button button-primary" to={`/events/${event.id}/participants`}>
              <Users size={16} />
              Quản lý người tham dự
            </Link>
          )}
        </div>
      </div>
      {event.publication === 'draft' && (
        <p className="notice" role="status">
          Bản nháp chưa công bố. Hãy hoàn tất thông tin và chọn Lưu thay đổi trong trang chỉnh sửa.
        </p>
      )}
      <header className="event-detail-hero card">
        <div className="event-date-block" aria-hidden="true">
          <span>THG {eventDate.getMonth() + 1}</span>
          <strong>{String(eventDate.getDate()).padStart(2, '0')}</strong>
          <span>{eventDate.getFullYear()}</span>
        </div>
        <div className="event-detail-hero-body">
          <div className="event-card-labels">
            <span className="event-category event-category-gold">
              {event.category.toLocaleUpperCase('vi')}
            </span>
            <span className="event-category">{scopeLabel}</span>
            <Badge
              tone={
                event.publication === 'draft'
                  ? 'gold'
                  : status === 'past'
                    ? 'neutral'
                    : status === 'ongoing'
                      ? 'gold'
                      : 'green'
              }
            >
              {event.publication === 'draft' ? 'Bản nháp' : eventStatusLabels[status]}
            </Badge>
          </div>
          <h1>{event.title}</h1>
          <p>
            {event.category === 'Ngày giỗ'
              ? 'Cùng tưởng nhớ cội nguồn và gắn kết các thế hệ trong dòng họ.'
              : 'Gặp gỡ, chia sẻ và cùng gìn giữ những hoạt động của dòng họ.'}
          </p>
          <div className="event-hero-facts">
            <span>
              <CalendarDays size={16} aria-hidden="true" />
              {formatEventDate(event)}
              {endDateLabel && ` · ${endDateLabel}`}
            </span>
            <span>
              <Clock3 size={16} aria-hidden="true" />
              {timeLabel}
            </span>
            <span>
              <MapPin size={16} aria-hidden="true" />
              {event.location}
            </span>
            <span>
              <Users size={16} aria-hidden="true" />
              Đơn vị tổ chức: {organizer}
            </span>
          </div>
        </div>
      </header>
      <div className="event-detail-layout">
        <div className="event-detail-main">
          <section className="card event-detail-section">
            <h2>
              <Info size={23} aria-hidden="true" />
              Thông tin sự kiện
            </h2>
            <p className="event-description">{event.description}</p>
            <dl className="event-information-grid">
              <div>
                <dt>Loại sự kiện</dt>
                <dd>{event.category}</dd>
              </div>
              <div>
                <dt>Phạm vi tham dự</dt>
                <dd>{scopeLabel}</dd>
              </div>
              <div>
                <dt>Hình thức</dt>
                <dd>Trực tiếp</dd>
              </div>
              <div>
                <dt>Trạng thái</dt>
                <dd className="event-information-status">
                  {event.publication === 'draft'
                    ? 'Bản nháp chưa công bố'
                    : eventStatusLabels[status]}
                </dd>
              </div>
              <div>
                <dt>Đơn vị tổ chức</dt>
                <dd>{organizer}</dd>
              </div>
              <div>
                <dt>Địa điểm</dt>
                <dd>{event.location}</dd>
              </div>
            </dl>
          </section>
          <section className="card event-detail-section">
            <h2>
              <List size={23} aria-hidden="true" />
              Chương trình
            </h2>
            {event.agenda.length ? (
              <ol className="event-agenda">
                {event.agenda.map((item) => (
                  <li key={item.time}>
                    <time dateTime={`${event.date}T${item.time}`}>{item.time}</time>
                    <div>
                      <h3>{item.title}</h3>
                      <p>{item.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">Chưa có chương trình chi tiết được lưu cho sự kiện này.</p>
            )}
          </section>
          <section className="card event-detail-section event-participation-section">
            <h2>
              <Users size={23} aria-hidden="true" />
              {manager ? 'Danh sách người tham dự' : 'Thông tin tham dự'}
            </h2>
            <p className="muted">
              Mỗi sự kiện có phản hồi tham dự riêng để chuẩn bị đón tiếp các thành viên.
            </p>
            {manager ? (
              <AttendancePreview event={event} />
            ) : (
              <div className="event-participation-stats">
                <div>
                  <strong>{event.attendeeCount}</strong>
                  <span>Dự kiến tham dự</span>
                </div>
                <div>
                  <strong>{saved ? (saved.response === 'attending' ? 'Có' : 'Không') : '—'}</strong>
                  <span>Phản hồi của bạn</span>
                </div>
                <div>
                  <strong>{saved?.response === 'attending' ? saved.companions : 0}</strong>
                  <span>Người đi cùng bạn</span>
                </div>
              </div>
            )}
            <div className="event-participation-footer">
              {manager && (
                <Link className="button button-secondary" to={`/events/${event.id}/participants`}>
                  Xem danh sách
                </Link>
              )}
              {registrationOpen && (
                <a className="button button-primary" href="#event-rsvp">
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {saved ? 'Cập nhật phản hồi' : 'Xác nhận tham dự'}
                </a>
              )}
            </div>
          </section>
          <section className="card event-detail-section event-materials-section">
            <div className="event-section-title">
              <h2>
                <FolderOpen size={23} aria-hidden="true" />
                Hình ảnh và tài liệu
              </h2>
              <Link to="/heritage">Xem tất cả</Link>
            </div>
            {photos.length ? (
              <div className="event-materials-grid">
                {photos.map((photo) => (
                  <article className="event-material-tile" key={photo.src}>
                    <button
                      className="event-material-photo"
                      type="button"
                      onClick={() => setSelectedPhoto(photo)}
                      aria-label={`Xem ảnh ${photo.title}`}
                    >
                      <img src={photo.src} alt={photo.title} />
                      <span>Hình ảnh</span>
                    </button>
                    <div>
                      <h3>{photo.title}</h3>
                      <span className="event-material-caption">Ảnh tư liệu minh họa</span>
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() => setSelectedPhoto(photo)}
                      >
                        <Image size={15} aria-hidden="true" />
                        Xem ảnh
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              !event.materials?.length && (
                <p className="muted">
                  Sự kiện chưa có hình ảnh hoặc tài liệu. Bạn có thể xem thêm tư liệu trong thư viện
                  dòng họ.
                </p>
              )
            )}
            {Boolean(event.materials?.length) && (
              <ul className="event-upload-list">
                {event.materials?.map((material) => {
                  const url = getLocalMaterialUrl(material.id);
                  return (
                    <li key={material.id}>
                      {url && material.type.startsWith('image/') ? (
                        <button
                          className="event-material-upload-preview"
                          type="button"
                          onClick={() => setSelectedPhoto({ src: url, title: material.name })}
                          aria-label={`Xem ảnh ${material.name}`}
                        >
                          <img src={url} alt={material.name} loading="lazy" />
                        </button>
                      ) : (
                        <FileText size={20} />
                      )}
                      <span>
                        {material.name}
                        <small>
                          {(material.size / 1024 / 1024).toFixed(2)} MB ·{' '}
                          {url
                            ? 'Đã lưu trên thiết bị'
                            : materialsReady
                              ? materialError
                                ? 'Không đọc được tệp; thử tải lại trang hoặc chọn lại ở trang chỉnh sửa'
                                : 'Tệp không còn trên thiết bị; chọn lại ở trang chỉnh sửa'
                              : 'Đang đọc tệp…'}
                        </small>
                      </span>
                      {url && (
                        <a className="button button-secondary" href={url} download={material.name}>
                          <Download size={16} />
                          Tải xuống
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {materialError && (
              <p className="field-error" role="alert">
                {materialError}
              </p>
            )}
          </section>
        </div>
        <aside className="event-detail-sidebar">
          <section className="card event-location-card">
            <h2>
              <MapPin size={17} aria-hidden="true" />
              Thời gian &amp; địa điểm
            </h2>
            <div className="event-location-fact">
              <CalendarDays size={19} aria-hidden="true" />
              <div>
                <strong>{formatEventDate(event)}</strong>
                {endDateLabel && <span>{endDateLabel}</span>}
                <span>{timeLabel}</span>
              </div>
            </div>
            <div className="event-location-fact">
              <MapPin size={19} aria-hidden="true" />
              <div>
                <strong>{event.location}</strong>
                <span>{event.address || 'Chưa cập nhật địa chỉ chi tiết.'}</span>
              </div>
            </div>
            <div className="event-location-actions">
              <a
                className="button button-secondary"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([event.location, event.address].filter(Boolean).join(', '))}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapIcon size={15} />
                Xem bản đồ
              </a>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void copyAddress()}
              >
                <Copy size={15} />
                Sao chép địa chỉ
              </button>
            </div>
            {locationFeedback && (
              <p className="event-location-feedback" role="status">
                {locationFeedback}
              </p>
            )}
          </section>
          <section className="card event-rsvp" id="event-rsvp">
            <div className="event-rsvp-heading">
              <h2>Phản hồi của bạn</h2>
              <Badge tone={saved ? (saved.response === 'attending' ? 'green' : 'neutral') : 'gold'}>
                {saved
                  ? saved.response === 'attending'
                    ? 'Sẽ tham dự'
                    : 'Không tham dự'
                  : 'Chưa phản hồi'}
              </Badge>
            </div>
            <p className="muted">Vui lòng xác nhận để Ban liên lạc chuẩn bị đón tiếp.</p>
            {saved && (
              <div className="event-saved-rsvp">
                <CheckCircle2 size={17} aria-hidden="true" />
                <span>
                  Phản hồi đã lưu:{' '}
                  {saved.response === 'attending'
                    ? `tham dự${saved.companions ? `, cùng ${saved.companions} người` : ''}`
                    : 'không tham dự'}
                  .
                </span>
              </div>
            )}
            {!registrationOpen && (
              <p className="event-closed-note" role="status">
                {event.publication === 'draft'
                  ? 'Bản nháp chưa mở đăng ký.'
                  : status === 'past'
                    ? 'Sự kiện đã kết thúc.'
                    : 'Sự kiện đang diễn ra.'}{' '}
                Đăng ký và thay đổi phản hồi đã đóng.
              </p>
            )}
            <form
              onSubmit={(e) => {
                void handleSubmit(onSubmit)(e);
              }}
              noValidate
            >
              <fieldset className="event-rsvp-fields" disabled={!registrationOpen || isSubmitting}>
                <legend>Lựa chọn tham dự</legend>
                <label
                  className={`event-radio ${response === 'attending' ? 'event-radio-selected' : ''}`}
                >
                  <input type="radio" value="attending" {...register('response')} />
                  Tôi sẽ tham dự
                </label>
                <label
                  className={`event-radio ${response === 'declining' ? 'event-radio-selected' : ''}`}
                >
                  <input type="radio" value="declining" {...register('response')} />
                  Tôi không thể tham dự
                </label>
                {response === 'attending' && (
                  <div className="field event-companions-field">
                    <label htmlFor="event-companions">Số người đi cùng</label>
                    <input
                      id="event-companions"
                      className="input"
                      type="number"
                      min="0"
                      max="10"
                      step="1"
                      inputMode="numeric"
                      {...register('companions')}
                      aria-invalid={Boolean(errors.companions)}
                      aria-describedby={
                        errors.companions
                          ? 'event-companions-error event-companions-hint'
                          : 'event-companions-hint'
                      }
                    />
                    <small className="muted" id="event-companions-hint">
                      Không tính bạn. Từ 0 đến 10 người.
                    </small>
                    {errors.companions && (
                      <p className="field-error" id="event-companions-error" role="alert">
                        {errors.companions.message}
                      </p>
                    )}
                  </div>
                )}
                {errors.response && (
                  <p className="field-error" role="alert">
                    Vui lòng chọn phản hồi tham dự.
                  </p>
                )}
                <button type="submit" className="button button-primary event-rsvp-submit">
                  {isSubmitting
                    ? 'Đang lưu…'
                    : saved
                      ? 'Cập nhật phản hồi'
                      : 'Lưu phản hồi tham dự'}
                </button>
              </fieldset>
              {feedback && (
                <p
                  className={`event-feedback event-feedback-${feedback.tone}`}
                  role={feedback.tone === 'error' ? 'alert' : 'status'}
                >
                  {feedback.message}
                </p>
              )}
            </form>
          </section>
          <section className="card event-organizer-card">
            <h2>Đơn vị tổ chức</h2>
            <div>
              <span className="event-organizer-icon">
                <Users size={25} aria-hidden="true" />
              </span>
              <div>
                <strong>{organizer}</strong>
                <p>Dòng họ Nguyễn Đình</p>
              </div>
            </div>
            <Link className="button button-secondary" to="/members">
              <Users size={16} aria-hidden="true" />
              Xem thành viên dòng họ
            </Link>
          </section>
        </aside>
      </div>
      {selectedPhoto && (
        <EventPhotoDialog image={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
      )}
    </div>
  );
}

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const query = useEvents();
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
        description="Sự kiện không tồn tại hoặc bạn chưa được cấp quyền xem."
        action={
          <Link className="button button-primary" to="/events">
            Trở về lịch sự kiện
          </Link>
        }
      />
    );
  return <EventDetail event={event} key={event.id} />;
}
