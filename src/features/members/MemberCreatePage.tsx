import { useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  BookOpen,
  GitFork,
  ImagePlus,
  Info,
  LockKeyhole,
  Save,
  UserRound,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useCreateMember, useMembers } from './repository';
import { createMemberSchema, type MemberFormValues } from './schema';
import { useSession } from '@/features/auth/session';
import { canCreateMember } from './access';
import { useMemberPortrait } from './use-member-portrait';
import { localCalendarDate } from '@/shared/lib/calendar-date';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { memberDraftChanged, memberDraftSnapshot } from './member-draft-state';

const emptyMember: MemberFormValues = {
  fullName: '',
  gender: 'male',
  birthDate: '',
  deathDate: '',
  generation: '3',
  hometown: '',
  occupation: '',
  biography: '',
  fatherId: '',
  motherId: '',
};

export function MemberCreatePage() {
  const { session } = useSession();
  const { portrait, portraitError, portraitPending, selectPortrait } = useMemberPortrait();
  const [visibility, setVisibility] = useState<'family' | 'private'>('family');
  const navigate = useNavigate();
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const create = useCreateMember();
  const submitting = useRef(false);
  const schema = useMemo(() => createMemberSchema(members), [members]);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyMember,
  });
  const watched = useWatch({ control });
  const draft = memberDraftSnapshot(watched, {
    portraitDataUrl: portrait,
    familyVisibility: visibility,
  });
  const [savedDraft, setSavedDraft] = useState(() => memberDraftSnapshot(emptyMember));
  const dirty = memberDraftChanged(draft, savedDraft);
  const { markClean } = useUnsavedChanges({
    dirty: dirty || portraitPending,
    pending: create.isPending,
    description: 'Thông tin thành viên mới chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  const today = localCalendarDate();
  const submit = async (values: MemberFormValues) => {
    // Mutation state paints on the next render; a ref also guards same-task submit events.
    if (submitting.current || create.isPending || portraitPending) return;
    submitting.current = true;
    const submittedDraft = memberDraftSnapshot(values, {
      portraitDataUrl: portrait,
      familyVisibility: visibility,
    });
    try {
      const member = await create.mutateAsync({
        fullName: values.fullName,
        gender: values.gender,
        birthDate: values.birthDate,
        ...(values.deathDate ? { deathDate: values.deathDate } : {}),
        generation: Number(values.generation),
        hometown: values.hometown,
        occupation: values.occupation,
        biography: values.biography,
        ...(values.fatherId ? { fatherId: values.fatherId } : {}),
        ...(values.motherId ? { motherId: values.motherId } : {}),
        ...(portrait ? { portraitDataUrl: portrait } : {}),
        familyVisibility: visibility,
      });
      setSavedDraft(submittedDraft);
      markClean();
      void navigate(`/members/${member.id}?created=1`);
    } catch {
      /* The mutation error is presented below the form. */
    } finally {
      submitting.current = false;
    }
  };
  const error = (key: keyof MemberFormValues) =>
    errors[key] ? (
      <span className="field-error" id={`${key}-error`} role="alert">
        {errors[key]?.message}
      </span>
    ) : null;
  const a11y = (key: keyof MemberFormValues) => ({
    disabled: create.isPending,
    'aria-invalid': Boolean(errors[key]),
    'aria-describedby': errors[key] ? `${key}-error` : undefined,
  });

  if (!canCreateMember(session?.user))
    return (
      <EmptyState
        title="Không có quyền thêm thành viên"
        description="Chỉ người đóng góp hoặc quản trị viên của dòng họ được bổ sung hồ sơ."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách
          </Link>
        }
      />
    );

  return (
    <div className="member-create-page">
      <Link className="members-back-link" to="/members">
        <ArrowLeft size={17} />
        Tất cả thành viên
      </Link>
      <PageHeading
        eyebrow="BỔ SUNG THÀNH VIÊN MỚI"
        title="Thêm thành viên"
        description="Nhập thông tin và bổ sung hồ sơ vào gia phả của dòng họ."
      />
      {isPending ? (
        <PageLoading embedded />
      ) : isError ? (
        <EmptyState
          title="Chưa tải được dữ liệu"
          action={
            <button className="button button-secondary" onClick={() => void refetch()}>
              Thử lại
            </button>
          }
        />
      ) : (
        <form
          className="card member-create-form"
          aria-busy={create.isPending}
          onSubmit={(event) => void handleSubmit(submit)(event)}
          noValidate
        >
          <section>
            <h2>
              <UserRound size={21} />
              Thông tin cơ bản
            </h2>
            <p className="muted member-form-helper">Các trường có dấu * cần được điền đầy đủ.</p>
            <div className="member-basic-layout">
              <div className="member-portrait-input">
                <label className="member-portrait-upload" htmlFor="member-portrait">
                  {portrait ? (
                    <img src={portrait} alt="Ảnh đại diện xem trước" />
                  ) : (
                    <>
                      <ImagePlus size={34} />
                      <span>Thêm ảnh đại diện</span>
                    </>
                  )}
                  <input
                    id="member-portrait"
                    type="file"
                    aria-label="Chọn ảnh đại diện thành viên"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={create.isPending}
                    aria-describedby={portraitError ? 'member-portrait-error' : undefined}
                    aria-invalid={Boolean(portraitError)}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      void selectPortrait(file);
                    }}
                  />
                </label>
                <p>
                  PNG, JPG hoặc WebP · tối đa 1 MB
                  <br />
                  Ảnh lưu cùng hồ sơ trên trình duyệt, chưa tải lên BE.
                </p>
                {portraitError && (
                  <span className="field-error" id="member-portrait-error" role="alert">
                    {portraitError}
                  </span>
                )}
                {portraitPending && <small role="status">Đang kiểm tra ảnh đại diện…</small>}
              </div>
              <div className="form-grid">
                <label className="field" htmlFor="fullName">
                  Họ và tên *
                  <input
                    className="input"
                    id="fullName"
                    autoComplete="off"
                    placeholder="Ví dụ: Nguyễn Đình Bình"
                    {...register('fullName')}
                    {...a11y('fullName')}
                  />
                  {error('fullName')}
                </label>
                <label className="field" htmlFor="gender">
                  Giới tính *
                  <select
                    className="select"
                    id="gender"
                    {...register('gender')}
                    {...a11y('gender')}
                  >
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                    <option value="other">Khác</option>
                  </select>
                  {error('gender')}
                </label>
                <label className="field" htmlFor="generation">
                  Đời thứ *
                  <select
                    className="select"
                    id="generation"
                    {...register('generation')}
                    {...a11y('generation')}
                  >
                    {Array.from({ length: 20 }, (_, index) => (
                      <option value={index + 1} key={index}>
                        Đời thứ {index + 1}
                      </option>
                    ))}
                  </select>
                  {error('generation')}
                </label>
                <label className="field" htmlFor="birthDate">
                  Ngày sinh *
                  <input
                    className="input"
                    type="date"
                    id="birthDate"
                    max={today}
                    {...register('birthDate')}
                    {...a11y('birthDate')}
                  />
                  {error('birthDate')}
                </label>
                <label className="field" htmlFor="deathDate">
                  Ngày mất (nếu có)
                  <input
                    className="input"
                    type="date"
                    id="deathDate"
                    max={today}
                    {...register('deathDate')}
                    {...a11y('deathDate')}
                  />
                  {error('deathDate')}
                </label>
                <label className="field" htmlFor="hometown">
                  Quê quán
                  <input
                    className="input"
                    id="hometown"
                    placeholder="Tỉnh / thành phố"
                    {...register('hometown')}
                    {...a11y('hometown')}
                  />
                  {error('hometown')}
                </label>
                <label className="field" htmlFor="occupation">
                  Nghề nghiệp
                  <input
                    className="input"
                    id="occupation"
                    placeholder="Nghề nghiệp của thành viên"
                    {...register('occupation')}
                    {...a11y('occupation')}
                  />
                  {error('occupation')}
                </label>
              </div>
            </div>
          </section>
          <section>
            <h2>
              <GitFork size={21} />
              Quan hệ gia đình
            </h2>
            <p className="muted member-form-helper">
              Có thể để trống khi chưa có thông tin. Đời của con cần lớn hơn đời của cha/mẹ một bậc.
            </p>
            <div className="form-grid">
              <label className="field" htmlFor="fatherId">
                Cha
                <select
                  className="select"
                  id="fatherId"
                  {...register('fatherId')}
                  {...a11y('fatherId')}
                >
                  <option value="">Chưa có thông tin</option>
                  {members
                    .filter((member) => member.gender === 'male')
                    .map((member) => (
                      <option value={member.id} key={member.id}>
                        {member.fullName} · Đời {member.generation}
                      </option>
                    ))}
                </select>
                {error('fatherId')}
              </label>
              <label className="field" htmlFor="motherId">
                Mẹ
                <select
                  className="select"
                  id="motherId"
                  {...register('motherId')}
                  {...a11y('motherId')}
                >
                  <option value="">Chưa có thông tin</option>
                  {members
                    .filter((member) => member.gender === 'female')
                    .map((member) => (
                      <option value={member.id} key={member.id}>
                        {member.fullName} · Đời {member.generation}
                      </option>
                    ))}
                </select>
                {error('motherId')}
              </label>
            </div>
            <div className="member-family-helper">
              <Info size={17} />
              <p>Quan hệ được kiểm tra để đảm bảo thông tin gia phả nhất quán.</p>
              <Link to="/tree">
                Xem cây gia phả trước khi chọn
                <ArrowLeft size={14} />
              </Link>
            </div>
          </section>
          <section>
            <h2>
              <BookOpen size={21} />
              Câu chuyện cuộc đời
            </h2>
            <label className="field" htmlFor="biography">
              Đôi nét về thành viên
              <textarea
                className="textarea"
                id="biography"
                rows={5}
                placeholder="Một kỷ niệm, một điều đáng nhớ, hay câu chuyện muốn gửi lại cho thế hệ sau…"
                {...register('biography')}
                {...a11y('biography')}
              />
              {error('biography')}
            </label>
          </section>
          <section>
            <h2>
              <LockKeyhole size={21} />
              Cài đặt riêng tư
            </h2>
            <label className="member-edit-privacy">
              <span>
                <strong>Hiển thị với thành viên dòng họ</strong>
                <small>
                  Không đồng nghĩa với công khai trên Internet. Bản FE chỉ lưu lựa chọn để tích hợp
                  BE.
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                disabled={create.isPending}
                checked={visibility === 'family'}
                onChange={(event) => setVisibility(event.target.checked ? 'family' : 'private')}
              />
            </label>
          </section>
          {create.isError && (
            <div className="field-error" role="alert">
              {create.error.message}
            </div>
          )}
          <div className="member-form-actions">
            <Link className="button button-secondary" to="/members">
              Hủy
            </Link>
            <button
              className="button button-primary"
              type="submit"
              disabled={create.isPending || portraitPending}
            >
              <Save size={17} />
              {create.isPending ? 'Đang lưu…' : 'Lưu thành viên'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
