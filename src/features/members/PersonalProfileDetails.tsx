import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { GitFork, Mail, Send, ShieldCheck, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSession } from '@/features/auth/session';
import { useSubmitMemberProposal } from './repository';
import { createMemberSchema, type MemberFormValues } from './schema';
import type { Member, NewMember } from './types';
import { localCalendarDate } from '@/shared/lib/calendar-date';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { memberDraftChanged, memberDraftSnapshot } from './member-draft-state';

/** Self-profile composition follows Stitch; genealogy changes still use the review workflow. */
export function PersonalProfileDetails({ member, members }: { member: Member; members: Member[] }) {
  const { session } = useSession();
  const proposal = useSubmitMemberProposal();
  const submitting = useRef(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [saved, setSaved] = useState(false);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const values: MemberFormValues = {
    ...member,
    deathDate: member.deathDate ?? '',
    generation: String(member.generation),
    fatherId: member.fatherId ?? '',
    motherId: member.motherId ?? '',
  };
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(createMemberSchema(members, member.id)),
    defaultValues: values,
  });
  const watched = useWatch({ control });
  const extras = {
    portraitDataUrl: member.portraitDataUrl,
    familyVisibility: member.familyVisibility,
    reason,
  };
  const draft = memberDraftSnapshot(watched, extras);
  const [savedDraft, setSavedDraft] = useState(() => memberDraftSnapshot(values, extras));
  const dirty = memberDraftChanged(draft, savedDraft);
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: proposal.isPending,
    description: 'Thông tin cá nhân hoặc lý do cập nhật chưa được gửi để xét duyệt.',
  });
  const completionFields = [
    member.fullName,
    member.birthDate,
    member.hometown,
    member.occupation,
    member.biography,
    member.fatherId,
    member.motherId,
    member.portraitDataUrl,
  ];
  const completion = Math.round(
    (completionFields.filter(Boolean).length / completionFields.length) * 100,
  );
  const submit = async (form: MemberFormValues) => {
    if (submitting.current || proposal.isPending) return;
    setReasonError('');
    setSaved(false);
    if (reason.trim().length < 10) {
      setReasonError('Nhập lý do chỉnh sửa ít nhất 10 ký tự.');
      reasonInput.current?.focus();
      return;
    }
    submitting.current = true;
    const submittedDraft = memberDraftSnapshot(form, extras);
    const input: NewMember = {
      ...member,
      fullName: form.fullName,
      gender: form.gender,
      birthDate: form.birthDate,
      hometown: form.hometown,
      occupation: form.occupation,
      biography: form.biography,
      generation: Number(form.generation),
      ...(form.deathDate ? { deathDate: form.deathDate } : {}),
    };
    try {
      await proposal.mutateAsync({ memberId: member.id, input, reason });
      setSaved(true);
      reset(form);
      setSavedDraft(submittedDraft);
      markClean();
    } catch {
      /* Mutation error is displayed below. */
    } finally {
      submitting.current = false;
    }
  };
  const props = (name: keyof MemberFormValues) => ({
    ...register(name),
    disabled: proposal.isPending,
    'aria-labelledby': `personal-${name}-label`,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `personal-${name}-error` : undefined,
  });
  const error = (name: keyof MemberFormValues) =>
    errors[name] && (
      <span className="field-error" id={`personal-${name}-error`} role="alert">
        {errors[name]?.message}
      </span>
    );
  return (
    <div className="member-personal-layout">
      <aside className="member-personal-aside">
        <section className="card member-section member-facts">
          <h2>
            <GitFork size={21} />
            Thông tin gia phả
          </h2>
          <dl>
            <div>
              <dt>Mã thành viên</dt>
              <dd>
                <code>VL-{member.id.toUpperCase()}</code>
              </dd>
            </div>
            <div>
              <dt>Dòng họ</dt>
              <dd>Dòng họ Nguyễn Đình</dd>
            </div>
            <div>
              <dt>Thứ tự truyền đời</dt>
              <dd>Đời thứ {member.generation}</dd>
            </div>
            <div>
              <dt>Cha</dt>
              <dd>
                {members.find((person) => person.id === member.fatherId)?.fullName ??
                  'Chưa ghi nhận'}
              </dd>
            </div>
            <div>
              <dt>Mẹ</dt>
              <dd>
                {members.find((person) => person.id === member.motherId)?.fullName ??
                  'Chưa ghi nhận'}
              </dd>
            </div>
          </dl>
          <Link className="button button-secondary" to={`/members/${member.id}/edit`}>
            Đề xuất chỉnh sửa gia phả
          </Link>
          <p className="members-record-note">
            Thay đổi quan hệ cần một quản trị viên khác kiểm tra trước khi áp dụng.
          </p>
        </section>
        <section className="card member-section member-profile-completion">
          <div>
            <strong>Mức độ hoàn thiện hồ sơ</strong>
            <span>{completion}%</span>
          </div>
          <progress max={100} value={completion} aria-label="Mức độ hoàn thiện hồ sơ" />
          <p>Tính từ 8 mục thông tin trong hồ sơ đã lưu; không biểu thị xác minh danh tính.</p>
          <Link to={`/members/${member.id}/edit`}>Bổ sung thông tin và ảnh đại diện →</Link>
        </section>
      </aside>
      <form
        className="card member-section member-personal-form"
        onSubmit={(event) => void handleSubmit(submit)(event)}
        onChange={() => {
          setSaved(false);
          if (proposal.isError) proposal.reset();
        }}
        aria-busy={proposal.isPending}
        noValidate
      >
        <h2>
          <UserRound size={21} />
          Thông tin cá nhân
        </h2>
        <div className="form-grid">
          <label className="field">
            <span id="personal-fullName-label">Họ và tên *</span>
            <input className="input" {...props('fullName')} />
            {error('fullName')}
          </label>
          <label className="field">
            <span id="personal-gender-label">Giới tính</span>
            <select className="select" {...props('gender')}>
              <option value="male">Nam</option>
              <option value="female">Nữ</option>
              <option value="other">Khác</option>
            </select>
            {error('gender')}
          </label>
          <label className="field">
            <span id="personal-birthDate-label">Ngày sinh (Dương lịch)</span>
            <input
              className="input"
              type="date"
              max={localCalendarDate()}
              {...props('birthDate')}
            />
            {error('birthDate')}
          </label>
          <label className="field">
            <span id="personal-occupation-label">Nghề nghiệp</span>
            <input className="input" {...props('occupation')} />
            {error('occupation')}
          </label>
          <label className="field member-personal-wide">
            <span id="personal-hometown-label">Quê quán</span>
            <input className="input" {...props('hometown')} />
            {error('hometown')}
          </label>
          <label className="field member-personal-wide">
            <span id="personal-biography-label">Giới thiệu ngắn</span>
            <textarea className="textarea" rows={5} {...props('biography')} />
            {error('biography')}
          </label>
        </div>
        <section className="member-personal-contact">
          <h3>
            <ShieldCheck size={18} />
            Thông tin liên hệ & bảo mật
          </h3>
          <div>
            <Mail size={18} />
            <span>
              <strong>{session?.user.email}</strong>
              <small>
                Email tài khoản đăng nhập. Chưa có dịch vụ đổi/xác minh email được kết nối.
              </small>
            </span>
          </div>
          <p>Thông tin liên hệ không tự đưa vào hồ sơ công khai hoặc mã QR.</p>
        </section>
        <label className="field">
          <span id="personal-reason-label">Lý do cập nhật *</span>
          <textarea
            ref={reasonInput}
            disabled={proposal.isPending}
            className="textarea"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (event.target.value.trim().length >= 10) setReasonError('');
            }}
            aria-invalid={Boolean(reasonError)}
            aria-labelledby="personal-reason-label"
            aria-describedby={reasonError ? 'personal-reason-error' : undefined}
            placeholder="Nguồn đối chiếu và thông tin cần cập nhật (ít nhất 10 ký tự)"
          />
          {reasonError && (
            <span className="field-error" id="personal-reason-error" role="alert">
              {reasonError}
            </span>
          )}
        </label>
        {saved && (
          <p className="members-notice" role="status">
            Đã gửi đề xuất cập nhật. Thông tin trên gia phả chưa thay đổi trong khi chờ xét duyệt.
          </p>
        )}
        {proposal.error && (
          <p className="field-error" role="alert">
            {proposal.error.message}
          </p>
        )}
        <div className="member-form-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={proposal.isPending}
            onClick={() =>
              confirmDiscard(() => {
                reset(values);
                setReason('');
                setReasonError('');
                setSaved(false);
                proposal.reset();
                setSavedDraft(memberDraftSnapshot(values, { ...extras, reason: '' }));
                markClean();
              })
            }
          >
            Hủy thay đổi
          </button>
          <button className="button button-primary" type="submit" disabled={proposal.isPending}>
            <Send size={17} />
            {proposal.isPending ? 'Đang gửi…' : 'Gửi đề xuất cập nhật'}
          </button>
        </div>
        {dirty && <p className="member-edit-dirty muted">Có thay đổi chưa được gửi xét duyệt.</p>}
      </form>
    </div>
  );
}
